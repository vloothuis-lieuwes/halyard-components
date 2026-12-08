package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/demo"
	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// demoSeed fixes the demo's chaos generator. Its pages do not depend on it.
const demoSeed = 7

// newHandler serves the demo at /demo, the passing fixtures together at
// /fixtures, the gallery app at /widgets, every story at /story/<name>
// and the story list at /stories.json.
func newHandler(stories []Story) (http.Handler, error) {
	mux := http.NewServeMux()

	ds, err := demo.New(&server.Hub{}, demoSeed)
	if err != nil {
		return nil, err
	}
	dh, err := demo.Handler(ds)
	if err != nil {
		return nil, err
	}
	mux.Handle("/demo/", http.StripPrefix("/demo", dh))

	side := sidePage(stories)
	all := &pages{title: "Fixtures", pages: map[string]*halyard.Page{}}
	app := &pages{title: "Rela widget gallery", home: widgetIndex, pages: map[string]*halyard.Page{}}
	for _, s := range stories {
		if s.page == nil {
			continue
		}
		if s.Status != "" {
			// The gallery app: every screen together, without the
			// fixtures' side page; the shell nav lists them.
			app.add(s.page, nil)
			app.addMore(s.more)
			label := s.Title
			if s.Group == groupWidgets {
				label = "Index"
			}
			app.nav = append(app.nav, halyard.NavItem{Label: label, Path: s.page.Path, Group: s.Group})
			if !strings.HasPrefix(s.Base, "/story/") {
				continue
			}
		}
		one := &pages{title: s.Title, home: s.Path, pages: map[string]*halyard.Page{}}
		one.nav = []halyard.NavItem{{Label: shortTitle(s.Title), Path: s.Path, Group: s.Group}}
		one.add(s.page, side)
		one.addMore(s.more)
		if side != nil && s.page.Path != side.Path {
			one.add(side, nil)
		}
		h, err := server.Handler(one, server.Options{Catalog: vocab.Catalog})
		if err != nil {
			return nil, err
		}
		mux.Handle(s.Base+"/", http.StripPrefix(s.Base, h))

		if s.Check == "ok" && s.Status == "" {
			if _, dup := all.pages[s.page.Path]; !dup {
				all.add(s.page, side)
				if s.page.Path != sidePath {
					all.nav = append(all.nav, halyard.NavItem{Label: shortTitle(s.Title), Path: s.page.Path, Group: "Fixtures"})
				}
			}
		}
	}
	ah, err := server.Handler(app, server.Options{Catalog: vocab.Catalog})
	if err != nil {
		return nil, err
	}
	mux.Handle(widgetBase+"/", http.StripPrefix(widgetBase, ah))

	all.home = "/s/eng/dashboard"
	h, err := server.Handler(all, server.Options{Catalog: vocab.Catalog})
	if err != nil {
		return nil, err
	}
	mux.Handle("/fixtures/", http.StripPrefix("/fixtures", h))

	list, err := json.Marshal(stories)
	if err != nil {
		return nil, err
	}
	mux.HandleFunc("GET /stories.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(list)
	})
	return mux, nil
}

// pages is a read-only Halyard provider over fixed pages.
type pages struct {
	title string
	home  string
	nav   []halyard.NavItem
	pages map[string]*halyard.Page
	// outcomes are the fixed answers to submits, by page path.
	outcomes map[string]*halyard.Outcome
}

// add stores p, with side in a sidebar region when it has no regions.
func (ps *pages) add(p, side *halyard.Page) {
	c := clone(p)
	if side != nil && c.Regions == nil && c.Path != side.Path {
		c.Regions = []halyard.Region{{ID: "nav", Type: vocab.TypeSidebarV1, Path: side.Path}}
	}
	ps.pages[c.Path] = c
}

// addMore stores a story's other pages and their outcomes.
func (ps *pages) addMore(more []morePage) {
	for _, m := range more {
		ps.add(&m.Page, nil)
		if m.Outcome != nil {
			if ps.outcomes == nil {
				ps.outcomes = map[string]*halyard.Outcome{}
			}
			ps.outcomes[m.Page.Path] = m.Outcome
		}
	}
}

func (ps *pages) Shell(context.Context) (*halyard.Shell, error) {
	return &halyard.Shell{Halyard: halyard.Version, Title: ps.title, Home: ps.home, Nav: ps.nav}, nil
}

func (ps *pages) Page(_ context.Context, path string, _ manifest.Caps) (*halyard.Page, error) {
	if p, ok := ps.pages[path]; ok {
		return clone(p), nil
	}
	base, _, _ := strings.Cut(path, "?")
	for k, p := range ps.pages {
		if b, _, _ := strings.Cut(k, "?"); b == base {
			return clone(p), nil
		}
	}
	return nil, server.ErrNotFound
}

// Submit answers with the page's fixed outcome, if it has one, and
// otherwise refuses. It stores nothing.
func (ps *pages) Submit(_ context.Context, sub *halyard.Submit, _ manifest.Caps) (*halyard.Outcome, error) {
	base, _, _ := strings.Cut(sub.Path, "?")
	if o, ok := ps.outcomes[base]; ok {
		c := *o
		return &c, nil
	}
	return &halyard.Outcome{Outcome: halyard.Refused,
		Refused: []halyard.Problem{{Code: halyard.CodeForbidden, Detail: "The gallery stores nothing."}}}, nil
}

// Topics makes every page static: the gallery never changes them.
func (ps *pages) Topics(context.Context, string) ([]string, error) { return nil, server.ErrStatic }

func clone(p *halyard.Page) *halyard.Page {
	b, err := json.Marshal(p)
	if err != nil {
		panic(err)
	}
	var c halyard.Page
	if err := json.Unmarshal(b, &c); err != nil {
		panic(err)
	}
	return &c
}

// shortTitle is the part of a fixture title before its colon.
func shortTitle(t string) string {
	before, _, _ := strings.Cut(t, ":")
	return before
}
