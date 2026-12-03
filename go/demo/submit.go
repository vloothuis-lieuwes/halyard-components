package demo

import (
	"fmt"
	"slices"
	"strings"
	"time"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

type refusal struct{ halyard.Problem }

func refuse(code, subject, path, detail string) *refusal {
	return &refusal{halyard.Problem{Code: code, Subject: subject, Path: path, Detail: detail}}
}

type result struct {
	warnings []halyard.Problem
	to       string
	focus    string
}

// subject maps a submit to its ticket: a block whose id is a ticket id, else
// the page's subject (the item header, its sections and page actions).
func (s *store) subject(p *halyard.Page, sub *halyard.Submit) *Ticket {
	if t := s.byID[sub.Subject]; t != nil {
		return t
	}
	return s.byID[p.Subject]
}

func checkPreconditions(t *Ticket, sub *halyard.Submit) *refusal {
	if len(sub.Preconditions) > 0 && t == nil {
		return refuse(halyard.CodeInvalid, sub.Subject, "", "Preconditions need a subject.")
	}
	for f, tok := range sub.Preconditions {
		if t.token(f) != tok {
			return refuse(halyard.CodeStale, sub.Subject, "/fields/"+f, "Changed by someone else; look again and retry.")
		}
	}
	return nil
}

func (s *store) apply(a *halyard.Action, t *Ticket, sub *halyard.Submit) (*result, *refusal) {
	str := func(k string) string { v, _ := sub.Values[k].(string); return strings.TrimSpace(v) }
	switch {
	case a.ID == "move":
		_, st, ok := laneParts(sub.Target)
		if !ok {
			return nil, refuse(halyard.CodeInvalid, sub.Subject, "", "Not a lane.")
		}
		return s.transition(t, st, sub.Subject)
	case strings.HasPrefix(a.ID, "to:"):
		return s.transition(t, strings.TrimPrefix(a.ID, "to:"), sub.Subject)
	case a.ID == "priority" || a.ID == "effort" || a.ID == "kind":
		return s.setField(t, a.ID, str("value"), sub.Subject)
	case a.ID == "wontdo":
		if str("note") == "" {
			return nil, refuse(halyard.CodeInvalid, sub.Subject, "/fields/note", "Say why.")
		}
		t.Status = "done"
		s.touch(t, "status")
		return &result{}, nil
	case a.ID == "create" || a.ID == "add":
		g, st, ok := laneParts(sub.Subject)
		if !ok && a.ID == "add" {
			return nil, refuse(halyard.CodeInvalid, sub.Subject, "", "Not a lane.")
		}
		if !ok {
			st = "backlog"
		}
		pr := str("priority")
		if g != "" {
			pr = g
		}
		n, r := s.create(str("title"), st, pr, nil)
		if r != nil {
			return nil, r
		}
		return &result{to: "/item/" + n.ID, focus: n.ID}, nil
	case a.ID == "adddep":
		n, r := s.create(str("title"), "backlog", str("priority"), t)
		if r != nil {
			return nil, r
		}
		return &result{to: "/item/" + n.ID}, nil
	case a.ID == "reschedule" || a.ID == "resize":
		return s.reschedule(t, str("start"), str("end"), sub.Subject)
	}
	return nil, refuse(halyard.CodeUnknownAction, sub.Subject, "", "This action is not available.")
}

func (s *store) transition(t *Ticket, st, subject string) (*result, *refusal) {
	path := "/fields/status"
	if !slices.Contains(allowedMoves(t), st) {
		return nil, refuse(halyard.CodeConflict, subject, path,
			fmt.Sprintf("%s cannot move from %s to %s.", t.ID, statusName[t.Status], statusName[st]))
	}
	if st == "review" && t.Effort == "xl" {
		return nil, refuse(halyard.CodeInvalid, subject, path, "XL tickets must be split before review.")
	}
	t.Status = st
	s.touch(t, "status")
	return &result{}, nil
}

func (s *store) setField(t *Ticket, f, v, subject string) (*result, *refusal) {
	allowed := map[string][]string{"priority": priorities, "effort": efforts, "kind": kinds}[f]
	if !slices.Contains(allowed, v) {
		return nil, refuse(halyard.CodeInvalid, subject, "/fields/"+f, "Pick one of "+strings.Join(allowed, ", ")+".")
	}
	switch f {
	case "priority":
		t.Priority = v
	case "effort":
		t.Effort = v
	case "kind":
		t.Kind = v
	}
	s.touch(t, f)
	res := &result{}
	if t.Priority == "critical" && t.Effort == "xl" {
		res.warnings = append(res.warnings, halyard.Problem{Code: "risky", Subject: subject, Path: "/fields/" + f,
			Detail: "Critical XL work is hard to land; consider splitting it."})
	}
	return res, nil
}

func (s *store) create(title, status, priority string, after *Ticket) (*Ticket, *refusal) {
	if title == "" {
		return nil, refuse(halyard.CodeInvalid, "", "/fields/title", "A title is required.")
	}
	if !slices.Contains(priorities, priority) {
		priority = "medium"
	}
	n := &Ticket{ID: fmt.Sprintf("NEW-%03d", s.next), Title: title, Status: status, Priority: priority,
		Kind: "chore", Effort: "m", Start: Epoch, ver: map[string]int{}}
	s.next++
	if after != nil {
		n.Deps = []string{after.ID}
		n.Start = after.End.AddDate(0, 0, 1)
	}
	n.End = n.Start.AddDate(0, 0, effortDays[n.Effort]-1)
	s.tickets = append(s.tickets, n)
	s.byID[n.ID] = n
	s.touch(n, "status")
	return n, nil
}

func (s *store) reschedule(t *Ticket, startS, endS, subject string) (*result, *refusal) {
	if t.Status == "done" {
		return nil, refuse(halyard.CodeForbidden, subject, "", "Done work cannot be rescheduled.")
	}
	start, err1 := time.Parse(time.DateOnly, startS)
	end, err2 := time.Parse(time.DateOnly, endS)
	if err1 != nil || err2 != nil {
		return nil, refuse(halyard.CodeInvalid, subject, "/fields/start", "Dates must be YYYY-MM-DD.")
	}
	if end.Before(start) {
		return nil, refuse(halyard.CodeInvalid, subject, "/fields/end", "The end must not be before the start.")
	}
	for _, d := range t.Deps {
		if dep := s.byID[d]; dep != nil && !start.After(dep.End) {
			return nil, refuse(halyard.CodeConflict, subject, "/fields/start",
				fmt.Sprintf("%s cannot start before %s ends on %s.", t.ID, d, day(dep.End)))
		}
	}
	t.Start, t.End = start, end
	s.touch(t, "plan")
	moved := s.cascade(t, map[string]bool{t.ID: true})
	res := &result{}
	if moved > 0 {
		res.warnings = append(res.warnings, halyard.Problem{Code: "cascade", Subject: subject,
			Detail: fmt.Sprintf("Moved %d dependant(s) to keep their order.", moved)})
	}
	return res, nil
}

func (s *store) cascade(t *Ticket, seen map[string]bool) int {
	moved := 0
	for _, o := range s.dependants(t.ID) {
		if seen[o.ID] || o.Start.After(t.End) {
			continue
		}
		seen[o.ID] = true
		shift := t.End.AddDate(0, 0, 1).Sub(o.Start)
		o.Start, o.End = o.Start.Add(shift), o.End.Add(shift)
		s.touch(o, "plan")
		moved += 1 + s.cascade(o, seen)
	}
	return moved
}
