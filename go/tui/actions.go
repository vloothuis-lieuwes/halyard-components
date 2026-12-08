package tui

import (
	"slices"
	"time"

	tea "github.com/charmbracelet/bubbletea"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// entry is one action applied to one subject: what a menu line or key runs.
type entry struct {
	a       *halyard.Action
	subject string
	field   string
}

func (e entry) label(m *Model) string {
	if e.field == "" {
		return e.a.Label
	}
	return m.fieldLabel(e.subject, e.field) + ": " + e.a.Label
}

func (m *Model) block(id string) *halyard.Block {
	if m.view == nil {
		return nil
	}
	for i := range m.view.Blocks {
		if m.view.Blocks[i].ID == id {
			return &m.view.Blocks[i]
		}
	}
	return nil
}

func (m *Model) markup(id string) *halyard.Markup {
	if m.view == nil {
		return nil
	}
	for i := range m.view.Markup {
		if m.view.Markup[i].ID == id {
			return &m.view.Markup[i]
		}
	}
	return nil
}

func (m *Model) fieldLabel(id, field string) string {
	if b := m.block(id); b != nil {
		for _, f := range props(b).Fields {
			if f.Field == field {
				return f.Label
			}
		}
	}
	return field
}

func (m *Model) fieldValue(id, field string) string {
	if b := m.block(id); b != nil {
		for _, f := range props(b).Fields {
			if f.Field == field {
				return f.Value
			}
		}
	}
	return ""
}

func (m *Model) blockEntries(id string) []entry {
	var out []entry
	for _, a := range m.res.BlockActions(id) {
		out = append(out, entry{a: a, subject: id})
	}
	if b := m.block(id); b != nil {
		for _, f := range props(b).Fields {
			if f.Field == "" {
				continue
			}
			for _, a := range m.res.FieldActions(id, f.Field) {
				out = append(out, entry{a: a, subject: id, field: f.Field})
			}
		}
	}
	return out
}

func (m *Model) markupEntries(id string) []entry {
	var out []entry
	for _, a := range m.res.MarkupActions(id) {
		out = append(out, entry{a: a, subject: id})
	}
	return out
}

func (m *Model) pageEntries() []entry {
	var out []entry
	for _, a := range m.res.PageActions() {
		out = append(out, entry{a: a, subject: m.view.Subject})
	}
	return out
}

// scopeEntries returns every action in scope for the focus: the focused
// block or markup, the markup around it (nearest first), then the page.
func (m *Model) scopeEntries() []entry {
	if m.res == nil {
		return nil
	}
	var out []entry
	if m.block(m.focus) != nil {
		out = append(out, m.blockEntries(m.focus)...)
	} else if m.markup(m.focus) != nil {
		out = append(out, m.markupEntries(m.focus)...)
	}
	for _, id := range m.ancestors(m.focus) {
		out = append(out, m.markupEntries(id)...)
	}
	return append(out, m.pageEntries()...)
}

func (m *Model) entryForKey(k string) (entry, bool) {
	for _, e := range m.scopeEntries() {
		if e.a.Key == k {
			return e, true
		}
	}
	return entry{}, false
}

func (m *Model) firstNavigation(id string) (entry, bool) {
	for _, a := range m.res.BlockActions(id) {
		if a.Kind != halyard.KindSubmit && a.To != "" && a.Scope.Level == halyard.LevelBlock {
			return entry{a: a, subject: id}, true
		}
	}
	return entry{}, false
}

func (m *Model) run(e entry) tea.Cmd {
	a := e.a
	switch {
	case a.Scope.Level == halyard.LevelGesture && a.Scope.Gesture == halyard.GestureDrop:
		return m.openDropForm(e)
	case m.res.IsFormAction(a, e.subject):
		return m.openPageForm(e)
	case a.Kind != halyard.KindSubmit:
		to, ok := m.res.Fill(a, e.subject, "")
		if !ok {
			m.status = "Nothing to open."
			return nil
		}
		return m.navigate(to)
	}
	// A plain submit, a field submit and the twin of a drag send no values;
	// a server that needs some answers needs_input (spec 6.4, 7.2).
	return m.submit(e, "", nil)
}

// openPageForm opens the dialog over the inputs of the page form that
// form action e runs on (spec 6.5).
func (m *Model) openPageForm(e entry) tea.Cmd {
	inputs, ok := formInputs(m.res, e.subject)
	if !ok {
		m.status = "This action is not available."
		return nil
	}
	m.form = newForm(e, inputs, -1)
	m.form.form = e.subject
	return m.form.focusCmd()
}

// formEntry returns the action enter runs on input block or form id: the
// sole main action of its form, else its sole action (spec 6.5).
func (m *Model) formEntry(id string) (entry, bool) {
	form := id
	if !action.IsForm(m.markup(id)) {
		form = m.formOf(id)
	}
	if form == "" {
		return entry{}, false
	}
	var acts, main []*halyard.Action
	for _, a := range m.res.MarkupActions(form) {
		if m.res.IsFormAction(a, form) {
			acts = append(acts, a)
			if a.Weight == "main" {
				main = append(main, a)
			}
		}
	}
	switch {
	case len(main) == 1:
		return entry{a: main[0], subject: form}, true
	case len(acts) == 1:
		return entry{a: acts[0], subject: form}, true
	}
	return entry{}, false
}

// formOf returns the outermost form markup around id, or "".
func (m *Model) formOf(id string) string {
	found := ""
	for _, p := range m.ancestors(id) {
		if action.IsForm(m.markup(p)) {
			found = p
		}
	}
	return found
}

func formatTime(sp vocab.Period, t time.Time) string {
	if sp.DateOnly {
		return t.Format(time.DateOnly)
	}
	return t.Format(time.RFC3339)
}

func (m *Model) openDropForm(e entry) tea.Cmd {
	targets := m.res.DropTargets(e.a.ID, e.subject)
	if len(targets) == 0 {
		m.status = "There is nowhere to move this."
		return nil
	}
	in := input{Name: "target", Label: "To", Type: "choice", Required: true}
	for _, t := range targets {
		in.Choices = append(in.Choices, baseline.Choice{Value: t, Label: m.markupTitle(t)})
	}
	// The twin asks for the target only (spec 6.4); a manual order then
	// puts the block last (vocabulary 3).
	m.form = newForm(e, []input{in}, 0)
	return m.form.focusCmd()
}

func (m *Model) markupTitle(id string) string {
	mk := m.markup(id)
	if mk == nil {
		return id
	}
	title := mk.Name()
	if p := m.markup(m.parentOf(id)); p != nil {
		title = p.Name() + " / " + title
	}
	return title
}

// submit sends the action and shows its optimistic change until the
// outcome arrives.
func (m *Model) submit(e entry, target string, values map[string]any) tea.Cmd {
	if m.gone != nil {
		m.status = "This page is no longer available."
		return nil
	}
	a := e.a
	s := halyard.Submit{Path: m.confirmed.Path, Position: m.confirmed.Position, Action: a.ID,
		Subject: e.subject, Target: target, Field: e.field, Values: values,
		Preconditions: m.res.Preconditions(a, e.subject)}
	m.nextOp++
	id := m.nextOp
	m.pending = append(m.pending, inFlight{id: id, submit: s})
	m.recompute()
	m.problems = nil
	m.status = "Sending " + a.Label
	gen, c, ctx := m.gen, m.c, m.ctx
	return func() tea.Msg {
		out, err := c.Submit(ctx, &s)
		return outcomeMsg{gen: gen, op: id, entry: e, out: out, err: err}
	}
}

func (m *Model) onOutcome(msg outcomeMsg) tea.Cmd {
	if msg.gen != m.gen {
		return nil
	}
	m.dropPending(msg.op)
	if msg.err != nil {
		m.recompute()
		m.problems = []halyard.Problem{{Code: halyard.CodeUnavailable, Detail: msg.err.Error()}}
		m.status = "Not sent; nothing changed."
		return nil
	}
	out := msg.out
	m.wantFocus = out.Focus
	var cmd tea.Cmd
	switch {
	case out.Frame != nil:
		cmd = m.applyFrame(out.Frame)
	case out.Outcome == halyard.Stored:
		cmd = m.reload()
	}
	m.recompute()
	m.takeFocus()
	if m.gone != nil {
		return nil
	}
	if to, ok := action.NeedsInput(out); ok {
		// The server asks for more input: its page opens; the refusal is
		// no error (spec 7.2).
		m.problems = nil
		m.status = "More input needed: " + msg.entry.a.Label
		return tea.Batch(cmd, m.navigate(to))
	}
	if out.Outcome == halyard.Stored {
		m.problems = out.Warnings
		m.status = "Saved: " + msg.entry.a.Label
		if msg.entry.a.To != "" && out.To != "" {
			return m.navigate(out.To)
		}
	} else {
		m.problems = out.Refused
		m.status = "Refused: " + msg.entry.a.Label + " (undone)"
	}
	return cmd
}

type pick struct {
	block   string
	targets []string
	actions []*halyard.Action
	idx     int
}

func (m *Model) startPick() {
	id := m.focus
	if m.block(id) == nil {
		return
	}
	p := &pick{block: id}
	for _, a := range m.res.BlockActions(id) {
		if a.Scope.Level != halyard.LevelGesture || a.Scope.Gesture != halyard.GestureDrop {
			continue
		}
		for _, t := range m.res.DropTargets(a.ID, id) {
			if !slices.Contains(p.targets, t) {
				p.targets = append(p.targets, t)
				p.actions = append(p.actions, a)
			}
		}
	}
	if len(p.targets) == 0 {
		m.status = "This cannot be moved."
		return
	}
	from := m.parentOf(id)
	for i, t := range p.targets {
		if t != from {
			p.idx = i
			break
		}
	}
	m.pick = p
	m.status = "Moving " + m.title(id) + ": arrows choose, enter drops, esc cancels"
}

func (m *Model) pickKey(k string) tea.Cmd {
	p := m.pick
	n := len(p.targets)
	switch k {
	case "left", "up", "shift+tab":
		p.idx = (p.idx - 1 + n) % n
	case "right", "down", "tab":
		p.idx = (p.idx + 1) % n
	case "esc":
		m.pick, m.status = nil, ""
	case "enter", " ":
		m.pick = nil
		e := entry{a: p.actions[p.idx], subject: p.block}
		target := p.targets[p.idx]
		m.focus = p.block
		var values map[string]any
		if vocab.ManualOrder(e.a) {
			// The picked card goes last in the target lane (vocabulary 3).
			values = map[string]any{"before": ""}
		}
		return m.submit(e, target, values)
	}
	return nil
}

var dragKeys = map[string]struct {
	mode  string
	delta int
}{
	"<": {vocab.DragModeMove, -1}, ">": {vocab.DragModeMove, 1},
	"[": {vocab.DragModeEnd, -1}, "]": {vocab.DragModeEnd, 1},
	"{": {vocab.DragModeStart, -1}, "}": {vocab.DragModeStart, 1},
}

// dragKey moves or resizes the focused bar by one day with the drag action
// whose mode matches the key.
func (m *Model) dragKey(k string) (tea.Cmd, bool) {
	dk, ok := dragKeys[k]
	b := m.block(m.focus)
	if !ok || b == nil {
		return nil, false
	}
	var act *halyard.Action
	for _, a := range m.res.BlockActions(b.ID) {
		if d, ok := vocab.ActionDrag(a); ok && a.Scope.Gesture == halyard.GestureDrag && d.Mode == dk.mode {
			act = a
			break
		}
	}
	if act == nil {
		return nil, false
	}
	if m.isPending(b.ID) {
		m.status = "Waiting for the server."
		return nil, true
	}
	sp, ok := vocab.BlockPeriod(b)
	if !ok {
		return nil, true
	}
	step := 24 * time.Hour * time.Duration(dk.delta)
	if dk.mode != vocab.DragModeEnd {
		sp.Start = sp.Start.Add(step)
	}
	if dk.mode != vocab.DragModeStart {
		sp.End = sp.End.Add(step)
	}
	if sp.End.Before(sp.Start) {
		return nil, true
	}
	return m.submit(entry{a: act, subject: b.ID}, "", map[string]any{
		"start": formatTime(sp, sp.Start), "end": formatTime(sp, sp.End)}), true
}
