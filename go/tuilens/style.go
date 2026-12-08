package tuilens

import (
	"strings"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Colours follow the web client's palette as far as 16 colours allow.
var (
	stDim     = tui.Styles.Dim
	stBold    = tui.Styles.Label
	stSel     = lipgloss.NewStyle().Reverse(true)
	stHead    = tui.Styles.Section
	stKey     = lipgloss.NewStyle().Foreground(lipgloss.Color("6"))
	stAdd     = lipgloss.NewStyle().Foreground(lipgloss.Color("2")).Underline(true)
	stDel     = lipgloss.NewStyle().Foreground(lipgloss.Color("1")).Strikethrough(true)
	stCode    = lipgloss.NewStyle().Foreground(lipgloss.Color("3"))
	stLink    = lipgloss.NewStyle().Foreground(lipgloss.Color("4")).Underline(true)
	stItalic  = lipgloss.NewStyle().Italic(true)
	stCurrent = lipgloss.NewStyle().Foreground(lipgloss.Color("14")).Bold(true)
	stMarked  = lipgloss.NewStyle().Foreground(lipgloss.Color("13")).Bold(true)
	stCell    = lipgloss.NewStyle().Underline(true).Bold(true)
)

// toneColor maps a vocabulary tone to a colour. An unknown tone is neutral.
func toneColor(tone string) lipgloss.Style {
	switch tone {
	case vocab.ToneAttention:
		return lipgloss.NewStyle().Foreground(lipgloss.Color("9"))
	case vocab.ToneActive:
		return lipgloss.NewStyle().Foreground(lipgloss.Color("12"))
	case vocab.ToneWaiting:
		return lipgloss.NewStyle().Foreground(lipgloss.Color("11"))
	case vocab.ToneDone:
		return lipgloss.NewStyle().Foreground(lipgloss.Color("10"))
	}
	return lipgloss.NewStyle().Foreground(lipgloss.Color("7"))
}

// colorStyle is the palette colour name when set, else the tone's colour.
func colorStyle(color, tone string) lipgloss.Style {
	if c, ok := palette[color]; ok {
		return lipgloss.NewStyle().Foreground(lipgloss.Color(c.Background))
	}
	return toneColor(tone)
}

// toneDot is a coloured dot for a tone; the shape also differs, so the
// tone does not rely on colour alone.
func toneDot(tone string) string {
	sym := "●"
	switch tone {
	case vocab.ToneAttention:
		sym = "▲"
	case vocab.ToneWaiting:
		sym = "◐"
	case vocab.ToneDone:
		sym = "✓"
	case vocab.ToneActive:
		sym = "◆"
	}
	return toneColor(tone).Render(sym)
}

// fit cuts s to width cells and pads it to exactly width.
func fit(s string, width int) string {
	if width <= 0 {
		return ""
	}
	s = ansi.Truncate(s, width, "…")
	if w := lipgloss.Width(s); w < width {
		s += strings.Repeat(" ", width-w)
	}
	return s
}

// cut cuts s to width cells.
func cut(s string, width int) string {
	if width <= 0 {
		return ""
	}
	return ansi.Truncate(s, width, "…")
}

// one makes server text one line. Text on the cleaned page is already
// clean; Line also folds newlines.
func one(s string) string { return tui.Line(tui.Clip(s, 4096)) }

// highlight draws a selected line in reverse video over the full width.
func highlight(s string, selected bool, width int) string {
	if !selected {
		return s
	}
	return stSel.Render(ansi.Strip(fit(s, width)))
}

// window returns the first item to draw so that cur shows among n items
// with room for h, keeping top when it still works.
func window(top, cur, n, h int) int {
	if h <= 0 || n <= h {
		return 0
	}
	if cur < top {
		top = cur
	}
	if cur >= top+h {
		top = cur - h + 1
	}
	return min(max(top, 0), n-h)
}

func joinLines(lines []string, height int) string {
	if len(lines) > height {
		lines = lines[:height]
	}
	return strings.Join(lines, "\n")
}
