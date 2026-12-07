package tuilens

import (
	tea "charm.land/bubbletea/v2"
)

// item is one row of a list lens: a selectable block or markup, or a
// row that is only drawn. draw returns the row's lines.
type item struct {
	id         string // block or markup id; "" for a row that is only drawn
	selectable bool
	act        func() tea.Cmd // for rows that are not blocks or markup
	draw       func(width int, selected, marked bool) []string
}

type cacheKey struct {
	i, width         int
	selected, marked bool
}

// list is the scrolling part every vertical lens shares. It draws only the
// rows on screen and keeps drawn rows until the page changes.
type list struct {
	items []item
	cur   int
	top   int
	cache map[cacheKey][]string
	// follow keeps the end in view when the list grows (threads, logs).
	follow bool
	// hideSel draws no selection, while the pane is not focused.
	hideSel bool
	// selFirst and selCount are the lines of the cursor's row in the last
	// view, selCount 0 when it was not drawn (tui.LensLines).
	selFirst, selCount int
}

// set replaces the rows, keeping the selection on the same id.
func (l *list) set(items []item) {
	prev := l.selected()
	atEnd := l.cur >= len(l.items)-1
	l.items, l.cache = items, map[cacheKey][]string{}
	if l.follow && atEnd {
		l.cur = len(items) - 1
		l.settle(-1)
		return
	}
	if prev != "" && l.selectID(prev) {
		return
	}
	l.cur = min(l.cur, len(items)-1)
	l.settle(1)
}

func (l *list) selected() string {
	if l.cur < 0 || l.cur >= len(l.items) {
		return ""
	}
	return l.items[l.cur].id
}

func (l *list) current() (item, bool) {
	if l.cur < 0 || l.cur >= len(l.items) {
		return item{}, false
	}
	return l.items[l.cur], true
}

func (l *list) selectID(id string) bool {
	for i, it := range l.items {
		if it.selectable && it.id == id {
			l.cur = i
			return true
		}
	}
	return false
}

// settle moves the cursor to the nearest selectable row in direction d,
// then the other way.
func (l *list) settle(d int) {
	if len(l.items) == 0 {
		l.cur = 0
		return
	}
	l.cur = min(max(l.cur, 0), len(l.items)-1)
	for _, dir := range []int{d, -d} {
		for i := l.cur; i >= 0 && i < len(l.items); i += dir {
			if l.items[i].selectable {
				l.cur = i
				return
			}
		}
	}
}

func (l *list) move(d int) {
	for i := l.cur + d; i >= 0 && i < len(l.items); i += d {
		if l.items[i].selectable {
			l.cur = i
			return
		}
	}
}

// key handles the movement keys.
func (l *list) key(k string, page int) bool {
	switch k {
	case "up", "k":
		l.move(-1)
	case "down", "j":
		l.move(1)
	case "pgup", "ctrl+u":
		for range max(1, page) {
			l.move(-1)
		}
	case "pgdown", "ctrl+d":
		for range max(1, page) {
			l.move(1)
		}
	case "g", "home":
		l.cur = 0
		l.settle(1)
	case "G", "end":
		l.cur = len(l.items) - 1
		l.settle(-1)
	default:
		return false
	}
	return true
}

func (l *list) lines(i, width int, marked map[string]bool) []string {
	k := cacheKey{i, width, i == l.cur && !l.hideSel, marked[l.items[i].id]}
	if out, ok := l.cache[k]; ok {
		return out
	}
	out := l.items[i].draw(width, k.selected, k.marked)
	l.cache[k] = out
	return out
}

// view draws the rows that fit in height, scrolled so the cursor shows.
func (l *list) view(width, height int, marked map[string]bool) []string {
	if len(l.items) == 0 || height <= 0 {
		return nil
	}
	if l.cur < l.top {
		l.top = l.cur
	}
	// Every row takes at least one line.
	if l.cur-l.top >= height {
		l.top = l.cur - height + 1
	}
	// Scroll down until the cursor's row ends on screen.
	for {
		h := 0
		end := -1
		for i := l.top; i < len(l.items) && h < height; i++ {
			h += len(l.lines(i, width, marked))
			if i == l.cur {
				end = h
			}
		}
		if (end >= 0 && end <= height) || l.top >= l.cur {
			break
		}
		l.top++
	}
	var out []string
	l.selCount = 0
	for i := l.top; i < len(l.items) && len(out) < height; i++ {
		rows := l.lines(i, width, marked)
		if i == l.cur && l.items[i].selectable {
			l.selFirst, l.selCount = len(out), min(len(rows), height-len(out))
		}
		out = append(out, rows...)
	}
	if len(out) > height {
		out = out[:height]
	}
	return out
}
