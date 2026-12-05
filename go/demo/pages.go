package demo

import (
	"encoding/json"
	"fmt"
	"hash/fnv"
	"net/url"
	"slices"
	"sort"
	"strconv"
	"strings"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// page builds the page at path for a client that renders caps. Types
// outside caps are sent as their fallback (see degrade).
func (s *store) page(path string, caps manifest.Caps) (*halyard.Page, error) {
	u, err := url.Parse(path)
	if err != nil {
		return nil, server.ErrNotFound
	}
	var p *halyard.Page
	switch {
	case u.Path == "/board":
		limit, _ := strconv.Atoi(u.Query().Get("limit"))
		p = s.board(path, u.Query().Get("swim") == "priority", limit)
	case u.Path == "/timeline":
		p = s.timeline(path)
	case u.Path == "/table":
		p = s.table(path)
	case strings.HasPrefix(u.Path, "/item/"):
		t := s.byID[strings.TrimPrefix(u.Path, "/item/")]
		if t == nil {
			return nil, server.ErrNotFound
		}
		p = s.item(path, t)
	default:
		return nil, server.ErrNotFound
	}
	degrade(p, caps)
	if err := halyard.Validate(p); err != nil {
		return nil, fmt.Errorf("demo: built an invalid page %s: %w", path, err)
	}
	p.Position = position(p)
	return p, nil
}

func newPage(path, title, lens string) *halyard.Page {
	return &halyard.Page{Halyard: halyard.Version, Path: path, Title: title, Lens: lens, Classes: map[string]halyard.Class{}}
}

func position(p *halyard.Page) string {
	b, _ := json.Marshal(p)
	h := fnv.New64a()
	_, _ = h.Write(b)
	return fmt.Sprintf("p%012x", h.Sum64()&0xffffffffffff)
}

func finish(p *halyard.Page, root *halyard.Node) {
	p.Blocks, p.Markup = halyard.Flatten(root)
	if p.Blocks == nil {
		p.Blocks = []halyard.Block{}
	}
}

func markupNode(m halyard.Markup) *halyard.Node { return &halyard.Node{Markup: &m} }

func blockNode(b halyard.Block) *halyard.Node { return &halyard.Node{Block: &b} }

type classes map[string]halyard.Class

func (c classes) id(cl halyard.Class) string {
	b, _ := json.Marshal(cl)
	for k, v := range c {
		if vb, _ := json.Marshal(v); string(vb) == string(b) {
			return k
		}
	}
	id := fmt.Sprintf("c%d", len(c)+1)
	c[id] = cl
	return id
}

func field(key, label, value string) baseline.Field {
	return baseline.Field{Field: key, Label: label, Value: value}
}

func choices(values []string) []halyard.Choice {
	out := make([]halyard.Choice, len(values))
	for i, v := range values {
		out[i] = halyard.Choice{Value: v, Label: v}
	}
	return out
}

func fieldAction(id, label, key, fld string, target *halyard.Target, values []string) halyard.Action {
	return halyard.Action{ID: id, Label: label, Key: key, Kind: halyard.KindSubmit, Optimistic: "set", Touches: []string{fld},
		Scope: halyard.Scope{Level: halyard.LevelField, Field: fld, Target: target},
		Form:  []halyard.Input{{Name: "value", Label: label, Type: "choice", Required: true, Choices: choices(values)}}}
}

func sel(k, v string) *halyard.Target { return &halyard.Target{Selector: map[string]string{k: v}} }

func createForm() []halyard.Input {
	return []halyard.Input{
		{Name: "title", Label: "Title", Type: "text", Required: true},
		{Name: "priority", Label: "Priority", Type: "choice", Value: "medium", Choices: choices(priorities)},
	}
}

func laneID(group, status string) string {
	if group == "" {
		return "lane:" + status
	}
	return "lane:" + group + ":" + status
}

func laneParts(id string) (group, status string, ok bool) {
	rest, ok := strings.CutPrefix(id, "lane:")
	if !ok {
		return "", "", false
	}
	if g, st, found := strings.Cut(rest, ":"); found {
		return g, st, slices.Contains(statuses, st)
	}
	return "", rest, slices.Contains(statuses, rest)
}

func (s *store) board(path string, swim bool, limit int) *halyard.Page {
	p := newPage(path, "Board", vocab.TypeBoardV1)
	cl := classes{}
	root := &halyard.Node{}
	groups := []string{""}
	if swim {
		p.Title = "Board by priority"
		groups = priorities
	}
	truncated := false
	for _, g := range groups {
		parent := root
		if g != "" {
			parent = markupNode(halyard.Markup{ID: "group:" + g, Kind: vocab.TypeGroupV1, Label: g, Axis: vocab.AxisRow})
			root.Children = append(root.Children, parent)
		}
		total := 0
		for _, st := range statuses {
			var ts []*Ticket
			for _, t := range s.inStatus(st) {
				if g == "" || t.Priority == g {
					ts = append(ts, t)
				}
			}
			total += len(ts)
			lp := vocab.LaneV1{Count: int64(len(ts)), Tone: vocab.ToneNeutral}
			if st == "blocked" {
				lp.Tone = vocab.ToneAttention
			}
			lm := halyard.Markup{ID: laneID(g, st), Kind: vocab.TypeLaneV1, Label: statusName[st],
				Axis: vocab.AxisColumn, Props: lp.Encode()}
			if st == "blocked" {
				lm.Decor = surface(vocab.SurfaceV1VariantWell, vocab.SurfaceV1ToneDanger)
			}
			lane := markupNode(lm)
			for i, t := range ts {
				if limit > 0 && i >= limit {
					truncated = true
					break
				}
				lane.Children = append(lane.Children, blockNode(s.card(t, g, cl)))
			}
			parent.Children = append(parent.Children, lane)
		}
		if parent.Markup != nil {
			parent.Markup.Props = vocab.GroupV1{Count: int64(total), Tone: vocab.ToneNeutral}.Encode()
		}
	}
	finish(p, root)
	p.Classes = cl
	swimTo, swimLabel := "/board?swim=priority", "Swimlanes by priority"
	if swim {
		swimTo, swimLabel = "/board", "No swimlanes"
	}
	p.Actions = []halyard.Action{
		{ID: "create", Label: "Create ticket", Weight: "main", Key: "n", Kind: halyard.KindSubmit,
			Scope: halyard.Scope{Level: halyard.LevelPage}, Form: createForm()},
		{ID: "swim", Kind: halyard.KindOpen, Label: swimLabel, Key: "w", To: swimTo, Scope: halyard.Scope{Level: halyard.LevelPage}},
		{ID: "add", Label: "Add card", Help: "Create a ticket in this lane", Key: "a", Kind: halyard.KindSubmit,
			Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: sel("kind", vocab.TypeLaneV1)}, Form: createForm()[:1]},
		{ID: "open", Kind: halyard.KindOpen, Label: "Open", Key: "o", To: "/item/{id}",
			Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeCardV1)}},
		{ID: "move", Label: "Move", Help: "Move to another lane", Weight: "main", Key: "m", Kind: halyard.KindSubmit,
			Optimistic: "move", Touches: []string{"status"},
			Scope: halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrop, Target: sel("kind", vocab.TypeLaneV1)}},
		fieldAction("priority", "Change priority", "p", "priority", sel("type", vocab.TypeCardV1), priorities),
		{ID: "wontdo", Label: "Won't do", Help: "Close without doing it", Weight: "decline", Key: "x", Kind: halyard.KindSubmit,
			Touches: []string{"status"}, Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeCardV1)},
			Form: []halyard.Input{{Name: "note", Label: "Why not?", Type: "longtext", Required: true}}},
	}
	if truncated {
		more := "/board?limit=0"
		if swim {
			more = "/board?swim=priority"
		}
		p.Actions = append(p.Actions, halyard.Action{ID: "more", Kind: halyard.KindOpen, Label: "Show all", Key: "+", To: more,
			Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: sel("kind", vocab.TypeLaneV1)}})
	}
	return p
}

func (s *store) card(t *Ticket, group string, cl classes) halyard.Block {
	c := halyard.Class{}
	for _, mv := range allowedMoves(t) {
		c.Drop = append(c.Drop, laneID(group, mv))
	}
	if t.Status != "done" {
		c.Actions = []string{"wontdo"}
		c.Edit = []string{"priority"}
	}
	return halyard.Block{ID: t.ID, Type: vocab.TypeCardV1, Label: t.Title, Class: cl.id(c), V: t.versions(),
		Props: vocab.CardV1{Key: t.ID, Tone: tone(t), Badges: []string{t.Kind, t.Effort},
			Fields:   []baseline.Field{field("priority", "Priority", t.Priority), field("", "Effort", t.Effort)},
			Category: &vocab.Category{Axis: "status", Value: t.Status}}.Encode()}
}

func (s *store) timeline(path string) *halyard.Page {
	p := newPage(path, "Timeline", vocab.TypeTimelineV1)
	cl := classes{}
	plan := cl.id(halyard.Class{Actions: []string{"reschedule", "resize"}})
	locked := cl.id(halyard.Class{})
	byKind := map[string][]*Ticket{}
	for _, t := range s.tickets {
		byKind[t.Kind] = append(byKind[t.Kind], t)
	}
	order := make([]string, 0, len(byKind))
	for k := range byKind {
		order = append(order, k)
	}
	sort.Strings(order)
	root := &halyard.Node{}
	for _, k := range order {
		ts := byKind[k]
		sort.SliceStable(ts, func(i, j int) bool { return ts[i].Start.Before(ts[j].Start) })
		g := markupNode(halyard.Markup{ID: "group:" + k, Kind: vocab.TypeGroupV1, Label: k})
		sum := vocab.Period{Start: ts[0].Start, End: ts[0].End, DateOnly: true, HasProgress: true}
		var done, total float64
		for _, t := range ts {
			if t.Start.Before(sum.Start) {
				sum.Start = t.Start
			}
			if t.End.After(sum.End) {
				sum.End = t.End
			}
			d := t.End.Sub(t.Start).Hours() + 24
			total += d
			done += d * progress(t)
			c := plan
			if t.Status == "done" {
				c = locked
			}
			span := vocab.Period{Start: t.Start, End: t.End, Progress: progress(t), HasProgress: true, DateOnly: true}.Span()
			g.Children = append(g.Children, blockNode(halyard.Block{ID: t.ID, Type: vocab.TypeBarV1, Label: t.Title,
				Class: c, V: t.versions(),
				Props: vocab.BarV1{Key: t.ID, Tone: tone(t), Span: span,
					Fields: []baseline.Field{field("", "Dates", dates(t)), field("", "Status", t.Status)}}.Encode()}))
			for _, d := range t.Deps {
				p.Links = append(p.Links, halyard.Link{ID: d + ">" + t.ID, Kind: vocab.TypeDependsV1, From: d, To: t.ID})
			}
		}
		sum.Progress = done / total
		gs := sum.Span()
		g.Markup.Props = vocab.GroupV1{Count: int64(len(ts)), Tone: vocab.ToneNeutral, Span: &gs}.Encode()
		root.Children = append(root.Children, g)
	}
	finish(p, root)
	p.Classes = cl
	dateForm := []halyard.Input{
		{Name: "start", Label: "Start", Type: "date", Required: true},
		{Name: "end", Label: "End", Type: "date", Required: true},
	}
	p.Actions = []halyard.Action{
		{ID: "reschedule", Label: "Reschedule", Help: "Move the bar; dependants move with it", Weight: "main", Kind: halyard.KindSubmit,
			Optimistic: vocab.OptimisticSpan, Touches: []string{"start", "end"}, Form: dateForm,
			Props: halyard.Props{"drag": vocab.Drag{Axis: "time", Mode: vocab.DragModeMove}.Encode()},
			Scope: halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrag, Target: sel("type", vocab.TypeBarV1)}},
		{ID: "resize", Label: "Change end", Kind: halyard.KindSubmit, Optimistic: vocab.OptimisticSpan,
			Touches: []string{"start", "end"}, Form: dateForm,
			Props: halyard.Props{"drag": vocab.Drag{Axis: "time", Mode: vocab.DragModeEnd}.Encode()},
			Scope: halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrag, Target: sel("type", vocab.TypeBarV1)}},
		{ID: "open", Kind: halyard.KindOpen, Label: "Open", Key: "o", To: "/item/{id}", Scope: halyard.Scope{Level: halyard.LevelBlock}},
	}
	return p
}

func (s *store) table(path string) *halyard.Page {
	p := newPage(path, "All tickets", vocab.TypeTableV1)
	start := vocab.ColumnAlignStart
	p.Props = vocab.TableV1{Columns: []vocab.Column{
		{Field: "status", Label: "Status", Align: start}, {Field: "priority", Label: "Priority", Align: start},
		{Field: "effort", Label: "Effort", Align: vocab.ColumnAlignEnd}, {Field: "kind", Label: "Kind", Align: start},
	}}.Encode()
	cl := classes{}
	root := &halyard.Node{}
	for _, st := range statuses {
		ts := s.inStatus(st)
		if len(ts) == 0 {
			continue
		}
		g := markupNode(halyard.Markup{ID: "group:" + st, Kind: vocab.TypeGroupV1, Label: statusName[st],
			Props: vocab.GroupV1{Count: int64(len(ts)), Tone: vocab.ToneNeutral}.Encode()})
		for _, t := range ts {
			c := halyard.Class{}
			if t.Status != "done" {
				c.Edit = []string{"priority", "effort"}
			}
			g.Children = append(g.Children, blockNode(halyard.Block{ID: t.ID, Type: vocab.TypeRowV1, Label: t.Title,
				Class: cl.id(c), V: t.versions(),
				Props: vocab.RowV1{Key: t.ID, Tone: tone(t), Badges: []string{}, Fields: []baseline.Field{
					field("status", "Status", t.Status), field("priority", "Priority", t.Priority),
					field("effort", "Effort", t.Effort), field("kind", "Kind", t.Kind)}}.Encode()}))
		}
		root.Children = append(root.Children, g)
	}
	finish(p, root)
	p.Classes = cl
	p.Actions = []halyard.Action{
		{ID: "open", Kind: halyard.KindOpen, Label: "Open", Key: "o", To: "/item/{id}", Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeRowV1)}},
		fieldAction("priority", "Change priority", "p", "priority", nil, priorities),
		fieldAction("effort", "Change effort", "e", "effort", nil, efforts),
	}
	return p
}

func (s *store) item(path string, t *Ticket) *halyard.Page {
	p := newPage(path, t.ID+" "+t.Title, vocab.TypeItemV1)
	p.Subject = t.ID
	hc := halyard.Class{}
	if t.Status != "done" {
		hc.Edit = []string{"priority", "effort", "kind"}
	}
	for _, mv := range allowedMoves(t) {
		hc.Actions = append(hc.Actions, "to:"+mv)
	}
	p.Classes["header"] = hc
	p.Classes["related"] = halyard.Class{}
	root := &halyard.Node{}
	root.Children = append(root.Children, blockNode(halyard.Block{ID: "header", Type: vocab.TypeHeaderV1, Label: t.Title,
		Class: "header", V: t.versions(), Decor: surface(vocab.SurfaceV1VariantCard, vocab.SurfaceV1ToneNeutral),
		Props: vocab.HeaderV1{Key: t.ID, Tone: tone(t), Badges: []string{t.Kind},
			Fields: []baseline.Field{field("status", "Status", statusName[t.Status]), field("priority", "Priority", t.Priority),
				field("effort", "Effort", t.Effort), field("kind", "Kind", t.Kind), field("", "Planned", dates(t))}}.Encode()}))
	about := markupNode(halyard.Markup{ID: "sec:about", Kind: vocab.TypeSection, Label: "About"})
	text := fmt.Sprintf("%s work of effort %s, planned %s.", t.Kind, t.Effort, dates(t))
	about.Children = append(about.Children, blockNode(halyard.Block{ID: "desc", Type: vocab.TypeTextV1, Label: "Description",
		Props: vocab.TextV1{Text: text, Markdown: "*" + t.Kind + "* work of effort **" + t.Effort + "**."}.Encode()}))
	related := markupNode(halyard.Markup{ID: "sec:related", Kind: vocab.TypeSection, Label: "Related"})
	deps := markupNode(halyard.Markup{ID: "part:deps", Kind: vocab.TypePartV1, Label: "Depends on"})
	for _, d := range t.Deps {
		if o := s.byID[d]; o != nil {
			deps.Children = append(deps.Children, blockNode(relatedRow(o)))
		}
	}
	blocks := markupNode(halyard.Markup{ID: "part:blocks", Kind: vocab.TypePartV1, Label: "Blocks"})
	for _, o := range s.dependants(t.ID) {
		blocks.Children = append(blocks.Children, blockNode(relatedRow(o)))
	}
	related.Children = append(related.Children, deps, blocks)
	root.Children = append(root.Children, about, related)
	finish(p, root)
	p.Actions = []halyard.Action{
		{ID: "board", Kind: halyard.KindOpen, Label: "Board", Key: "b", To: "/board", Scope: halyard.Scope{Level: halyard.LevelPage}},
		{ID: "wontdo", Label: "Won't do", Help: "Close without doing it", Weight: "decline", Key: "x", Kind: halyard.KindSubmit,
			Scope: halyard.Scope{Level: halyard.LevelPage},
			Form:  []halyard.Input{{Name: "note", Label: "Why not?", Type: "longtext", Required: true}}},
	}
	main := forward(t)
	for i, st := range statuses {
		w := "other"
		if st == main {
			w = "main"
		}
		p.Actions = append(p.Actions, halyard.Action{ID: "to:" + st, Label: transitionName[st], Weight: w,
			Key: strconv.Itoa(i + 1), Kind: halyard.KindSubmit, Touches: []string{"status"},
			Scope: halyard.Scope{Level: halyard.LevelBlock, Target: &halyard.Target{ID: "header"}}})
	}
	header := &halyard.Target{ID: "header"}
	p.Actions = append(p.Actions,
		fieldAction("priority", "Change priority", "p", "priority", header, priorities),
		fieldAction("effort", "Change effort", "e", "effort", header, efforts),
		fieldAction("kind", "Change kind", "k", "kind", header, kinds),
		halyard.Action{ID: "adddep", Label: "Add dependant", Help: "Create a ticket that waits for this one", Key: "a",
			Kind: halyard.KindSubmit, Form: createForm(),
			Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: "part:blocks"}}},
		halyard.Action{ID: "open", Kind: halyard.KindOpen, Label: "Open", Key: "o", To: "/item/{id}",
			Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("class", "related")}},
	)
	return p
}

func forward(t *Ticket) string {
	cur := slices.Index(statuses, t.Status)
	for _, mv := range allowedMoves(t) {
		if mv != "blocked" && slices.Index(statuses, mv) > cur {
			return mv
		}
	}
	return ""
}

// relatedRow is a row for a ticket related to the item. Its id is the
// ticket id: a ticket is never both a dependency and a dependant.
func relatedRow(o *Ticket) halyard.Block {
	return halyard.Block{ID: o.ID, Type: vocab.TypeRowV1, Label: o.Title, Class: "related",
		Props: vocab.RowV1{Key: o.ID, Tone: tone(o), Badges: []string{},
			Fields: []baseline.Field{field("", "Status", statusName[o.Status]), field("", "Planned", dates(o))}}.Encode()}
}

// surface returns a surface@1 decoration with the default inset.
func surface(variant, tone string) []halyard.Decoration {
	p := vocab.SurfaceV1{Variant: variant, Inset: vocab.SurfaceV1InsetMd, Tone: tone}
	return []halyard.Decoration{{Name: vocab.TypeSurfaceV1, Props: p.Encode()}}
}
