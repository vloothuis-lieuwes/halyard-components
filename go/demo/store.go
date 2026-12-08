package demo

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"slices"
	"time"
)

//go:embed data/tickets.json
var seed []byte

// Ticket is one demo ticket. End is inclusive.
type Ticket struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Status   string `json:"status"`
	Priority string `json:"priority"`
	Kind     string `json:"kind"`
	Effort   string `json:"effort"`
	Start    time.Time
	End      time.Time
	Deps     []string
	rank     int
	ver      map[string]int
}

var (
	statuses   = []string{"backlog", "ready", "planning", "blocked", "in-progress", "review", "done"}
	priorities = []string{"critical", "high", "medium", "low"}
	efforts    = []string{"xs", "s", "m", "l", "xl"}
	kinds      = []string{"chore", "docs", "enhancement", "refactor", "test"}
	effortDays = map[string]int{"xs": 1, "s": 2, "m": 4, "l": 7, "xl": 12}
	statusName = map[string]string{"backlog": "Backlog", "ready": "Ready", "planning": "Planning", "blocked": "Blocked",
		"in-progress": "In progress", "review": "Review", "done": "Done"}
	transitionName = map[string]string{"backlog": "Back to backlog", "ready": "Mark ready", "planning": "Start planning",
		"blocked": "Block", "in-progress": "Start", "review": "Send to review", "done": "Done"}
)

// Epoch is the first day of the demo plan.
var Epoch = time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)

type store struct {
	tickets []*Ticket
	byID    map[string]*Ticket
	rev     int
	next    int
}

func newStore() (*store, error) {
	var ts []*Ticket
	if err := json.Unmarshal(seed, &ts); err != nil {
		return nil, fmt.Errorf("demo: seed: %w", err)
	}
	s := &store{byID: map[string]*Ticket{}, next: 1}
	cursor := map[string]time.Time{}
	last := map[string]string{}
	count := map[string]int{}
	for i, t := range ts {
		if _, ok := effortDays[t.Effort]; !ok {
			t.Effort = "m"
		}
		start, ok := cursor[t.Kind]
		if !ok {
			start = Epoch
		}
		count[t.Kind]++
		if count[t.Kind]%3 != 0 && last[t.Kind] != "" {
			t.Deps = []string{last[t.Kind]}
		} else if count[t.Kind] > 1 {
			start = start.AddDate(0, 0, -effortDays[t.Effort]/2)
		}
		t.Start = start
		t.End = start.AddDate(0, 0, effortDays[t.Effort]-1)
		t.rank = i
		t.ver = map[string]int{}
		cursor[t.Kind] = t.End.AddDate(0, 0, 1)
		last[t.Kind] = t.ID
		s.tickets = append(s.tickets, t)
		s.byID[t.ID] = t
	}
	return s, nil
}

func (s *store) touch(t *Ticket, fields ...string) {
	s.rev++
	for _, f := range fields {
		t.ver[f] = s.rev
	}
	if slices.Contains(fields, "status") {
		t.rank = s.rev + len(s.tickets)
	}
}

func (t *Ticket) token(field string) string {
	if field == "start" || field == "end" {
		field = "plan"
	}
	return fmt.Sprintf("r%d", t.ver[field])
}

func (t *Ticket) versions() map[string]string {
	out := map[string]string{}
	for _, f := range []string{"status", "priority", "effort", "kind", "title", "start", "end"} {
		out[f] = t.token(f)
	}
	return out
}

func (s *store) inStatus(status string) []*Ticket {
	var out []*Ticket
	for _, t := range s.tickets {
		if t.Status == status {
			out = append(out, t)
		}
	}
	slices.SortStableFunc(out, func(a, b *Ticket) int { return a.rank - b.rank })
	return out
}

func (s *store) dependants(id string) []*Ticket {
	var out []*Ticket
	for _, t := range s.tickets {
		if slices.Contains(t.Deps, id) {
			out = append(out, t)
		}
	}
	return out
}

// allowedMoves: one lane left or right (skipping blocked), planning to
// in-progress, and anything open may become blocked; blocked returns to ready or in-progress.
func allowedMoves(t *Ticket) []string {
	if t.Status == "blocked" {
		return []string{"ready", "in-progress"}
	}
	i := slices.Index(statuses, t.Status)
	var out []string
	for _, j := range []int{i - 1, i + 1} {
		if j >= 0 && j < len(statuses) && statuses[j] != "blocked" && !slices.Contains(out, statuses[j]) {
			out = append(out, statuses[j])
		}
	}
	if t.Status == "planning" {
		out = append(out, "in-progress")
	}
	if t.Status != "done" {
		out = append(out, "blocked")
	}
	return out
}

func tone(t *Ticket) string {
	switch t.Status {
	case "done":
		return "success"
	case "blocked":
		return "danger"
	case "in-progress", "review":
		return "active"
	}
	return "waiting"
}

func progress(t *Ticket) float64 {
	return map[string]float64{"planning": 0.1, "blocked": 0.3, "in-progress": 0.5, "review": 0.85, "done": 1}[t.Status]
}

func day(t time.Time) string { return t.Format(time.DateOnly) }

func dates(t *Ticket) string { return day(t.Start) + " to " + day(t.End) }
