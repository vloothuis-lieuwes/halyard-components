package tui

import (
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/charmbracelet/bubbles/cursor"
	"github.com/charmbracelet/bubbles/textinput"
	tea "github.com/charmbracelet/bubbletea"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// form asks for an action's inputs. targetInput is the index of the
// synthetic drop-target choice, or -1.
type form struct {
	e           entry
	inputs      []halyard.Input
	text        []textinput.Model
	choice      []int
	multi       []map[int]bool
	on          []bool
	idx         int
	targetInput int
	target      string
	err         string
}

func newForm(e entry, inputs []halyard.Input, targetInput int) *form {
	f := &form{e: e, inputs: inputs, targetInput: targetInput}
	for _, in := range inputs {
		ti := textinput.New()
		ti.Prompt = ""
		ti.CharLimit = 2000
		ti.Cursor.SetMode(cursor.CursorStatic)
		f.choice = append(f.choice, 0)
		f.multi = append(f.multi, map[int]bool{})
		f.on = append(f.on, false)
		i := len(f.text)
		switch in.Type {
		case "choice":
			for j, c := range in.Choices {
				if c.Value == fmt.Sprint(in.Value) {
					f.choice[i] = j
				}
			}
		case "multichoice":
			vals, _ := in.Value.([]any)
			for j, c := range in.Choices {
				if slices.ContainsFunc(vals, func(v any) bool { return fmt.Sprint(v) == c.Value }) {
					f.multi[i][j] = true
				}
			}
		case "boolean":
			f.on[i], _ = in.Value.(bool)
		default:
			if in.Value != nil {
				ti.SetValue(fmt.Sprint(in.Value))
			}
		}
		f.text = append(f.text, ti)
	}
	return f
}

func (f *form) kind(i int) string {
	switch t := f.inputs[i].Type; t {
	case "choice", "multichoice", "boolean", "number", "date", "longtext":
		if (t == "choice" || t == "multichoice") && len(f.inputs[i].Choices) == 0 {
			return "text"
		}
		return t
	}
	return "text"
}

func (f *form) typed(i int) bool {
	switch f.kind(i) {
	case "choice", "multichoice", "boolean":
		return false
	}
	return true
}

func (f *form) focusCmd() tea.Cmd {
	for i := range f.text {
		f.text[i].Blur()
	}
	if len(f.inputs) == 0 || !f.typed(f.idx) {
		return nil
	}
	return f.text[f.idx].Focus()
}

func (f *form) values() (map[string]any, string) {
	out := map[string]any{}
	for i, in := range f.inputs {
		if i == f.targetInput {
			continue
		}
		switch f.kind(i) {
		case "choice":
			out[in.Name] = in.Choices[f.choice[i]].Value
		case "multichoice":
			var vs []string
			for j, c := range in.Choices {
				if f.multi[i][j] {
					vs = append(vs, c.Value)
				}
			}
			if in.Required && len(vs) == 0 {
				return nil, in.Label + " needs at least one choice."
			}
			out[in.Name] = vs
		case "boolean":
			out[in.Name] = f.on[i]
		case "number":
			s := strings.TrimSpace(f.text[i].Value())
			if s == "" {
				if in.Required {
					return nil, in.Label + " is required."
				}
				continue
			}
			n, err := strconv.ParseFloat(s, 64)
			if err != nil {
				return nil, in.Label + " must be a number."
			}
			out[in.Name] = n
		default:
			s := f.text[i].Value()
			if in.Required && strings.TrimSpace(s) == "" {
				return nil, in.Label + " is required."
			}
			if s != "" || in.Required {
				out[in.Name] = s
			}
		}
	}
	return out, ""
}

func (f *form) targetValue() string {
	if f.targetInput >= 0 {
		in := f.inputs[f.targetInput]
		return in.Choices[f.choice[f.targetInput]].Value
	}
	return f.target
}

func (m *Model) formKey(msg tea.KeyMsg) tea.Cmd {
	f := m.form
	if len(f.inputs) == 0 {
		m.form = nil
		return m.submit(f.e, f.targetValue(), nil)
	}
	i := f.idx
	switch k := msg.String(); k {
	case "esc":
		m.form = nil
		m.status = "Cancelled."
		return nil
	case "tab", "down":
		f.idx = (i + 1) % len(f.inputs)
		return f.focusCmd()
	case "shift+tab", "up":
		f.idx = (i - 1 + len(f.inputs)) % len(f.inputs)
		return f.focusCmd()
	case "enter":
		vals, problem := f.values()
		if problem != "" {
			f.err = problem
			return nil
		}
		m.form = nil
		return m.submit(f.e, f.targetValue(), vals)
	case "left", "right":
		if n := len(f.inputs[i].Choices); f.kind(i) == "choice" || f.kind(i) == "multichoice" {
			d := 1
			if k == "left" {
				d = -1
			}
			f.choice[i] = (f.choice[i] + d + n) % n
			return nil
		}
		if f.kind(i) == "boolean" {
			f.on[i] = !f.on[i]
			return nil
		}
	case " ":
		switch f.kind(i) {
		case "multichoice":
			f.multi[i][f.choice[i]] = !f.multi[i][f.choice[i]]
			return nil
		case "boolean":
			f.on[i] = !f.on[i]
			return nil
		case "choice":
			f.choice[i] = (f.choice[i] + 1) % len(f.inputs[i].Choices)
			return nil
		}
	}
	if !f.typed(i) {
		return nil
	}
	var cmd tea.Cmd
	f.text[i], cmd = f.text[i].Update(msg)
	return cmd
}

func (f *form) lines(m *Model) []string {
	head := f.e.label(m)
	if t := m.title(f.e.subject); f.e.subject != "" {
		head += " (" + t + ")"
	}
	out := []string{stBold.Render("┌ " + head)}
	for i, in := range f.inputs {
		label := in.Label
		if in.Required {
			label += "*"
		}
		var v string
		switch f.kind(i) {
		case "choice":
			v = "‹ " + in.Choices[f.choice[i]].Label + " ›"
		case "multichoice":
			var parts []string
			for j, c := range in.Choices {
				mark := "[ ]"
				if f.multi[i][j] {
					mark = "[x]"
				}
				if j == f.choice[i] {
					mark = ">" + mark
				}
				parts = append(parts, mark+" "+c.Label)
			}
			v = strings.Join(parts, "  ")
		case "boolean":
			v = "[ ]"
			if f.on[i] {
				v = "[x]"
			}
		default:
			v = f.text[i].View()
		}
		mark := "│ "
		if i == f.idx {
			mark = stTarget.Render("▶ ")
		}
		out = append(out, mark+pad(label, 16)+" "+v)
	}
	hint := "└ enter send · tab next · ←/→ choose · space toggle · esc cancel"
	if f.err != "" {
		hint += "  " + stWarn.Render(f.err)
	}
	return append(out, hint)
}
