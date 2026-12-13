package tuilens

import (
	"strings"
	"testing"
	"time"

	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

func mk(start, end int) halyard.Mark {
	return halyard.Mark{ID: "m", Start: start, End: end, Label: "m"}
}

// underlined returns the text of the underlined runs of s: SGR 4 starts
// underline, 24 or a reset ends it.
func underlined(s string) []string {
	var out []string
	var run strings.Builder
	on := false
	flush := func() {
		if t := run.String(); strings.TrimSpace(t) != "" {
			out = append(out, t)
		}
		run.Reset()
	}
	for i := 0; i < len(s); {
		if s[i] == 0x1b && i+1 < len(s) && s[i+1] == '[' {
			j := i + 2
			for j < len(s) && (s[j] < 0x40 || s[j] > 0x7e) {
				j++
			}
			if j < len(s) && s[j] == 'm' {
				params := strings.Split(s[i+2:j], ";")
				for _, p := range params {
					switch p {
					case "4":
						on = true
					case "24", "0", "":
						on = false
					}
				}
			}
			i = j + 1
			continue
		}
		if s[i] == '\n' {
			if on {
				run.WriteByte(' ')
			}
			i++
			continue
		}
		if on {
			run.WriteByte(s[i])
		} else if s[i] != ' ' {
			// Underline ended before this character.
			flush()
		}
		i++
	}
	flush()
	return out
}

// TestMarkedMarkdown underlines the marks of a Markdown source and keeps
// its blocks (vocabulary 12.2).
func TestMarkedMarkdown(t *testing.T) {
	src := "Users are **logged out** when the session expires.\n\n- [ ] Wait 30 minutes\n# Heading text\n```\ncode here\n```\nafter"
	at := func(s string) (int, int) {
		i := strings.Index(src, s)
		return len([]rune(src[:i])), len([]rune(src[:i])) + len([]rune(s))
	}
	a, b := at("logged out")
	c, d := at("30 minutes")
	e, f := at("text\n```\ncode here\n```\naf")
	out := strings.Join(markedMarkdown(src, []halyard.Mark{mk(a, b), mk(c, d), mk(e, f)}, 80, nil), "\n")
	plain := ansi.Strip(out)
	for _, want := range []string{"Users are logged out when", "☐ Wait 30 minutes", "Heading text", "  code here", "after"} {
		if !strings.Contains(plain, want) {
			t.Errorf("%q missing:\n%s", want, plain)
		}
	}
	if strings.ContainsAny(plain, "") {
		t.Errorf("markers drawn:\n%q", plain)
	}
	got := strings.Join(underlined(out), "|")
	for _, want := range []string{"logged out", "30 minutes", "text", "af"} {
		if !strings.Contains(got, want) {
			t.Errorf("%q not underlined: %q", want, got)
		}
	}
	if strings.Contains(got, "code here") {
		t.Errorf("code underlined: %q", got)
	}
}

// TestMarksWorstCase stays linear on the largest source with the most
// marks.
func TestMarksWorstCase(t *testing.T) {
	src := strings.Repeat("- [ ] *x* `y` [z](/p)\n", maxMarkdown/22)
	var marks []halyard.Mark
	for i := range halyard.MaxMarks {
		marks = append(marks, mk(i*7, len(src)-i*5))
	}
	start := time.Now()
	lines := markedMarkdown(src, marks, 80, nil)
	if d := time.Since(start); d > time.Second {
		t.Fatalf("took %v", d)
	}
	if n := len(strings.Join(lines, "\n")); n > 4*len(src)+64*len(lines) {
		t.Fatalf("output %d bytes for %d", n, len(src))
	}
}

// TestTextMarksNeedTheSource underlines the story marks and draws none on
// Markdown whose text is not the source.
func TestTextMarksNeedTheSource(t *testing.T) {
	p := fixtureNamed(t, "widgets/thread-anchored-comment.json")
	h := newHarness(t, &p)
	if got := underlined(h.view(100, 40)); len(got) != 2 || got[0] != "logged out" || got[1] != "Wait 30 minutes" {
		t.Fatalf("story marks: %q", got)
	}
	for i := range p.Blocks {
		if p.Blocks[i].ID == "body" {
			p.Blocks[i].Props["text"] = "Users are logged out."
		}
	}
	h.set(&p)
	if got := underlined(h.view(100, 40)); len(got) != 0 {
		t.Fatalf("marks on Markdown with other text: %q", got)
	}
}

// TestMarkedMarkdownLinkTarget moves markers out of a link target, and a
// source whose markers would make it too long is drawn without marks.
func TestMarkedMarkdownLinkTarget(t *testing.T) {
	src := "see [the docs](/docs/page) now"
	i := strings.Index(src, "docs/page")
	out := strings.Join(markedMarkdown(src, []halyard.Mark{mk(i, i+4), mk(i+6, len(src))}, 80, nil), "\n")
	if plain := ansi.Strip(out); !strings.Contains(plain, "</docs/page>") || strings.ContainsAny(plain, "") {
		t.Errorf("target not clean: %q", plain)
	}
	if got := strings.Join(underlined(out), "|"); !strings.Contains(got, "now") {
		t.Errorf("mark after the link lost: %q", got)
	}

	long := strings.Repeat("x\n", maxMarkdown/2-8)
	out = strings.Join(markedMarkdown(long, []halyard.Mark{mk(0, 3)}, 80, nil), "\n")
	if strings.Contains(out, "\x1b[4m") {
		t.Error("marks drawn on a source cut after marking")
	}
}
