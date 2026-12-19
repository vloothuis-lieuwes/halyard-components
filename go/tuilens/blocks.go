package tuilens

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Limits from vocabulary section 13; more is cut.
const (
	maxSeries  = 32
	maxPoints  = 1000
	maxNodes   = 500
	maxEdges   = 2000
	maxHunks   = 2000
	maxLines   = 1000
	maxPeople  = 50
	maxOptions = 50
	maxFields  = 50
	maxSteps   = 50
)

// icons maps the icon names of vocabulary section 10 to symbols.
var icons = map[string]string{
	"archive": "▤", "bell": "♪", "board": "▥", "bug": "✱", "calendar": "▦",
	"chart": "▁", "clock": "◷", "dashboard": "◫", "document": "▢", "flow": "⇉",
	"folder": "▭", "home": "⌂", "inbox": "▣", "link": "⛓", "list": "≡",
	"lock": "⚿", "plus": "+", "search": "⌕", "settings": "⚙", "star": "★",
	"table": "▦", "tag": "#", "timeline": "═", "trash": "✗", "user": "☺",
	"users": "☻", "version": "≣",
}

func icon(name string) string {
	if s, ok := icons[name]; ok {
		return s
	}
	return " "
}

// headLine is "● KEY label" for card-like blocks.
func headLine(label, key, tone string) string {
	s := toneDot(tone) + " "
	if key != "" {
		s += stKey.Render(one(key)) + " "
	}
	return s + stBold.Render(label)
}

// look holds the presentation props of field values: looks, links and
// tags (vocabulary 2).
type look struct {
	looks []vocab.Look
	links []vocab.Fieldlink
	tags  []vocab.Fieldtag
}

// styled draws text v of field key with the field's look: a tone's icon
// and colour, a scale step's colours or a swatch's tag. A field without a
// look draws v as it is.
func (lk look) styled(key, v string) string {
	l, kind := vocab.LookOf(lk.looks, key)
	switch kind {
	case vocab.LookTone:
		return toneLabel(l.Tone, v)
	case vocab.LookScale:
		return scaleValue(v, *l.Scale)
	case vocab.LookColor:
		return tag(v, l.Color)
	}
	if l.Scale != nil && disp().exact() {
		// A step without colour, such as an empty cell, keeps the padding
		// of its coloured neighbours.
		return " " + v + " "
	}
	return v
}

// extra is the number of cells the look of field key adds to a value.
func (lk look) extra(key string) int {
	return lipgloss.Width(lk.styled(key, "x")) - 1
}

// value draws the value of field f: its tags, or the value text with the
// field's look and followed by the address of its link, which keeps the
// look.
// The props come from the cleaned page, so the address is safe to print;
// opening checks the raw address again (see base.links).
func (lk look) value(f baseline.Field) string {
	if ts := vocab.FieldTags(lk.tags, f.Field); len(ts) > 0 {
		parts := make([]string, len(ts))
		for i, t := range ts {
			parts[i] = tag(one(t.Label), t.Color)
		}
		return strings.Join(parts, " ")
	}
	v := lk.styled(f.Field, one(f.Value))
	if href, kind := vocab.FieldLink(lk.links, f.Field); kind != vocab.LinkNone && f.Value != "" {
		v += stDim.Render(" <" + one(href) + ">")
	}
	return v
}

// cell draws the value of field key in a table cell w wide: its tags, or
// the value text with the field's look. A link adds a ↗
// mark; its address is in the block's link list (key o).
func (lk look) cell(fs []baseline.Field, key string, w int, end bool) string {
	if ts := vocab.FieldTags(lk.tags, key); len(ts) > 0 {
		parts := make([]string, len(ts))
		for i, t := range ts {
			parts[i] = tag(one(t.Label), t.Color)
		}
		return strings.Join(parts, " ")
	}
	raw := fieldValue(fs, key)
	v := one(raw)
	if _, kind := vocab.FieldLink(lk.links, key); kind != vocab.LinkNone && raw != "" {
		v = cut(v, max(1, w-2)) + " ↗"
	}
	if end {
		v = strings.Repeat(" ", max(0, w-lipgloss.Width(v))) + v
	}
	if x := lk.extra(key); x > 0 && v != "" {
		short := cut(v, w-x)
		v = lk.styled(key, short) + strings.Repeat(" ", max(0, w-lipgloss.Width(short)-x))
	}
	return v
}

// fieldsLine joins the fields that have a value, each drawn with its
// look, tags or link.
func fieldsLine(fs []baseline.Field, labels bool, lk look) string {
	return strings.Join(fieldParts(fs, labels, lk), stDim.Render(" · "))
}

// fieldLines lays out the fields that have a value in lines of width
// cells, each starting with pre. A field is not split over lines unless it
// is wider than a line; a separator never starts a line.
func fieldLines(fs []baseline.Field, labels bool, lk look, width int, pre string) []string {
	parts := fieldParts(fs, labels, lk)
	if len(parts) == 0 {
		return nil
	}
	sep := stDim.Render(" · ")
	room := width - lipgloss.Width(pre)
	if width <= 0 || room < 10 {
		return []string{pre + strings.Join(parts, sep)}
	}
	var out []string
	line, w := "", 0
	for _, p := range parts {
		pw := lipgloss.Width(p)
		switch {
		case w == 0:
			line, w = p, pw
		case w+3+pw <= room:
			line, w = line+sep+p, w+3+pw
		default:
			out = append(out, pre+line)
			line, w = p, pw
		}
	}
	return append(out, pre+line)
}

// fieldParts draws each field that has a value, with its label when
// labels is set.
func fieldParts(fs []baseline.Field, labels bool, lk look) []string {
	var parts []string
	for i, f := range fs {
		if i == maxFields {
			break
		}
		if f.Value == "" {
			continue
		}
		v := lk.value(f)
		if labels {
			parts = append(parts, stDim.Render(one(f.Label)+": ")+v)
		} else {
			parts = append(parts, v)
		}
	}
	return parts
}

func cardLike(label, key, tone string, fs []baseline.Field, text string, width int, lk look) string {
	lines := []string{headLine(label, key, tone)}
	lines = append(lines, fieldLines(fs, true, lk, width, "  ")...)
	if text != "" {
		lines = append(lines, "  "+stDim.Render(one(text)))
	}
	return strings.Join(lines, "\n")
}

// viewRecord draws record@1 outside a lens that places it: a card with
// its key, tone, fields and text, and its dates when it has a
// span.
func viewRecord(it tui.Item[vocab.RecordV1]) string {
	p := it.Props
	s := cardLike(it.Block.Label, recordKey(p.Key), vocab.DecorTone(it.Block.Decor), p.Fields, p.Text, it.Width, recordLook(it.Block, p))
	if p.Span != nil {
		s += "\n  " + stDim.Render(one(p.Span.Start)+" → "+one(p.Span.End))
	}
	return s
}

// recordLook returns the field looks of record b: its looks@1, its links
// and its tags.
func recordLook(b *halyard.Block, p vocab.RecordV1) look {
	return look{vocab.DecorLooks(b.Decor), p.FieldLinks, p.FieldTags}
}

// viewText draws text@1: its label as a title, then its body. A title that
// is already on screen just above, or that the block does not have, is left
// out. tone@1 draws its icon before the title and colours it. surface@1
// draws a card or a well as a bar at the left, and a pill as a dot before
// the body; its tone colours the title too.
func viewText(it tui.Item[vocab.TextV1]) string {
	s, tone := surfaceOf(it.Block.Decor), vocab.DecorTone(it.Block.Decor)
	barred := s.Variant == vocab.SurfaceV1VariantCard || s.Variant == vocab.SurfaceV1VariantWell
	if barred {
		it.Width = max(10, it.Width-2)
	}
	out := textBody(it)
	if s.Variant == vocab.SurfaceV1VariantPill {
		out = toneBar(s.Tone).Render("●") + " " + out
	}
	if l := one(it.Block.Label); l != "" && !it.Titled {
		of := tone
		if toneIcon(of) == "" {
			of = s.Tone
		}
		title := stBold.Render(l)
		if toneIcon(of) != "" {
			title = toneColor(of).Bold(true).Render(l)
		}
		if toneIcon(tone) != "" {
			title = toneDot(tone) + " " + title
		}
		if out != "" {
			title += "\n" + out
		}
		out = title
	}
	if !barred {
		return out
	}
	lines := wrapHanging(out, it.Width)
	for i, l := range lines {
		lines[i] = toneBar(s.Tone).Render("┃") + " " + l
	}
	return strings.Join(lines, "\n")
}

// surfaceOf returns the first surface@1 in decor, or a plain one.
func surfaceOf(decor []halyard.Decoration) vocab.SurfaceV1 {
	for _, d := range decor {
		if d.Name == vocab.TypeSurfaceV1 {
			s, _, _ := vocab.DecodeSurfaceV1(map[string]any(d.Props))
			return s
		}
	}
	return vocab.SurfaceV1{Variant: vocab.SurfaceV1VariantPlain}
}

// textBody draws the Markdown or the plain text of text@1. Marks are
// underlined (core 3.1); on Markdown only when text is the Markdown source
// (vocabulary 12.2). The block menu lists every mark. Images of the server
// are drawn once they are loaded.
func textBody(it tui.Item[vocab.TextV1]) string {
	marks := halyard.Marks(it.Block)
	if it.Props.Markdown != "" {
		if it.Props.Text != it.Props.Markdown {
			marks = nil
		}
		return strings.Join(markedMarkdown(it.Props.Markdown, marks, it.Width, it.Images), "\n")
	}
	return tui.Marked(tui.Clip(it.Props.Text, 16<<10), marks)
}

// navEntry is what a nav@1 entry shows besides its label: its icon@1,
// its badge (the record's field values) and its tone@1.
type navEntry struct {
	icon, badge, tone string
	// short is the first word of the first field value, such as a count:
	// the badge when the label needs room.
	short string
}

// navEntryOf reads a record of a nav@1 page.
func navEntryOf(b *halyard.Block) navEntry {
	p, _, _ := vocab.DecodeRecordV1(b.Props)
	var vals []string
	for _, f := range p.Fields {
		if f.Value != "" {
			vals = append(vals, one(f.Value))
		}
	}
	e := navEntry{icon: vocab.DecorIcon(b.Decor), badge: strings.Join(vals, " · "), tone: vocab.DecorTone(b.Decor)}
	if len(vals) > 0 {
		if w := strings.Fields(vals[0]); len(w) > 0 {
			e.short = w[0]
		}
	}
	return e
}

// menuLine draws a sidebar entry: icon, label, then the badge at the end.
func menuLine(label string, p navEntry, width int, current bool) string {
	badge, text := "", p.badge
	if text != "" {
		if i := toneIcon(p.tone); i != "" {
			text = i + " " + text
		}
		badge = toneColor(p.tone).Render(text)
	}
	left := icon(p.icon) + " " + label
	// The label wins over a long badge: when the label would be cut, the
	// badge shrinks to its first value.
	if lw := lipgloss.Width(left); badge != "" && p.short != "" && p.short != p.badge && lw > width-lipgloss.Width(text)-1 {
		text = p.short
		if i := toneIcon(p.tone); i != "" {
			text = i + " " + text
		}
		badge = toneColor(p.tone).Render(text)
	}
	if current {
		left = stCurrent.Render(left)
	}
	bw := lipgloss.Width(text)
	if badge == "" {
		bw = 0
	}
	return fit(left, max(1, width-bw-1)) + " " + badge
}

func viewPlaces(it tui.Item[vocab.PlacesV1]) string {
	return switchLine(it.Block.Label, it.Props)
}

func switchLine(label string, p vocab.PlacesV1) string {
	cur := label
	if p.Selected >= 0 && int(p.Selected) < len(p.Options) && p.Selected < maxOptions {
		cur = one(p.Options[p.Selected].Label)
	}
	return stDim.Render("◂ ") + stBold.Render(cur) + stDim.Render(" ▸")
}

func viewMetric(it tui.Item[vocab.MetricV1]) string {
	p := it.Props
	tone := vocab.DecorTone(it.Block.Decor)
	c := toneColor(tone)
	s := c.Bold(true).Render(one(p.Value))
	if p.Unit != "" {
		s += " " + stDim.Render(one(p.Unit))
	}
	if p.Delta != "" {
		s += "  " + c.Render(one(p.Delta))
	}
	if it.Titled {
		// The section header above already names it.
		if i := toneIcon(tone); i != "" {
			s = toneDot(tone) + " " + s
		}
		return s
	}
	head := stDim.Render(it.Block.Label)
	if i := toneIcon(tone); i != "" {
		head = toneDot(tone) + " " + head
	}
	return head + "\n" + s
}

func viewMessage(it tui.Item[vocab.MessageV1]) string {
	return strings.Join(messageLines(it.Block.Label, it.Props, vocab.DecorTone(it.Block.Decor), it.Width), "\n")
}

func messageLines(label string, p vocab.MessageV1, tone string, width int) []string {
	author := one(p.Author.Name)
	if author == "" {
		author = label
	}
	if p.Author.Agent {
		author += stDim.Render(" (agent)")
	}
	head := toneColor(tone).Bold(true).Render(author) + stDim.Render("  "+one(p.At))
	if i := toneIcon(tone); i != "" {
		head = toneDot(tone) + " " + head
	}
	if p.Edited {
		head += stDim.Render(" (edited)")
	}
	lines := []string{head}
	var body []string
	if p.Markdown != "" {
		body = markdown(p.Markdown, width-2)
	} else {
		body = wrap(tui.Clip(p.Text, 16<<10), width-2, "")
	}
	for _, l := range body {
		lines = append(lines, "  "+l)
	}
	var chips []string
	for i, r := range p.Reactions {
		if i == 20 {
			break
		}
		c := one(r.Label) + " " + fmt.Sprint(r.Count)
		if r.Mine {
			chips = append(chips, stMarked.Render("("+c+")"))
		} else {
			chips = append(chips, stDim.Render("("+c+")"))
		}
	}
	if len(chips) > 0 {
		lines = append(lines, "  "+strings.Join(chips, " "))
	}
	return lines
}

func viewDiff(it tui.Item[vocab.DiffV1]) string {
	return strings.Join(diffLines(it.Props, it.Width), "\n")
}

// diffLines draws hunks as lines: + for inserted, - for deleted text,
// marked by underline and strike-through as well as colour.
func diffLines(p vocab.DiffV1, width int) []string {
	out, _ := diffLinesAt(p, width)
	return out
}

// diffLinesAt draws hunks as diffLines does, and returns the index of the
// first line of each hunk drawn.
func diffLinesAt(p vocab.DiffV1, width int) (out []string, starts []int) {
	for i, h := range p.Hunks {
		if i == maxHunks {
			out = append(out, stDim.Render("… the change is cut here"))
			break
		}
		starts = append(starts, len(out))
		text := strings.TrimSuffix(tui.Clip(h.Text, 16<<10), "\n")
		for _, l := range strings.Split(text, "\n") {
			switch h.Op {
			case vocab.HunkOpInsert:
				out = append(out, stAdd.Render(cut("+ "+l, width)))
			case vocab.HunkOpDelete:
				out = append(out, stDel.Render(cut("- "+l, width)))
			default:
				out = append(out, stDim.Render(cut("  "+l, width)))
			}
		}
		if len(out) > 4000 {
			out = append(out, stDim.Render("… the change is cut here"))
			break
		}
	}
	return out, starts
}

func viewLog(it tui.Item[vocab.LogV1]) string {
	return strings.Join(logLines(it.Block.Label, it.Props, it.Width), "\n")
}

func logLines(label string, p vocab.LogV1, width int) []string {
	head := stBold.Render(label)
	switch p.State {
	case vocab.LogV1StateSucceeded:
		head = toneDot(vocab.ToneSuccess) + " " + head
	case vocab.LogV1StateFailed:
		head = toneDot(vocab.ToneDanger) + " " + head + stDim.Render("  failed")
	default:
		head = toneDot(vocab.ToneActive) + " " + head + stDim.Render("  running…")
	}
	out := []string{head}
	if p.Dropped > 0 {
		out = append(out, stDim.Render(fmt.Sprintf("  … %d earlier lines", p.Dropped)))
	}
	lines := p.Lines
	if len(lines) > maxLines {
		// Vocabulary 13: draw the first lines up to the limit.
		lines = lines[:maxLines]
	}
	for _, l := range lines {
		out = append(out, stCode.Render(cut("  "+one(l), width)))
	}
	return out
}

func viewPresence(it tui.Item[vocab.PresenceV1]) string {
	return avatarsLine(it.Props, it.Width)
}

func avatarsLine(p vocab.PresenceV1, width int) string {
	var parts []string
	for i, pp := range p.People {
		if i == maxPeople {
			break
		}
		n := one(pp.Name)
		if pp.Agent {
			n = "⚙ " + n
		}
		parts = append(parts, stKey.Render(initials(pp.Name))+" "+n)
	}
	s := strings.Join(parts, stDim.Render(" · "))
	if w := width; w > 0 && len(parts) > 0 {
		s = cut(s, w)
	}
	return s
}

func initials(name string) string {
	var out []rune
	for _, f := range strings.Fields(one(name)) {
		out = append(out, []rune(f)[0])
		if len(out) == 2 {
			break
		}
	}
	return "(" + strings.ToUpper(string(out)) + ")"
}

func viewFlow(it tui.Item[vocab.FlowV1]) string {
	return strings.Join(flowLines(it.Props, it.Width), "\n")
}

// flowLines draws a flow as a weighted edge list in page order: each edge
// with a bar scaled to the largest value. Edges whose ends are not nodes,
// or with a value of 0 or less, are left out.
func flowLines(p vocab.FlowV1, width int) []string {
	names := map[string]string{}
	for i, n := range p.Nodes {
		if i == maxNodes {
			break
		}
		// A node without a label is named by the neutral word, never its id (core 3).
		names[n.Id] = one(n.Label)
		if names[n.Id] == "" {
			names[n.Id] = tui.T("Item")
		}
	}
	type edge struct {
		from, to string
		v        float64
	}
	var es []edge
	most := 0.0
	for i, e := range p.Edges {
		if i == maxEdges {
			break
		}
		f, ok1 := names[e.From]
		t, ok2 := names[e.To]
		if !ok1 || !ok2 || e.Value <= 0 {
			continue
		}
		es = append(es, edge{f, t, e.Value})
		most = max(most, e.Value)
	}
	lw := 0
	for _, e := range es {
		lw = max(lw, len([]rune(e.from))+len([]rune(e.to))+3)
	}
	lw = min(lw, width/2)
	bw := max(5, width-lw-12)
	var out []string
	for _, e := range es {
		out = append(out, fit(e.from+" → "+e.to, lw)+" "+bar(e.v, most, bw)+" "+stDim.Render(num(e.v)))
	}
	return out
}

// num formats a number briefly.
func num(v float64) string {
	if v == float64(int64(v)) {
		return fmt.Sprint(int64(v))
	}
	return fmt.Sprintf("%.2f", v)
}

// bar is a horizontal bar of v out of most in width cells, with eighths.
func bar(v, most float64, width int) string {
	if most <= 0 || v <= 0 {
		return strings.Repeat(" ", width)
	}
	eighths := int(v / most * float64(width*8))
	full, part := eighths/8, eighths%8
	s := strings.Repeat("█", full)
	if part > 0 && full < width {
		s += string([]rune(" ▏▎▍▌▋▊▉")[part])
	}
	return fit(s, width)
}

func markupTitle(it tui.MarkupItem, count int64, tone string) string {
	s := stHead.Render(it.Markup.Name())
	if count >= 0 {
		s += stDim.Render(fmt.Sprintf(" (%d)", count))
	}
	if tone != "" && tone != vocab.ToneNeutral {
		s = toneDot(tone) + " " + s
	}
	return s
}

func viewGroup(it tui.MarkupItem) string {
	p, _, _ := vocab.DecodeGroupV1(it.Markup.Props)
	s := markupTitle(it, p.Count, vocab.DecorTone(it.Markup.Decor))
	if p.Summary != "" {
		s += "  " + stDim.Render(one(p.Summary))
	}
	return s
}

func viewTab(it tui.MarkupItem) string {
	p, _, _ := vocab.DecodeTabV1(it.Markup.Props)
	if p.Open {
		return "▾ " + markupTitle(it, p.Count, "")
	}
	return "▸ " + markupTitle(it, p.Count, "")
}

func viewDepends(it tui.LinkItem) string {
	return stDim.Render("depends: ") + it.From + " → " + it.To
}

// viewDownload draws a download@1 link: on its `to` block a mark only, as
// the block names the file (vocabulary 4), else a row with both ends.
func viewDownload(it tui.LinkItem) string {
	if it.OnBlock {
		return stDim.Render("⤓")
	}
	p, _, _ := vocab.DecodeDownloadV1(it.Link.Props)
	name := one(p.Name)
	if name == "" {
		name = it.To
	}
	return "⤓ " + name + stDim.Render(" ("+it.From+")")
}

// enterDownload makes enter save the file of download@1 link l, read from
// the raw page (vocabulary 4). A link whose path breaks the core path
// rules offers nothing.
func enterDownload(l *halyard.Link) func(tui.LensEnv) tea.Cmd {
	p, _, ok := vocab.DecodeDownloadV1(l.Props)
	if !ok || !halyard.ValidPath(p.Path) {
		return nil
	}
	return func(env tui.LensEnv) tea.Cmd { return env.Save(p.Path, p.Name) }
}
