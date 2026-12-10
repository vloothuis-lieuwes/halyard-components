package tui

import (
	"fmt"
	"strings"

	"github.com/charmbracelet/lipgloss"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

var (
	stSel     = lipgloss.NewStyle().Reverse(true)
	stDim     = lipgloss.NewStyle().Faint(true)
	stBold    = lipgloss.NewStyle().Bold(true)
	stTarget  = lipgloss.NewStyle().Foreground(lipgloss.Color("3")).Bold(true)
	stWarn    = lipgloss.NewStyle().Foreground(lipgloss.Color("1")).Bold(true)
	stPending = lipgloss.NewStyle().Foreground(lipgloss.Color("6"))
	stDecline = lipgloss.NewStyle().Foreground(lipgloss.Color("1"))
	// Tones as vocabulary 2.2: one ANSI colour and one mark each, so a tone
	// never relies on colour alone.
	toneColor = map[string]string{vocab.ToneInfo: "4", vocab.ToneActive: "5", vocab.ToneWaiting: "3",
		vocab.ToneSuccess: "2", vocab.ToneWarning: "3", vocab.ToneDanger: "1"}
	toneMark = map[string]string{vocab.ToneInfo: "i", vocab.ToneActive: "◐", vocab.ToneWaiting: "◷",
		vocab.ToneSuccess: "✓", vocab.ToneWarning: "▲", vocab.ToneDanger: "!", vocab.ToneNeutral: "·"}
)

func toneDot(t string) string {
	c, ok := toneColor[t]
	if !ok {
		return toneMark[t]
	}
	return lipgloss.NewStyle().Foreground(lipgloss.Color(c)).Render(toneMark[t])
}

func pad(s string, w int) string {
	if w <= 0 {
		return ""
	}
	s = ansi.Truncate(s, w, "…")
	return s + strings.Repeat(" ", max(w-ansi.StringWidth(s), 0))
}

func padLeft(s string, w int) string {
	s = ansi.Truncate(s, w, "…")
	return strings.Repeat(" ", max(w-ansi.StringWidth(s), 0)) + s
}

func highlight(s string, on bool, w int) string {
	if !on {
		return s
	}
	return stSel.Render(pad(ansi.Strip(s), w))
}

func actionHint(a *halyard.Action) string {
	s := a.Label
	if a.Key != "" {
		s = "[" + a.Key + "] " + s
	}
	switch a.Weight {
	case "main":
		return stBold.Render(s)
	case "decline":
		return stDecline.Render(s)
	}
	return s
}

func (m *Model) keyHints(es []entry) string {
	var out []string
	seen := map[string]bool{}
	for _, e := range es {
		k := e.a.Key
		if k == "" || seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, actionHint(e.a))
	}
	return strings.Join(out, "  ")
}

func (m *Model) problemsFor(id, field string) []halyard.Problem {
	var out []halyard.Problem
	for _, p := range m.problems {
		if p.Subject == id && (field == "" || p.Path == "/fields/"+field) {
			out = append(out, p)
		}
	}
	return out
}

func problemText(p halyard.Problem) string {
	return p.Code + ": " + p.Detail
}

// View renders the whole screen.
func (m *Model) View() string {
	head := m.header()
	foot := m.footer()
	h := max(m.height-len(head)-len(foot), 3)
	var body []string
	switch {
	case m.gone != nil:
		body = []string{stWarn.Render("This page is no longer available: " + problemText(*m.gone))}
	case m.view == nil && m.loadErr != nil:
		body = []string{stWarn.Render("Could not load " + m.path() + ": " + m.loadErr.Error())}
	case m.view == nil:
		body = []string{"Loading…"}
	case m.res == nil:
		body = []string{stWarn.Render("This page is invalid: " + m.viewErr.Error())}
	default:
		body = m.body(h)
	}
	if len(body) > h {
		body = body[:h]
	}
	for len(body) < h {
		body = append(body, "")
	}
	lines := append(head, body...)
	lines = append(lines, foot...)
	for i, l := range lines {
		lines[i] = ansi.Truncate(l, m.width, "")
	}
	return strings.Join(lines, "\n")
}

func (m *Model) body(h int) []string {
	var lines []string
	focus := 0
	switch m.lens {
	case vocab.TypeBoardV1:
		return m.viewBoard(h)
	case vocab.TypeTimelineV1:
		lines, focus = m.viewTimeline()
	case vocab.TypeTableV1:
		lines, focus = m.viewTable()
	case vocab.TypeItemV1:
		lines, focus = m.viewItem()
	default:
		lines, focus = m.viewList()
	}
	return window(lines, focus, h)
}

func window(lines []string, focus, h int) []string {
	if len(lines) <= h {
		return lines
	}
	off := 0
	if focus >= h-1 {
		off = min(focus-h/2, len(lines)-h)
	}
	return lines[off : off+h]
}

func (m *Model) header() []string {
	var tabs []string
	for _, n := range m.entries {
		s := " " + n.Label + " "
		if n.Path == m.path() {
			s = stSel.Render(s)
		}
		tabs = append(tabs, s)
	}
	if m.menuErr != "" {
		tabs = append(tabs, stDim.Render("menu: "+m.menuErr+" · ctrl+r retry"))
	}
	title := m.path()
	info := ""
	if m.view != nil {
		title = m.view.Title
		lens := m.lens
		if lens == "" {
			lens = "outline"
		}
		info = fmt.Sprintf("   %s · %s · %s", m.view.Path, lens, m.view.Position)
		if m.forceList {
			info += " (outline forced)"
		}
	}
	out := []string{strings.Join(tabs, " "), stBold.Render(title) + m.factsText() + stDim.Render(info)}
	switch {
	case m.newer:
		out = append(out, stWarn.Render("This page is newer than this client understands; showing the outline."))
	case m.lensCode != "" && !m.forceList:
		out = append(out, stWarn.Render("Lens "+m.view.Lens+" does not fit ("+m.lensCode+"); showing the outline."))
	}
	return out
}

func (m *Model) footer() []string {
	out := []string{stDim.Render(strings.Repeat("─", max(m.width, 1)))}
	if m.form != nil {
		out = append(out, m.form.lines(m)...)
	}
	if m.menu != nil {
		out = append(out, m.menuLines()...)
	}
	if m.view != nil {
		for _, w := range m.view.Warnings {
			out = append(out, stWarn.Render("warning "+problemText(w)))
		}
	}
	for _, p := range m.problems {
		where := ""
		if p.Subject != "" {
			where = " (" + m.title(p.Subject) + strings.TrimPrefix(p.Path, "/fields") + ")"
		}
		out = append(out, stWarn.Render("! "+problemText(p)+where))
	}
	if m.res != nil {
		var here, page []entry
		for _, e := range m.scopeEntries() {
			if e.a.Scope.Level == halyard.LevelPage {
				page = append(page, e)
			} else {
				here = append(here, e)
			}
		}
		out = append(out, "here: "+m.keyHints(here), "page: "+m.keyHints(page))
	}
	live := "offline"
	if m.streamCancel != nil {
		live = "live"
	}
	return append(out, stDim.Render(live+" · ? help · q quit")+"  "+m.status)
}

func (m *Model) menuLines() []string {
	out := []string{stBold.Render("┌ Actions")}
	for i, e := range m.menu.entries {
		line := "│ " + actionHint(e.a)
		if e.field != "" {
			line = "│ " + m.fieldLabel(e.subject, e.field) + ": " + actionHint(e.a)
		}
		if e.a.Help != "" {
			line += stDim.Render("  " + e.a.Help)
		}
		if i == m.menu.idx {
			line = stSel.Render(ansi.Strip(line))
		}
		out = append(out, line)
	}
	return append(out, "└ enter run · esc close")
}

// factsText is the page's facts after its title (core 2.2): each value
// with its tone, after its label.
func (m *Model) factsText() string {
	facts, _ := page.Facts(m.view)
	out := ""
	for _, f := range facts {
		v := f.Value
		if f.Tone != "" && f.Tone != halyard.ToneNeutral {
			v = toneDot(string(f.Tone)) + " " + v
		}
		out += "  " + stDim.Render(f.Label+":") + " " + v
	}
	return out
}
