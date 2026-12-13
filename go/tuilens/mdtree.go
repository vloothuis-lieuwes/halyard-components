package tuilens

import (
	"fmt"
	"strings"
	"unicode/utf8"

	"charm.land/lipgloss/v2"
	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	extast "github.com/yuin/goldmark/extension/ast"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

// Markdown in the terminal (vocabulary 12). The source is parsed once,
// with the GFM extensions servers match quotes with (tables, strike-
// through, task lists), into lines of runs. The drawn text, the marks
// (vocabulary 12.2) and the passage of a quote selection (core 6.4) all
// come from these lines, so they cannot differ.

// mdParser parses CommonMark with GFM tables, strike-through and tasks.
var mdParser = goldmark.New(goldmark.WithExtensions(extension.Table, extension.Strikethrough, extension.TaskList)).Parser()

// mdPlainParser leaves tables out, for sources with a table too wide to
// parse fast (see wideTable).
var mdPlainParser = goldmark.New(goldmark.WithExtensions(extension.Strikethrough, extension.TaskList)).Parser()

// maxColumns is the widest table drawn as a table. GFM pads every row to
// the header's columns, so the parse grows with columns times rows.
const maxColumns = 64

// wideTable reports whether src may have a table delimiter row of more
// than maxColumns columns: a line with more pipes than that and a dash.
// It does not parse the line, so a row inside a quote or list counts too.
func wideTable(src string) bool {
	for _, l := range strings.Split(src, "\n") {
		if strings.Count(l, "|") > maxColumns && strings.Contains(l, "-") {
			return true
		}
	}
	return false
}

// mdFlags are the inline styles of a run.
type mdFlags uint8

const (
	fBold mdFlags = 1 << iota
	fItalic
	fCode
	fLink
	fDel
	fHead
)

// style draws flags as a lipgloss style.
func (f mdFlags) style() lipgloss.Style {
	st := lipgloss.NewStyle()
	if f&(fBold|fHead) != 0 {
		st = st.Bold(true)
	}
	if f&fHead != 0 {
		st = st.Inherit(stHead)
	}
	if f&fItalic != 0 {
		st = st.Italic(true)
	}
	if f&fCode != 0 {
		st = st.Inherit(stCode)
	}
	if f&fLink != 0 {
		st = st.Inherit(stLink)
	}
	if f&fDel != 0 {
		st = st.Inherit(stDel)
	}
	return st
}

// mdRun is a piece of a line.
type mdRun struct {
	text string
	// src is the byte offset of text in the source, or -1 where the text
	// is not the source as it is, such as an escape, or where marks are
	// never drawn, such as code.
	src   int
	extra bool // drawn, but not displayed text: a link target, raw HTML
	flags mdFlags
	// image is the server path of an image; text is then its alt text.
	image string
}

type lineKind uint8

const (
	lineText lineKind = iota
	lineCode
	lineRule
	lineBlank
)

// mdLine is a paragraph, heading, list item, table row or code line.
type mdLine struct {
	kind lineKind
	// lead is drawn before the line, hang before its wrapped parts; plain
	// and styled.
	lead, hang     string
	leadSt, hangSt string
	runs           []mdRun
}

// mdBuild walks the tree into lines.
type mdBuild struct {
	src   []byte
	lines []mdLine
	cur   *mdLine
	table bool // in a table, where no image is drawn
}

// prefix is the lead and hang of a block, plain and styled.
type prefix struct{ lead, hang, leadSt, hangSt string }

// maxCells caps the cells drawn per table row. GFM pads every row to
// the header's columns, so a wide header would otherwise multiply the
// work and the output.
const maxCells = 16

// plainText is the text of n's inline children, such as an image's alt
// text.
func plainText(n ast.Node, src []byte) string {
	var sb strings.Builder
	_ = ast.Walk(n, func(c ast.Node, entering bool) (ast.WalkStatus, error) {
		if t, ok := c.(*ast.Text); ok && entering {
			sb.Write(t.Segment.Value(src))
		}
		return ast.WalkContinue, nil
	})
	return sb.String()
}

// maxPrefix caps the cells that nested quotes and lists put before a
// line. Deeper levels draw at the same indent, so deep nesting neither
// pushes text off the screen nor repeats a wide prefix on every line.
const maxPrefix = 16

func (p prefix) add(lead, hang, leadSt, hangSt string) prefix {
	if lipgloss.Width(p.lead+lead) > maxPrefix || lipgloss.Width(p.hang+hang) > maxPrefix {
		return p
	}
	return prefix{p.lead + lead, p.hang + hang, p.leadSt + leadSt, p.hangSt + hangSt}
}

// rest is the prefix of the blocks after the first in a container.
func (p prefix) rest() prefix { return prefix{p.hang, p.hang, p.hangSt, p.hangSt} }

// parseMarkdown parses src, cleaned and cut to maxMarkdown, into lines.
// Closed HTML comments are left out; other raw HTML shows as Extra text.
func parseMarkdown(src string) []mdLine {
	src = tui.Clean(tui.Clip(src, maxMarkdown))
	b := &mdBuild{src: []byte(src)}
	p := mdParser
	if wideTable(src) {
		p = mdPlainParser
	}
	doc := p.Parse(text.NewReader(b.src), parser.WithContext(parser.NewContext()))
	first := true
	for c := doc.FirstChild(); c != nil; c = c.NextSibling() {
		n := len(b.lines)
		if !first {
			b.lines = append(b.lines, mdLine{kind: lineBlank})
		}
		b.block(c, prefix{}, 0)
		if len(b.lines) == n+1 && !first {
			// The block drew nothing, such as a comment.
			b.lines = b.lines[:n]
			continue
		}
		first = false
	}
	return b.lines
}

func (b *mdBuild) open(p prefix, kind lineKind) {
	b.lines = append(b.lines, mdLine{kind: kind, lead: p.lead, hang: p.hang, leadSt: p.leadSt, hangSt: p.hangSt})
	b.cur = &b.lines[len(b.lines)-1]
}

// run adds r to the open line. Its text is cleaned here, after escapes
// and references are resolved, so "&#27;" cannot reach the terminal as
// an escape. Text that cleaning changes gets no source offset.
func (b *mdBuild) run(r mdRun) {
	if t := tui.Line(r.text); t != r.text {
		r.text, r.src = t, -1
	}
	if r.text != "" {
		b.cur.runs = append(b.cur.runs, r)
	}
}

// block adds the lines of block n.
func (b *mdBuild) block(n ast.Node, p prefix, flags mdFlags) {
	switch n := n.(type) {
	case *ast.Paragraph, *ast.TextBlock:
		b.open(p, lineText)
		b.inlines(n, flags, p)
	case *ast.Heading:
		b.open(p, lineText)
		b.inlines(n, flags|fHead, p)
	case *ast.ThematicBreak:
		b.open(p, lineRule)
	case *ast.FencedCodeBlock, *ast.CodeBlock:
		lines := n.Lines()
		cp := p.add("  ", "  ", "  ", "  ")
		for i := 0; i < lines.Len(); i++ {
			seg := lines.At(i)
			b.open(cp, lineCode)
			b.run(mdRun{text: strings.TrimRight(string(seg.Value(b.src)), "\r\n"), src: -1, flags: flags | fCode})
		}
	case *ast.Blockquote:
		bar := stDim.Render("│ ")
		q := p.add("│ ", "│ ", bar, bar)
		for c, i := n.FirstChild(), 0; c != nil; c, i = c.NextSibling(), i+1 {
			if i > 0 {
				q = q.rest()
			}
			b.block(c, q, flags|fItalic)
		}
	case *ast.List:
		num := n.Start
		for item := n.FirstChild(); item != nil; item = item.NextSibling() {
			marker := "• "
			if n.IsOrdered() {
				marker = fmt.Sprintf("%d%c ", num, n.Marker)
				num++
			}
			if box, ok := taskBox(item, b.src); ok {
				marker = box
			}
			pad := strings.Repeat(" ", lipgloss.Width(marker))
			ip := p.add(marker, pad, marker, pad)
			for c, i := item.FirstChild(), 0; c != nil; c, i = c.NextSibling(), i+1 {
				if i > 0 {
					ip = ip.rest()
				}
				b.block(c, ip, flags)
			}
		}
	case *extast.Table:
		b.table = true
		defer func() { b.table = false }()
		for row := n.FirstChild(); row != nil; row = row.NextSibling() {
			rf := flags
			if _, ok := row.(*extast.TableHeader); ok {
				rf |= fBold
			}
			b.open(p, lineText)
			for cell, i := row.FirstChild(), 0; cell != nil; cell, i = cell.NextSibling(), i+1 {
				if i == maxCells {
					b.run(mdRun{text: " │ …", src: -1, extra: true})
					break
				}
				if i > 0 {
					b.run(mdRun{text: " ", src: -1})
					b.run(mdRun{text: "│ ", src: -1, extra: true})
				}
				b.inlines(cell, rf, p)
			}
		}
	case *ast.HTMLBlock:
		lines := n.Lines()
		if n.HTMLBlockType == ast.HTMLBlockType2 {
			var all strings.Builder
			for i := 0; i < lines.Len(); i++ {
				seg := lines.At(i)
				all.Write(seg.Value(b.src))
			}
			if n.HasClosure() {
				all.Write(n.ClosureLine.Value(b.src))
			}
			if strings.Contains(all.String(), "-->") {
				return // a closed comment: a writing hint, not text
			}
		}
		for i := 0; i < lines.Len(); i++ {
			seg := lines.At(i)
			b.open(p, lineText)
			b.run(mdRun{text: strings.TrimRight(string(seg.Value(b.src)), "\r\n"), src: -1, extra: true})
		}
		if n.HasClosure() {
			b.open(p, lineText)
			b.run(mdRun{text: strings.TrimRight(string(n.ClosureLine.Value(b.src)), "\r\n"), src: -1, extra: true})
		}
	default:
		for c, i := n.FirstChild(), 0; c != nil; c, i = c.NextSibling(), i+1 {
			if i > 0 {
				p = p.rest()
			}
			b.block(c, p, flags)
		}
	}
}

// taskBox returns the box of a task list item.
func taskBox(item ast.Node, src []byte) (string, bool) {
	para := item.FirstChild()
	if para == nil {
		return "", false
	}
	if box, ok := para.FirstChild().(*extast.TaskCheckBox); ok && spaced(box, src) {
		if box.IsChecked {
			return "☑ ", true
		}
		return "☐ ", true
	}
	return "", false
}

// spaced reports whether a blank follows task box cb in the source, as
// vocabulary 12.1 asks of a task item.
func spaced(cb ast.Node, src []byte) bool {
	t, ok := cb.NextSibling().(*ast.Text)
	if !ok {
		return false
	}
	at := t.Segment.Start
	return at > 0 && (src[at-1] == ' ' || src[at-1] == '\t')
}

// inlines adds the inline children of n to the open line.
func (b *mdBuild) inlines(n ast.Node, flags mdFlags, p prefix) {
	for c := n.FirstChild(); c != nil; c = c.NextSibling() {
		b.inline(c, flags, p)
	}
}

// shown is how a text segment shows: escapes and references resolved.
func shown(raw []byte) string {
	return string(util.ResolveEntityNames(util.ResolveNumericReferences(util.UnescapePunctuations(raw))))
}

func (b *mdBuild) inline(n ast.Node, flags mdFlags, p prefix) {
	switch n := n.(type) {
	case *ast.Text:
		raw := n.Segment.Value(b.src)
		s, src := shown(raw), n.Segment.Start
		if n.IsRaw() {
			s = string(raw)
		}
		if s != string(raw) || flags&fCode != 0 {
			// Marks are not drawn in code (vocabulary 12.2), and text
			// that is not the source as it is has no offset.
			src = -1
		}
		b.run(mdRun{text: s, src: src, flags: flags})
		switch {
		case n.HardLineBreak():
			b.open(p.rest(), lineText)
		case n.SoftLineBreak():
			b.run(mdRun{text: " ", src: -1, flags: flags})
		}
	case *ast.String:
		b.run(mdRun{text: string(n.Value), src: -1, flags: flags})
	case *ast.Emphasis:
		f := flags | fItalic
		if n.Level >= 2 {
			f = flags | fBold
		}
		b.inlines(n, f, p)
	case *ast.CodeSpan:
		b.inlines(n, flags|fCode, p)
	case *extast.Strikethrough:
		b.inlines(n, flags|fDel, p)
	case *ast.Link:
		b.inlines(n, flags|fLink, p)
		b.run(mdRun{text: " <" + one(string(n.Destination)) + ">", src: -1, extra: true})
	case *ast.AutoLink:
		b.run(mdRun{text: one(string(n.Label(b.src))), src: -1, flags: flags | fLink})
	case *ast.Image:
		// The web draws a picture, not its alt text: never quoted or marked.
		r := mdRun{text: "[image: " + one(plainText(n, b.src)) + "] <" + one(string(n.Destination)) + ">", src: -1, extra: true}
		if !b.table {
			r.image = imagePath(n.Destination)
		}
		b.run(r)
	case *ast.RawHTML:
		var sb strings.Builder
		for i := 0; i < n.Segments.Len(); i++ {
			seg := n.Segments.At(i)
			sb.Write(seg.Value(b.src))
		}
		if s := sb.String(); !strings.HasPrefix(s, "<!--") {
			b.run(mdRun{text: strings.ReplaceAll(s, "\n", " "), src: -1, extra: true})
		}
	case *extast.TaskCheckBox:
		// Drawn as the item's marker, unless no blank follows it: then it
		// is not a task item (vocabulary 12.1) and shows as written.
		if !spaced(n, b.src) {
			box := "[ ]"
			if n.IsChecked {
				box = "[x]"
			}
			b.run(mdRun{text: box, src: -1, flags: flags})
		}
	default:
		b.inlines(n, flags, p)
	}
}

// mdMarks returns, for each byte of src as parseMarkdown cleans it,
// whether a mark covers it, or nil when marks cannot be drawn: none, or
// a source that cleaning or the cut would change, so its offsets would
// not match (vocabulary 12.2).
func mdMarks(src string, marks []halyard.Mark) []bool {
	if len(marks) == 0 || len(src) > maxMarkdown || tui.Clean(src) != src {
		return nil
	}
	runes := []rune(src)
	depth := make([]int, len(runes)+1)
	for _, mk := range marks {
		if from, to := max(mk.Start, 0), min(mk.End, len(runes)); from < to {
			depth[from]++
			depth[to]--
		}
	}
	out := make([]bool, len(src))
	i, d := 0, 0
	for k, r := range runes {
		d += depth[k]
		for range len(string(r)) {
			out[i] = d > 0
			i++
		}
	}
	return out
}

// drawLines draws parsed lines at width, with marked bytes underlined and
// the images that im has ready; im may be nil.
func drawLines(lines []mdLine, width int, marked []bool, im *drawImages) []string {
	width = max(10, width)
	var out []string
	for _, l := range lines {
		switch l.kind {
		case lineBlank:
			out = append(out, "")
		case lineRule:
			out = append(out, l.leadSt+stDim.Render(strings.Repeat("─", max(1, min(width-lipgloss.Width(l.lead), 40)))))
		case lineCode:
			var sb strings.Builder
			for _, r := range l.runs {
				sb.WriteString(r.flags.style().Render(r.text))
			}
			out = append(out, cut(l.leadSt+sb.String(), width))
		default:
			if parts := im.split(l, width); parts != nil {
				for _, p := range parts {
					if p.image != nil {
						out = append(out, p.rows()...)
					} else {
						out = append(out, drawLines([]mdLine{p.text}, width, marked, nil)...)
					}
				}
				continue
			}
			var sb strings.Builder
			sb.WriteString(l.leadSt)
			for _, r := range l.runs {
				drawRun(&sb, r, marked)
			}
			out = append(out, wrap(sb.String(), width, l.hangSt)...)
		}
	}
	return out
}

// drawRun draws run r, underlining the parts a mark covers.
func drawRun(sb *strings.Builder, r mdRun, marked []bool) {
	st := r.flags.style()
	if r.extra {
		st = stDim
	}
	if r.src < 0 || marked == nil || r.src+len(r.text) > len(marked) {
		sb.WriteString(st.Render(r.text))
		return
	}
	start := 0
	for i := 1; i <= len(r.text); i++ {
		if i < len(r.text) && marked[r.src+i] == marked[r.src+start] {
			continue
		}
		part := r.text[start:i]
		if marked[r.src+start] {
			sb.WriteString(st.Underline(true).Render(part))
		} else {
			sb.WriteString(st.Render(part))
		}
		start = i
	}
}

// mdPassage is the passage of parsed lines (core 6.4): every line with
// text, its runs with code point offsets where marks may be drawn.
func mdPassage(src string, lines []mdLine, marksOK bool) []tui.PassageLine {
	var toRune []int
	if marksOK {
		toRune = make([]int, len(src)+1)
		n := 0
		for i := range len(src) {
			toRune[i] = n
			if i+1 == len(src) || utf8.RuneStart(src[i+1]) {
				n++
			}
		}
		toRune[len(src)] = n
	}
	var out []tui.PassageLine
	gap := false
	for _, l := range lines {
		if l.kind == lineBlank || l.kind == lineRule || len(l.runs) == 0 {
			gap = true
			continue
		}
		// The look of the block view: a blank line where it has one, and
		// each run's style.
		pl := tui.PassageLine{Lead: l.lead, Hang: l.hang, Gap: gap}
		gap = false
		for _, r := range l.runs {
			at := -1
			if marksOK && r.src >= 0 && r.src+len(r.text) <= len(src) {
				at = toRune[r.src]
			}
			run := tui.PassageRun{Text: r.text, Src: at, Extra: r.extra}
			if !r.extra {
				run.Style = r.flags.style()
			}
			pl.Runs = append(pl.Runs, run)
		}
		out = append(out, pl)
	}
	return out
}

// textPassage is the passage of a text@1 block (core 6.4): its Markdown
// as drawn, or its plain text. Marks may be drawn only where the text is
// the Markdown source and nothing was cut (vocabulary 12.2).
func textPassage(it tui.Item[vocab.TextV1]) []tui.PassageLine {
	md := it.Props.Markdown
	if md == "" {
		return tui.TextPassage(tui.Clip(it.Props.Text, 16<<10), 0)
	}
	ok := it.Props.Text == md && len(md) <= maxMarkdown && tui.Clean(md) == md
	return mdPassage(md, parseMarkdown(md), ok)
}
