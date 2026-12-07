package tuilens

import (
	"strings"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// maxMarkdown is the most bytes of Markdown drawn.
const maxMarkdown = 16 << 10

// markdown draws Markdown as styled text, wrapped to width (vocabulary
// section 12): headings bold, emphasis, code in colour, lists with
// bullets, and each link or image as its text followed by its target.
// HTML comments are dropped, as on the web; other raw HTML stays text.
// Images are never loaded. The source must come from
// the cleaned page; it is cleaned again here.
func markdown(src string, width int) []string {
	src = dropComments(tui.Clean(tui.Clip(src, maxMarkdown)))
	width = max(10, width)
	var out []string
	fence := false
	for _, ln := range strings.Split(src, "\n") {
		trim := strings.TrimSpace(ln)
		if isFence(trim) {
			fence = !fence
			continue
		}
		if fence {
			out = append(out, stCode.Render(cut("  "+ln, width)))
			continue
		}
		switch {
		case trim == "":
			if len(out) > 0 && out[len(out)-1] != "" {
				out = append(out, "")
			}
			continue
		case strings.HasPrefix(trim, "#"):
			h := strings.TrimLeft(trim, "#")
			if h == "" || h[0] == ' ' {
				out = append(out, wrap(stHead.Render(inline(strings.TrimSpace(h))), width, "")...)
				continue
			}
		case trim == "---" || trim == "***" || trim == "___":
			out = append(out, stDim.Render(strings.Repeat("─", min(width, 40))))
			continue
		case strings.HasPrefix(trim, "> "):
			out = append(out, wrap(stDim.Render("│ ")+stItalic.Render(inline(trim[2:])), width, stDim.Render("│ "))...)
			continue
		}
		indent := len(ln) - len(strings.TrimLeft(ln, " "))
		pre := strings.Repeat(" ", min(indent, 8))
		if b, rest, ok := bullet(trim); ok {
			out = append(out, wrap(pre+b+inline(rest), width, pre+strings.Repeat(" ", lipgloss.Width(b)))...)
			continue
		}
		out = append(out, wrap(pre+inline(trim), width, pre)...)
	}
	// Drop trailing blank lines.
	for len(out) > 0 && out[len(out)-1] == "" {
		out = out[:len(out)-1]
	}
	return out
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

// bullet recognises a list item and returns its marker. A task item
// (vocabulary 12.1) gets a box; x on the block ticks it (vocabulary 5.3).
func bullet(s string) (marker, rest string, ok bool) {
	if done, text, ok := vocab.TaskLine(s); ok && !strings.HasPrefix(s, ">") {
		if done {
			return "☑ ", text, true
		}
		return "☐ ", text, true
	}
	if len(s) > 2 && (s[0] == '-' || s[0] == '*' || s[0] == '+') && s[1] == ' ' {
		return "• ", s[2:], true
	}
	i := 0
	for i < len(s) && i < 4 && s[i] >= '0' && s[i] <= '9' {
		i++
	}
	if i > 0 && i+1 < len(s) && (s[i] == '.' || s[i] == ')') && s[i+1] == ' ' {
		return s[:i+1] + " ", s[i+2:], true
	}
	return "", "", false
}

// inline draws emphasis, code spans, links and images of one line.
func inline(s string) string {
	var sb strings.Builder
	for i := 0; i < len(s); {
		c := s[i]
		switch {
		case c == '\\' && i+1 < len(s):
			sb.WriteByte(s[i+1])
			i += 2
			continue
		case c == '`':
			if j := strings.IndexByte(s[i+1:], '`'); j >= 0 {
				sb.WriteString(stCode.Render(s[i+1 : i+1+j]))
				i += j + 2
				continue
			}
		case c == '*' || c == '_':
			if strings.HasPrefix(s[i:], string([]byte{c, c})) {
				if j := strings.Index(s[i+2:], string([]byte{c, c})); j > 0 {
					sb.WriteString(stBold.Render(inline(s[i+2 : i+2+j])))
					i += j + 4
					continue
				}
			} else if j := strings.IndexByte(s[i+1:], c); j > 0 && s[i+1] != ' ' {
				sb.WriteString(stItalic.Render(inline(s[i+1 : i+1+j])))
				i += j + 2
				continue
			}
		case c == '~' && strings.HasPrefix(s[i:], "~~"):
			if j := strings.Index(s[i+2:], "~~"); j > 0 {
				sb.WriteString(stDel.Render(s[i+2 : i+2+j]))
				i += j + 4
				continue
			}
		case c == '[' || (c == '!' && i+1 < len(s) && s[i+1] == '['):
			img := c == '!'
			start := i
			if img {
				start++
			}
			if text, target, n, ok := link(s[start:]); ok {
				if img {
					sb.WriteString(stDim.Render("[image: ") + text + stDim.Render("]"))
				} else {
					sb.WriteString(stLink.Render(inline(text)))
				}
				target, moved := moveMarkers(target)
				sb.WriteString(stDim.Render(" <"+target+">") + moved)
				i = start + n
				continue
			}
		}
		sb.WriteByte(c)
		i++
	}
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
