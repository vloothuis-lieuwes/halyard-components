package tui

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/x/ansi"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/frame"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func TestNewRejectsNil(t *testing.T) {
	if _, err := New(nil, "/board"); err == nil {
		t.Error("nil client accepted")
	}
	if _, err := New(newFake(), ""); err == nil {
		t.Error("empty path accepted")
	}
}

func TestBoardKeyboardDropRollsBackOnRefusal(t *testing.T) {
	f := newFake(fixture(t, "board"))
	f.answer = func(s *halyard.Submit) *halyard.Outcome {
		return &halyard.Outcome{Outcome: halyard.Refused, Refused: []halyard.Problem{
			{Code: halyard.CodeStale, Subject: s.Subject, Path: "/fields/status", Detail: "Changed by someone else."}}}
	}
	m := load(t, f, "/board")
	if m.lens != vocab.TypeBoardV1 || m.focus != "T-1" {
		t.Fatalf("lens %s focus %s", m.lens, m.focus)
	}
	press(m, " ")
	if m.pick == nil || m.pick.targets[m.pick.idx] != "lane:doing" {
		t.Fatalf("pick %+v", m.pick)
	}
	press(m, "right")
	if m.pick.targets[m.pick.idx] != "lane:done" {
		t.Fatalf("target %s", m.pick.targets[m.pick.idx])
	}
	cmd := press(m, "enter")
	if laneOf(m, "T-1") != "lane:done" || len(m.pending) != 1 {
		t.Fatalf("optimistic move not shown: in %s", laneOf(m, "T-1"))
	}
	if !strings.Contains(m.View(), "⋯") {
		t.Error("pending card not marked")
	}
	drain(m, cmd)
	s := f.lastSubmit(t)
	if s.Action != "move" || s.Subject != "T-1" || s.Target != "lane:done" || s.Preconditions["status"] != "s1" ||
		s.Position != "p7" || s.Path != "/board" {
		t.Errorf("submit %+v", s)
	}
	if laneOf(m, "T-1") != "lane:ready" || len(m.pending) != 0 {
		t.Errorf("not rolled back: in %s", laneOf(m, "T-1"))
	}
	if len(m.problems) != 1 || !strings.Contains(m.View(), "stale: Changed by someone else.") {
		t.Errorf("problem not shown: %v", m.problems)
	}
}

func TestDropCancelAndFailClosed(t *testing.T) {
	m := load(t, newFake(fixture(t, "board")), "/board")
	press(m, " ", "esc")
	if m.pick != nil {
		t.Fatal("pick not cancelled")
	}
	press(m, "right", "right", "down")
	if m.focus != "T-3" {
		t.Fatalf("focus %s", m.focus)
	}
	press(m, "p")
	if m.form != nil {
		t.Error("closed class offered a field action")
	}
	press(m, " ")
	if m.pick == nil || len(m.pick.targets) != 1 || m.pick.targets[0] != "lane:ready" {
		t.Errorf("closed card targets %+v", m.pick)
	}
}

func TestFieldSubmitSendsNoValues(t *testing.T) {
	f := newFake(fixture(t, "board"))
	f.answer = func(s *halyard.Submit) *halyard.Outcome {
		p := page.Clone(f.pages["/board"])
		p.Blocks[0].Props["fields"] = []any{map[string]any{"field": "priority", "label": "Priority", "value": "low"}}
		p.Blocks[0].V["priority"] = "p9"
		p.Position = "p8"
		return &halyard.Outcome{Outcome: halyard.Stored, Frame: frame.Diff(f.pages["/board"], p)}
	}
	m := load(t, f, "/board")
	cmd := press(m, "p")
	if m.form != nil || len(m.pending) != 1 {
		t.Fatalf("field submit not sent at once: form %+v", m.form)
	}
	drain(m, cmd)
	s := f.lastSubmit(t)
	if s.Field != "priority" || s.Values != nil || s.Preconditions["priority"] != "p1" {
		t.Errorf("submit %+v", s)
	}
	if m.confirmed.Position != "p8" || m.fieldValue("T-1", "priority") != "low" || len(m.pending) != 0 {
		t.Errorf("stored frame not applied: %s", m.confirmed.Position)
	}
	if !strings.HasPrefix(m.status, "Saved") {
		t.Errorf("status %q", m.status)
	}
}

func TestFrames(t *testing.T) {
	f := newFake(fixture(t, "board"))
	m := load(t, f, "/board")
	nb := m.confirmed.Blocks[1]
	nb.Label = "Renamed"
	drain(m, func() tea.Msg {
		return frameMsg{m.gen, &halyard.Frame{Position: "p8", Base: m.confirmed.Position, Patch: &halyard.Patch{Blocks: []halyard.Block{nb}}}}
	})
	if m.title("T-2") != "Renamed" || m.confirmed.Position != "p8" {
		t.Fatalf("patch not applied")
	}
	drain(m, func() tea.Msg { return frameMsg{m.gen - 1, &halyard.Frame{Reload: true}} })
	if n := len(f.fetched); n != 1 {
		t.Fatalf("frame of an old generation acted on: %d fetches", n)
	}
	drain(m, func() tea.Msg { return frameMsg{m.gen, &halyard.Frame{Position: "p9", Reload: true}} })
	if n := len(f.fetched); n != 2 || m.title("T-2") != "Write docs" {
		t.Fatalf("reload: %d fetches, title %s", n, m.title("T-2"))
	}
	ghost := halyard.Block{ID: "nope", Type: "halyard-components.record@1"}
	drain(m, func() tea.Msg {
		return frameMsg{m.gen, &halyard.Frame{Position: "p10", Base: m.confirmed.Position, Patch: &halyard.Patch{Blocks: []halyard.Block{ghost}}}}
	})
	if n := len(f.fetched); n != 3 {
		t.Fatalf("patch with an unknown id should reload: %d fetches", n)
	}
	np := fixture(t, "board-swimlanes")
	np.Path = "/board"
	drain(m, func() tea.Msg { return frameMsg{m.gen, &halyard.Frame{Position: np.Position, Page: np}} })
	if len(m.grid()) != 3 {
		t.Errorf("page frame not applied: %d rows", len(m.grid()))
	}
}

func TestFrameKeepsPendingMove(t *testing.T) {
	f := newFake(fixture(t, "board"))
	m := load(t, f, "/board")
	cmd := press(m, " ", "enter")
	if laneOf(m, "T-1") != "lane:doing" {
		t.Fatalf("in %s", laneOf(m, "T-1"))
	}
	nb := m.confirmed.Blocks[1]
	nb.Label = "Other change"
	drain(m, func() tea.Msg {
		return frameMsg{m.gen, &halyard.Frame{Position: "p8", Base: m.confirmed.Position, Patch: &halyard.Patch{Blocks: []halyard.Block{nb}}}}
	})
	if laneOf(m, "T-1") != "lane:doing" || m.title("T-2") != "Other change" {
		t.Errorf("frame lost the pending move or the patch")
	}
	_ = cmd
}

func TestStreamDeliversFrames(t *testing.T) {
	f := newFake(fixture(t, "board"))
	m := load(t, f, "/board")
	m.live = true
	cmd := m.startStream()
	nb := m.confirmed.Blocks[0]
	nb.Label = "From the stream"
	f.frames <- &halyard.Frame{Position: "p8", Base: m.confirmed.Position, Patch: &halyard.Patch{Blocks: []halyard.Block{nb}}}
	done := make(chan tea.Msg, 1)
	go func() { done <- cmd() }()
	select {
	case msg := <-done:
		b, ok := msg.(batchMsg)
		if !ok {
			t.Fatalf("got %T", msg)
		}
		m.Update(b.msg)
	case <-time.After(5 * time.Second):
		t.Fatal("no frame")
	}
	if m.title("T-1") != "From the stream" {
		t.Error("stream frame not applied")
	}
	m.stopStream()
}

func TestNavigationAndHistory(t *testing.T) {
	item := fixture(t, "item")
	f := newFake(fixture(t, "board"), item)
	m := load(t, f, "/board")
	typeKeys(m, "enter")
	if m.view.Path != "/item/T-1" || m.lens != vocab.TypeItemV1 {
		t.Fatalf("enter did not open the card: %s %s", m.view.Path, m.lens)
	}
	typeKeys(m, "backspace")
	if m.view.Path != "/board" {
		t.Fatalf("back: %s", m.view.Path)
	}
	typeKeys(m, "tab")
	if m.view.Path != "/item/T-1" || len(m.history) != 1 {
		t.Fatalf("tab: %s %v", m.view.Path, m.history)
	}
	typeKeys(m, "b")
	if m.view.Path != "/board" {
		t.Fatalf("page key b: %s", m.view.Path)
	}
}

func TestMenuAndMarkupAction(t *testing.T) {
	f := newFake(fixture(t, "board"))
	m := load(t, f, "/board")
	press(m, ".")
	if m.menu == nil {
		t.Fatal("no menu")
	}
	var labels []string
	for _, e := range m.menu.entries {
		labels = append(labels, e.a.ID)
	}
	if got := strings.Join(labels, ","); got != "open,move,priority,add,more,create" {
		t.Errorf("menu entries %s", got)
	}
	press(m, "esc")
	press(m, "right")
	if m.focus != "lane:doing" {
		t.Fatalf("focus %s", m.focus)
	}
	typeKeys(m, "a")
	s := f.lastSubmit(t)
	if s.Action != "add" || s.Subject != "lane:doing" || s.Values != nil {
		t.Errorf("submit %+v", s)
	}
}

func TestNeedsInputOpensItsPage(t *testing.T) {
	ask := page.Clone(fixture(t, "thread"))
	ask.Path = "/board/T-1/priority"
	f := newFake(fixture(t, "board"), ask)
	f.answer = func(*halyard.Submit) *halyard.Outcome {
		return &halyard.Outcome{Outcome: halyard.Refused, To: ask.Path,
			Refused: []halyard.Problem{{Code: halyard.CodeNeedsInput, Detail: "Pick one."}}}
	}
	m := load(t, f, "/board")
	typeKeys(m, "p")
	if m.path() != ask.Path || len(m.problems) != 0 || m.view.Path != ask.Path {
		t.Fatalf("needs_input not followed: at %s, problems %v", m.path(), m.problems)
	}
}

func TestQueryFormOpensItsPath(t *testing.T) {
	cal := fixture(t, "calendar")
	m := load(t, newFake(cal), cal.Path)
	if m.lens != "" {
		t.Fatalf("a page with inputs drawn by lens %s", m.lens)
	}
	if v := m.View(); !strings.Contains(v, "• View: month") || !strings.Contains(v, "[ Period ]") {
		t.Fatalf("form not drawn:\n%s", v)
	}
	if m.focus != "in:period:view" {
		t.Fatalf("focus %s", m.focus)
	}
	typeKeys(m, "enter")
	if m.form == nil || m.form.form != "form:period" || len(m.form.inputs) != 2 {
		t.Fatalf("form dialog %+v", m.form)
	}
	typeKeys(m, "right", "enter")
	if want := "/s/eng/calendar?view=week&anchor=2026-12-01"; m.path() != want {
		t.Errorf("opened %s, want %s", m.path(), want)
	}
}

func TestSubmitFormSendsItsValues(t *testing.T) {
	th := fixture(t, "thread")
	f := newFake(th)
	m := load(t, f, th.Path)
	m.focus = "in:comment:text"
	typeKeys(m, "enter")
	if m.form == nil || m.form.e.a.ID != "comment" {
		t.Fatalf("form dialog %+v", m.form)
	}
	typeKeys(m, "enter")
	if m.form == nil || m.form.err == "" {
		t.Fatal("required input not enforced")
	}
	typeKeys(m, "H", "i", "enter")
	s := f.lastSubmit(t)
	if s.Action != "comment" || s.Subject != "form:comment" || s.Values["text"] != "Hi" {
		t.Errorf("submit %+v", s)
	}
}

func TestDropTwinAsksForTarget(t *testing.T) {
	f := newFake(fixture(t, "board"))
	m := load(t, f, "/board")
	typeKeys(m, "m")
	if m.form == nil || m.form.targetInput != 0 || len(m.form.inputs[0].Choices) != 2 {
		t.Fatalf("drop twin form %+v", m.form)
	}
	typeKeys(m, "right", "enter")
	if s := f.lastSubmit(t); s.Target != "lane:done" || s.Values["target"] != nil {
		t.Errorf("submit %+v", s)
	}
}

func TestTimelineDragKeys(t *testing.T) {
	f := newFake(fixture(t, "timeline"))
	f.answer = func(*halyard.Submit) *halyard.Outcome {
		return &halyard.Outcome{Outcome: halyard.Refused, Refused: []halyard.Problem{{Code: "conflict", Subject: "B-2", Detail: "No."}}}
	}
	f.pages["/timeline"].Actions[0].Optimistic = vocab.OptimisticSpan
	m := load(t, f, "/timeline")
	typeKeys(m, "down")
	if m.focus != "B-2" {
		t.Fatalf("focus %s", m.focus)
	}
	cmd := press(m, ">")
	if sp, _ := vocab.BlockPeriod(m.block("B-2")); sp.Start.Format(time.DateOnly) != "2026-12-05" {
		t.Fatalf("drag overlay %+v", sp)
	}
	if press(m, ">") != nil {
		t.Error("second drag sent while the first is in flight")
	}
	drain(m, cmd)
	s := f.lastSubmit(t)
	if s.Action != "reschedule" || s.Values["start"] != "2026-12-05" || s.Values["end"] != "2026-12-11" ||
		s.Preconditions["start"] != "v1" {
		t.Errorf("submit %+v", s)
	}
	if sp, _ := vocab.BlockPeriod(m.block("B-2")); len(m.pending) != 0 || len(m.problems) != 1 ||
		sp.Start.Format(time.DateOnly) != "2026-12-04" {
		t.Errorf("refused drag not undone: %v %v %v", m.pending, sp, m.problems)
	}
	typeKeys(m, "up")
	if m.focus != "B-1" {
		t.Fatalf("focus %s", m.focus)
	}
	if press(m, ">") != nil {
		t.Error("locked bar dragged")
	}
}

func TestItemFieldProblemShownNextToField(t *testing.T) {
	f := newFake(fixture(t, "item"))
	f.answer = func(s *halyard.Submit) *halyard.Outcome {
		return &halyard.Outcome{Outcome: halyard.Refused, Refused: []halyard.Problem{
			{Code: halyard.CodeStale, Subject: "T-1", Path: "/fields/priority", Detail: "Changed elsewhere."}}}
	}
	m := load(t, f, "/item/T-1")
	if m.focus != "T-1" {
		t.Fatalf("focus %s", m.focus)
	}
	typeKeys(m, "p", "right", "enter")
	if m.fieldValue("T-1", "priority") != "high" {
		t.Error("not rolled back")
	}
	for _, line := range strings.Split(m.View(), "\n") {
		if strings.Contains(line, "Priority:") {
			if !strings.Contains(line, "stale: Changed elsewhere.") {
				t.Errorf("problem not beside its field: %q", line)
			}
			return
		}
	}
	t.Error("no priority line")
}

func TestShapeFallbackAndForcedList(t *testing.T) {
	m := load(t, newFake(fixture(t, "board-card-at-root")), "/board")
	if m.lens != "" || !strings.Contains(m.View(), "board_shape") {
		t.Errorf("lens %s", m.lens)
	}
	m = load(t, newFake(fixture(t, "board")), "/board")
	typeKeys(m, "L")
	if m.lens != "" {
		t.Error("L did not force the list")
	}
	typeKeys(m, "L")
	if m.lens != vocab.TypeBoardV1 {
		t.Error("L did not toggle back")
	}
}

func TestNewerMajorRendersOutline(t *testing.T) {
	p := fixture(t, "board")
	p.Halyard = "3.0"
	m := load(t, newFake(p), "/board")
	if m.lens != "" || !strings.Contains(m.View(), "newer") {
		t.Error("newer page not shown as outline")
	}
}

func TestInvalidPageShowsOnlyError(t *testing.T) {
	p := fixture(t, "board")
	p.Markup[0].End = "missing"
	m := load(t, newFake(p), "/board")
	v := m.View()
	if !strings.Contains(v, "invalid") || strings.Contains(v, "Fix login") {
		t.Errorf("invalid page rendered:\n%s", v)
	}
}

func TestLoadError(t *testing.T) {
	m, _ := New(newFake(), "/nope")
	m.live = false
	drain(m, m.Init())
	if m.loadErr == nil || !strings.Contains(m.View(), "Could not load") {
		t.Error("load error not shown")
	}
	m.Close()
}

func TestRendersEveryFixture(t *testing.T) {
	cases := []struct{ name, want string }{
		{"outline", "Welcome"}, {"outline", "Urgent"}, {"board", "Fix login"}, {"board-swimlanes", "High"},
		{"timeline", "Write guide"}, {"item", "Depends on"}, {"table", "Effort"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			p := fixture(t, tc.name)
			m := load(t, newFake(p), p.Path)
			for _, w := range []int{140, 60} {
				m.width = w
				v := m.View()
				if !strings.Contains(v, tc.want) {
					t.Errorf("width %d: %q missing:\n%s", w, tc.want, v)
				}
				for _, k := range []string{"down", "down", "right", "down", "up", "left"} {
					press(m, k)
					_ = m.View()
				}
			}
		})
	}
}

func TestCloseStopsStreams(t *testing.T) {
	m, _ := New(newFake(fixture(t, "board")), "/board")
	m.Update(m.fetch()())
	if m.streamCancel == nil {
		t.Fatal("no stream")
	}
	m.Close()
	if m.ctx.Err() != context.Canceled {
		t.Error("context still live")
	}
}

func TestSanitizeStripsControlCharacters(t *testing.T) {
	p := &halyard.Page{Title: "a\x1b[2Jb\x07c\u009bd", Blocks: []halyard.Block{{ID: "x", Type: "halyard.entry@1", Label: "t\x1b]0;pwn\x07", Props: halyard.Props{"fields": []any{map[string]any{"label": "l\x1b", "value": "v\nw"}}}}}}
	sanitize(p)
	if p.Title != "a[2Jbcd" || p.Blocks[0].Label != "t]0;pwn" {
		t.Fatalf("not sanitized: %q %q", p.Title, p.Blocks[0].Label)
	}
	if f := vocab.DecodeBlock(&p.Blocks[0]).Fields; len(f) != 1 || (f[0].Label != "l" || f[0].Value != "v w") {
		t.Fatalf("fields not sanitized: %+v", f)
	}
}

func TestSanitizeErrorsAndFailClosed(t *testing.T) {
	msg := sanitizeMsg(pageMsg{err: errors.New("bad\x1b[31m")}).(pageMsg)
	if msg.err.Error() != "bad[31m" {
		t.Fatalf("error not scrubbed: %q", msg.err)
	}
	ch := make(chan int)
	v := struct{ C chan int }{ch}
	sanitize(&v)
	if v.C != nil {
		t.Fatal("unencodable value kept")
	}
}

func TestGoneFrameStopsStream(t *testing.T) {
	cases := []struct {
		name string
		send func(m *Model, f *fake, gone *halyard.Frame) tea.Cmd
	}{
		{"stream", func(m *Model, _ *fake, gone *halyard.Frame) tea.Cmd {
			return func() tea.Msg { return frameMsg{m.gen, gone} }
		}},
		{"outcome", func(m *Model, f *fake, gone *halyard.Frame) tea.Cmd {
			f.answer = func(*halyard.Submit) *halyard.Outcome {
				return &halyard.Outcome{Outcome: halyard.Refused, Refused: []halyard.Problem{{Code: halyard.CodeForbidden}}, Frame: gone}
			}
			return press(m, " ", "enter")
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := newFake(fixture(t, "board"))
			m := load(t, f, "/board")
			m.live = true
			_ = m.startStream()
			gone := &halyard.Frame{Position: "p9", Gone: &halyard.Problem{Code: halyard.CodeForbidden, Detail: "No access\x1b[2J."}}
			drain(m, tc.send(m, f, gone))
			if m.gone == nil || m.streamCancel != nil {
				t.Fatalf("gone %v stream %v", m.gone, m.streamCancel != nil)
			}
			if v := m.View(); !strings.Contains(v, "no longer available: forbidden: No access[2J.") {
				t.Errorf("problem not shown:\n%s", v)
			}
			if _, cmd := m.Update(streamEndMsg{gen: m.gen}); cmd != nil {
				t.Error("reconnect scheduled after gone")
			}
			if _, cmd := m.Update(restreamMsg{gen: m.gen}); cmd != nil || m.streamCancel != nil {
				t.Error("stream restarted after gone")
			}
			if cmd := m.submit(entry{a: &m.view.Actions[0], subject: "T-1"}, "lane:done", nil); cmd != nil {
				t.Error("submit sent after gone")
			}
			m.live = false
			drain(m, m.navigate("/board"))
			if m.gone != nil {
				t.Error("gone kept after navigating")
			}
		})
	}
}

func TestOutcomeFocus(t *testing.T) {
	cases := []struct {
		name    string
		frame   bool
		focus   string
		want    string
		fetches int
	}{
		{"after frame", true, "T-3", "T-3", 1},
		{"after refetch", false, "T-3", "T-3", 2},
		{"not on page", true, "T-99", "T-1", 1},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := newFake(fixture(t, "board"))
			f.answer = func(*halyard.Submit) *halyard.Outcome {
				out := &halyard.Outcome{Outcome: halyard.Stored, Focus: tc.focus}
				if tc.frame {
					out.Frame = &halyard.Frame{Position: "p8", Reload: false, Page: f.pages["/board"]}
				}
				return out
			}
			m := load(t, f, "/board")
			drain(m, press(m, " ", "enter"))
			if m.focus != tc.want {
				t.Errorf("focus %s, want %s", m.focus, tc.want)
			}
			if len(f.fetched) != tc.fetches {
				t.Errorf("fetches %d, want %d", len(f.fetched), tc.fetches)
			}
		})
	}
}

func TestPendingSubmitsStackInOrder(t *testing.T) {
	f := newFake(fixture(t, "board"))
	m := load(t, f, "/board")
	first := press(m, " ", "enter")
	m.focus = "T-2"
	second := press(m, " ", "right", "enter")
	if len(m.pending) != 2 || laneOf(m, "T-1") != "lane:doing" || laneOf(m, "T-2") != "lane:done" {
		t.Fatalf("pending %d: T-1 in %s, T-2 in %s", len(m.pending), laneOf(m, "T-1"), laneOf(m, "T-2"))
	}
	f.answer = func(*halyard.Submit) *halyard.Outcome {
		return &halyard.Outcome{Outcome: halyard.Refused, Refused: []halyard.Problem{{Code: halyard.CodeConflict}}}
	}
	drain(m, second)
	if len(m.pending) != 1 || laneOf(m, "T-1") != "lane:doing" || laneOf(m, "T-2") != "lane:ready" {
		t.Fatalf("second refusal: pending %d, T-1 in %s, T-2 in %s", len(m.pending), laneOf(m, "T-1"), laneOf(m, "T-2"))
	}
	f.answer = nil
	drain(m, first)
	if len(m.pending) != 0 || len(f.fetched) != 2 {
		t.Errorf("stored without frame: pending %d, fetches %d", len(m.pending), len(f.fetched))
	}
}

func TestCapsListTheRegistry(t *testing.T) {
	c := Caps()
	for _, name := range []string{"halyard-components.board@1", "halyard-components.record@1", "halyard.entry@1", "halyard.section@1", "halyard-components.depends@1"} {
		if !c.Has(name) {
			t.Errorf("caps lack %s", name)
		}
	}
	if !c.Has("halyard-components.surface@1") {
		t.Error("caps lack surface@1")
	}
	if c.Has("halyard-components.shade@1") {
		t.Error("caps claim shade@1, which the TUI does not draw")
	}
}

func TestSurfaceDrawsARule(t *testing.T) {
	cases := []string{"board"}
	for _, name := range cases {
		t.Run(name, func(t *testing.T) {
			p := fixture(t, name)
			m := load(t, newFake(p), p.Path)
			m.width = 140
			if v := m.View(); !strings.Contains(v, "═══") {
				t.Errorf("no surface rule:\n%s", v)
			}
		})
	}
	p := fixture(t, "board")
	p.Markup[1].Decor = nil
	m := load(t, newFake(p), p.Path)
	m.width = 140
	if strings.Contains(m.View(), "═══") {
		t.Error("rule without a surface")
	}
}

func TestManualOrderPickSendsBefore(t *testing.T) {
	wall := fixture(t, "board-wall")
	f := newFake(wall)
	m := load(t, f, wall.Path)
	if m.lens != vocab.TypeBoardV1 || m.block(m.focus) == nil {
		t.Fatalf("lens %s focus %s", m.lens, m.focus)
	}
	typeKeys(m, " ")
	if m.pick == nil {
		t.Fatal("no pick")
	}
	typeKeys(m, "enter")
	if s := f.lastSubmit(t); s.Action != "move" || s.Values["before"] != "" || s.Target == "" {
		t.Errorf("submit %+v", s)
	}
}

func TestLayoutMarkupDrawsInOneColumn(t *testing.T) {
	p := fixture(t, "fallback/layout")
	m := load(t, newFake(p), p.Path)
	if got := m.order(); !slices.Equal(got, []string{"a", "b", "c", "d"}) {
		t.Errorf("focus order %v, want the blocks in block order", got)
	}
	for _, w := range []int{40, 200} {
		m.width = w
		lines, _ := m.viewList()
		var labels []string
		for _, l := range lines {
			s := strings.TrimSpace(ansi.Strip(l))
			if strings.HasPrefix(s, "▾") {
				t.Errorf("width %d: layout markup drew a heading %q", w, s)
			}
			if s != "" {
				labels = append(labels, s[len(s)-1:])
			}
		}
		if !slices.Equal(labels, []string{"A", "B", "C", "D"}) {
			t.Errorf("width %d: lines %q, want A to D in one column", w, labels)
		}
	}
}

func TestMenuFailureKeepsEntriesAndRetries(t *testing.T) {
	f := newFake(fixture(t, "board"))
	f.menuDown = true
	m := load(t, f, "/board")
	if len(m.entries) != 0 || m.menuErr == "" {
		t.Fatalf("entries %v, menuErr %q", m.entries, m.menuErr)
	}
	if h := strings.Join(m.header(), "\n"); !strings.Contains(h, "ctrl+r retry") {
		t.Errorf("header shows no retry: %s", h)
	}
	f.mu.Lock()
	f.menuDown = false
	f.mu.Unlock()
	drain(m, press(m, "ctrl+r"))
	if len(m.entries) != 2 || m.menuErr != "" {
		t.Fatalf("after retry: entries %v, menuErr %q", m.entries, m.menuErr)
	}
	// A later failure of the same menu keeps the shown entries.
	m.Update(menuMsg{path: m.menuPath, err: errors.New("down")})
	if len(m.entries) != 2 || m.menuErr == "" {
		t.Errorf("after failure: entries %v, menuErr %q", m.entries, m.menuErr)
	}
}

// The page's facts follow its title (core 2.2).
func TestFactsFollowTheTitle(t *testing.T) {
	p := fixture(t, "widgets/item-header")
	m := load(t, newFake(p), p.Path)
	m.width = 140
	h := strings.Join(m.header(), "\n")
	if !strings.Contains(h, "In progress") || !strings.Contains(h, "Platform team") {
		t.Errorf("no facts in the header:\n%s", h)
	}
}
