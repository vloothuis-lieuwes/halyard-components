package tui

import (
	"slices"
	"time"

	tea "github.com/charmbracelet/bubbletea"
	halyard "github.com/sourcehaven-bv/halyard/go"

	"github.com/sourcehaven-bv/halyard-components/go/vocab"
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
		for _, f := range b.Props.Fields() {
			if f.Field == field {
				return f.Label
			}
		}
	}
	return field
}

func (m *Model) fieldValue(id, field string) string {
	if b := m.block(id); b != nil {
		for _, f := range b.Props.Fields() {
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
		for _, f := range b.Props.Fields() {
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
		if !a.Submit && a.To != "" && a.Scope.Level == halyard.LevelBlock {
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
	case a.Scope.Level == halyard.LevelGesture && a.Scope.Gesture == halyard.GestureDrag:
		m.form = newForm(e, m.dragInputs(e), -1)
		return m.form.focusCmd()
	case !a.Submit:
		to, ok := m.res.Fill(a, e.subject, "")
		if !ok {
			m.status = "Nothing to open."
			return nil
		}
		return m.navigate(to)
	case len(a.Form) > 0:
		m.form = newForm(e, m.prefill(e, a.Form), -1)
		return m.form.focusCmd()
	}
	return m.submit(e, "", nil)
}

func (m *Model) prefill(e entry, inputs []halyard.Input) []halyard.Input {
	out := slices.Clone(inputs)
	for i := range out {
		if e.field != "" && out[i].Name == "value" && out[i].Value == nil {
			out[i].Value = m.fieldValue(e.subject, e.field)
		}
	}
	return out
}

func (m *Model) dragInputs(e entry) []halyard.Input {
	out := slices.Clone(e.a.Form)
	b := m.block(e.subject)
	if b == nil {
		return out
	}
	sp, ok := m.span(b)
	if !ok {
		return out
	}
	for i := range out {
		switch out[i].Name {
		case "start":
			out[i].Value = formatTime(sp, sp.Start)
		case "end":
			out[i].Value = formatTime(sp, sp.End)
		}
	}
	return out
}

func formatTime(sp vocab.Span, t time.Time) string {
	if sp.DateOnly {
		return t.Format(time.DateOnly)
	}
	return t.Format(time.RFC3339)
}

func (m *Model) span(b *halyard.Block) (vocab.Span, bool) {
	if sp, ok := m.drags[b.ID]; ok {
		return sp, true
	}
	return vocab.BlockSpan(b)
}

func (m *Model) openDropForm(e entry) tea.Cmd {
	targets := m.res.DropTargets(e.a.ID, e.subject)
	if len(targets) == 0 {
		m.status = "There is nowhere to move this."
		return nil
	}
	in := halyard.Input{Name: "target", Label: "To", Type: "choice", Required: true}
	for _, t := range targets {
		in.Choices = append(in.Choices, halyard.Choice{Value: t, Label: m.markupTitle(t)})
	}
	m.form = newForm(e, append([]halyard.Input{in}, e.a.Form...), 0)
	return m.form.focusCmd()
}

func (m *Model) markupTitle(id string) string {
	mk := m.markup(id)
	if mk == nil {
		return id
	}
	title := orID(mk.Props.Title(), id)
	if p := m.markup(m.parentOf(id)); p != nil {
		title = orID(p.Props.Title(), p.ID) + " / " + title
	}
	return title
}

// submit sends the action, after showing its optimistic effect.
func (m *Model) submit(e entry, target string, values map[string]any) tea.Cmd {
	a := e.a
	s := &halyard.Submit{Path: m.confirmed.Path, Position: m.confirmed.Position, Action: a.ID,
		Subject: e.subject, Target: target, Field: e.field, Values: values,
		Preconditions: m.res.Preconditions(a, e.subject)}
	m.nextOp++
	op := pendingOp{id: m.nextOp, block: e.subject, target: target, field: e.field}
	switch {
	case a.Optimistic == "move" && target != "":
		op.kind = "move"
	case a.Optimistic == "set" && e.field != "":
		v, _ := values["value"].(string)
		op.kind, op.value = "set", v
	}
	if op.kind != "" {
		m.pending = append(m.pending, op)
		m.recompute()
	}
	m.problems = nil
	m.status = "Sending " + a.Label
	gen, c, ctx := m.gen, m.c, m.ctx
	return func() tea.Msg {
		out, err := c.Submit(ctx, s)
		return outcomeMsg{gen: gen, op: op.id, entry: e, out: out, err: err}
	}
}

func (m *Model) onOutcome(msg outcomeMsg) tea.Cmd {
	if msg.gen != m.gen {
		return nil
	}
	m.dropOp(msg.op)
	delete(m.drags, msg.entry.subject)
	if msg.err != nil {
		m.recompute()
		m.problems = []halyard.Problem{{Code: halyard.CodeUnavailable, Detail: msg.err.Error()}}
		m.status = "Not sent; nothing changed."
		return nil
	}
	out := msg.out
	var cmds []tea.Cmd
	if out.Frame != nil {
		next, err := halyard.ApplyFrame(m.confirmed, out.Frame)
		if err != nil {
			cmds = append(cmds, m.reload())
		} else {
			m.confirmed = next
		}
	}
	m.recompute()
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
	return tea.Batch(append(cmds, m.startStream())...)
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
		if len(e.a.Form) > 0 {
			m.form = newForm(e, e.a.Form, -1)
			m.form.target = target
			return m.form.focusCmd()
		}
		m.focus = p.block
		return m.submit(e, target, nil)
	}
	return nil
}

var dragKeys = map[string]struct {
	mode  string
	delta int
}{
	"<": {vocab.DragMove, -1}, ">": {vocab.DragMove, 1},
	"[": {vocab.DragEnd, -1}, "]": {vocab.DragEnd, 1},
	"{": {vocab.DragStart, -1}, "}": {vocab.DragStart, 1},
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
		if d, ok := vocab.Drag(a); ok && a.Scope.Gesture == halyard.GestureDrag && d.Mode == dk.mode {
			act = a
			break
		}
	}
	if act == nil {
		return nil, false
	}
	if _, busy := m.drags[b.ID]; busy {
		m.status = "Waiting for the server."
		return nil, true
	}
	sp, ok := m.span(b)
	if !ok {
		return nil, true
	}
	step := 24 * time.Hour * time.Duration(dk.delta)
	if dk.mode != vocab.DragEnd {
		sp.Start = sp.Start.Add(step)
	}
	if dk.mode != vocab.DragStart {
		sp.End = sp.End.Add(step)
	}
	if sp.End.Before(sp.Start) {
		return nil, true
	}
	m.drags[b.ID] = sp
	return m.submit(entry{a: act, subject: b.ID}, "", map[string]any{
		"start": formatTime(sp, sp.Start), "end": formatTime(sp, sp.End)}), true
}
