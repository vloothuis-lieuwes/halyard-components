package tui

import (
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/charmbracelet/bubbles/cursor"
	"github.com/charmbracelet/bubbles/textinput"
	tea "github.com/charmbracelet/bubbletea"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
)

// input is one row of the form dialog: an input block of a page form, or
// the synthetic drop-target choice.
type input struct {
	Name     string
	Label    string
	Type     string
	Required bool
	Readonly bool
	Value    any
	Choices  []baseline.Choice
}

// formInputs returns the dialog rows of form id's input blocks (spec 6.5),
// starting from their initial values.
func formInputs(r *action.Resolver, id string) ([]input, bool) {
	fis, ok := r.Form(id)
	if !ok {
		return nil, false
	}
	out := make([]input, 0, len(fis))
	for _, fi := range fis {
		out = append(out, input{Name: fi.In.Name, Label: fi.Block.Name(), Type: fi.In.Input, Required: fi.In.Required,
			Readonly: fi.In.Readonly && fi.In.Input != action.InputFile, Value: action.InitialValue(fi.In), Choices: fi.In.Choices})
	}
	return out, true
}

// form asks for the inputs of a page form, or for a drop target.
// targetInput is the index of the synthetic drop-target choice, or -1.
// form is the id of the page form whose action e runs, or "".
type form struct {
	e           entry
	form        string
	inputs      []input
	text        []textinput.Model
	choice      []int
	multi       []map[int]bool
	on          []bool
	idx         int
	targetInput int
	target      string
	err         string
}

func newForm(e entry, inputs []input, targetInput int) *form {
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
			vals, _ := in.Value.([]string)
			for j, c := range in.Choices {
				if slices.Contains(vals, c.Value) {
					f.multi[i][j] = true
				}
			}
		case "boolean":
			f.on[i], _ = in.Value.(bool)
		default:
			if s, _ := in.Value.(string); s != "" {
				ti.SetValue(s)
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
	if f.inputs[i].Readonly {
		return false
	}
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
		if i == f.targetInput || in.Readonly {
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
			if _, err := strconv.ParseFloat(s, 64); err != nil {
				return nil, in.Label + " must be a number."
			}
			out[in.Name] = s
		default:
			s := f.text[i].Value()
			if in.Required && strings.TrimSpace(s) == "" {
				return nil, in.Label + " is required."
			}
			out[in.Name] = s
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
		return m.send(f)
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
		return m.sendValues(f, vals)
	case "left", "right":
		if f.inputs[i].Readonly {
			return nil
		}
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
		if f.inputs[i].Readonly {
			return nil
		}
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

// send runs the dialog's action with no values of its own.
func (m *Model) send(f *form) tea.Cmd {
	return m.sendValues(f, nil)
}

// sendValues runs the dialog's action with what the user entered: for a
// page form, the query of an open form action or the form's values for a
// submit form action (spec 6.5); for a drop, the chosen target.
func (m *Model) sendValues(f *form, vals map[string]any) tea.Cmd {
	if f.form == "" {
		return m.submit(f.e, f.targetValue(), nil)
	}
	if f.e.a.Kind == halyard.KindOpen {
		path, err := m.res.Query(f.e.a, f.form, vals)
		switch {
		case errors.Is(err, action.ErrTooLong):
			m.status = "The input is too long."
			return nil
		case errors.Is(err, action.ErrRequired):
			m.status = "Fill in the required fields."
			return nil
		case err != nil:
			m.status = "This action is not available."
			return nil
		}
		return m.navigate(path)
	}
	values, err := m.res.FormValues(f.form, vals)
	if err != nil {
		m.status = "Fill in the required fields."
		return nil
	}
	return m.submit(f.e, "", values)
}
