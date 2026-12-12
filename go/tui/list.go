package tui

import (
	"strings"

	"github.com/charmbracelet/x/ansi"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
)

// fieldKeys maps a field of block id to the keys of its field actions.
func (m *Model) fieldKeys(id, field string) string {
	var ks []string
	for _, a := range m.res.FieldActions(id, field) {
		if a.Key != "" {
			ks = append(ks, a.Key)
		}
	}
	if len(ks) == 0 {
		return ""
	}
	return stDim.Render(" [" + strings.Join(ks, ",") + "]")
}

func (m *Model) fieldLines(b *halyard.Block, indent string) []string {
	var out []string
	for _, f := range props(b).Fields {
		if f.Value == "" {
			continue
		}
		line := indent + pad(f.Label+":", 12) + " " + f.Value
		if f.Field != "" {
			line += m.fieldKeys(b.ID, f.Field)
			for _, p := range m.problemsFor(b.ID, f.Field) {
				line += "  " + stWarn.Render("! "+problemText(p))
			}
		}
		out = append(out, line)
	}
	return out
}

func (m *Model) blockTitleLine(b *halyard.Block) string {
	line := toneDot(props(b).Tone) + " "
	if k := props(b).Key; k != "" {
		line += stDim.Render(k) + " "
	}
	line += blockLabel(b)
	if m.isPending(b.ID) {
		line += stPending.Render("  ⋯ sending")
	}
	if ps := m.problemsFor(b.ID, ""); len(ps) > 0 {
		line += "  " + stWarn.Render("! "+problemText(ps[0]))
	}
	return line
}

func (m *Model) viewList() ([]string, int) {
	var lines []string
	focus := 0
	var walk func(n *page.Node, depth int)
	walk = func(n *page.Node, depth int) {
		ind := strings.Repeat("  ", depth)
		for _, c := range n.Children {
			id := nodeID(c)
			if id == m.focus {
				focus = len(lines)
			}
			if c.Markup != nil && isLayout(c.Markup) {
				walk(c, depth)
				continue
			}
			if c.Markup != nil {
				t := ind + "▾ " + markupLabel(c.Markup) + countText(c.Markup, -1)
				line := highlight(stBold.Render(t), id == m.focus, ansi.StringWidth(t)+1)
				if hints := m.keyHints(m.markupEntries(id)); hints != "" {
					line += "  " + stDim.Render(hints)
				}
				lines = append(lines, line)
				if len(c.Children) == 0 {
					lines = append(lines, ind+stDim.Render("  (empty)"))
				}
				walk(c, depth+1)
				if action.IsForm(c.Markup) {
					lines = append(lines, m.formActionLine(id, ind+"  ")...)
				}
				continue
			}
			b := c.Block
			if b.Type == baseline.TypeInputV1 {
				lines = append(lines, highlight(ind+m.inputLine(b), id == m.focus, m.width))
				continue
			}
			title := ind + m.blockTitleLine(b)
			lines = append(lines, highlight(title, id == m.focus, m.width))
			lines = append(lines, m.fieldLines(b, ind+"    ")...)
			if t := props(b).Text; t != "" {
				lines = append(lines, ind+"    "+stDim.Render("> "+t))
			}
		}
	}
	walk(m.res.Root(), 0)
	lines = append(lines, m.linkLines(true)...)
	return lines, focus
}

// inputLine draws an input block (spec 6.5): its label, the value from
// the server and its help. Enter opens the form's dialog.
func (m *Model) inputLine(b *halyard.Block) string {
	line := "• " + inputLabel(b)
	in, _, ok := baseline.DecodeInputV1(b.Props)
	if !ok {
		return line
	}
	if in.Required {
		line += "*"
	}
	if vs := action.InputPairs(in); len(vs) > 0 {
		line += ": " + strings.Join(vs, ", ")
	}
	if in.Help != "" {
		line += "  " + stDim.Render(in.Help)
	}
	for _, p := range m.problemsFor(b.ID, "") {
		line += "  " + stWarn.Render("! "+problemText(p))
	}
	return line
}

// formActionLine lists the form actions scoped to form id after its last
// block (spec 6.5). Others are listed where their scope places them.
func (m *Model) formActionLine(id, indent string) []string {
	var labels []string
	for _, a := range m.res.MarkupActions(id) {
		if action.FormOf(a) == id {
			labels = append(labels, "[ "+a.Label+" ]")
		}
	}
	if len(labels) == 0 {
		return nil
	}
	return []string{indent + stDim.Render(strings.Join(labels, " ")+"  enter fills in the form")}
}

// linkLines lists links whose ends are on the page; with all false only
// those touching the focus.
func (m *Model) linkLines(all bool) []string {
	var out []string
	for i := range m.view.Links {
		l := &m.view.Links[i]
		if m.block(l.From) == nil || m.block(l.To) == nil {
			continue
		}
		if !all && l.From != m.focus && l.To != m.focus {
			continue
		}
		name := l.Name()
		if !draws(l.Kind) {
			name += stUnsupported.Render(" (unsupported " + l.Kind + ")")
		}
		out = append(out, stDim.Render("link "+name+": "+m.title(l.From)+" -> "+m.title(l.To)))
	}
	return out
}
