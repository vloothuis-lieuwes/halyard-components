package tuilens

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	hfit "github.com/vloothuis-lieuwes/halyard/go/server/fit"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// harness runs a lens the way the app does, without a terminal.
type harness struct {
	t         testing.TB
	r         *tui.Renderers
	v         tui.LensView
	opened    []string
	saved     []string
	resets    []string
	urls      []string
	choices   []tui.Choice
	performed []string
	// submitted holds each LensEnv.Submit as "action subject values",
	// with its then in thens.
	submitted []string
	thens     []func(*halyard.Outcome) tea.Cmd
	prompts   []string
	prompt    func(string) tea.Cmd
	forms     []string
}

func newHarness(t testing.TB, p *halyard.Page) *harness {
	t.Helper()
	h := &harness{t: t, r: tui.NewRenderers()}
	Register(h.r, WithDisplay(testDisplay))
	open, ok := lenses[p.Lens]
	if !ok {
		t.Fatalf("no lens %q", p.Lens)
	}
	env := tui.LensEnv{
		Renderers: h.r,
		Open:      func(path string) tea.Cmd { h.opened = append(h.opened, path); return nil },
		Reset:     func(path string) tea.Cmd { h.resets = append(h.resets, path); return nil },
		Save:      func(path, name string) tea.Cmd { h.saved = append(h.saved, path+" "+name); return nil },
		OpenURL:   func(u string) tea.Cmd { h.urls = append(h.urls, u); return nil },
		Choose: func(title string, cs []tui.Choice) tea.Cmd {
			h.choices = cs
			return nil
		},
		Perform: func(a *halyard.Action, subject string) tea.Cmd {
			h.performed = append(h.performed, a.ID+" "+subject)
			return nil
		},
		Submit: func(a *halyard.Action, subject string, values map[string]any, then func(*halyard.Outcome) tea.Cmd) tea.Cmd {
			b, _ := json.Marshal(values)
			h.submitted = append(h.submitted, a.ID+" "+subject+" "+string(b))
			h.thens = append(h.thens, then)
			return nil
		},
		Prompt: func(label, value string, then func(string) tea.Cmd) tea.Cmd {
			h.prompts = append(h.prompts, label+": "+value)
			h.prompt = then
			return nil
		},
		EditForm: func(form string) tea.Cmd {
			h.forms = append(h.forms, form)
			return nil
		},
	}
	h.v = open(env)
	h.set(p)
	return h
}

func (h *harness) set(p *halyard.Page) {
	h.t.Helper()
	clean := tui.CleanPage(p)
	res, err := action.NewResolver(clean)
	if err != nil {
		h.t.Fatal(err)
	}
	h.v.SetPage(&tui.LensPage{Page: clean, Res: res, Raw: p, Problems: map[string]bool{}})
}

func (h *harness) view(w, ht int) string {
	return h.v.View(w, ht, tui.LensState{Focused: true, Marked: map[string]bool{}, Current: "/x"})
}

type fixture struct {
	Name  string       `json:"name"`
	Check string       `json:"check"`
	Page  halyard.Page `json:"page"`
}

func fixtures(t *testing.T) []fixture {
	files, _ := filepath.Glob("../../fixtures/*.json")
	widgets, _ := filepath.Glob("../../fixtures/widgets/*.json")
	files = append(files, widgets...)
	if len(files) == 0 {
		t.Fatal("no fixtures")
	}
	var out []fixture
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		var fx fixture
		if err := json.Unmarshal(b, &fx); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		fx.Name = strings.TrimPrefix(f, "../../fixtures/")
		out = append(out, fx)
	}
	return out
}

// TestFixtures draws every fixture whose page fits its lens, moves
// through it, and checks the frame fits and holds every block label it
// shows.
func TestFixtures(t *testing.T) {
	for _, fx := range fixtures(t) {
		t.Run(fx.Name, func(t *testing.T) {
			p := fx.Page
			if p.Lens == "" || !check(p.Lens)(&p) {
				return // the app draws the list
			}
			h := newHarness(t, &p)
			for _, k := range []string{"", "down", "right", "down", "left", "up", "G", "g", ">", "<"} {
				if k != "" {
					h.v.Key(k)
				}
				out := h.view(100, 30)
				if n := strings.Count(out, "\n") + 1; n > 30 {
					t.Fatalf("%q: %d lines", k, n)
				}
				if strings.Contains(out, "\x1b]") {
					t.Fatalf("%q: OSC in frame", k)
				}
			}
		})
	}
}

const evil = "\x1b]52;c;cHduZWQ=\x07\x1b[2J\u0085\u009b31m‮gnp.exe "

func TestHostileTextNeverReachesTerminal(t *testing.T) {
	ran := map[string]bool{}
	for _, fx := range fixtures(t) {
		p := fx.Page
		if p.Lens == "" || !check(p.Lens)(&p) {
			continue
		}
		b, _ := json.Marshal(p)
		var doc any
		json.Unmarshal(b, &doc)
		// Put hostile text into every label and every string prop that is
		// not structure (dates, paths, enums), Markdown included.
		poison(doc, false)
		b, _ = json.Marshal(doc)
		var bad halyard.Page
		if err := json.Unmarshal(b, &bad); err != nil {
			t.Fatal(err)
		}
		if !check(bad.Lens)(&bad) {
			continue
		}
		ran[bad.Lens] = true
		h := newHarness(t, &bad)
		for _, k := range []string{"", "down", "right", "down", "o"} {
			if k != "" {
				h.v.Key(k)
			}
			out := h.view(120, 40)
			if strings.Contains(out, "\x1b]") || strings.Contains(out, "\x1b[2J") || strings.ContainsAny(out, "\a\u0085\u009b‮ ") {
				t.Fatalf("%s: hostile text reached the frame: %q", fx.Name, out)
			}
		}
	}
	for _, lens := range []string{vocab.TypeBoardV1, vocab.TypeTableV1, vocab.TypeTimelineV1, vocab.TypeItemV1,
		vocab.TypeNavV1, vocab.TypeCalendarV1, vocab.TypeDashboardV1, vocab.TypeThreadV1} {
		if !ran[lens] {
			t.Errorf("no poisoned fixture ran for %s", lens)
		}
	}
}

// structural names props whose values are dates, paths, enums or ids,
// which hostile text would only make invalid.
var structural = map[string]bool{"start": true, "end": true, "anchor": true, "path": true, "href": true, "to": true,
	"tone": true, "color": true, "view": true, "op": true, "format": true, "icon": true, "field": true, "current": true,
	"id": true, "type": true, "kind": true, "lens": true, "subject": true, "position": true, "halyard": true, "target": true}

// poison prefixes evil to labels and to non-structural strings in props.
func poison(v any, inProps bool) {
	switch x := v.(type) {
	case map[string]any:
		for k, val := range x {
			switch {
			case structural[k]:
			case k == "props":
				poison(val, true)
			case k == "label" || inProps:
				if str, ok := val.(string); ok {
					x[k] = evil + str
				} else {
					poison(val, inProps)
				}
			default:
				poison(val, inProps)
			}
		}
	case []any:
		for i, e := range x {
			if str, ok := e.(string); ok && inProps {
				x[i] = evil + str
			} else {
				poison(e, inProps)
			}
		}
	}
}

func jsonEsc(s string) string {
	b, _ := json.Marshal(s)
	return string(b[1 : len(b)-1])
}

func lensPage(lens string) *halyard.Page {
	return &halyard.Page{Halyard: halyard.Version, Path: "/p", Title: "P", Position: "1", Lens: lens}
}

// worst builds a page of n items for lens, the largest shape a server
// can send within the body limit.
func worst(lens string, n int) *halyard.Page {
	p := lensPage(lens)
	blk := func(i int, typ string, props halyard.Props) halyard.Block {
		return halyard.Block{ID: fmt.Sprintf("b%d", i), Type: typ, Label: fmt.Sprintf("Item %d", i), Props: props}
	}
	fields := []any{map[string]any{"field": "status", "label": "Status", "value": "open"}}
	switch lens {
	case vocab.TypeBoardV1:
		lanes := 20
		for i := range n {
			p.Blocks = append(p.Blocks, blk(i, vocab.TypeRecordV1, halyard.Props{"key": "K", "fields": fields}))
		}
		per := n / lanes
		for l := range lanes {
			p.Markup = append(p.Markup, halyard.Markup{ID: fmt.Sprintf("l%d", l), Kind: vocab.TypeGroupV1, Label: "Lane",
				Start: fmt.Sprintf("b%d", l*per), End: fmt.Sprintf("b%d", (l+1)*per-1)})
		}
	case vocab.TypeTableV1:
		p.Props = halyard.Props{"columns": []any{map[string]any{"field": "status", "label": "Status"}}}
		for i := range n {
			p.Blocks = append(p.Blocks, blk(i, vocab.TypeRecordV1, halyard.Props{"fields": fields}))
		}
	case vocab.TypeTimelineV1, vocab.TypeCalendarV1:
		for i := range n {
			d := time.Date(2026, 12, 1+i%28, 0, 0, 0, 0, time.UTC).Format(time.DateOnly)
			p.Blocks = append(p.Blocks, blk(i, vocab.TypeRecordV1, halyard.Props{"span": map[string]any{"start": d, "end": d, "progress": -1}}))
		}
		if lens == vocab.TypeCalendarV1 {
			p.Props = halyard.Props{"view": "month", "anchor": "2026-12-01"}
		}
	case vocab.TypeItemV1:
		p.Subject = "b0"
		p.Blocks = append(p.Blocks, blk(0, vocab.TypeRecordV1, nil))
		for i := 1; i < n; i++ {
			p.Blocks = append(p.Blocks, blk(i, vocab.TypeRecordV1, halyard.Props{"fields": fields}))
		}
	case vocab.TypeNavV1:
		for i := range n {
			p.Blocks = append(p.Blocks, blk(i, vocab.TypeRecordV1, halyard.Props{"badge": 3}))
		}
		p.Markup = []halyard.Markup{{ID: "m", Kind: vocab.TypeGroupV1, Label: "Work", Start: "b0", End: fmt.Sprintf("b%d", n-1)}}
	case vocab.TypeDashboardV1:
		for i := range n {
			p.Blocks = append(p.Blocks, blk(i, vocab.TypeMetricV1, halyard.Props{"value": "3"}))
		}
		p.Markup = []halyard.Markup{{ID: "t", Kind: vocab.TypeGroupV1, Label: "Tile", Start: "b0", End: fmt.Sprintf("b%d", n-1)}}
	case vocab.TypeThreadV1:
		for i := range n {
			p.Blocks = append(p.Blocks, blk(i, vocab.TypeMessageV1, halyard.Props{"author": map[string]any{"name": "A"}, "text": "hello", "markdown": "**hi** [x](/y)"}))
		}
	}
	return p
}

// heavy returns blocks in their worst form at the section 13 limits: long
// Markdown, a full stacked chart, a full diff and a full log.
func heavy() []halyard.Block {
	md := strings.Repeat("**a** [l](/x) `c` _e_ ", 16<<10/22)
	var series []any
	for s := range 32 {
		var pts []any
		for i := range 1000 {
			pts = append(pts, map[string]any{"x": fmt.Sprintf("x%d", i), "y": float64(s + i)})
		}
		series = append(series, map[string]any{"label": fmt.Sprintf("s%d", s), "points": pts})
	}
	var hunks, lines []any
	for range 2000 {
		hunks = append(hunks, map[string]any{"op": "insert", "text": "hunk "})
	}
	for i := range 1000 {
		lines = append(lines, fmt.Sprintf("line %d", i))
	}
	return []halyard.Block{
		{ID: "h0", Type: vocab.TypeTextV1, Label: "Notes", Props: halyard.Props{"text": "t", "markdown": md}},
		{ID: "h1", Type: vocab.TypeChartV1, Label: "Chart", Props: halyard.Props{"kind": "stacked", "series": series}},
		{ID: "h2", Type: vocab.TypeDiffV1, Label: "Diff", Props: halyard.Props{"hunks": hunks}},
		{ID: "h3", Type: vocab.TypeLogV1, Label: "Log", Props: halyard.Props{"lines": lines}},
	}
}

// TestWorstCase bounds every lens: a page of 60 000 items loads once per
// change and every frame after a key stays under 200 ms.
func TestWorstCase(t *testing.T) {
	for _, lens := range []string{vocab.TypeBoardV1, vocab.TypeTableV1, vocab.TypeTimelineV1, vocab.TypeItemV1,
		vocab.TypeNavV1, vocab.TypeCalendarV1, vocab.TypeDashboardV1, vocab.TypeThreadV1} {
		t.Run(lens, func(t *testing.T) {
			p := worst(lens, 60000)
			if !check(lens)(p) {
				t.Fatalf("worst page does not fit %s", lens)
			}
			start := time.Now()
			h := newHarness(t, p)
			h.view(160, 45)
			if d := time.Since(start); d > 20*time.Second {
				t.Errorf("load took %v", d)
			}
			for _, k := range []string{"G", "up", "g", "down", "right", "left", "pgdown", "end"} {
				start := time.Now()
				h.v.Key(k)
				out := h.view(160, 45)
				d := time.Since(start)
				t.Logf("%q %v", k, d)
				if d > 200*time.Millisecond {
					t.Errorf("frame after %q took %v", k, d)
				}
				if n := strings.Count(out, "\n") + 1; n > 45 {
					t.Errorf("frame after %q has %d lines", k, n)
				}
				if len(out) > 256<<10 {
					t.Errorf("frame after %q is %d bytes", k, len(out))
				}
			}
		})
	}
}

// TestWorstCaseBlocks bounds the frame of an item page holding 84 of the
// heaviest blocks a server may send. A block is decoded and drawn the
// first time it shows and kept until the page changes, so the first frame
// over new blocks is the slow one: about 0.5 s here with up to 44 such
// blocks on screen. The bound is loose for slow runners with the race
// detector.
func TestWorstCaseBlocks(t *testing.T) {
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "hd"
	p.Blocks = append([]halyard.Block{{ID: "hd", Type: vocab.TypeRecordV1, Label: "H"}}, heavy()...)
	for i := range 20 {
		for _, b := range heavy() {
			b.ID = fmt.Sprintf("%s-%d", b.ID, i)
			p.Blocks = append(p.Blocks, b)
		}
	}
	h := newHarness(t, p)
	h.view(160, 45)
	for _, k := range []string{"G", "g", "down", "pgdown", "end"} {
		start := time.Now()
		h.v.Key(k)
		out := h.view(160, 45)
		d := time.Since(start)
		t.Logf("%q %v", k, d)
		if d > 5*time.Second {
			t.Errorf("frame after %q took %v", k, d)
		}
		if n := strings.Count(out, "\n") + 1; n > 45 {
			t.Errorf("frame after %q has %d lines", k, n)
		}
	}
}

// TestEditKeepsSelection checks that a changed page keeps the selection on
// the same id, as an edit frame must (core 9.1).
func TestEditKeepsSelection(t *testing.T) {
	for _, lens := range []string{vocab.TypeBoardV1, vocab.TypeTableV1, vocab.TypeTimelineV1, vocab.TypeItemV1,
		vocab.TypeNavV1, vocab.TypeCalendarV1, vocab.TypeThreadV1} {
		t.Run(lens, func(t *testing.T) {
			p := worst(lens, 40)
			h := newHarness(t, p)
			h.view(120, 40)
			k := "down"
			if lens == vocab.TypeThreadV1 {
				k = "up" // a thread starts at the end and follows it
			}
			h.v.Key(k)
			h.v.Key(k)
			want := h.v.Selected()
			if want == "" {
				t.Fatal("nothing selected")
			}
			// The server adds a block at the start and relabels the rest.
			p2 := worst(lens, 41)
			for i := range p2.Blocks {
				p2.Blocks[i].Label += " (edited)"
			}
			h.set(p2)
			h.view(120, 40)
			if got := h.v.Selected(); got != want {
				t.Fatalf("selection %q after the edit, want %q", got, want)
			}
		})
	}
}

func TestMenuSwitchAndCurrent(t *testing.T) {
	p := lensPage(vocab.TypeNavV1)
	p.Blocks = []halyard.Block{
		{ID: "sw", Type: vocab.TypePlacesV1, Label: "Space", Props: halyard.Props{"selected": 0, "options": []any{
			map[string]any{"label": "A", "path": "/s/a/dashboard"}, map[string]any{"label": "Evil", "path": "//evil.example"},
			map[string]any{"label": "B", "path": "/s/b/dashboard"}}}},
		{ID: "m1", Type: vocab.TypeRecordV1, Label: "Bugs", Props: halyard.Props{"fields": []any{map[string]any{"field": "open", "label": "Open", "value": "5"}}},
			Decor: []halyard.Decoration{{Name: vocab.TypeIconV1, Props: halyard.Props{"name": "bug"}}}},
		{ID: "m2", Type: vocab.TypeRecordV1, Label: "Board"},
	}
	p.Markup = []halyard.Markup{{ID: "w", Kind: vocab.TypeGroupV1, Label: "Work", Start: "m1", End: "m2"}}
	p.Actions = []halyard.Action{
		{ID: "go", Kind: halyard.KindOpen, Label: "Go", To: "/s/a/list/bugs", Scope: halyard.Scope{Level: halyard.LevelBlock, Target: &halyard.Target{ID: "m1"}}},
		{ID: "board", Kind: halyard.KindOpen, Label: "Board", To: "/s/a/kanban", Scope: halyard.Scope{Level: halyard.LevelBlock, Target: &halyard.Target{ID: "m2"}}},
	}
	h := newHarness(t, p)
	out := h.v.View(40, 20, tui.LensState{Focused: true, Current: "/s/a/kanban/x"})
	if !strings.Contains(out, "Bugs") || !strings.Contains(out, "5") {
		t.Fatalf("menu: %s", out)
	}
	if h.v.(*tabbed).inner.(*menuLens).current != "m2" {
		t.Fatalf("current %q, want m2", h.v.(*tabbed).inner.(*menuLens).current)
	}
	h.v.View(40, 20, tui.LensState{Focused: true, Current: "/s/a/list/bugs"})
	if h.v.(*tabbed).inner.(*menuLens).current != "m1" {
		t.Fatalf("current %q, want m1 from its action", h.v.(*tabbed).inner.(*menuLens).current)
	}
	// The switch skips an option whose path breaks the path rules.
	h.v.Select("sw")
	h.v.Key("right")
	if len(h.resets) != 1 || h.resets[0] != "/s/b/dashboard" {
		t.Fatalf("resets %v", h.resets)
	}
	// A selected index out of range does not panic.
	for _, sel := range []int{-10, 99} {
		p.Blocks[0].Props["selected"] = sel
		h.set(p)
		h.v.Select("sw")
		h.v.Key("left")
		h.v.Key("right")
	}
}

// Enter on the switch opens its options as a list; choosing one opens it
// as a new stack (vocabulary 11.1). The selected option is marked and an
// option whose path breaks the path rules is left out.
func TestMenuSwitchEnterOpensList(t *testing.T) {
	p := lensPage(vocab.TypeNavV1)
	p.Blocks = []halyard.Block{
		{ID: "sw", Type: vocab.TypePlacesV1, Label: "Space", Props: halyard.Props{"selected": 2, "options": []any{
			map[string]any{"label": "A", "path": "/s/a/dashboard"}, map[string]any{"label": "Evil", "path": "//evil.example"},
			map[string]any{"label": "B\tteam", "path": "/s/b/dashboard"}}}},
		{ID: "m1", Type: vocab.TypeRecordV1, Label: "Bugs"},
	}
	p.Markup = []halyard.Markup{{ID: "w", Kind: vocab.TypeGroupV1, Label: "Work", Start: "m1", End: "m1"}}
	h := newHarness(t, p)
	h.view(40, 20)
	h.v.Select("sw")
	if ok, _ := h.v.(tui.LensActivator).Activate(); !ok {
		t.Fatal("enter on the switch did nothing")
	}
	var labels []string
	for _, c := range h.choices {
		labels = append(labels, c.Label)
	}
	if want := "  A|✓ B team"; strings.Join(labels, "|") != want {
		t.Fatalf("choices %q, want %q", strings.Join(labels, "|"), want)
	}
	h.choices[0].Run()
	if len(h.resets) != 1 || h.resets[0] != "/s/a/dashboard" {
		t.Fatalf("resets %v", h.resets)
	}
}

// A card's fields are laid out whole, a line at a time, and a long line
// wraps under its own start: no line starts with a separator or falls
// back to the left edge.
func TestFieldsWrapCleanly(t *testing.T) {
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "h"
	p.Blocks = []halyard.Block{
		{ID: "h", Type: vocab.TypeRecordV1, Label: "Access point"},
		{ID: "r", Type: vocab.TypeRecordV1, Label: "Microsoft 365", Props: halyard.Props{"fields": []any{
			map[string]any{"field": "a", "label": "Kind", "value": "Web UI"},
			map[string]any{"field": "b", "label": "Reach", "value": "Public (internet)"},
			map[string]any{"field": "c", "label": "Login", "value": "Password with a code or push message from an authenticator app (TOTP)"},
			map[string]any{"field": "d", "label": "AAL", "value": "AAL2"}}}},
	}
	h := newHarness(t, p)
	out := ansi.Strip(h.view(44, 30))
	var rows []string
	for _, l := range strings.Split(out, "\n") {
		if strings.TrimSpace(l) != "" {
			rows = append(rows, strings.TrimRight(l, " "))
		}
	}
	got := strings.Join(rows, "\n")
	for _, want := range []string{
		"\n    Kind: Web UI · Reach: Public (internet)\n",
		"\n    Login: Password with a code or push\n      message from an authenticator app\n      (TOTP)\n",
		"\n    AAL: AAL2",
	} {
		if !strings.Contains(got, want) {
			t.Fatalf("missing %q in:\n%s", want, got)
		}
	}
	for _, l := range rows {
		if strings.HasPrefix(strings.TrimLeft(l, " ▌"), "·") {
			t.Fatalf("line starts with a separator: %q", l)
		}
	}
}

func TestItemTabsAndDownloads(t *testing.T) {
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "h"
	p.Blocks = []halyard.Block{
		{ID: "h", Type: vocab.TypeRecordV1, Label: "Ticket"},
		{ID: "a", Type: vocab.TypeTextV1, Label: "A", Props: halyard.Props{"text": "alpha", "markdown": "**alpha** [doc](/d) ![img](https://x.example/i.png)"}},
		{ID: "b", Type: vocab.TypeRecordV1, Label: "Beta row"},
		{ID: "f", Type: baseline.TypeEntryV1, Label: "file.txt"},
	}
	p.Markup = []halyard.Markup{
		{ID: "t1", Kind: vocab.TypeTabV1, Label: "Text", Start: "a", End: "a"},
		{ID: "t2", Kind: vocab.TypeTabV1, Label: "Related", Start: "b", End: "b", Props: halyard.Props{"count": 1}},
	}
	p.Links = []halyard.Link{{ID: "dl", Kind: vocab.TypeDownloadV1, From: "h", To: "f", Props: halyard.Props{"path": "/files/1", "name": "file.txt"}}}
	h := newHarness(t, p)
	out := h.view(100, 30)
	if !strings.Contains(out, "alpha") || strings.Contains(out, "Beta row") {
		t.Fatalf("first tab: %s", out)
	}
	if !strings.Contains(out, "<https://x.example/i.png>") || !strings.Contains(out, "[image: ") {
		t.Fatalf("image not shown as a link: %s", out)
	}
	h.v.Key("right")
	out = h.view(100, 30)
	if strings.Contains(out, "alpha") || !strings.Contains(out, "Beta row") {
		t.Fatalf("second tab: %s", out)
	}
	h.v.Key("G")
	if ok, _ := h.v.(tui.LensActivator).Activate(); !ok || len(h.saved) != 1 || h.saved[0] != "/files/1 file.txt" {
		t.Fatalf("saved %v", h.saved)
	}
}

// A download@1 link is a control in the page list: enter saves the file
// of a valid path, and on its `to` block it draws only a mark.
func TestDownloadLinkEnter(t *testing.T) {
	var saved []string
	env := tui.LensEnv{Save: func(path, name string) tea.Cmd { saved = append(saved, path+" "+name); return nil }}
	ok := &halyard.Link{ID: "dl", Kind: vocab.TypeDownloadV1, From: "s", To: "f", Props: halyard.Props{"path": "/download/export/x?transform=pdf", "name": "x.pdf"}}
	enter := enterDownload(ok)
	if enter == nil {
		t.Fatal("no control for a valid path")
	}
	enter(env)
	if len(saved) != 1 || saved[0] != "/download/export/x?transform=pdf x.pdf" {
		t.Fatalf("saved %v", saved)
	}
	for _, path := range []string{"", "//evil.example/f", "f", "https://x.example/f"} {
		bad := &halyard.Link{ID: "dl", Kind: vocab.TypeDownloadV1, From: "s", To: "f", Props: halyard.Props{"path": path}}
		if enterDownload(bad) != nil {
			t.Errorf("control for path %q", path)
		}
	}
	if got := ansi.Strip(viewDownload(tui.LinkItem{Link: ok, From: "S", To: "F", OnBlock: true})); got != "⤓" {
		t.Fatalf("on block: %q", got)
	}
	if got := ansi.Strip(viewDownload(tui.LinkItem{Link: ok, From: "S", To: "F"})); got != "⤓ x.pdf (S)" {
		t.Fatalf("row: %q", got)
	}
}

func TestMenuExternalLevelAndHome(t *testing.T) {
	p := lensPage(vocab.TypeNavV1)
	p.Blocks = []halyard.Block{
		{ID: "d", Type: vocab.TypeRecordV1, Label: "Dashboard"},
		{ID: "x", Type: vocab.TypeRecordV1, Label: "Docs", Props: halyard.Props{"href": "https://docs.example/x"}},
		{ID: "y", Type: vocab.TypeRecordV1, Label: "Child"},
	}
	// Child sits two groups deep: the deepest a nav section allows.
	p.Markup = []halyard.Markup{
		{ID: "w", Kind: vocab.TypeGroupV1, Start: "d", End: "y"},
		{ID: "g1", Kind: vocab.TypeGroupV1, Parent: "w", Start: "y", End: "y"},
		{ID: "g2", Kind: vocab.TypeGroupV1, Parent: "g1", Start: "y", End: "y"},
	}
	p.Actions = []halyard.Action{{ID: "home", Kind: halyard.KindOpen, Label: "Dashboard", To: "/s/a/dashboard", Scope: halyard.Scope{Level: halyard.LevelBlock, Target: &halyard.Target{ID: "d"}}}}
	if !check(p.Lens)(p) {
		t.Fatal("nested groups do not fit the nav lens")
	}
	h := newHarness(t, p)
	out := h.v.View(40, 20, tui.LensState{Focused: true, Current: "/dashboard"})
	if h.v.(*tabbed).inner.(*menuLens).current != "d" {
		t.Fatalf("home not marked: %q", h.v.(*tabbed).inner.(*menuLens).current)
	}
	if !strings.Contains(ansi.Strip(out), "      Child") || !strings.Contains(out, "↗") {
		t.Fatalf("indent or external mark missing:\n%s", out)
	}
	h.v.Select("x")
	if ok, _ := h.v.(tui.LensActivator).Activate(); !ok || len(h.urls) != 1 || h.urls[0] != "https://docs.example/x" {
		t.Fatalf("urls %v", h.urls)
	}
	h.v.Select("d")
	if ok, _ := h.v.(tui.LensActivator).Activate(); ok {
		t.Fatal("a plain entry was activated by the lens")
	}
}

func TestMarkdownLinks(t *testing.T) {
	p := lensPage(vocab.TypeThreadV1)
	p.Blocks = []halyard.Block{{ID: "m", Type: vocab.TypeMessageV1, Label: "M", Props: halyard.Props{
		"author": map[string]any{"name": "A"}, "text": "x", "markdown": "see [doc](/s/a/document/1), [site](https://example.com) and [bad](javascript:alert(1)) [b2](//evil.example) [b3](/\\evil.example) [b4](data:text/html,x)"}}}
	h := newHarness(t, p)
	h.view(80, 20)
	if ok, _ := h.v.Key("o"); !ok || len(h.choices) != 2 {
		t.Fatalf("choices %d", len(h.choices))
	}
	h.choices[0].Run()
	h.choices[1].Run()
	if len(h.opened) != 1 || h.opened[0] != "/s/a/document/1" || len(h.urls) != 1 || h.urls[0] != "https://example.com" {
		t.Fatalf("opened %v urls %v", h.opened, h.urls)
	}
}

func TestFieldLinksAndTags(t *testing.T) {
	fields := []any{
		map[string]any{"field": "site", "label": "Website", "value": "acme.example"},
		map[string]any{"field": "email", "label": "Email", "value": "info@acme.example"},
		map[string]any{"field": "bad", "label": "Bad", "value": "click me"},
		map[string]any{"field": "bidi", "label": "Bidi", "value": "spoof"},
		map[string]any{"field": "labels", "label": "Labels", "value": "auth, regression"},
	}
	links := []any{
		map[string]any{"field": "site", "href": "https://acme.example"},
		map[string]any{"field": "email", "href": "mailto:info@acme.example"},
		map[string]any{"field": "bad", "href": "javascript:alert(1)"},
		map[string]any{"field": "bidi", "href": "https://acme.example/\u202egnp.exe"},
		map[string]any{"field": "labels", "href": "https://tags.example"},
	}
	tags := []any{
		map[string]any{"field": "labels", "label": "auth", "color": map[string]any{"slot": int64(1), "of": int64(2)}},
		map[string]any{"field": "labels", "label": "regression\x1b[2J", "color": map[string]any{"slot": int64(2), "of": int64(2)}},
	}
	for _, lens := range []string{vocab.TypeItemV1, vocab.TypeBoardV1} {
		var p *halyard.Page
		if lens == vocab.TypeItemV1 {
			p = lensPage(vocab.TypeItemV1)
			p.Subject = "h"
			p.Blocks = []halyard.Block{{ID: "h", Type: vocab.TypeRecordV1, Label: "Acme B.V.", Props: halyard.Props{"fields": fields, "fieldLinks": links, "fieldTags": tags}}}
		} else {
			p = lensPage(vocab.TypeBoardV1)
			p.Blocks = []halyard.Block{{ID: "h", Type: vocab.TypeRecordV1, Label: "Acme B.V.", Props: halyard.Props{"fields": fields, "fieldLinks": links, "fieldTags": tags}}}
			p.Markup = []halyard.Markup{{ID: "l", Kind: vocab.TypeGroupV1, Label: "Todo", Start: "h", End: "h", Props: halyard.Props{"axis": "column"}}}
		}
		h := newHarness(t, p)
		out := h.view(200, 20)
		if lens == vocab.TypeItemV1 {
			if !strings.Contains(out, "<https://acme.example>") || !strings.Contains(out, "<mailto:info@acme.example>") {
				t.Fatalf("%s: link addresses missing:\n%s", lens, out)
			}
		}
		if strings.Contains(out, "javascript:") || strings.Contains(out, "tags.example") || strings.Contains(out, "\x1b[2J") || strings.Contains(out, "\u202e") {
			t.Fatalf("%s: refused link or hostile text drawn:\n%q", lens, out)
		}
		if !strings.Contains(out, "auth") || strings.Contains(out, "auth, regression") {
			t.Fatalf("%s: tags not drawn in place of the value:\n%s", lens, out)
		}
		h.v.Select("h")
		if ok, _ := h.v.Key("o"); !ok || len(h.choices) != 1 {
			t.Fatalf("%s: choices %d", lens, len(h.choices))
		}
		h.choices[0].Run()
		if len(h.urls) != 1 || h.urls[0] != "https://acme.example" {
			t.Fatalf("%s: urls %v", lens, h.urls)
		}
	}
}

func TestLeadAndFooterText(t *testing.T) {
	p := worst(vocab.TypeTableV1, 3)
	p.Blocks = append([]halyard.Block{{ID: "lead", Type: vocab.TypeTextV1, Label: "Summary", Props: halyard.Props{"text": "Top note", "markdown": "**Top** note"}}}, p.Blocks...)
	if !check(p.Lens)(p) {
		t.Fatal("a text@1 lead does not fit the table")
	}
	p.Props["footer"] = "Bottom note"
	h := newHarness(t, p)
	out := h.view(80, 20)
	lines := strings.Split(out, "\n")
	if !strings.Contains(lines[0], "Top") || !strings.Contains(lines[len(lines)-1], "Bottom note") || len(lines) > 20 {
		t.Fatalf("lead and footer:\n%s", out)
	}
}

func TestClosedTabNavigates(t *testing.T) {
	p := lensPage(vocab.TypeTableV1)
	p.Props = halyard.Props{"columns": []any{map[string]any{"field": "s", "label": "S"}}}
	p.Blocks = []halyard.Block{{ID: "r", Type: vocab.TypeRecordV1, Label: "Row"}}
	p.Markup = []halyard.Markup{
		{ID: "t1", Kind: vocab.TypeTabV1, Label: "Open", Start: "r", End: "r", Props: halyard.Props{"open": true}},
		{ID: "t2", Kind: vocab.TypeTabV1, Label: "Other", At: "r"},
	}
	p.Actions = []halyard.Action{{ID: "go", Kind: halyard.KindOpen, Label: "Other", To: "/p/other", Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: "t2"}}}}
	if !check(p.Lens)(p) {
		t.Skip("CheckLens does not take this tabbed page yet")
	}
	h := newHarness(t, p)
	h.view(80, 20)
	h.v.Key(">")
	if len(h.performed) != 1 || h.performed[0] != "go t2" {
		t.Fatalf("performed %v", h.performed)
	}
}

func TestRegionTypesAreClaimed(t *testing.T) {
	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	caps := r.Caps()
	for _, name := range []string{vocab.TypeFlyoutV1, vocab.TypeInspectorV1} {
		if !caps.Has(name) {
			t.Errorf("caps miss %s", name)
		}
	}
}

func TestDecorationsAreClaimed(t *testing.T) {
	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	caps := r.Caps()
	for _, name := range []string{vocab.TypeLooksV1, vocab.TypeToneV1, vocab.TypeIconV1} {
		if !caps.Has(name) {
			t.Errorf("caps miss %s", name)
		}
	}
}

func TestMarkdownDropsComments(t *testing.T) {
	src := "## Checklist\n\n<!-- Voeg stappen toe -->\n\n- [ ] Stap\n\n<!--\nWat is er [gedaan](/p/x)?\n-->\n\nNotitie <!-- kort --> hier\n\n```\n<!-- code -->\n```\n\n<b>x</b> <!-- open"
	out := ansi.Strip(strings.Join(markdown(src, 80), "\n"))
	for _, gone := range []string{"Voeg", "gedaan", "kort"} {
		if strings.Contains(out, gone) {
			t.Fatalf("comment text %q drawn:\n%s", gone, out)
		}
	}
	for _, kept := range []string{"Checklist", "Stap", "Notitie", "hier", "<!-- code -->", "<b>x</b>", "<!-- open"} {
		if !strings.Contains(out, kept) {
			t.Fatalf("%q missing:\n%s", kept, out)
		}
	}
	if strings.Contains(out, "\n\n\n") {
		t.Fatalf("blank lines left by comments:\n%s", out)
	}
	if links := linksOf(src); len(links) != 0 {
		t.Fatalf("links in comments: %v", links)
	}
}

func TestMarkdownCommentsWorstCase(t *testing.T) {
	for _, src := range []string{strings.Repeat("<!--", maxMarkdown/4), strings.Repeat("<!--x-->\n", maxMarkdown/9), "<!--" + strings.Repeat("-", maxMarkdown)} {
		start := time.Now()
		_ = markdown(src, 80)
		if d := time.Since(start); d > time.Second {
			t.Fatalf("%d bytes took %v", len(src), d)
		}
	}
}

// TestThumbNotDrawn checks that a terminal draws no thumbnail and nothing
// of its path, hostile or not (vocabulary 2).
func TestThumbNotDrawn(t *testing.T) {
	thumbs := []string{"/files/T-1/floor.png", "javascript:alert(1)", "/a\x1b[2J.png"}
	for _, lens := range []string{vocab.TypeTableV1, vocab.TypeBoardV1, vocab.TypeItemV1} {
		p := worst(lens, 40)
		if lens == vocab.TypeItemV1 {
			p = lensPage(lens)
			p.Subject = "h"
			p.Blocks = []halyard.Block{
				{ID: "h", Type: vocab.TypeRecordV1, Label: "Head"},
				{ID: "r", Type: vocab.TypeRecordV1, Label: "Item 0", Props: halyard.Props{"thumb": thumbs[0]}},
			}
		} else {
			for i := range p.Blocks {
				p.Blocks[i].Props["thumb"] = thumbs[i%len(thumbs)]
			}
		}
		out := newHarness(t, p).view(200, 30)
		if !strings.Contains(out, "Item 0") {
			t.Fatalf("%s: rows missing:\n%s", lens, out)
		}
		if strings.Contains(out, "floor.png") || strings.Contains(out, "javascript:") || strings.Contains(out, "\x1b[2J") {
			t.Fatalf("%s: thumb drawn:\n%q", lens, out)
		}
	}
}

func TestStepsLineAndLinks(t *testing.T) {
	steps := []any{
		map[string]any{"label": "Account", "state": "done", "path": "/onboarding/account"},
		map[string]any{"label": "Team", "state": "current", "path": "/onboarding/team"},
		map[string]any{"label": "Invite\x1b[2J", "path": "javascript:alert(1)"},
		map[string]any{"label": "Bad", "state": "bogus", "path": "//evil.example/x"},
		map[string]any{"label": "Bad2", "path": "/\\evil"},
	}
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "h"
	p.Blocks = []halyard.Block{
		{ID: "h", Type: vocab.TypeRecordV1, Label: "Onboarding"},
		{ID: "st", Type: vocab.TypeStepsV1, Label: "Steps", Props: halyard.Props{"numbered": true, "steps": steps}},
	}
	h := newHarness(t, p)
	out := ansi.Strip(h.view(200, 20))
	if !strings.Contains(out, "Steps  ✓ 1. Account → ● 2. Team → · 3. Invite") {
		t.Fatalf("steps line:\n%s", out)
	}
	if strings.Contains(out, "\x1b[2J") || strings.Contains(out, "javascript") {
		t.Fatalf("hostile text drawn:\n%q", out)
	}
	h.v.Select("st")
	if ok, _ := h.v.Key("o"); !ok || len(h.choices) != 2 {
		t.Fatalf("choices %d", len(h.choices))
	}
	h.choices[1].Run()
	if len(h.opened) != 1 || h.opened[0] != "/onboarding/team" {
		t.Fatalf("opened %v", h.opened)
	}
}

func TestStepsWrapAndLimit(t *testing.T) {
	var steps []vocab.Step
	for i := range 60 {
		steps = append(steps, vocab.Step{Label: fmt.Sprintf("Step %d", i), State: vocab.StepStateTodo})
	}
	lines := stepsLines("Flow", vocab.StepsV1{Steps: steps}, 40)
	for _, l := range lines {
		if w := ansi.StringWidth(l); w > 40 {
			t.Fatalf("line wider than 40: %d %q", w, l)
		}
	}
	all := ansi.Strip(strings.Join(lines, "\n"))
	if !strings.Contains(all, "Step 49") || strings.Contains(all, "Step 50") {
		t.Fatalf("limit:\n%s", all)
	}
	if one := stepsLines("S", vocab.StepsV1{Steps: steps[:2]}, 0); len(one) != 1 {
		t.Fatalf("unbounded width wraps: %q", one)
	}
}

func TestThreadDrawsLeadingSteps(t *testing.T) {
	p := lensPage(vocab.TypeThreadV1)
	p.Blocks = []halyard.Block{
		{ID: "st", Type: vocab.TypeStepsV1, Label: "Session", Props: halyard.Props{"steps": []any{
			map[string]any{"label": "Proposed", "state": "done"}, map[string]any{"label": "Discussing", "state": "current"}}}},
		{ID: "m", Type: vocab.TypeMessageV1, Label: "Ann", Props: halyard.Props{"author": map[string]any{"name": "Ann"}, "text": "Hi"}},
	}
	if !check(p.Lens)(p) {
		t.Fatal("steps first does not fit the thread")
	}
	h := newHarness(t, p)
	out := ansi.Strip(h.view(80, 20))
	if !strings.Contains(out, "Session  ✓ Proposed → ● Discussing") || strings.Index(out, "Session") > strings.Index(out, "Hi") {
		t.Fatalf("thread:\n%s", out)
	}
}

func TestTimelinePlanAndMarkers(t *testing.T) {
	now := Now
	Now = func() time.Time { return time.Date(2027, 6, 1, 0, 0, 0, 0, time.UTC) }
	t.Cleanup(func() { Now = now })
	p := lensPage(vocab.TypeTimelineV1)
	p.Blocks = []halyard.Block{{ID: "b", Type: vocab.TypeRecordV1, Label: "Build", Props: halyard.Props{
		"span": map[string]any{"start": "2026-12-04", "end": "2026-12-10"},
		"plan": map[string]any{"start": "2026-12-02", "end": "2026-12-08"},
		"markers": []any{
			map[string]any{"at": "2026-12-12", "label": "Commit\x1b[2J", "tone": "danger"},
			map[string]any{"at": "javascript:alert(1)", "label": "Bad"},
		},
	}}}
	h := newHarness(t, p)
	h.v.Select("b")
	raw := h.view(120, 10)
	out := ansi.Strip(raw)
	// Dec 2-3 plan only, Dec 4-8 bar in plan, Dec 9-10 overrun, Dec 11 empty, Dec 12 marker.
	if !strings.Contains(out, "░░▓▓▓▓▓▒▒ ▼") {
		t.Fatalf("row:\n%s", out)
	}
	if !strings.Contains(out, "plan 2026-12-02 – 2026-12-08, ends 2 days after · ▼ ! Commit") {
		t.Fatalf("footer:\n%s", out)
	}
	if strings.Contains(raw, "\x1b[2J") || strings.Contains(out, "Bad") {
		t.Fatalf("hostile text drawn:\n%q", out)
	}
}

func TestTimelineIgnoresBadPlan(t *testing.T) {
	p := lensPage(vocab.TypeTimelineV1)
	p.Blocks = []halyard.Block{{ID: "b", Type: vocab.TypeRecordV1, Label: "Build", Props: halyard.Props{
		"span": map[string]any{"start": "2026-12-04", "end": "2026-12-06"},
		"plan": map[string]any{"start": "2026-12-08T09:00:00Z", "end": "2026-12-09T09:00:00Z"},
	}}}
	out := ansi.Strip(newHarness(t, p).view(120, 10))
	if strings.ContainsAny(out, "░▒") || !strings.Contains(out, "▓▓▓") {
		t.Fatalf("a plan of date-times on a bar of dates is drawn:\n%s", out)
	}
}

func TestItemCollapsedParts(t *testing.T) {
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "h"
	p.Blocks = []halyard.Block{
		{ID: "h", Type: vocab.TypeRecordV1, Label: "Epic"},
		{ID: "d", Type: vocab.TypeRecordV1, Label: "Design row"},
		{ID: "be", Type: vocab.TypeRecordV1, Label: "Backend row"},
		{ID: "fe", Type: vocab.TypeRecordV1, Label: "Frontend row"},
	}
	p.Markup = []halyard.Markup{
		{ID: "s", Kind: vocab.TypeSection, Label: "Work", Start: "d", End: "fe"},
		{ID: "pd", Kind: vocab.TypeGroupV1, Label: "Design", Parent: "s", Start: "d", End: "d"},
		{ID: "pb", Kind: vocab.TypeGroupV1, Label: "Build", Parent: "s", Start: "be", End: "fe", Props: halyard.Props{"collapsed": true, "count": 5}},
		{ID: "pbe", Kind: vocab.TypeGroupV1, Label: "Backend", Parent: "pb", Start: "be", End: "be", Props: halyard.Props{"collapsed": true}},
	}
	h := newHarness(t, p)
	out := ansi.Strip(h.view(100, 30))
	if !strings.Contains(out, "▾ Design") || !strings.Contains(out, "Design row") || !strings.Contains(out, "▸ Build (5)") || strings.Contains(out, "Frontend row") {
		t.Fatalf("initial: %s", out)
	}
	// Enter opens Build; its closed child Backend keeps its own state.
	h.v.Select("pb")
	if ok, _ := h.v.(tui.LensActivator).Activate(); !ok {
		t.Fatal("enter not handled")
	}
	out = ansi.Strip(h.view(100, 30))
	if !strings.Contains(out, "▾ Build") || !strings.Contains(out, "Frontend row") || !strings.Contains(out, "▸ Backend") || strings.Contains(out, "Backend row") || !strings.Contains(out, "+3 more") {
		t.Fatalf("opened: %s", out)
	}
	// Right opens Backend, left closes it again.
	h.v.Select("pbe")
	h.v.Key("right")
	if out = ansi.Strip(h.view(100, 30)); !strings.Contains(out, "Backend row") {
		t.Fatalf("right: %s", out)
	}
	h.v.Key("left")
	if out = ansi.Strip(h.view(100, 30)); strings.Contains(out, "Backend row") {
		t.Fatalf("left: %s", out)
	}
	// A frame that keeps the prop keeps the user's choice.
	h.set(p)
	if out = ansi.Strip(h.view(100, 30)); !strings.Contains(out, "Frontend row") {
		t.Fatalf("same prop: %s", out)
	}
	// A frame that changes the prop drops it.
	p.Markup[2].Props = halyard.Props{"collapsed": false}
	h.set(p)
	p.Markup[2].Props = halyard.Props{"collapsed": true}
	h.set(p)
	if out = ansi.Strip(h.view(100, 30)); strings.Contains(out, "Frontend row") {
		t.Fatalf("changed prop: %s", out)
	}
}

func TestItemCollapsedPartWithInput(t *testing.T) {
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "h"
	p.Blocks = []halyard.Block{
		{ID: "h", Type: vocab.TypeRecordV1, Label: "Epic"},
		{ID: "in", Type: baseline.TypeInputV1, Label: "Title input", Props: halyard.Props{"name": "title"}},
	}
	p.Markup = []halyard.Markup{
		{ID: "pf", Kind: vocab.TypeGroupV1, Label: "Edit", Start: "in", End: "in", Props: halyard.Props{"collapsed": true}},
		{ID: "f", Kind: "halyard.form@1", Label: "Edit form", Parent: "pf", Start: "in", End: "in"},
	}
	h := newHarness(t, p)
	out := ansi.Strip(h.view(100, 30))
	if strings.Contains(out, "▸") || strings.Contains(out, "▾") || !strings.Contains(out, "Title input") {
		t.Fatalf("a part with an input must draw open without a twisty: %s", out)
	}
}

func fixtureNamed(t *testing.T, name string) halyard.Page {
	t.Helper()
	for _, fx := range fixtures(t) {
		if fx.Name == name {
			return fx.Page
		}
	}
	t.Fatalf("no fixture %s", name)
	return halyard.Page{}
}

// TestTableInlineEdits moves a cell cursor between the inline edits of
// the selected row (vocabulary 5.2). Enter asks for the value, checks the
// number hints, sends it with the field action and shows saving, saved
// and failed in the cell.
func TestTableInlineEdits(t *testing.T) {
	p := fixtureNamed(t, "widgets/table-grid.json")
	h := newHarness(t, &p)
	act := h.v.(tui.LensActivator)
	h.v.Select("ann")
	if ok, _ := act.Activate(); ok {
		t.Fatal("Enter on a row without a cell cursor is the app's")
	}
	if ok, _ := h.v.Key("right"); !ok {
		t.Fatal("right moves to the first inline edit")
	}
	out := ansi.Strip(h.view(120, 20))
	if !strings.Contains(out, "[") || !strings.Contains(out, "]") {
		t.Fatalf("the cursor cell has brackets:\n%s", out)
	}
	h.v.Key("right")
	if ok, _ := act.Activate(); !ok || len(h.prompts) != 1 || !strings.HasSuffix(h.prompts[0], ": 6") {
		t.Fatalf("prompts %v", h.prompts)
	}
	// A number off the step asks again with the problem; nothing is sent.
	h.prompt("6.3")
	if len(h.submitted) != 0 || len(h.prompts) != 2 || !strings.Contains(h.prompts[1], "steps of 0.25") {
		t.Fatalf("prompts %v, submitted %v", h.prompts, h.submitted)
	}
	// The same value sends nothing.
	h.prompt(" 6 ")
	if len(h.submitted) != 0 {
		t.Fatalf("submitted %v", h.submitted)
	}
	act.Activate()
	h.prompt("7.5")
	if len(h.submitted) != 1 || h.submitted[0] != `set-tue ann {"value":"7.5"}` {
		t.Fatalf("submitted %v", h.submitted)
	}
	if out := ansi.Strip(h.view(120, 20)); !strings.Contains(out, "7.5") || strings.Contains(out, "7.5 …") {
		t.Fatalf("want the value sent, without a saving mark yet:\n%s", out)
	}
	// Only a change that takes long says so.
	wait := slowSave
	slowSave = 0
	out = ansi.Strip(h.view(120, 20))
	slowSave = wait
	if !strings.Contains(out, "7.5 …") {
		t.Fatalf("no saving state:\n%s", out)
	}
	h.thens[0](&halyard.Outcome{Outcome: halyard.Refused})
	if out := ansi.Strip(h.view(120, 20)); !strings.Contains(out, "7.5 ⚠") {
		t.Fatalf("no failed state:\n%s", out)
	}
	// Enter again starts from the value that failed.
	act.Activate()
	if last := h.prompts[len(h.prompts)-1]; !strings.HasSuffix(last, ": 7.5") {
		t.Fatalf("prompts %v", h.prompts)
	}
	h.prompt("8")
	h.thens[1](&halyard.Outcome{Outcome: halyard.Stored})
	if out := ansi.Strip(h.view(120, 20)); strings.Contains(out, "✓") || strings.Contains(out, "…") {
		t.Fatalf("a stored change shows a mark:\n%s", out)
	}
	h.set(&p)
	// Five day cells: right stops at Friday; Total is no inline edit.
	for range 6 {
		h.v.Key("right")
	}
	act.Activate()
	if last := h.prompts[len(h.prompts)-1]; !strings.Contains(last, "Fri") {
		t.Fatalf("prompts %v", h.prompts)
	}
	// The cursor keeps its column on the next row.
	h.v.Key("down")
	act.Activate()
	if last := h.prompts[len(h.prompts)-1]; !strings.HasPrefix(last, "Bas Kok") {
		t.Fatalf("prompts %v", h.prompts)
	}
	// Left past the first inline edit leaves the cells.
	for range 5 {
		h.v.Key("left")
	}
	if ok, _ := h.v.Key("left"); ok {
		t.Fatal("left with no cell cursor is not the table's")
	}
	if ok, _ := act.Activate(); ok {
		t.Fatal("no cell cursor")
	}
	// The totals row has no class, so no inline edit (fail closed).
	h.v.Key("G")
	if ok, _ := h.v.Key("right"); ok {
		t.Fatal("the totals row has no inline edit")
	}
}

// TestTableInlineChoiceAndToggle edits a choice cell from a menu, and a
// boolean cell by toggling it at once.
func TestTableInlineChoiceAndToggle(t *testing.T) {
	for _, input := range []string{"choice", "boolean"} {
		p := fixtureNamed(t, "widgets/input-rows.json")
		for i := range p.Actions {
			if p.Actions[i].ID == "set-unit" && input == "boolean" {
				p.Actions[i].Props = map[string]any{"edit": map[string]any{"input": "boolean"}}
			}
		}
		h := newHarness(t, &p)
		act := h.v.(tui.LensActivator)
		row := p.Blocks[0].ID
		h.v.Select(row)
		h.v.Key("right") // qty
		h.v.Key("right") // unit
		act.Activate()
		if input == "choice" {
			if len(h.choices) == 0 {
				t.Fatal("no menu for the choice cell")
			}
			h.choices[len(h.choices)-1].Run()
		}
		if n := len(h.submitted); n != 1 || !strings.HasPrefix(h.submitted[0], "set-unit "+row+" ") {
			t.Fatalf("%s: submitted %v", input, h.submitted)
		}
		if input == "boolean" && !strings.HasSuffix(h.submitted[0], `{"value":"true"}`) {
			t.Fatalf("toggle sent %v", h.submitted)
		}
	}
}

func TestMarkdownTaskBoxes(t *testing.T) {
	out := ansi.Strip(strings.Join(markdown("+ [X] a\n1. [ ] b\n  - [x]\tc\n- [ ]no\n```\n- [ ] code\n```", 80), "\n"))
	// "  - [x] c" is not inside "1. ": its content starts at column 3.
	for _, want := range []string{"☑ a", "☐ b", "☑ c", "• [ ]no", "- [ ] code"} {
		if !strings.Contains(out, want) {
			t.Errorf("%q missing:\n%s", want, out)
		}
	}
}

// TestDashboardTileCells moves a cell cursor between the cells of a tile
// table row that have a field action (vocabulary 11.3), and Enter runs
// the cell's first field action.
func TestDashboardTileCells(t *testing.T) {
	p := fixtureNamed(t, "widgets/dashboard-matrix.json")
	h := newHarness(t, &p)
	act := h.v.(tui.LensActivator)
	out := ansi.Strip(h.view(100, 20))
	for _, want := range []string{"Ready", "Review", "High", "Medium"} {
		if !strings.Contains(out, want) {
			t.Fatalf("%q missing:\n%s", want, out)
		}
	}
	h.v.Select("high")
	if ok, _ := act.Activate(); ok {
		t.Fatal("Enter on a row without a cell cursor is the app's")
	}
	h.v.Key("right")
	if out := ansi.Strip(h.view(100, 20)); !strings.Contains(out, "[") {
		t.Fatalf("the cursor cell has brackets:\n%s", out)
	}
	h.v.Key("right")
	// High has no action on Review (count 0, fail closed): right skips it.
	h.v.Key("right")
	if ok, _ := act.Activate(); !ok || len(h.performed) != 1 || h.performed[0] != "cell:done high" {
		t.Fatalf("performed %v", h.performed)
	}
	if ok, _ := h.v.Key("right"); ok {
		t.Fatal("right past the last cell action is not the dashboard's")
	}
	// The cursor keeps its column on the next row of the same tile.
	h.v.Key("down")
	act.Activate()
	if h.performed[1] != "cell:done medium" {
		t.Fatalf("performed %v", h.performed)
	}
	// Low has no action on Doing: Enter there is the app's.
	h.v.Key("left")
	h.v.Key("left")
	h.v.Key("down")
	if ok, _ := act.Activate(); ok {
		t.Fatalf("Low's Doing cell has no action; performed %v", h.performed)
	}
	// Another tile drops the cursor.
	h.v.Select("medium")
	h.v.Key("right")
	h.v.Key("down")
	h.v.Key("down")
	if ok, _ := act.Activate(); ok {
		t.Fatalf("the cursor left the tile table; performed %v", h.performed)
	}
	// Without classes no cell has an action.
	p.Classes = nil
	h.set(&p)
	h.v.Select("high")
	if ok, _ := h.v.Key("right"); ok {
		t.Fatal("a row without a class has no cell action")
	}
}

// A coloured value is measured with its tag's padding, so it is not cut.
func TestGridFitsTaggedValues(t *testing.T) {
	g := newGrid([]vocab.Column{{Field: "status", Label: "Status"}})
	var b halyard.Block
	if err := json.Unmarshal([]byte(`{"id":"a","type":"halyard-components.record@1","label":"A","props":{
		"fields":[{"field":"status","label":"Status","value":"Covered"}]},
		"decor":[{"name":"halyard-components.looks@1","props":{"looks":[{"key":"status","color":{"slot":7,"of":8}}]}}]}`), &b); err != nil {
		t.Fatal(err)
	}
	g.measure(&b)
	if got := ansi.Strip(g.line(&b, 80, false, false, false, -1)); !strings.Contains(got, "Covered") {
		t.Errorf("value cut: %q", got)
	}
}

// TestTaskTicks lists the task items of a text@1 block with x, sends the
// tick with its values, shows it at once and rolls it back on a refusal
// (vocabulary 5.3).
func TestTaskTicks(t *testing.T) {
	p := fixtureNamed(t, "widgets/item-task-ticks.json")
	h := newHarness(t, &p)
	h.v.Select("body")
	if ok, _ := h.v.Key("x"); !ok || len(h.choices) < 3 {
		t.Fatalf("x lists the tasks: %d choices", len(h.choices))
	}
	if h.choices[1].Label != "☐ Keep the refresh token" {
		t.Fatalf("choice %q", h.choices[1].Label)
	}
	h.choices[1].Run()
	if len(h.submitted) != 1 || h.submitted[0] != `tick body {"done":"true","task":"1","text":"Keep the refresh token"}` {
		t.Fatalf("submitted %v", h.submitted)
	}
	if out := ansi.Strip(h.view(100, 30)); !strings.Contains(out, "☑ Keep the refresh token") {
		t.Fatalf("not shown at once:\n%s", out)
	}
	h.thens[0](&halyard.Outcome{Outcome: halyard.Refused})
	if out := ansi.Strip(h.view(100, 30)); !strings.Contains(out, "☐ Keep the refresh token") {
		t.Fatalf("not rolled back:\n%s", out)
	}
	h.choices[1].Run()
	h.thens[1](nil)
	if out := ansi.Strip(h.view(100, 30)); !strings.Contains(out, "☐ Keep the refresh token") {
		t.Fatalf("not rolled back after no outcome:\n%s", out)
	}
	// A block without a tick action lists nothing.
	h.choices = nil
	h.v.Select("criteria")
	if ok, _ := h.v.Key("x"); ok {
		t.Fatal("x on a block without a tick action")
	}
	// The lens controls the tick of the block with boxes, so the app
	// leaves it out of its menus (vocabulary 5.3), and only there.
	lc, ok := h.v.(tui.LensControls)
	if !ok {
		t.Fatal("the item lens does not report the actions it controls")
	}
	tick := &halyard.Action{ID: "tick"}
	if !lc.Controls(tick, "body") || lc.Controls(tick, "criteria") || lc.Controls(&halyard.Action{ID: "other"}, "body") {
		t.Fatal("Controls does not match the ticks x sends")
	}
}

// TestBoardLaneForms draws each lane's quick add and the add-column form,
// opens them with n and +, and the board claims exactly those forms
// (vocabulary 5.1).
func TestBoardLaneForms(t *testing.T) {
	p := fixtureNamed(t, "widgets/board-add-column.json")
	h := newHarness(t, &p)
	out := ansi.Strip(h.view(120, 30))
	if strings.Count(out, "n Add a card") != 3 || !strings.Contains(out, "+ Add column") {
		t.Fatalf("lane forms not drawn:\n%s", out)
	}
	if strings.Contains(out, "form:") || strings.Contains(out, "Name of the new column (") {
		t.Fatalf("a form drawn as a lane:\n%s", out)
	}
	h.v.Select("l:doing")
	h.v.Key("n")
	h.v.Key("+")
	if strings.Join(h.forms, ",") != "form:add:doing,form:column" {
		t.Fatalf("forms %v", h.forms)
	}
}

// TestBoardOutlineWithOtherForms: a board page with a form that is not a
// lane form, even one without inputs, is not drawn by the board.
func TestBoardOutlineWithOtherForms(t *testing.T) {
	p := fixtureNamed(t, "widgets/board-add-column.json")
	if !boardFormsClaimed(&p) {
		t.Fatal("lane forms only: the board draws the page")
	}
	p.Blocks = append(p.Blocks, halyard.Block{ID: "note", Type: vocab.TypeTextV1, Props: map[string]any{"text": "Archive"}})
	p.Markup = append(p.Markup, halyard.Markup{ID: "form:archive", Kind: "halyard.form@1", Label: "Archive", Start: "note", End: "note"})
	p.Actions = append(p.Actions, halyard.Action{ID: "archive", Kind: halyard.KindSubmit, Label: "Archive done",
		Form: "form:archive", Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: "form:archive"}}})
	if boardFormsClaimed(&p) {
		t.Fatal("a form without inputs is not a lane form")
	}
	if check(vocab.TypeBoardV1)(&p) {
		t.Fatal("the board check passes a page with an unclaimed form")
	}
}

// TestTickEdges: a second tick builds on one under way, a cut source has
// no ticks, and picking a choice cell's own value sends nothing.
func TestTickEdges(t *testing.T) {
	p := fixtureNamed(t, "widgets/item-task-ticks.json")
	h := newHarness(t, &p)
	h.v.Select("body")
	h.v.Key("x")
	h.choices[1].Run()
	h.v.Key("x")
	if h.choices[1].Label != "☑ Keep the refresh token" {
		t.Fatalf("second list ignores the tick under way: %q", h.choices[1].Label)
	}
	h.choices[4].Run()
	if out := ansi.Strip(h.view(100, 30)); !strings.Contains(out, "☑ Keep the refresh token") {
		t.Fatalf("first tick dropped from view:\n%s", out)
	}

	for i := range p.Blocks {
		if p.Blocks[i].ID == "body" {
			md := p.Blocks[i].Props["markdown"].(string)
			p.Blocks[i].Props["markdown"] = md + strings.Repeat("x", maxMarkdown)
		}
	}
	h = newHarness(t, &p)
	h.v.Select("body")
	if ok, _ := h.v.Key("x"); ok {
		t.Fatal("a cut source has no ticks")
	}

	g := fixtureNamed(t, "widgets/input-rows.json")
	h = newHarness(t, &g)
	h.v.Select(g.Blocks[0].ID)
	h.v.Key("right")
	h.v.Key("right")
	h.v.(tui.LensActivator).Activate()
	for _, c := range h.choices {
		if strings.HasPrefix(c.Label, "● ") {
			c.Run()
		}
	}
	if len(h.submitted) != 0 {
		t.Fatalf("the cell's own value was sent: %v", h.submitted)
	}
}

// TestSelectedLines reports where the selected item is drawn, for a
// review capture (tui.LensLines): inside the output, and for boards,
// tables, timelines and calendars on the lines that name it.
func TestSelectedLines(t *testing.T) {
	checked := 0
	for _, fx := range fixtures(t) {
		if fx.Check != "" && fx.Check != "ok" {
			continue
		}
		if _, ok := lenses[fx.Page.Lens]; !ok {
			continue
		}
		p := fx.Page
		h := newHarness(t, &p)
		out := strings.Split(ansi.Strip(h.view(120, 40)), "\n")
		ll, ok := h.v.(tui.LensLines)
		if !ok {
			t.Fatalf("%s: lens %s has no SelectedLines", fx.Name, p.Lens)
		}
		first, count, drawn := ll.SelectedLines()
		id := h.v.Selected()
		if !drawn {
			if id != "" && len(out) > 3 && p.Lens == vocab.TypeBoardV1 {
				t.Errorf("%s: board selection %s not drawn", fx.Name, id)
			}
			continue
		}
		if first < 0 || count < 1 || first+count > len(out) {
			t.Errorf("%s: lines %d+%d outside %d", fx.Name, first, count, len(out))
			continue
		}
		switch p.Lens {
		case vocab.TypeBoardV1, vocab.TypeTableV1, vocab.TypeTimelineV1, vocab.TypeCalendarV1:
			name := ""
			for _, b := range p.Blocks {
				if b.ID == id {
					name = b.Label
				}
			}
			for _, m := range p.Markup {
				if m.ID == id {
					name = m.Name()
				}
			}
			if r := []rune(name); len(r) > 6 {
				name = string(r[:6])
			}
			if !strings.Contains(strings.Join(out[first:first+count], "\n"), name) {
				t.Errorf("%s: %q not on lines %d+%d:\n%s", fx.Name, name, first, count, strings.Join(out, "\n"))
			}
			checked++
		}
	}
	t.Logf("%d lens fixtures checked", checked)
	if checked < 4 {
		t.Errorf("only %d lens fixtures checked", checked)
	}
}

// A tile whose block repeats the tile's label draws the label once.
func TestDashboardTileLabelOnce(t *testing.T) {
	p := halyard.Page{Halyard: "2.0", Lens: vocab.TypeDashboardV1, Path: "/s/x/dash",
		Blocks: []halyard.Block{
			{ID: "m", Type: vocab.TypeMetricV1, Label: "Policies", Props: map[string]any{"value": "10"}},
			{ID: "n", Type: vocab.TypeMetricV1, Label: "Open bugs", Props: map[string]any{"value": "5"}},
		},
		Markup: []halyard.Markup{
			{ID: "t1", Kind: vocab.TypeGroupV1, Label: "Policies", Start: "m", End: "m"},
			{ID: "t2", Kind: vocab.TypeGroupV1, Label: "Bugs", Start: "n", End: "n"},
		}}
	h := newHarness(t, &p)
	out := ansi.Strip(h.view(80, 20))
	if n := strings.Count(out, "Policies"); n != 1 {
		t.Fatalf("Policies drawn %d times:\n%s", n, out)
	}
	for _, want := range []string{"10", "Bugs", "Open bugs", "5"} {
		if !strings.Contains(out, want) {
			t.Fatalf("%q missing:\n%s", want, out)
		}
	}
}

// TestItemAsideInPlace: the terminal leaves aside@1 out of its caps, as
// the layout kinds, so a server sends its fallback: a section with the same
// label and id, drawn in place before the blocks after it
// (vocabulary 11.9).
func TestItemAsideInPlace(t *testing.T) {
	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	if r.Caps().Has(vocab.TypeAsideV1) {
		t.Fatal("aside@1 in the terminal's caps")
	}
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "h"
	p.Blocks = []halyard.Block{
		{ID: "card", Type: vocab.TypeRecordV1, Label: "Pending card"},
		{ID: "loose", Type: vocab.TypeRecordV1, Label: "Loose card"},
		{ID: "h", Type: vocab.TypeRecordV1, Label: "Ticket"},
	}
	p.Markup = []halyard.Markup{
		{ID: "side", Kind: vocab.TypeAsideV1, Label: "Status", Start: "card", End: "card"},
		{ID: "bare", Kind: vocab.TypeAsideV1, Start: "loose", End: "loose"},
	}
	p.Actions = []halyard.Action{{ID: "cancel", Kind: halyard.KindSubmit, Label: "Withdraw", Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: "side"}}}}
	f := &hfit.Fallback{Catalog: vocab.Catalog, Code: vocab.Fallbacks}
	sent, err := f.Page(context.Background(), r.Caps(), p)
	if err != nil {
		t.Fatal(err)
	}
	out := newHarness(t, sent).view(100, 30)
	st, card, loose, ticket := strings.Index(out, "Status"), strings.Index(out, "Pending card"), strings.Index(out, "Loose card"), strings.Index(out, "Ticket")
	if st < 0 || !(st < card && card < loose && loose < ticket) {
		t.Fatalf("order: %s", out)
	}
	if strings.Contains(out, "aside@1") {
		t.Fatalf("aside not drawn as a section: %s", out)
	}
	// The section keeps the aside's id, so its actions still apply to it.
	for _, m := range sent.Markup {
		if m.ID == "side" && m.Kind != baseline.TypeSectionV1 {
			t.Fatalf("aside sent as %s", m.Kind)
		}
	}
}

func TestMenuTabBehavior(t *testing.T) {
	raw, err := os.ReadFile("../../fixtures/behavior/menu-tabs.json")
	if err != nil {
		t.Fatal(err)
	}
	var scenario struct {
		Page  halyard.Page
		Steps []struct{ Tab, Visible, Hidden, To string }
	}
	if err = json.Unmarshal(raw, &scenario); err != nil {
		t.Fatal(err)
	}
	h := newHarness(t, &scenario.Page)
	for i, step := range scenario.Steps {
		if i > 0 {
			h.v.Key(">")
		}
		out := h.view(80, 24)
		if h.v.(*tabbed).active != step.Tab || !strings.Contains(out, step.Visible) || strings.Contains(out, step.Hidden) {
			t.Fatalf("expected %+v, got %s", step, out)
		}
		if !h.v.Select("intro") {
			t.Fatal("lost the lead when opening a tab")
		}
		for _, b := range scenario.Page.Blocks {
			if b.Label == step.Visible && !h.v.Select(b.ID) {
				t.Fatalf("cannot select %s", b.ID)
			}
		}
		menu := h.v.(*tabbed).inner.(*menuLens)
		if got := menu.navPath(h.v.Selected()); got != step.To {
			t.Fatalf("selected path %q, want %s", got, step.To)
		}
	}
}
