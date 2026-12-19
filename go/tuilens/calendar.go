package tuilens

import (
	"fmt"
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// calendar draws calendar@1 (vocabulary 11.2): a month grid, a week of
// day columns, or a day list, for the period the server built. The client
// builds no calendar paths: the period controls are a page form and page
// actions. A page with a form has input blocks, so the core TUI draws it as
// the outline (core 6.5). Arrows move through the events.
type calendar struct {
	base
	// selLine is the selected event's line in the last View, or -1.
	selLine int
	view    string
	anchor  time.Time
	events  []event
	byDay   map[time.Time][]int
	sel     int
}

type event struct {
	id    string
	label string
	key   string
	tone  string
	color *vocab.Swatch
	from  time.Time // day of the start in the app's time zone
	to    time.Time // day of the end, inclusive
	timed bool
	clock string // start time for timed events
}

func newCalendar(env tui.LensEnv) tui.LensView { return &calendar{base: base{env: env}} }

// day answers the calendar day of t in t's location, as midnight UTC, so
// days compare and step without DST gaps.
func day(t time.Time) time.Time {
	y, m, d := t.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// zone answers the app's time zone: the shell's timeZone, else the
// device's. Tests replace it.
var zone = tui.Zone

// parseWhen reads a span end: a date, or an instant in the app's time
// zone.
func parseWhen(s string) (time.Time, bool, bool) {
	if d, err := time.Parse(time.DateOnly, s); err == nil {
		return d, false, true
	}
	if d, err := time.Parse(time.RFC3339, s); err == nil {
		return d.In(zone()), true, true
	}
	return time.Time{}, false, false
}

// midnight reports whether t is the start of its day on its wall clock.
func midnight(t time.Time) bool {
	return t.Hour() == 0 && t.Minute() == 0 && t.Second() == 0 && t.Nanosecond() == 0
}

// today answers the current day in the app's time zone.
func today() time.Time { return day(Now().In(zone())) }

func (c *calendar) SetPage(p *tui.LensPage) {
	c.setPage(p)
	prev := c.Selected()
	cp, _, _ := vocab.DecodeCalendarV1(p.Page.Props)
	c.view = cp.View
	c.anchor = today()
	if a, err := time.Parse(time.DateOnly, cp.Anchor); err == nil {
		c.anchor = a
	}
	c.events, c.byDay = nil, map[time.Time][]int{}
	for i := range p.Page.Blocks {
		b := &p.Page.Blocks[i]
		if !(b.Type == vocab.TypeRecordV1) {
			continue
		}
		bp, _, _ := vocab.DecodeRecordV1(b.Props)
		if bp.Span == nil {
			continue
		}
		f, timed, ok1 := parseWhen(bp.Span.Start)
		t, _, ok2 := parseWhen(bp.Span.End)
		if !ok1 || !ok2 || t.Before(f) {
			continue
		}
		e := event{id: b.ID, label: itemName(b), key: one(recordKey(bp.Key)), tone: vocab.DecorTone(b.Decor), color: vocab.DecorColor(b.Decor), from: day(f), to: day(t), timed: timed}
		if timed {
			e.clock = f.Format("15:04")
			// An end at midnight does not reach into that day.
			if !t.After(f) || (day(t) != day(f) && midnight(t)) {
				e.to = day(t.Add(-time.Nanosecond))
			}
			e.to = maxTime(e.to, e.from)
		}
		idx := len(c.events)
		c.events = append(c.events, e)
		// Bounded: a bar adds at most 62 days of entries.
		lo, hi := c.period()
		for d := maxTime(e.from, lo); !d.After(e.to) && !d.After(hi); d = d.AddDate(0, 0, 1) {
			c.byDay[d] = append(c.byDay[d], idx)
		}
	}
	c.sel = 0
	c.Select(prev)
}

func maxTime(a, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}

// period returns the days the view shows.
func (c *calendar) period() (from, to time.Time) {
	switch c.view {
	case vocab.CalendarV1ViewDay:
		return c.anchor, c.anchor
	case vocab.CalendarV1ViewWeek:
		off := (int(c.anchor.Weekday()) + 6) % 7
		from = c.anchor.AddDate(0, 0, -off)
		return from, from.AddDate(0, 0, 6)
	}
	first := time.Date(c.anchor.Year(), c.anchor.Month(), 1, 0, 0, 0, 0, time.UTC)
	off := (int(first.Weekday()) + 6) % 7
	from = first.AddDate(0, 0, -off)
	last := first.AddDate(0, 1, -1)
	to = last.AddDate(0, 0, (7-int(last.Weekday()))%7)
	return from, to
}

func (c *calendar) Selected() string {
	if c.sel < 0 || c.sel >= len(c.events) {
		return ""
	}
	return c.events[c.sel].id
}

func (c *calendar) Select(id string) bool {
	for i, e := range c.events {
		if e.id == id {
			c.sel = i
			return true
		}
	}
	return false
}

func (c *calendar) Key(k string) (bool, tea.Cmd) {
	switch k {
	case "up", "k", "left", "h":
		c.sel = max(0, c.sel-1)
	case "down", "j", "right", "l":
		c.sel = min(len(c.events)-1, c.sel+1)
	case "g", "home":
		c.sel = 0
	case "G", "end":
		c.sel = len(c.events) - 1
	default:
		return false, nil
	}
	return true, nil
}

func (c *calendar) title() string {
	switch c.view {
	case vocab.CalendarV1ViewDay:
		return c.anchor.Format("Monday 2 January 2006")
	case vocab.CalendarV1ViewWeek:
		from, to := c.period()
		_, w := c.anchor.ISOWeek()
		return fmt.Sprintf("Week %d · %s – %s", w, from.Format("2 Jan"), to.Format("2 Jan 2006"))
	}
	return c.anchor.Format("January 2006")
}

// SelectedLines gives the selected event's line in the last View
// (tui.LensLines).
func (c *calendar) SelectedLines() (first, count int, ok bool) {
	return c.selLine, 1, c.selLine >= 0
}

func (c *calendar) View(width, height int, st tui.LensState) string {
	return idle(c.draw(width, height, st), st.Focused)
}

func (c *calendar) draw(width, height int, st tui.LensState) string {
	c.selLine = -1
	out := []string{stBold.Render(c.title()) + stDim.Render(fmt.Sprintf("  %d events · arrows move", len(c.events)))}
	switch c.view {
	case vocab.CalendarV1ViewDay:
		out = append(out, c.dayList(width, height-1, st)...)
	case vocab.CalendarV1ViewWeek:
		out = append(out, c.grid(width, height-1, 1, st)...)
	default:
		from, to := c.period()
		weeks := int(to.Sub(from).Hours()/24+1) / 7
		out = append(out, c.grid(width, height-1, max(1, weeks), st)...)
	}
	if c.selLine >= height {
		c.selLine = -1
	}
	return joinLines(out, height)
}

func (c *calendar) eventText(i int, w int, st tui.LensState) string {
	e := c.events[i]
	s := mark(e.color, e.tone) + " "
	if st.Marked[e.id] {
		s = stMarked.Render("◆") + " "
	}
	if e.timed {
		s += stDim.Render(e.clock) + " "
	}
	s += e.label
	return highlight(cut(s, w), i == c.sel, w)
}

// grid draws weeks of seven day columns.
func (c *calendar) grid(width, height, weeks int, st tui.LensState) []string {
	cw := max(6, (width-6)/7)
	from, _ := c.period()
	var out []string
	var names []string
	for d := range 7 {
		names = append(names, fit(from.AddDate(0, 0, d).Format("Mon"), cw))
	}
	out = append(out, stDim.Render(strings.Join(names, " ")))
	cellH := max(2, (height-1)/weeks)
	now := today()
	for w := range weeks {
		cols := make([][]string, 7)
		for d := range 7 {
			dd := from.AddDate(0, 0, w*7+d)
			num := fmt.Sprintf("%2d", dd.Day())
			switch {
			case dd.Equal(now):
				num = stCurrent.Render(num + " today")
			case dd.Month() != c.anchor.Month() && weeks > 1:
				num = stDim.Render(num)
			default:
				num = stBold.Render(num)
			}
			lines := []string{num}
			evs := c.byDay[dd]
			room := cellH - 1
			for j, i := range evs {
				if j == room-1 && len(evs) > room {
					lines = append(lines, stDim.Render(fmt.Sprintf("+%d more", len(evs)-j)))
					break
				}
				if i == c.sel && c.selLine < 0 {
					// 1 for the title line above the grid; a multi-day
					// event counts where it is first drawn.
					c.selLine = 1 + len(out) + len(lines)
				}
				lines = append(lines, c.eventText(i, cw, st))
			}
			cols[d] = lines
		}
		for i := range cellH {
			parts := make([]string, 7)
			for d := range 7 {
				if i < len(cols[d]) {
					parts[d] = fit(cols[d][i], cw)
				} else {
					parts[d] = strings.Repeat(" ", cw)
				}
			}
			out = append(out, strings.Join(parts, stDim.Render("│")))
		}
		out = append(out, stDim.Render(strings.Repeat("─", min(width, 7*cw+6))))
		if len(out) >= height {
			break
		}
	}
	return out
}

// dayList draws the events of one day, all-day first, in page order.
func (c *calendar) dayList(width, height int, st tui.LensState) []string {
	var out []string
	evs := c.byDay[c.anchor]
	if len(evs) == 0 {
		return []string{stDim.Render("  No events.")}
	}
	top := window(0, max(0, indexOf(evs, c.sel)), len(evs), height)
	for _, i := range evs[top:] {
		if i == c.sel {
			c.selLine = 1 + len(out)
		}
		out = append(out, "  "+c.eventText(i, width-2, st))
	}
	return out
}

func indexOf(xs []int, v int) int {
	for i, x := range xs {
		if x == v {
			return i
		}
	}
	return -1
}
