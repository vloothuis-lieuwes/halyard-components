package tuilens

import (
	"regexp"
	"strings"
	"unicode/utf8"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// Marks on Markdown (vocabulary 12.2). A block's marks count code points
// of its text; on a text@1 block with marks the server sends text equal
// to markdown, so they count the Markdown source. markSource puts a
// marker in the source wherever marks start or stop covering it, and at
// the start of each line's content, then markdown draws it as usual and
// markedLines turns the markers into underline sequences.

const (
	markOn  = ''
	markOff = ''
)

// mdPrefix is the block prefix of a line, which a marker must not split:
// quote markers, a heading, or a list marker with its task box.
var mdPrefix = regexp.MustCompile(`^[ \t]*(?:>[ \t]?)*[ \t]*(?:#{1,6}[ \t]+|(?:[-*+]|[0-9]{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?`)

// markSource puts the markers of marks into src. Linear in src and the
// marks. Marker runes already in src become U+FFFD.
func markSource(src string, marks []halyard.Mark) string {
	runes := []rune(src)
	for i, r := range runes {
		if r == markOn || r == markOff {
			runes[i] = '�'
		}
	}
	// depth counts the marks open at each code point, as tui.Marked does.
	depth := make([]int, len(runes)+1)
	for _, mk := range marks {
		if from, to := max(mk.Start, 0), min(mk.End, len(runes)); from < to {
			depth[from]++
			depth[to]--
		}
	}
	on := make([]bool, len(runes))
	for i, n := 0, 0; i < len(runes); i++ {
		n += depth[i]
		on[i] = n > 0
	}
	var sb strings.Builder
	fence := false
	for start := 0; start <= len(runes); {
		end := start
		for end < len(runes) && runes[end] != '\n' {
			end++
		}
		line := string(runes[start:end])
		trim := strings.TrimSpace(line)
		switch {
		case isFence(trim):
			fence = !fence
			sb.WriteString(line)
		case fence:
			// Code is never marked.
			sb.WriteRune(markOff)
			sb.WriteString(line)
		case trim == "" || trim == "---" || trim == "***" || trim == "___":
			sb.WriteString(line)
		default:
			p := start + len([]rune(mdPrefix.FindString(line)))
			sb.WriteString(string(runes[start:p]))
			for i := p; i < end; i++ {
				if i == p || on[i] != on[i-1] {
					if on[i] {
						sb.WriteRune(markOn)
					} else {
						sb.WriteRune(markOff)
					}
				}
				sb.WriteRune(runes[i])
			}
		}
		if end < len(runes) {
			sb.WriteByte('\n')
		}
		start = end + 1
	}
	return sb.String()
}

// markedLines replaces the markers in drawn lines with underline on and
// off, carries the underline over wrapped lines and after a style reset,
// and ends it at each line end. A blank line ends it.
func markedLines(lines []string) []string {
	on := false
	out := make([]string, len(lines))
	for k, ln := range lines {
		if ln == "" {
			on = false
			continue
		}
		var sb strings.Builder
		if on {
			sb.WriteString("\x1b[4m")
		}
		for i := 0; i < len(ln); {
			if ln[i] == 0x1b && i+1 < len(ln) && ln[i+1] == '[' {
				j := i + 2
				for j < len(ln) && (ln[j] < 0x40 || ln[j] > 0x7e) {
					j++
				}
				if j < len(ln) {
					j++
				}
				seq := ln[i:j]
				sb.WriteString(seq)
				if on && (seq == "\x1b[m" || seq == "\x1b[0m") {
					sb.WriteString("\x1b[4m")
				}
				i = j
				continue
			}
			r, size := rune(ln[i]), 1
			if r >= 0x80 {
				r, size = utf8.DecodeRuneInString(ln[i:])
			}
			switch r {
			case markOn:
				if !on {
					sb.WriteString("\x1b[4m")
				}
				on = true
			case markOff:
				if on {
					sb.WriteString("\x1b[24m")
				}
				on = false
			default:
				sb.WriteString(ln[i : i+size])
			}
			i += size
		}
		if on {
			sb.WriteString("\x1b[24m")
		}
		out[k] = sb.String()
	}
	return out
}

// markedMarkdown draws Markdown src with marks underlined (vocabulary
// 12.2). When the marked source is longer than markdown draws, it would be
// cut, so src is drawn without marks.
func markedMarkdown(src string, marks []halyard.Mark, width int) []string {
	if len(marks) == 0 || len(src) > maxMarkdown {
		return markdown(src, width)
	}
	marked := markSource(src, marks)
	if len(marked) > maxMarkdown {
		return markdown(src, width)
	}
	return markedLines(markdown(marked, width))
}

// moveMarkers returns target without markers, and the markers it held, so
// they can go after the link (vocabulary 12.2).
func moveMarkers(target string) (clean, markers string) {
	if !strings.ContainsAny(target, string([]rune{markOn, markOff})) {
		return target, ""
	}
	var c, m strings.Builder
	for _, r := range target {
		if r == markOn || r == markOff {
			m.WriteRune(r)
		} else {
			c.WriteRune(r)
		}
	}
	return c.String(), m.String()
}
