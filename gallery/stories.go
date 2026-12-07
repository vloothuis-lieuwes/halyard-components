package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// A Story is one page the gallery shows in every client.
type Story struct {
	// Name is the story's id and file name: [a-z0-9-]+.
	Name  string `json:"name"`
	Title string `json:"title"`
	Group string `json:"group"`
	// Base is the server base of the story, below the gallery server.
	Base string `json:"base"`
	// Path is the page the client opens first.
	Path string `json:"path"`
	// Check is the fixture's expected lens check result, "ok" when the
	// lens applies.
	Check string `json:"check"`
	// Status is set on gallery app stories: "covered", "built",
	// "missing" or "needs-core" (INVENTORY.md).
	Status string `json:"status,omitempty"`
	// Click lists CSS selectors the web shot clicks in order once the
	// page has settled, such as an action that opens a region. Other
	// clients have no input and show the page as it opens.
	Click []string `json:"click,omitempty"`

	page *halyard.Page
	more []morePage
}

// Groups, in the order the site shows them.
const (
	groupApp     = "Example app: tickets"
	groupFixture = "Fixtures"
	groupShape   = "Shape check fails: outline"
)

var groupOrder = func() []string {
	g := []string{groupApp, groupWidgets}
	for _, c := range widgetCategories {
		g = append(g, widgetGroup(c.id))
	}
	return append(g, groupFixture, groupShape)
}()

var storyName = regexp.MustCompile(`^[a-z0-9-]+$`)

// sidePath is the menu fixture's path, the side page of fixture stories.
const sidePath = "/s/eng/_side"

// demoStories are pages of the demo ticket tracker (go/demo).
var demoStories = []Story{
	{Name: "app-board", Title: "Board", Path: "/board"},
	{Name: "app-board-priority", Title: "Board by priority", Path: "/board?swim=priority"},
	{Name: "app-board-limit", Title: "Board, 5 per lane", Path: "/board?limit=5"},
	{Name: "app-timeline", Title: "Timeline", Path: "/timeline"},
	{Name: "app-table", Title: "Table", Path: "/table"},
	{Name: "app-item", Title: "Ticket", Path: "/item/TKT-0HLG9H"},
}

type fixtureFile struct {
	Name  string       `json:"name"`
	Check string       `json:"check"`
	Page  halyard.Page `json:"page"`
	// Gallery app fixtures only.
	Group  string   `json:"group"`
	Status string   `json:"status"`
	Covers string   `json:"covers"`
	Click  []string `json:"click"`
	// More are the other pages of a gallery app story, such as the create
	// page a relation input opens or the source of its suggestions.
	More []morePage `json:"more"`
}

// morePage is another page of a gallery app story. Outcome, when set, is
// the fixed answer to every submit on the page; nothing is stored.
type morePage struct {
	Page    halyard.Page     `json:"page"`
	Outcome *halyard.Outcome `json:"outcome"`
}

// loadStories reads the top-level fixtures in dir and adds the demo pages.
func loadStories(dir string) ([]Story, error) {
	files, err := filepath.Glob(filepath.Join(dir, "*.json"))
	if err != nil {
		return nil, err
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("gallery: no fixtures in %s", dir)
	}
	var out []Story
	for _, s := range demoStories {
		s.Group, s.Base, s.Check = groupApp, "/demo", "ok"
		out = append(out, s)
	}
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			return nil, err
		}
		var fx fixtureFile
		if err := json.Unmarshal(b, &fx); err != nil {
			return nil, fmt.Errorf("gallery: %s: %w", f, err)
		}
		name := strings.TrimSuffix(filepath.Base(f), ".json")
		if !storyName.MatchString(name) {
			return nil, fmt.Errorf("gallery: fixture name %q is not [a-z0-9-]+", name)
		}
		if fx.Check == "" {
			fx.Check = "ok"
		}
		group := groupFixture
		if fx.Check != "ok" {
			group = groupShape
		}
		p := fx.Page
		out = append(out, Story{Name: name, Title: fx.Name, Group: group, Base: "/story/" + name,
			Path: p.Path, Check: fx.Check, page: &p})
	}
	widgets, err := loadWidgets(dir)
	if err != nil {
		return nil, err
	}
	out = append(out, widgets...)
	sort.SliceStable(out, func(i, j int) bool {
		gi, gj := groupIndex(out[i].Group), groupIndex(out[j].Group)
		if gi != gj {
			return gi < gj
		}
		if out[i].Group == groupApp || out[i].Status != "" {
			return false // keep the demo and inventory order
		}
		return out[i].Name < out[j].Name
	})
	return out, nil
}

func groupIndex(g string) int {
	for i, x := range groupOrder {
		if x == g {
			return i
		}
	}
	return len(groupOrder)
}

// sidePage returns the menu fixture, the side page of every fixture story.
func sidePage(stories []Story) *halyard.Page {
	for _, s := range stories {
		if s.Name == "menu" {
			return s.page
		}
	}
	return nil
}
