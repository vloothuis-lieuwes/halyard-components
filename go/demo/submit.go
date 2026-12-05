package demo

import (
	"fmt"
	"net/url"
	"slices"
	"strings"
	"time"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

type refusal struct {
	halyard.Problem
	// to is the page that asks for input, with code needs_input.
	to string
}

func refuse(code, subject, path, detail string) *refusal {
	return &refusal{Problem: halyard.Problem{Code: code, Subject: subject, Path: path, Detail: detail}}
}

type result struct {
	warnings []halyard.Problem
	to       string
	focus    string
	// dismiss closes the task page the form was on (core 6.5).
	dismiss bool
}

// needsInput is the refusal that asks the user for more input on the page
// at to (core 7.2).
func needsInput(subject, to string) *refusal {
	return &refusal{halyard.Problem{Code: halyard.CodeNeedsInput, Subject: subject, Detail: "More input is needed."}, to}
}

// fromForm reports whether the submit is a form action: its subject is
// form markup on a task page.
func fromForm(sub *halyard.Submit) bool { return strings.HasPrefix(sub.Subject, "form:") }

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
		res, r := s.setField(t, a.ID, str("value"), sub.Subject)
		if res != nil {
			res.dismiss = true
		}
		return res, r
	case a.ID == "wontdo":
		if !fromForm(sub) {
			// The board and the item ask for the reason on a task page.
			return nil, needsInput(sub.Subject, "/item/"+t.ID+"/wontdo")
		}
		if str("note") == "" {
			return nil, refuse(halyard.CodeInvalid, sub.Subject, "/values/note", "Say why.")
		}
		t.Status = "done"
		s.touch(t, "status")
		return &result{dismiss: true}, nil
	case a.ID == "create":
		st, pr := "backlog", str("priority")
		if u, err := url.Parse(sub.Path); err == nil {
			if g, lane, ok := laneParts(u.Query().Get("lane")); ok {
				st = lane
				if g != "" {
					pr = g
				}
			}
		}
		n, r := s.create(str("title"), st, pr, nil)
		if r != nil {
			return nil, r
		}
		return &result{focus: n.ID, dismiss: true}, nil
	case a.ID == "adddep":
		n, r := s.create(str("title"), "backlog", str("priority"), t)
		if r != nil {
			return nil, r
		}
		return &result{to: "/item/" + n.ID}, nil
	case a.ID == "reschedule" || a.ID == "resize":
		if !fromForm(sub) && (str("start") == "" || str("end") == "") {
			// The twin of a drag sends no dates; a task page asks for them.
			return nil, needsInput(sub.Subject, "/item/"+t.ID+"/reschedule")
		}
		res, r := s.reschedule(t, str("start"), str("end"), sub.Subject)
		if res != nil && fromForm(sub) {
			res.dismiss = true
		}
		return res, r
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
		return nil, refuse(halyard.CodeInvalid, subject, "/values/value", "Pick one of "+strings.Join(allowed, ", ")+".")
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
		return nil, refuse(halyard.CodeInvalid, "", "/values/title", "A title is required.")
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
