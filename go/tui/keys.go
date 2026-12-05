package tui

import (
	"slices"

	tea "github.com/charmbracelet/bubbletea"
	halyard "github.com/vloothuis-lieuwes/halyard/go"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// reserved keys are the client's own and never bind an action.
var reserved = []string{"up", "down", "left", "right", "home", "end", "enter", "esc", "backspace",
	"tab", "shift+tab", ".", " ", "ctrl+c", "ctrl+r", "?"}

func (m *Model) key(msg tea.KeyMsg) tea.Cmd {
	k := msg.String()
	switch {
	case k == "ctrl+c":
		m.Close()
		return tea.Quit
	case m.form != nil:
		return m.formKey(msg)
	case m.menu != nil:
		return m.menuKey(k)
	case m.pick != nil:
		return m.pickKey(k)
	}
	switch k {
	case "tab", "shift+tab":
		return m.cycleNav(k == "tab")
	case "backspace", "esc":
		return m.back()
	case "ctrl+r":
		return m.reload()
	case "?":
		m.status = helpText
		return nil
	}
	if m.view == nil || m.res == nil {
		if k == "q" {
			m.Close()
			return tea.Quit
		}
		return nil
	}
	switch k {
	case "up", "down", "left", "right", "home", "end":
		m.moveFocus(k)
		return nil
	case "enter":
		if e, ok := m.firstNavigation(m.focus); ok {
			return m.run(e)
		}
		if e, ok := m.formEntry(m.focus); ok {
			return m.run(e)
		}
		m.openMenu()
		return nil
	case ".":
		m.openMenu()
		return nil
	case " ":
		if m.lens == vocab.TypeBoardV1 && m.block(m.focus) != nil {
			m.startPick()
			return nil
		}
		m.openMenu()
		return nil
	}
	if e, ok := m.entryForKey(k); ok && !slices.Contains(reserved, k) {
		return m.run(e)
	}
	if m.lens == vocab.TypeTimelineV1 {
		if cmd, ok := m.dragKey(k); ok {
			return cmd
		}
	}
	switch k {
	case "L":
		m.forceList = !m.forceList
		m.recompute()
	case "q":
		m.Close()
		return tea.Quit
	}
	return nil
}

const helpText = "arrows move · enter open · . actions · space pick up (board) · <> [] {} drag (timeline) · " +
	"tab views · backspace back · L list · ctrl+r reload · q quit"

func (m *Model) cycleNav(forward bool) tea.Cmd {
	if m.shell == nil || len(m.shell.Nav) == 0 {
		return nil
	}
	i := slices.IndexFunc(m.shell.Nav, func(n halyard.NavItem) bool { return n.Path == m.path() })
	switch {
	case i < 0:
		i = 0
	case forward:
		i = (i + 1) % len(m.shell.Nav)
	default:
		i = (i - 1 + len(m.shell.Nav)) % len(m.shell.Nav)
	}
	m.history = m.history[:0]
	return m.navigate(m.shell.Nav[i].Path)
}

type menu struct {
	entries []entry
	idx     int
}

func (m *Model) openMenu() {
	es := m.scopeEntries()
	if len(es) == 0 {
		m.status = "No actions here."
		return
	}
	m.menu = &menu{entries: es}
}

func (m *Model) menuKey(k string) tea.Cmd {
	mn := m.menu
	switch k {
	case "up", "shift+tab":
		mn.idx = (mn.idx - 1 + len(mn.entries)) % len(mn.entries)
	case "down", "tab":
		mn.idx = (mn.idx + 1) % len(mn.entries)
	case "esc", ".":
		m.menu = nil
	case "enter", " ":
		m.menu = nil
		return m.run(mn.entries[mn.idx])
	default:
		for _, e := range mn.entries {
			if e.a.Key == k {
				m.menu = nil
				return m.run(e)
			}
		}
	}
	return nil
}
