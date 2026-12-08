// Package demo is an in-memory ticket tracker that serves Halyard pages in
// the halyard-components vocabulary: a board, a swimlane board, a timeline,
// a table and item pages.
package demo

import (
	"context"
	"encoding/json"
	"errors"
	"math/rand/v2"
	"net/http"
	"sync"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Server is the demo's server.Provider. Every method is safe for concurrent
// use.
type Server struct {
	mu  sync.Mutex
	st  *store
	hub *server.Hub
	rnd *rand.Rand
}

// New returns a demo server seeded with the embedded tickets. hub is
// notified after changes that do not come through a submit, such as chaos.
func New(hub *server.Hub, seed uint64) (*Server, error) {
	if hub == nil {
		return nil, errors.New("demo: nil hub")
	}
	st, err := newStore()
	if err != nil {
		return nil, err
	}
	return &Server{st: st, hub: hub, rnd: rand.New(rand.NewPCG(seed, seed^0x9e3779b97f4a7c15))}, nil
}

// Shell returns the navigation.
func (s *Server) Shell(context.Context) (*halyard.Shell, error) {
	return &halyard.Shell{Halyard: halyard.Version, Title: "Tickets", Home: "/board", Nav: []halyard.NavItem{
		{Label: "Board", Path: "/board", Group: "Views"},
		{Label: "Board by priority", Path: "/board?swim=priority", Group: "Views"},
		{Label: "Board, 5 per lane", Path: "/board?limit=5", Group: "Views"},
		{Label: "Timeline", Path: "/timeline", Group: "Views"},
		{Label: "Table", Path: "/table", Group: "Views"},
	}}, nil
}

// Page builds the page at path for a client that renders caps.
func (s *Server) Page(_ context.Context, path string, caps manifest.Caps) (*halyard.Page, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.st.page(path, caps)
}

// Submit re-checks the action with server.Check against the page as built
// for caps, compares preconditions, and applies it.
func (s *Server) Submit(_ context.Context, sub *halyard.Submit, caps manifest.Caps) (*halyard.Outcome, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, err := s.st.page(sub.Path, caps)
	if errors.Is(err, server.ErrNotFound) {
		return refused(refuse(halyard.CodeNotFound, sub.Subject, "", "The page is gone.")), nil
	}
	if err != nil {
		return nil, err
	}
	a, prob := server.Check(p, sub)
	if prob != nil {
		return refused(&refusal{Problem: *prob}), nil
	}
	t := s.st.subject(p, sub)
	if r := checkPreconditions(t, sub); r != nil {
		// A stale refusal shows the current page, so the user sees what
		// changed (core 7.3).
		out := refused(r)
		out.Frame = &halyard.Frame{Page: p}
		return out, nil
	}
	if t == nil && a.ID != "create" {
		return refused(refuse(halyard.CodeNotFound, sub.Subject, "", "No such ticket.")), nil
	}
	res, r := s.st.apply(a, t, sub)
	if r != nil {
		return refused(r), nil
	}
	out := &halyard.Outcome{Outcome: halyard.Stored, Warnings: res.warnings, Focus: res.focus, Dismiss: res.dismiss}
	// A new dependant opens on its own page; other creations only focus.
	if a.ID == "adddep" {
		out.To = res.to
	}
	return out, nil
}

func refused(r *refusal) *halyard.Outcome {
	return &halyard.Outcome{Outcome: halyard.Refused, Refused: []halyard.Problem{r.Problem}, To: r.to}
}

// Chaos changes a random open ticket as another user would, and wakes the
// streams. It returns the ticket id and the field it changed.
func (s *Server) Chaos() (id, field string) {
	s.mu.Lock()
	for range 50 {
		t := s.st.tickets[s.rnd.IntN(len(s.st.tickets))]
		if t.Status == "done" {
			continue
		}
		if s.rnd.IntN(2) == 0 {
			mv := allowedMoves(t)
			t.Status = mv[s.rnd.IntN(len(mv))]
			s.st.touch(t, "status")
			id, field = t.ID, "status"
		} else {
			t.Priority = priorities[s.rnd.IntN(len(priorities))]
			s.st.touch(t, "priority")
			id, field = t.ID, "priority"
		}
		break
	}
	s.mu.Unlock()
	s.hub.Notify()
	return id, field
}

// Handler returns the Halyard binding at the root plus POST /chaos.
func Handler(s *Server) (http.Handler, error) {
	if s == nil {
		return nil, errors.New("demo: nil server")
	}
	h, err := server.Handler(s, server.Options{Hub: s.hub, Catalog: vocab.Catalog, Validate: true})
	if err != nil {
		return nil, err
	}
	mux := http.NewServeMux()
	mux.Handle("/", h)
	mux.HandleFunc("POST /chaos", func(w http.ResponseWriter, _ *http.Request) {
		id, f := s.Chaos()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"changed": id, "field": f})
	})
	return mux, nil
}
