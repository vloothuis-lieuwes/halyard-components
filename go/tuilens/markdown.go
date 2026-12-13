package tuilens

import (
	"strings"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
)

// maxMarkdown is the most bytes of Markdown drawn.
const maxMarkdown = 16 << 10

// markdown draws Markdown as styled text, wrapped to width (vocabulary
// section 12): headings bold, emphasis, code in colour, lists with
// bullets, tables with ruled cells, and each link or image as its text
// followed by its target. HTML comments are dropped, as on the web; other
// raw HTML stays text. It draws no images (see viewText). The source must come
// from the cleaned page; it is cleaned again here.
func markdown(src string, width int) []string {
	return drawLines(parseMarkdown(src), width, nil, nil)
}

// markedMarkdown is markdown with the marks underlined (vocabulary 12.2)
// and, when im is set, its images drawn. A source that is cut or changed by
// cleaning draws no marks.
func markedMarkdown(src string, marks []halyard.Mark, width int, im imageDrawer) []string {
	lines := parseMarkdown(src)
	return drawLines(lines, width, mdMarks(src, marks), imagesOf(im, lines, len(src)))
}

// isFence reports whether a trimmed line opens or closes fenced code.
func isFence(trim string) bool {
	return strings.HasPrefix(trim, "```") || strings.HasPrefix(trim, "~~~")
}

// dropComments removes closed HTML comments outside fenced code; they
// are writing hints of templates, not text. An unclosed "<!--" stays.
// Linear: each comment is scanned once.
func dropComments(src string) string {
	if !strings.Contains(src, "<!--") {
		return src
	}
	var out, run []string
	flush := func() {
		if len(run) > 0 {
			out = append(out, strings.Split(stripComments(strings.Join(run, "\n")), "\n")...)
			run = run[:0]
		}
	}
	fence := false
	for _, ln := range strings.Split(src, "\n") {
		switch {
		case isFence(strings.TrimSpace(ln)):
			flush()
			fence = !fence
			out = append(out, ln)
		case fence:
			out = append(out, ln)
		default:
			run = append(run, ln)
		}
	}
	flush()
	return strings.Join(out, "\n")
}

// stripComments removes closed HTML comments from s.
func stripComments(s string) string {
	var sb strings.Builder
	for {
		open := strings.Index(s, "<!--")
		if open < 0 {
			break
		}
		end := strings.Index(s[open+4:], "-->")
		if end < 0 {
			break
		}
		sb.WriteString(s[:open])
		s = s[open+4+end+3:]
	}
	sb.WriteString(s)
	return sb.String()
}

// link parses [text](target) at the start of s and returns its length.
func link(s string) (text, target string, n int, ok bool) {
	end := strings.Index(s, "](")
	if end < 1 {
		return "", "", 0, false
	}
	close := strings.IndexByte(s[end+2:], ')')
	if close < 0 {
		return "", "", 0, false
	}
	target = strings.TrimSpace(s[end+2 : end+2+close])
	if sp := strings.IndexByte(target, ' '); sp >= 0 {
		target = target[:sp] // drop a title
	}
	return s[1:end], target, end + 3 + close, true
}

// wrap wraps s to width; lines after the first start with pre.
func wrap(s string, width int, pre string) []string {
	lines := strings.Split(lipgloss.Wrap(s, width, " "), "\n")
	if pre == "" {
		return lines
	}
	out := []string{lines[0]}
	if len(lines) > 1 {
		rest := strings.Split(lipgloss.Wrap(strings.Join(lines[1:], " "), max(5, width-lipgloss.Width(pre)), " "), "\n")
		for _, l := range rest {
			out = append(out, pre+l)
		}
	}
	return out
}

// wrapHanging wraps each line of s to width. The rest of a wrapped line
// starts two cells further in than the line's leading spaces, so a long
// field value stays under its own label.
func wrapHanging(s string, width int) []string {
	var out []string
	for _, l := range strings.Split(s, "\n") {
		if lipgloss.Width(l) <= width {
			out = append(out, l)
			continue
		}
		body := strings.TrimLeft(l, " ")
		lead := len(l) - len(body)
		ind := lead + 2
		if ind > width/2 {
			lead, ind, body = 0, 0, l
		}
		for i, x := range strings.Split(lipgloss.Wrap(body, width-ind, " "), "\n") {
			if i == 0 {
				out = append(out, l[:lead]+x)
			} else {
				out = append(out, strings.Repeat(" ", ind)+strings.TrimLeft(x, " "))
			}
		}
	}
	return out
}

// mdLink is a link or image of Markdown source.
type mdLink struct{ text, target string }

// linksOf returns the links and images of src, at most 50.
func linksOf(src string) []mdLink {
	src = dropComments(tui.Clip(src, maxMarkdown))
	var out []mdLink
	for i := 0; i < len(src) && len(out) < 50; i++ {
		if src[i] != '[' {
			continue
		}
		if text, target, n, ok := link(src[i:]); ok {
			out = append(out, mdLink{text, target})
			i += n - 1
		}
	}
	return out
}

// linkChoices turns links into choices (vocabulary 12): a server path
// opens as navigation, an http or https address in the browser after
// asking. Other targets are text only and are left out.
func linkChoices(env tui.LensEnv, links []mdLink) []tui.Choice {
	var out []tui.Choice
	for _, l := range links {
		target := l.target
		label := one(l.text) + "  " + one(target)
		switch {
		case halyard.ValidPath(target):
			out = append(out, tui.Choice{Label: label, Run: func() tea.Cmd { return env.Open(target) }})
		case strings.HasPrefix(target, "http://") || strings.HasPrefix(target, "https://"):
			out = append(out, tui.Choice{Label: label + " ↗", Run: func() tea.Cmd { return env.OpenURL(target) }})
		}
	}
	return out
}
