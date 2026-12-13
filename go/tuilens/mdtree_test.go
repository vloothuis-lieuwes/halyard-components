package tuilens

import (
	"strings"
	"testing"
	"time"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// passageOf returns the passage of Markdown src as text@1 with marks, as
// "lead|text" lines, Extra in braces.
func passageOf(src string) []string {
	var out []string
	for _, l := range textPassage(tui.Item[vocab.TextV1]{Props: vocab.TextV1{Markdown: src, Text: src}}) {
		var sb strings.Builder
		sb.WriteString(l.Lead + "|")
		for _, r := range l.Runs {
			if r.Extra {
				sb.WriteString("{" + r.Text + "}")
			} else {
				sb.WriteString(r.Text)
			}
		}
		out = append(out, sb.String())
	}
	return out
}

func TestPassageOfMarkdown(t *testing.T) {
	cases := []struct {
		name, src string
		want      []string
	}{
		{"hard-wrapped paragraph", "Users are logged\nout after an hour.\n\nNext one.", []string{"|Users are logged out after an hour.", "|Next one."}},
		{"heading and setext", "# Title\nSub\n===\n\ntext", []string{"|Title", "|Sub", "|text"}},
		{"snake_case and emphasis", "use snake_case_name and *this* and **that**", []string{"|use snake_case_name and this and that"}},
		{"lists", "1. one\n2. two\n   - inner\n\n- [ ] task\n- [x] done", []string{"1. |one", "2. |two", "   • |inner", "☐ |task", "☑ |done"}},
		{"quotation", "> quoted *text*\n> more", []string{"│ |quoted text more"}},
		{"link and image", "see [the docs](/docs) and ![a chart](/c.png)", []string{"|see the docs{ </docs>} and {[image: a chart] </c.png>}"}},
		{"code", "```\n  x := 1\n```", []string{"  |  x := 1"}},
		{"escapes and entities", `a \*b\* &amp; &copy; &#65;`, []string{"|a *b* & © A"}},
		{"table", "| a | b |\n|---|---|\n| 1 | 2 |", []string{"|a {│ }b", "|1 {│ }2"}},
		{"raw HTML", "x <b>y</b> <!-- hint --> z", []string{"|x {<b>}y{</b>}  z"}},
		{"hard break", "one  \ntwo", []string{"|one", "|two"}},
	}
	for _, c := range cases {
		got := passageOf(c.src)
		if strings.Join(got, "\n") != strings.Join(c.want, "\n") {
			t.Errorf("%s:\n got %q\nwant %q", c.name, got, c.want)
		}
	}
}

// The passage is the drawn text: every passage line shows, in order, in
// the drawn lines.
func TestPassageMatchesDrawing(t *testing.T) {
	src := "# Head\n\nSome *text* with [a link](/x)\nwrapped.\n\n- one\n- two\n\n> quote\n\n```\ncode\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |"
	drawn := ansi.Strip(strings.Join(markdown(src, 200), "\n"))
	at := 0
	for _, l := range textPassage(tui.Item[vocab.TextV1]{Props: vocab.TextV1{Markdown: src, Text: src}}) {
		var sb strings.Builder
		sb.WriteString(l.Lead)
		for _, r := range l.Runs {
			sb.WriteString(r.Text)
		}
		i := strings.Index(drawn[at:], sb.String())
		if i < 0 {
			t.Fatalf("%q not drawn after %d:\n%s", sb.String(), at, drawn)
		}
		at += i + len(sb.String())
	}
}

// Src counts code points of the source, so the app's marks land on the
// text they cover; code, escapes and a source that is not the text get
// none.
func TestPassageSrc(t *testing.T) {
	src := "ünïcode **bold** `code` a\\*b"
	lines := textPassage(tui.Item[vocab.TextV1]{Props: vocab.TextV1{Markdown: src, Text: src}})
	runes := []rune(src)
	for _, r := range lines[0].Runs {
		switch {
		case r.Text == "code" || strings.Contains(r.Text, "*"):
			if r.Src != -1 {
				t.Errorf("%q has offset %d", r.Text, r.Src)
			}
		case r.Src >= 0:
			if got := string(runes[r.Src : r.Src+len([]rune(r.Text))]); got != r.Text {
				t.Errorf("%q at %d covers %q", r.Text, r.Src, got)
			}
		}
	}
	other := textPassage(tui.Item[vocab.TextV1]{Props: vocab.TextV1{Markdown: src, Text: "other"}})
	for _, r := range other[0].Runs {
		if r.Src != -1 {
			t.Fatalf("offset %d on Markdown that is not the text", r.Src)
		}
	}
	plain := textPassage(tui.Item[vocab.TextV1]{Props: vocab.TextV1{Text: "a\nb"}})
	if len(plain) != 2 || plain[1].Runs[0].Src != 2 {
		t.Fatalf("plain text passage %+v", plain)
	}
}

// Resolved references never put escapes, controls or bidi overrides on
// screen or in the passage.
func TestMarkdownResolvedReferencesAreCleaned(t *testing.T) {
	src := "a &#27;[31m b &#x202E; c &#133; d &#x2028; e [x](/p&#27;[2J)"
	out := strings.Join(markdown(src, 80), "\n")
	for _, bad := range []string{"\x1b[31m", "\x1b[2J", "\u202e", "\u0085", "\u2028"} {
		if strings.Contains(out, bad) {
			t.Fatalf("%q drawn: %q", bad, out)
		}
	}
	for _, l := range passageOf(src) {
		if strings.ContainsAny(l, "\x1b\u202e\u0085\u2028") {
			t.Fatalf("passage %q", l)
		}
	}
}

// The largest source with the most marks parses, draws and gives its
// passage fast.
func TestPassageWorstCase(t *testing.T) {
	src := strings.Repeat("- [ ] *x* `y` [z](/p) | a | b |\n", maxMarkdown/32)
	var marks []halyard.Mark
	for i := range halyard.MaxMarks {
		marks = append(marks, mk(i*7, len(src)-i*5))
	}
	// GFM pads every row to the header's columns.
	wide := "|" + strings.Repeat("a|", 2000) + "\n|" + strings.Repeat("-|", 2000) + "\n"
	wide += strings.Repeat("|\n", (maxMarkdown-len(wide))/2)
	// The widest table still drawn as a table.
	table := "|" + strings.Repeat("a|", maxColumns) + "\n|" + strings.Repeat("-|", maxColumns) + "\n"
	table += strings.Repeat("|\n", (maxMarkdown-len(table))/2)
	for _, src := range []string{src, wide, table, "> " + strings.ReplaceAll(wide, "\n", "\n> "), "- " + strings.ReplaceAll(wide, "\n", "\n  ")} {
		start := time.Now()
		out := markedMarkdown(src, marks, 80, nil)
		textPassage(tui.Item[vocab.TextV1]{Props: vocab.TextV1{Markdown: src, Text: src}})
		if d := time.Since(start); d > time.Second {
			t.Fatalf("took %v", d)
		}
		if n := len(strings.Join(out, "\n")); n > 64*maxMarkdown {
			t.Fatalf("drew %d bytes", n)
		}
	}
}

// Deep nesting keeps the prefix narrow: no panic on a rule, and no wide
// prefix repeated on every wrapped line.
// Alt text is not displayed text: never marked.
func TestImageAltIsNotMarked(t *testing.T) {
	src := "see ![alt text](/c.png) end"
	out := strings.Join(markedMarkdown(src, []halyard.Mark{mk(0, len([]rune(src)))}, 80, nil), "\n")
	if strings.Contains(strings.Join(underlined(out), "|"), "alt") {
		t.Fatalf("alt text underlined: %q", out)
	}
}

func TestMarkdownDeepNesting(t *testing.T) {
	for _, src := range []string{
		strings.Repeat("> ", 500) + "---",
		strings.Repeat("> ", 500) + strings.Repeat("word ", 400),
		func() string {
			var sb strings.Builder
			for i := range 100 {
				sb.WriteString(strings.Repeat("  ", i) + "- item\n")
			}
			return sb.String()
		}(),
	} {
		out := markdown(src, 20)
		size := 0
		for _, l := range out {
			if w := lipgloss.Width(l); w > 20+maxPrefix {
				t.Fatalf("line %d cells wide: %q", w, ansi.Strip(l))
			}
			size += len(l)
		}
		if size > 64*len(src)+4096 {
			t.Fatalf("%d bytes drawn from %d", size, len(src))
		}
		for _, l := range passageOf(src) {
			if lead, _, _ := strings.Cut(l, "|"); lipgloss.Width(lead) > maxPrefix {
				t.Fatalf("lead %q", lead)
			}
		}
	}
}

// The passage looks like the block view: blank lines between blocks and
// each run's style, but no style on Extra runs.
func TestPassageKeepsTheLook(t *testing.T) {
	src := "## Plan\n\nSome **bold** words and a [link](https://x.test).\n\n- [ ] one"
	lines := textPassage(tui.Item[vocab.TextV1]{Props: vocab.TextV1{Markdown: src, Text: src}})
	if len(lines) != 3 || lines[0].Gap || !lines[1].Gap || !lines[2].Gap {
		t.Fatalf("gaps: %+v", lines)
	}
	if !lines[0].Runs[0].Style.GetBold() {
		t.Fatalf("the heading is not bold: %+v", lines[0].Runs)
	}
	var bold, extra bool
	for _, r := range lines[1].Runs {
		if r.Text == "bold" {
			bold = r.Style.GetBold()
		}
		if r.Extra && r.Style.GetBold() {
			extra = true
		}
	}
	if !bold || extra {
		t.Fatalf("runs: %+v", lines[1].Runs)
	}
}
