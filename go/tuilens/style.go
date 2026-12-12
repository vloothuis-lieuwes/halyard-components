package tuilens

import (
	"strings"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
)

// Fixed text styles. Slot, tone and scale colours are in colors.go.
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

// selSGR starts a selected line (stSel); idleSGR replaces it in a pane
// without the keyboard, so only the focused pane shows the reversed bar
// and the selection elsewhere stays in view, underlined.
var (
	selSGR  = strings.TrimSuffix(stSel.Render("x"), "x\x1b[m")
	idleSGR = "\x1b[4m"
)

// idle returns s, a lens view, with its selection drawn as idle when the
// pane is not focused.
func idle(s string, focused bool) string {
	if focused {
		return s
	}
	if selSGR != "" {
		s = strings.ReplaceAll(s, selSGR, idleSGR)
	}
	// The gutter marker of the list lenses turns dim.
	s = strings.ReplaceAll(s, tui.Styles.Marker.Render("▌◆"), tui.Styles.Dim.Render("▌")+tui.Styles.Marker.Render("◆"))
	return strings.ReplaceAll(s, tui.Styles.Marker.Render("▌ "), tui.Styles.Dim.Render("▌ "))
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

// itemName is the name of a block for a control, bar or message: its label,
// or the neutral word "Item" without one. Never its id (core 3).
func itemName(b *halyard.Block) string {
	if b.Label != "" {
		return b.Label
	}
	return tui.T("Item")
}
