package tuilens

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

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
	"users": "☻",
}

func icon(name string) string {
	if s, ok := icons[name]; ok {
		return s
	}
	return " "
}

// headLine is "● KEY label  badges" for card-like blocks.
func headLine(label, key, tone string, badges []string) string {
	s := toneDot(tone) + " "
	if key != "" {
		s += stKey.Render(one(key)) + " "
	}
	s += stBold.Render(label)
	for i, b := range badges {
		if i == 8 {
			break
		}
		s += " " + stDim.Render("["+one(b)+"]")
	}
	return s
}

// palette maps the vocabulary's named colours (fieldcolor, choicecolor) to
// a tag: a background, the 256-colour code as "#rrggbb", and a text colour
// with at least 4.5:1 contrast on it. Field tags, choice values and
// palette-coloured bars all take their colours from here.
var palette = map[string]tui.TagColor{
	"gray":   {Background: "#8a8a8a", Foreground: "#000000"}, // 245
	"red":    {Background: "#d70000", Foreground: "#ffffff"}, // 160
	"orange": {Background: "#ff8700", Foreground: "#000000"}, // 208
	"amber":  {Background: "#ffaf00", Foreground: "#000000"}, // 214
	"yellow": {Background: "#ffd700", Foreground: "#000000"}, // 220
	"green":  {Background: "#00af00", Foreground: "#000000"}, // 34
	"teal":   {Background: "#008787", Foreground: "#000000"}, // 30
	"blue":   {Background: "#0087ff", Foreground: "#000000"}, // 33
	"indigo": {Background: "#5f5fd7", Foreground: "#ffffff"}, // 62
	"violet": {Background: "#875fff", Foreground: "#000000"}, // 99
	"purple": {Background: "#af00ff", Foreground: "#ffffff"}, // 129
	"pink":   {Background: "#ff5faf", Foreground: "#000000"}, // 205
}

// tag draws a field value as a coloured tag; an unknown colour draws it
// plain. The value stays readable without colour.
func tag(value, color string) string {
	c, ok := palette[color]
	if !ok {
		return value
	}
	return lipgloss.NewStyle().Background(lipgloss.Color(c.Background)).Foreground(lipgloss.Color(c.Foreground)).Render(" " + value + " ")
}

// choiceColor is the colour that choice-colors@1 gives a value of a choice
// input (core 20.5): the first entry for value among the first
// vocab.MaxChoiceColors. An unknown colour name reads as gray, and an entry
// of the wrong form is skipped. Core asks once per choice, so it walks the
// list up to the limit rather than decode it again on each call.
func choiceColor(props map[string]any, value string) (tui.TagColor, bool) {
	list, _ := props["colors"].([]any)
	for i, e := range list {
		if i == vocab.MaxChoiceColors {
			break
		}
		m, _ := e.(map[string]any)
		if v, ok := m["value"].(string); !ok || v != value {
			continue
		}
		name, _ := m["color"].(string)
		if t, ok := palette[name]; ok {
			return t, true
		}
		return palette["gray"], true
	}
	return tui.TagColor{}, false
}

// colorOf returns the colour of field key, or "".
func colorOf(cs []vocab.Fieldcolor, key string) string {
	for _, c := range cs {
		if c.Field == key {
			return c.Color
		}
	}
	return ""
}

// look holds the presentation props of field values: colours, links and
// tags (vocabulary 2).
type look struct {
	colors []vocab.Fieldcolor
	links  []vocab.Fieldlink
	tags   []vocab.Fieldtag
}

// value draws the value of field f: its tags, or the value text, coloured
// when the field has a colour and followed by the address of its link.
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
	v := one(f.Value)
	if c := colorOf(lk.colors, f.Field); c != "" {
		v = tag(v, c)
	}
	if href, kind := vocab.FieldLink(lk.links, f.Field); kind != vocab.LinkNone && f.Value != "" {
		v += stDim.Render(" <" + one(href) + ">")
	}
	return v
}

// cell draws the value of field key in a table cell w wide: its tags, or
// the value text, coloured when the field has a colour. A link adds a ↗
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
	if col := colorOf(lk.colors, key); col != "" && v != "" {
		short := cut(v, w-2)
		v = tag(short, col) + strings.Repeat(" ", max(0, w-lipgloss.Width(short)-2))
	}
	return v
}

// fieldsLine joins the fields that have a value, each drawn with its
// colour, tags or link.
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

func cardLike(label, key, tone string, badges []string, fs []baseline.Field, text string, width int, lk look) string {
	lines := []string{headLine(label, key, tone, badges)}
	lines = append(lines, fieldLines(fs, true, lk, width, "  ")...)
	if text != "" {
		lines = append(lines, "  "+stDim.Render(one(text)))
	}
	return strings.Join(lines, "\n")
}

func viewCard(it tui.Item[vocab.CardV1]) string {
	p := it.Props
	return cardLike(it.Block.Name(), p.Key, p.Tone, p.Badges, p.Fields, p.Text, it.Width, look{p.FieldColors, p.FieldLinks, p.FieldTags})
}

func viewRow(it tui.Item[vocab.RowV1]) string {
	p := it.Props
	return cardLike(it.Block.Name(), p.Key, p.Tone, p.Badges, p.Fields, p.Text, it.Width, look{p.FieldColors, p.FieldLinks, p.FieldTags})
}

func viewHeader(it tui.Item[vocab.HeaderV1]) string {
	p := it.Props
	return cardLike(it.Block.Name(), p.Key, p.Tone, p.Badges, p.Fields, p.Text, it.Width, look{p.FieldColors, p.FieldLinks, p.FieldTags})
}

func viewBar(it tui.Item[vocab.BarV1]) string {
	p := it.Props
	s := cardLike(it.Block.Name(), p.Key, p.Tone, nil, p.Fields, p.Text, it.Width, look{p.FieldColors, p.FieldLinks, p.FieldTags})
	return s + "\n  " + stDim.Render(one(p.Span.Start)+" → "+one(p.Span.End))
}

// viewText draws text@1: Markdown, or plain text. Marks are underlined
// (core 3.1); on Markdown only when text is the Markdown source
// (vocabulary 12.2). The block menu lists every mark.
func viewText(it tui.Item[vocab.TextV1]) string {
	marks := halyard.Marks(it.Block)
	if it.Props.Markdown != "" {
		if it.Props.Text != it.Props.Markdown {
			marks = nil
		}
		return strings.Join(markedMarkdown(it.Props.Markdown, marks, it.Width), "\n")
	}
	return tui.Marked(tui.Clip(it.Props.Text, 16<<10), marks)
}

func viewMenuitem(it tui.Item[vocab.MenuitemV1]) string {
	return menuLine(it.Block.Name(), it.Props, it.Width, false)
}

// menuLine draws a sidebar entry: icon, label, then the badge at the end.
func menuLine(label string, p vocab.MenuitemV1, width int, current bool) string {
	badge, text := "", fmt.Sprint(p.Badge)
	if p.BadgeLabel != "" {
		text = one(p.BadgeLabel)
	}
	if p.Badge >= 0 {
		badge = toneColor(p.Tone).Render(text)
	}
	left := icon(p.Icon) + " " + label
	if current {
		left = stCurrent.Render(left)
	}
	bw := lipgloss.Width(text)
	if badge == "" {
		bw = 0
	}
	return fit(left, max(1, width-bw-1)) + " " + badge
}

func viewSwitch(it tui.Item[vocab.SwitchV1]) string {
	return switchLine(it.Block.Name(), it.Props)
}

func switchLine(label string, p vocab.SwitchV1) string {
	cur := label
	if p.Selected >= 0 && int(p.Selected) < len(p.Options) && p.Selected < maxOptions {
		cur = one(p.Options[p.Selected].Label)
	}
	return stDim.Render("◂ ") + stBold.Render(cur) + stDim.Render(" ▸")
}

func viewMetric(it tui.Item[vocab.MetricV1]) string {
	p := it.Props
	c := toneColor(p.Tone)
	s := c.Bold(true).Render(one(p.Value))
	if p.Unit != "" {
		s += " " + stDim.Render(one(p.Unit))
	}
	if p.Delta != "" {
		s += "  " + c.Render(one(p.Delta))
	}
	return stDim.Render(it.Block.Name()) + "\n" + s
}

func viewMessage(it tui.Item[vocab.MessageV1]) string {
	return strings.Join(messageLines(it.Block.Name(), it.Props, it.Width), "\n")
}

func messageLines(label string, p vocab.MessageV1, width int) []string {
	author := one(p.Author)
	if author == "" {
		author = label
	}
	head := toneColor(p.Tone).Bold(true).Render(author) + stDim.Render("  "+one(p.At))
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
	return strings.Join(logLines(it.Block.Name(), it.Props, it.Width), "\n")
}

func logLines(label string, p vocab.LogV1, width int) []string {
	head := toneDot(p.Tone) + " " + stBold.Render(label)
	if !p.Done {
		head += stDim.Render("  running…")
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

func viewAvatars(it tui.Item[vocab.AvatarsV1]) string {
	return avatarsLine(it.Props, it.Width)
}

func avatarsLine(p vocab.AvatarsV1, width int) string {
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
		names[n.Id] = one(n.Label)
		if names[n.Id] == "" {
			names[n.Id] = one(n.Id)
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

func viewLane(it tui.MarkupItem) string {
	p, _, _ := vocab.DecodeLaneV1(it.Markup.Props)
	s := markupTitle(it, p.Count, p.Tone)
	if p.Summary != "" {
		s += "  " + stDim.Render(one(p.Summary))
	}
	return s
}

func viewGroup(it tui.MarkupItem) string {
	p, _, _ := vocab.DecodeGroupV1(it.Markup.Props)
	return markupTitle(it, p.Count, p.Tone)
}

func viewPart(it tui.MarkupItem) string {
	p, _, _ := vocab.DecodePartV1(it.Markup.Props)
	s := stBold.Render(it.Markup.Name())
	if p.Count >= 0 {
		s += stDim.Render(fmt.Sprintf(" (%d)", p.Count))
	}
	return s
}

func viewTab(it tui.MarkupItem) string {
	p, _, _ := vocab.DecodeTabV1(it.Markup.Props)
	return "▸ " + markupTitle(it, p.Count, "")
}

func viewTile(it tui.MarkupItem) string {
	p, _, _ := vocab.DecodeTileV1(it.Markup.Props)
	return markupTitle(it, -1, p.Tone)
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
