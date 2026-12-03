package tui

import (
	"strings"

	"github.com/charmbracelet/x/ansi"
	halyard "github.com/sourcehaven-bv/halyard/go"

	"github.com/sourcehaven-bv/halyard-components/go/vocab"
)

func (m *Model) viewItem() ([]string, int) {
	var lines []string
	focus := 0
	root := m.res.Root()
	for _, c := range root.Children {
		id := nodeID(c)
		if id == m.focus {
			focus = len(lines)
		}
		switch {
		case c.Block != nil && c.Block.Type == vocab.TypeHeader:
			lines = append(lines, m.headerLines(c.Block)...)
		case c.Block != nil:
			lines = append(lines, m.itemBlockLines(c.Block, "")...)
		default:
			lines = append(lines, m.sectionLines(c, "", &focus, len(lines))...)
		}
	}
	return lines, focus
}

func (m *Model) headerLines(b *halyard.Block) []string {
	sel := b.ID == m.focus
	t := toneDot(b.Props) + " " + stBold.Render(strings.TrimSpace(vocab.Key(b.Props)+"  "+b.Props.Title()))
	if bs := vocab.Badges(b.Props); len(bs) > 0 {
		t += stDim.Render("  [" + strings.Join(bs, "] [") + "]")
	}
	if m.isPending(b.ID) {
		t += stPending.Render("  ⋯ sending")
	}
	out := []string{highlight(t, sel, m.width)}
	out = append(out, m.fieldLines(b, "    ")...)
	var acts []string
	for _, a := range m.res.BlockActions(b.ID) {
		if a.Submit {
			acts = append(acts, actionHint(a))
		}
	}
	if len(acts) > 0 {
		out = append(out, "    "+strings.Join(acts, "  "))
	}
	for _, p := range m.problemsFor(b.ID, "") {
		if !strings.HasPrefix(p.Path, "/fields/") {
			out = append(out, "    "+stWarn.Render("! "+problemText(p)))
		}
	}
	return append(out, "")
}

func (m *Model) sectionLines(n *halyard.Node, ind string, focus *int, base int) []string {
	id := nodeID(n)
	title := orID(n.Markup.Props.Title(), id)
	var head string
	if n.Markup.Kind == vocab.KindPart {
		head = ind + "── " + title + countText(n.Markup.Props, -1)
	} else {
		head = ind + "━━ " + strings.ToUpper(title) + " " + strings.Repeat("━", max(m.width-ansi.StringWidth(ind+title)-5, 0))
	}
	head = highlight(stBold.Render(head), id == m.focus, m.width)
	if hints := m.keyHints(m.markupEntries(id)); hints != "" {
		head = ansi.Truncate(head, m.width-ansi.StringWidth(hints)-2, "") + "  " + stDim.Render(hints)
	}
	lines := []string{head}
	if len(n.Children) == 0 {
		lines = append(lines, ind+stDim.Render("   (none)"))
	}
	for _, c := range n.Children {
		if nodeID(c) == m.focus {
			*focus = base + len(lines)
		}
		if c.Markup != nil {
			lines = append(lines, m.sectionLines(c, ind+"  ", focus, base+len(lines))...)
			continue
		}
		lines = append(lines, m.itemBlockLines(c.Block, ind+"  ")...)
	}
	if n.Markup.Kind != vocab.KindPart {
		lines = append(lines, "")
	}
	return lines
}

func (m *Model) itemBlockLines(b *halyard.Block, ind string) []string {
	sel := b.ID == m.focus
	if b.Type == vocab.TypeText {
		out := []string{}
		if t := b.Props.Title(); t != "" {
			out = append(out, highlight(ind+stBold.Render(t), sel, m.width))
			sel = false
		}
		for _, l := range wrap(b.Props.Text(), m.width-len(ind)-2) {
			out = append(out, highlight(ind+l, sel, m.width))
			sel = false
		}
		return out
	}
	line := ind + m.blockTitleLine(b)
	var vals []string
	for _, f := range b.Props.Fields() {
		if f.Value != "" {
			vals = append(vals, f.Label+": "+f.Value)
		}
	}
	if len(vals) > 0 {
		line += stDim.Render("  · " + strings.Join(vals, " · "))
	}
	return []string{highlight(line, sel, m.width)}
}

func wrap(s string, w int) []string {
	if w < 10 {
		w = 10
	}
	var out []string
	for _, para := range strings.Split(s, "\n") {
		line := ""
		for _, word := range strings.Fields(para) {
			if line != "" && ansi.StringWidth(line)+1+ansi.StringWidth(word) > w {
				out = append(out, line)
				line = ""
			}
			if line != "" {
				line += " "
			}
			line += word
		}
		out = append(out, line)
	}
	return out
}
