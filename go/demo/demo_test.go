package demo_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client"
	"github.com/vloothuis-lieuwes/halyard/go/client/outline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/frame"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/demo"
	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

var fullCaps = func() manifest.Caps {
	c, err := manifest.NewCaps(append([]string{halyard.NavCap}, vocab.Names...)...)
	if err != nil {
		panic(err)
	}
	return c
}()

// start runs the demo and returns a client with every type of the
// vocabulary in its caps.
func start(t *testing.T) (*client.Client, *demo.Server, string) {
	t.Helper()
	s, err := demo.New(&server.Hub{}, 1)
	if err != nil {
		t.Fatal(err)
	}
	h, err := demo.Handler(s)
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	c, err := client.New(srv.URL, srv.Client(), "")
	if err != nil {
		t.Fatal(err)
	}
	c.SetCaps(fullCaps)
	return c, s, srv.URL
}

func ctx(t *testing.T) context.Context {
	t.Helper()
	c, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	t.Cleanup(cancel)
	return c
}

func TestNewRejectsNil(t *testing.T) {
	if _, err := demo.New(nil, 1); err == nil {
		t.Error("nil hub accepted")
	}
	if _, err := demo.Handler(nil); err == nil {
		t.Error("nil server accepted")
	}
}

func TestPagesHaveTheirLensShape(t *testing.T) {
	c, _, _ := start(t)
	cases := []struct{ path, lens string }{
		{"/board", vocab.TypeBoardV1},
		{"/board?swim=priority", vocab.TypeBoardV1},
		{"/board?limit=5", vocab.TypeBoardV1},
		{"/timeline", vocab.TypeTimelineV1},
		{"/table", vocab.TypeTableV1},
		{"/item/TKT-0K5YH", vocab.TypeItemV1},
	}
	for _, tc := range cases {
		t.Run(tc.path, func(t *testing.T) {
			p, err := c.Page(ctx(t), tc.path)
			if err != nil {
				t.Fatal(err)
			}
			if err := page.Validate(p); err != nil {
				t.Fatal(err)
			}
			if lens, code := vocab.EffectiveLens(p, nil); lens != tc.lens {
				t.Fatalf("lens %q (%s)", lens, code)
			}
			if _, err := outline.Outline(p); err != nil {
				t.Fatal(err)
			}
		})
	}
	if _, err := c.Page(ctx(t), "/item/NOPE"); err == nil {
		t.Error("want 404")
	}
}

func TestBoardLimitCounts(t *testing.T) {
	c, _, _ := start(t)
	p, err := c.Page(ctx(t), "/board?limit=5")
	if err != nil {
		t.Fatal(err)
	}
	r, _ := action.NewResolver(p)
	for _, n := range r.Root().Children {
		cnt := vocab.DecodeMarkup(n.Markup).Count
		if len(n.Children) > 5 || cnt < int64(len(n.Children)) {
			t.Errorf("%s: %d cards, count %d", n.Markup.ID, len(n.Children), cnt)
		}
	}
	if len(r.MarkupActions("lane:backlog")) == 0 || !slices.ContainsFunc(r.MarkupActions("lane:backlog"),
		func(a *halyard.Action) bool { return a.ID == "more" }) {
		t.Error("no more action on a truncated board")
	}
}

func card(t *testing.T, p *halyard.Page, status string) (*halyard.Block, *action.Resolver) {
	t.Helper()
	r, err := action.NewResolver(p)
	if err != nil {
		t.Fatal(err)
	}
	n, _ := r.Root().Find("lane:" + status)
	if n == nil || len(n.Children) == 0 {
		t.Fatalf("no card in %s", status)
	}
	return n.Children[0].Block, r
}

func TestDropStaleAndFrame(t *testing.T) {
	c, _, _ := start(t)
	cx := ctx(t)
	p, err := c.Page(cx, "/board")
	if err != nil {
		t.Fatal(err)
	}
	b, r := card(t, p, "ready")
	targets := r.DropTargets("move", b.ID)
	if !slices.Contains(targets, "lane:planning") {
		t.Fatalf("targets %v", targets)
	}

	frames := make(chan *halyard.Frame, 8)
	sctx, stop := context.WithCancel(cx)
	defer stop()
	go func() {
		_ = c.Stream(sctx, "/board", p.Position, func(f *halyard.Frame) error { frames <- f; return nil })
	}()
	time.Sleep(100 * time.Millisecond)

	a := r.DropAction(b.ID, "lane:planning")
	drop := &halyard.Submit{Path: p.Path, Position: p.Position, Action: a.ID, Subject: b.ID, Target: "lane:planning",
		Preconditions: r.Preconditions(a, b.ID)}
	out, err := c.Submit(cx, drop)
	if err != nil || out.Outcome != halyard.Stored || out.Frame == nil {
		t.Fatalf("drop: %v %+v", err, out)
	}
	np, err := frame.ApplyFrame(p, out.Frame)
	if err != nil {
		t.Fatal(err)
	}
	nr, _ := action.NewResolver(np)
	if lane, _ := nr.Root().Find("lane:planning"); lane == nil || !slices.ContainsFunc(lane.Children,
		func(n *page.Node) bool { return n.Block != nil && n.Block.ID == b.ID }) {
		t.Fatal("card not in planning after drop")
	}

	select {
	case f := <-frames:
		got, err := frame.ApplyFrame(p, f)
		if err != nil {
			t.Fatalf("apply stream frame: %v", err)
		}
		if got.Position != np.Position {
			t.Errorf("stream frame position %s, outcome %s", got.Position, np.Position)
		}
	case <-cx.Done():
		t.Fatal("no stream frame after the drop")
	}

	drop.Target = "lane:ready"
	out, err = c.Submit(cx, drop)
	if err != nil || out.Outcome != halyard.Refused || out.Refused[0].Code != halyard.CodeStale {
		t.Fatalf("want stale, got %v %+v", err, out)
	}
	if out.Refused[0].Path != "/fields/status" || out.Frame == nil || out.Frame.Page == nil {
		t.Errorf("stale refusal %+v", out)
	}
}

func TestFieldStaleOnItemPage(t *testing.T) {
	c, _, _ := start(t)
	cx := ctx(t)
	p, err := c.Page(cx, "/item/TKT-0K5YH")
	if err != nil {
		t.Fatal(err)
	}
	r, _ := action.NewResolver(p)
	acts := r.FieldActions(p.Subject, "priority")
	if len(acts) != 1 {
		t.Fatalf("field actions %v", acts)
	}
	to, ok := r.Fill(acts[0], p.Subject, "")
	if !ok || acts[0].Intent != halyard.IntentTask {
		t.Fatalf("field action %+v opens %q", acts[0], to)
	}
	fp, err := c.Page(cx, to)
	if err != nil {
		t.Fatal(err)
	}
	set := func(v string) *halyard.Outcome { return submitForm(t, c, fp, map[string]any{"value": v}) }
	if out := set("high"); out.Outcome != halyard.Stored || !out.Dismiss {
		t.Fatalf("first set %+v", out)
	}
	if out := set("low"); out.Outcome != halyard.Refused || out.Refused[0].Code != halyard.CodeStale {
		t.Fatalf("second set from the old page: %+v", out)
	}
}

func TestXLMustBeSplitBeforeReview(t *testing.T) {
	c, _, _ := start(t)
	cx := ctx(t)
	p, _ := c.Page(cx, "/item/TKT-0MMJ6D1")
	r, _ := action.NewResolver(p)
	ea := r.FieldActions(p.Subject, "effort")[0]
	to, _ := r.Fill(ea, p.Subject, "")
	fp, err := c.Page(cx, to)
	if err != nil {
		t.Fatal(err)
	}
	if out := submitForm(t, c, fp, map[string]any{"value": "xl"}); out.Outcome != halyard.Stored {
		t.Fatalf("effort %+v", out)
	}
	p, _ = c.Page(cx, p.Path)
	r, _ = action.NewResolver(p)
	i := slices.IndexFunc(r.PageActions(), func(a *halyard.Action) bool { return a.ID == "to:review" })
	if i < 0 {
		t.Fatal("review not offered")
	}
	// A page action acts on the page's subject; its preconditions come
	// from the record whose id is the subject (vocabulary 1, Item pages).
	pre := r.Preconditions(r.PageActions()[i], p.Subject)
	if pre["status"] == "" {
		t.Fatalf("no status precondition: %v", pre)
	}
	out, _ := c.Submit(cx, &halyard.Submit{Path: p.Path, Action: "to:review", Subject: p.Subject, Preconditions: pre})
	if out.Outcome != halyard.Refused || !strings.Contains(out.Refused[0].Detail, "split") {
		t.Fatalf("want split refusal, got %+v", out)
	}
	out, _ = c.Submit(cx, &halyard.Submit{Path: p.Path, Action: "to:done", Subject: p.Subject})
	if out.Outcome != halyard.Refused || out.Refused[0].Code != halyard.CodeUnknownAction {
		t.Fatalf("a move that is not allowed is not on the page: %+v", out)
	}
}

func TestRescheduleCascades(t *testing.T) {
	c, _, _ := start(t)
	cx := ctx(t)
	p, _ := c.Page(cx, "/timeline")
	r, _ := action.NewResolver(p)
	var from, to *halyard.Block
	for _, l := range p.Links {
		f, _ := r.Root().Find(l.From)
		g, _ := r.Root().Find(l.To)
		if f.Block.Class == g.Block.Class && f.Block.Class != "" && slices.Contains(p.Classes[f.Block.Class].Actions, "reschedule") {
			from, to = f.Block, g.Block
			break
		}
	}
	if from == nil {
		t.Fatal("no open dependency pair")
	}
	fs, _ := vocab.BlockPeriod(from)
	ts, _ := vocab.BlockPeriod(to)
	shift := ts.Start.Sub(fs.Start) + 24*time.Hour
	out, err := c.Submit(cx, &halyard.Submit{Path: p.Path, Action: "reschedule", Subject: from.ID,
		Values:        map[string]any{"start": fs.Start.Add(shift).Format(time.DateOnly), "end": fs.End.Add(shift).Format(time.DateOnly)},
		Preconditions: r.Preconditions(&halyard.Action{Touches: []string{"start", "end"}}, from.ID)})
	if err != nil || out.Outcome != halyard.Stored || len(out.Warnings) == 0 || out.Warnings[0].Code != "cascade" {
		t.Fatalf("reschedule %v %+v", err, out)
	}
	np, _ := frame.ApplyFrame(p, out.Frame)
	nr, _ := action.NewResolver(np)
	nf, _ := nr.Root().Find(from.ID)
	nt, _ := nr.Root().Find(to.ID)
	a, _ := vocab.BlockPeriod(nf.Block)
	b, _ := vocab.BlockPeriod(nt.Block)
	if !b.Start.After(a.End) {
		t.Errorf("dependant %s starts %s, before %s ends %s", to.ID, b.Start, from.ID, a.End)
	}
	out, _ = c.Submit(cx, &halyard.Submit{Path: p.Path, Action: "reschedule", Subject: to.ID,
		Values: map[string]any{"start": a.End.Format(time.DateOnly), "end": a.End.AddDate(0, 0, 3).Format(time.DateOnly)}})
	if out.Outcome != halyard.Refused || out.Refused[0].Code != halyard.CodeConflict {
		t.Errorf("start before dependency ends: %+v", out)
	}
}

func TestChaosWakesStreams(t *testing.T) {
	c, _, base := start(t)
	cx := ctx(t)
	p, _ := c.Page(cx, "/table")
	frames := make(chan *halyard.Frame, 4)
	sctx, stop := context.WithCancel(cx)
	defer stop()
	go func() {
		_ = c.Stream(sctx, "/table", p.Position, func(f *halyard.Frame) error { frames <- f; return nil })
	}()
	time.Sleep(100 * time.Millisecond)
	res, err := http.Post(base+"/chaos", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	select {
	case f := <-frames:
		if _, err := frame.ApplyFrame(p, f); err != nil && err != frame.ErrReload {
			t.Fatal(err)
		}
	case <-cx.Done():
		t.Fatal("no frame after chaos")
	}
}

func TestAddDependantOpensNewItem(t *testing.T) {
	c, _, _ := start(t)
	cx := ctx(t)
	p, _ := c.Page(cx, "/item/TKT-0K5YH")
	r, _ := action.NewResolver(p)
	i := slices.IndexFunc(r.MarkupActions("part:blocks"), func(a *halyard.Action) bool { return a.ID == "adddep" })
	if i < 0 {
		t.Fatal("no adddep")
	}
	to, _ := r.Fill(r.MarkupActions("part:blocks")[i], "part:blocks", "")
	fp, err := c.Page(cx, to)
	if err != nil {
		t.Fatal(err)
	}
	if out := submitForm(t, c, fp, map[string]any{"title": ""}); out.Outcome != halyard.Refused || out.Refused[0].Path != "/values/title" {
		t.Fatalf("empty title: %+v", out)
	}
	out := submitForm(t, c, fp, map[string]any{"title": "Follow-up"})
	if out.Outcome != halyard.Stored || !strings.HasPrefix(out.To, "/item/NEW-") {
		t.Fatalf("%+v", out)
	}
	np, err := c.Page(cx, out.To)
	if err != nil || np.Blocks[0].Label != "Follow-up" {
		t.Fatalf("%v %+v", err, np)
	}
}

func TestCreateFocusesNewCard(t *testing.T) {
	c, _, _ := start(t)
	cx := ctx(t)
	p, _ := c.Page(cx, "/board")
	r, _ := action.NewResolver(p)
	i := slices.IndexFunc(r.MarkupActions("lane:ready"), func(a *halyard.Action) bool { return a.ID == "add" })
	if i < 0 {
		t.Fatal("no add on the lane")
	}
	to, _ := r.Fill(r.MarkupActions("lane:ready")[i], "lane:ready", "")
	fp, err := c.Page(cx, to)
	if err != nil {
		t.Fatal(err)
	}
	out := submitForm(t, c, fp, map[string]any{"title": "Fresh"})
	if out.Outcome != halyard.Stored || !out.Dismiss || !strings.HasPrefix(out.Focus, "NEW-") {
		t.Fatalf("%+v", out)
	}
	np, _ := c.Page(cx, "/board")
	nr, _ := action.NewResolver(np)
	if _, parent := nr.Root().Find(out.Focus); parent == nil || parent.Markup == nil || parent.Markup.ID != "lane:ready" {
		t.Errorf("focus %s not in the ready lane", out.Focus)
	}
}

func TestTimelineDragIsOptimisticSpan(t *testing.T) {
	c, _, _ := start(t)
	p, err := c.Page(ctx(t), "/timeline")
	if err != nil {
		t.Fatal(err)
	}
	var bar string
	for _, b := range p.Blocks {
		if slices.Contains(p.Classes[b.Class].Actions, "reschedule") {
			bar = b.ID
			break
		}
	}
	for _, a := range p.Actions {
		if a.Scope.Gesture != halyard.GestureDrag {
			continue
		}
		if a.Optimistic != vocab.OptimisticSpan {
			t.Errorf("%s optimistic %q", a.ID, a.Optimistic)
		}
		out, ok := vocab.Optimistic(p, &halyard.Submit{Action: a.ID, Subject: bar,
			Values: map[string]any{"start": "2027-01-04", "end": "2027-01-08"}})
		if !ok {
			t.Fatalf("%s not applied to %s", a.ID, bar)
		}
		i := slices.IndexFunc(out.Blocks, func(b halyard.Block) bool { return b.ID == bar })
		if sp, _ := vocab.BlockPeriod(&out.Blocks[i]); sp.End.Format(time.DateOnly) != "2027-01-08" {
			t.Errorf("%s span %+v", a.ID, sp)
		}
	}
}

func blockIDs(p *halyard.Page) []string {
	ids := make([]string, len(p.Blocks))
	for i, b := range p.Blocks {
		ids[i] = b.ID
	}
	slices.Sort(ids)
	return ids
}

// TestBaselineCapsKeepBlockIDs maps each page for a client that renders
// only the baseline and for one that renders the whole vocabulary. The
// block ids must match, so a submit means the same under either.
func TestBaselineCapsKeepBlockIDs(t *testing.T) {
	full, _, base := start(t)
	plain, err := client.New(base, http.DefaultClient, "")
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/board", "/board?swim=priority", "/timeline", "/table", "/item/TKT-0K5YH", "/item/TKT-0IGI4V"} {
		t.Run(path, func(t *testing.T) {
			fp, err := full.Page(ctx(t), path)
			if err != nil {
				t.Fatal(err)
			}
			bp, err := plain.Page(ctx(t), path)
			if err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(blockIDs(fp), blockIDs(bp)) {
				t.Errorf("block ids differ\nfull: %v\nbaseline: %v", blockIDs(fp), blockIDs(bp))
			}
			if bp.Lens != "" || bp.Props != nil {
				t.Errorf("baseline page has lens %q", bp.Lens)
			}
			for _, b := range bp.Blocks {
				if b.Type != vocab.TypeEntry {
					t.Errorf("block %s is %s", b.ID, b.Type)
				}
			}
			for _, m := range bp.Markup {
				if m.Kind != vocab.TypeSection {
					t.Errorf("markup %s is %s", m.ID, m.Kind)
				}
			}
			out, err := outline.Outline(bp)
			if err != nil || strings.Contains(out, "!") {
				t.Errorf("outline has unsupported types or failed: %v\n%s", err, out)
			}
		})
	}
}

func TestBaselineSubmitStillApplies(t *testing.T) {
	_, _, base := start(t)
	c, err := client.New(base, http.DefaultClient, "")
	if err != nil {
		t.Fatal(err)
	}
	cx := ctx(t)
	p, err := c.Page(cx, "/item/TKT-0IGI4V")
	if err != nil {
		t.Fatal(err)
	}
	r, _ := action.NewResolver(p)
	acts := r.FieldActions(p.Subject, "priority")
	if len(acts) != 1 {
		t.Fatalf("field actions %v", acts)
	}
	to, _ := r.Fill(acts[0], p.Subject, "")
	fp, err := c.Page(cx, to)
	if err != nil {
		t.Fatal(err)
	}
	if out := submitForm(t, c, fp, map[string]any{"value": "low"}); out.Outcome != halyard.Stored {
		t.Fatalf("%+v", out)
	}
	rel := slices.IndexFunc(p.Blocks, func(b halyard.Block) bool { return b.Class == "related" })
	if rel < 0 {
		t.Fatal("no related entry")
	}
	open := slices.IndexFunc(r.BlockActions(p.Blocks[rel].ID), func(a *halyard.Action) bool { return a.ID == "open" })
	if open < 0 {
		t.Fatal("related entry has no open action")
	}
	if to, ok := r.Fill(r.BlockActions(p.Blocks[rel].ID)[open], p.Blocks[rel].ID, ""); !ok || to != "/item/"+p.Blocks[rel].ID {
		t.Errorf("open goes to %q", to)
	}
}

func TestDecorationsFollowCaps(t *testing.T) {
	full, _, base := start(t)
	noSurface, err := manifest.NewCaps(slices.DeleteFunc(slices.Clone(vocab.Names),
		func(n string) bool { return n == vocab.TypeSurfaceV1 })...)
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		path, id string
		markup   bool
	}{{"/board", "lane:blocked", true}}
	for _, tc := range cases {
		t.Run(tc.path, func(t *testing.T) {
			if d := decorOf(t, full, tc.path, tc.id, tc.markup); len(d) == 0 || d[0].Name != vocab.TypeSurfaceV1 {
				t.Errorf("full caps: decor %v", d)
			}
			plain, err := client.New(base, http.DefaultClient, "")
			if err != nil {
				t.Fatal(err)
			}
			if d := decorOf(t, plain, tc.path, tc.id, tc.markup); d != nil {
				t.Errorf("baseline caps: decor %v", d)
			}
			plain.SetCaps(noSurface)
			if d := decorOf(t, plain, tc.path, tc.id, tc.markup); slices.ContainsFunc(d, func(x halyard.Decoration) bool { return x.Name == vocab.TypeSurfaceV1 }) {
				t.Errorf("caps without surface@1: decor %v", d)
			}
		})
	}
}

func decorOf(t *testing.T, c *client.Client, path, id string, markup bool) []halyard.Decoration {
	t.Helper()
	p, err := c.Page(ctx(t), path)
	if err != nil {
		t.Fatal(err)
	}
	if markup {
		for _, m := range p.Markup {
			if m.ID == id {
				return m.Decor
			}
		}
	} else {
		for _, b := range p.Blocks {
			if b.ID == id {
				return b.Decor
			}
		}
	}
	t.Fatalf("%s: no %s", path, id)
	return nil
}

// submitForm sends the submit form action of the task page fp with
// values (core 6.5): the subject is the form, with its tokens.
func submitForm(t *testing.T, c *client.Client, fp *halyard.Page, values map[string]any) *halyard.Outcome {
	t.Helper()
	r, err := action.NewResolver(fp)
	if err != nil {
		t.Fatal(err)
	}
	for i := range fp.Markup {
		form := fp.Markup[i].ID
		for _, a := range r.MarkupActions(form) {
			if action.FormOf(a) != form || a.Kind != halyard.KindSubmit {
				continue
			}
			vals, err := r.FormValues(form, values)
			if err != nil && err != action.ErrRequired {
				t.Fatal(err)
			}
			if vals == nil {
				vals = values
			}
			out, err := c.Submit(context.Background(), &halyard.Submit{Path: fp.Path, Position: fp.Position, Action: a.ID,
				Subject: form, Values: vals, Preconditions: r.Preconditions(a, form)})
			if err != nil {
				t.Fatal(err)
			}
			return out
		}
	}
	t.Fatalf("no submit form on %s", fp.Path)
	return nil
}

func TestWontDoAsksForAReason(t *testing.T) {
	c, _, _ := start(t)
	cx := ctx(t)
	p, _ := c.Page(cx, "/board")
	r, _ := action.NewResolver(p)
	var card string
	for _, b := range p.Blocks {
		if slices.ContainsFunc(r.BlockActions(b.ID), func(a *halyard.Action) bool { return a.ID == "wontdo" }) {
			card = b.ID
			break
		}
	}
	if card == "" {
		t.Fatal("no card with wontdo")
	}
	out, err := c.Submit(cx, &halyard.Submit{Path: p.Path, Position: p.Position, Action: "wontdo", Subject: card})
	if err != nil {
		t.Fatal(err)
	}
	to, ok := action.NeedsInput(out)
	if !ok || to != "/item/"+card+"/wontdo" {
		t.Fatalf("want needs_input, got %+v", out)
	}
	fp, err := c.Page(cx, to)
	if err != nil {
		t.Fatal(err)
	}
	if out := submitForm(t, c, fp, map[string]any{"note": "Duplicate"}); out.Outcome != halyard.Stored || !out.Dismiss {
		t.Fatalf("%+v", out)
	}
	ip, _ := c.Page(cx, "/item/"+card)
	if !strings.Contains(ip.Blocks[0].Props["fields"].([]any)[0].(map[string]any)["value"].(string), "Done") {
		t.Errorf("not done: %+v", ip.Blocks[0].Props)
	}
}

func TestDragTwinAsksForDates(t *testing.T) {
	c, _, _ := start(t)
	cx := ctx(t)
	p, _ := c.Page(cx, "/timeline")
	r, _ := action.NewResolver(p)
	for _, b := range p.Blocks {
		if !slices.ContainsFunc(r.BlockActions(b.ID), func(a *halyard.Action) bool { return a.ID == "reschedule" }) {
			continue
		}
		out, err := c.Submit(cx, &halyard.Submit{Path: p.Path, Position: p.Position, Action: "reschedule", Subject: b.ID})
		if err != nil {
			t.Fatal(err)
		}
		if to, ok := action.NeedsInput(out); !ok || to != "/item/"+b.ID+"/reschedule" {
			t.Fatalf("want needs_input, got %+v", out)
		}
		return
	}
	t.Fatal("no bar to reschedule")
}

// An item page has no header: the ticket's fields are a record whose id is
// the page's subject, its moves are page actions, and its status is a page
// fact. A move sent with an old status token is refused.
func TestItemPageMovesAreGuarded(t *testing.T) {
	c, _, _ := start(t)
	cx := ctx(t)
	p, err := c.Page(cx, "/item/TKT-0K5YH")
	if err != nil {
		t.Fatal(err)
	}
	if ok, code := vocab.CheckLens(p); !ok {
		t.Fatalf("item page: %s", code)
	}
	if err := halyard.CheckFactsBudget(p.Facts); err != nil || len(p.Facts) == 0 || p.Facts[0].Label != "Status" {
		t.Fatalf("facts %+v: %v", p.Facts, err)
	}
	r, _ := action.NewResolver(p)
	var move *halyard.Action
	for _, a := range r.PageActions() {
		if strings.HasPrefix(a.ID, "to:") {
			move = a
			break
		}
	}
	if move == nil {
		t.Fatal("no move among the page actions")
	}
	for _, b := range p.Blocks {
		if slices.ContainsFunc(r.BlockActions(b.ID), func(a *halyard.Action) bool { return a.ID == move.ID }) {
			t.Errorf("move %s is offered on block %s", move.ID, b.ID)
		}
	}
	pre := r.Preconditions(move, p.Subject)
	if pre["status"] == "" {
		t.Fatalf("no status precondition: %v", pre)
	}
	out, _ := c.Submit(cx, &halyard.Submit{Path: p.Path, Action: move.ID, Subject: p.Subject,
		Preconditions: map[string]string{"status": pre["status"] + "x"}})
	if out == nil || out.Outcome != halyard.Refused || out.Refused[0].Code != halyard.CodeStale {
		t.Fatalf("want stale, got %+v", out)
	}
}

func TestNewTicketTitleHasKeys(t *testing.T) {
	c, _, _ := start(t)
	p, err := c.Page(ctx(t), "/new")
	if err != nil {
		t.Fatal(err)
	}
	in, _, ok := baseline.DecodeInputV1(p.Blocks[0].Props)
	if !ok || in.Input != vocab.InputKeys || len(in.Choices) == 0 {
		t.Fatalf("title input: %+v", in)
	}
	var keys []string
	for _, c := range in.Choices {
		keys = append(keys, c.Value)
	}
	if err := vocab.CheckKeys(keys); err != nil {
		t.Errorf("%q: %v", keys, err)
	}
	if out := submitForm(t, c, p, map[string]any{"title": "Café → terras"}); out.Outcome != halyard.Stored {
		t.Errorf("%+v", out)
	}
}
