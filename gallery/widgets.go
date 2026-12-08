package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	halyard "github.com/vloothuis-lieuwes/halyard/go"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// The gallery app: one story per row of INVENTORY.md, a screen for each
// kind of block or widget of the Vue app of rela. Its fixtures are in
// fixtures/widgets; the app serves them together at /widgets, with an
// index at /w.

const (
	groupWidgets = "Gallery app"
	widgetBase   = "/widgets"
	widgetIndex  = "/w"
)

// widgetCategories are the inventory's categories, in the order the
// index and the site show them.
var widgetCategories = []struct{ id, title string }{
	{"values", "Values"},
	{"inputs", "Inputs"},
	{"board", "Board"},
	{"table", "Table"},
	{"calendar", "Calendar"},
	{"timeline", "Timeline"},
	{"dashboard", "Dashboard"},
	{"thread", "Thread"},
	{"history", "History"},
	{"item", "Item"},
	{"navigation", "Navigation"},
	{"overlay", "Overlays"},
	{"feedback", "Feedback"},
	{"toolbar", "Toolbar"},
}

// widgetStatuses are the inventory statuses with their index label and
// tone: a status means something, so it is a tone, not a slot.
var widgetStatuses = map[string]struct{ label, tone string }{
	"covered":    {"Covered", vocab.ToneSuccess},
	"built":      {"Built", vocab.ToneInfo},
	"missing":    {"Missing", vocab.ToneWarning},
	"needs-core": {"Needs core", vocab.ToneDanger},
}

func widgetGroup(cat string) string {
	for _, c := range widgetCategories {
		if c.id == cat {
			return groupWidgets + ": " + c.title
		}
	}
	return ""
}

// widgetStory is a gallery app story with what its index row needs.
type widgetStory struct {
	Story
	cat, covers string
}

// loadWidgets reads fixtures/widgets and adds the index story first.
func loadWidgets(dir string) ([]Story, error) {
	files, err := filepath.Glob(filepath.Join(dir, "widgets", "*.json"))
	if err != nil {
		return nil, err
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("gallery: no gallery app fixtures in %s/widgets", dir)
	}
	var ws []widgetStory
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			return nil, err
		}
		var fx fixtureFile
		if err := json.Unmarshal(b, &fx); err != nil {
			return nil, fmt.Errorf("gallery: %s: %w", f, err)
		}
		base := strings.TrimSuffix(filepath.Base(f), ".json")
		name := "w-" + base
		if !storyName.MatchString(name) {
			return nil, fmt.Errorf("gallery: fixture name %q is not [a-z0-9-]+", base)
		}
		st, ok := widgetStatuses[fx.Status]
		if !ok {
			return nil, fmt.Errorf("gallery: %s: status %q", f, fx.Status)
		}
		group := widgetGroup(fx.Group)
		if group == "" {
			return nil, fmt.Errorf("gallery: %s: group %q", f, fx.Group)
		}
		if fx.Check != "ok" || fx.Page.Path != widgetIndex+"/"+base {
			return nil, fmt.Errorf("gallery: %s: want check ok and path %s/%s", f, widgetIndex, base)
		}
		title := fx.Name
		if fx.Status == "missing" || fx.Status == "needs-core" {
			title += " (" + strings.ToLower(st.label) + ")"
		}
		for _, m := range fx.More {
			if !strings.HasPrefix(m.Page.Path, fx.Page.Path+"/") {
				return nil, fmt.Errorf("gallery: %s: more page %q is not under %s", f, m.Page.Path, fx.Page.Path)
			}
		}
		for _, c := range fx.Click {
			if strings.TrimSpace(c) == "" {
				return nil, fmt.Errorf("gallery: %s: empty click selector", f)
			}
		}
		p := fx.Page
		ws = append(ws, widgetStory{Story: Story{Name: name, Title: title, Group: group, Base: "/story/" + name,
			Path: p.Path, Check: "ok", Status: fx.Status, Click: fx.Click, page: &p, more: fx.More}, cat: fx.Group, covers: fx.Covers})
	}
	// Category order, then file order.
	var out []Story
	var sorted []widgetStory
	for _, c := range widgetCategories {
		for _, w := range ws {
			if w.cat == c.id {
				sorted = append(sorted, w)
				out = append(out, w.Story)
			}
		}
	}
	index := Story{Name: "w-index", Title: "Index", Group: groupWidgets, Base: widgetBase, Path: widgetIndex,
		Check: "ok", Status: "covered", page: indexPage(sorted)}
	return append([]Story{index}, out...), nil
}

// indexPage is the gallery app's home: a table of every story by
// category, with its status and the Halyard types that cover it.
func indexPage(ws []widgetStory) *halyard.Page {
	type m = map[string]any
	var blocks, markup []m
	for _, c := range widgetCategories {
		first, last, n := "", "", 0
		for _, w := range ws {
			if w.cat != c.id {
				continue
			}
			st := widgetStatuses[w.Status]
			id := strings.TrimPrefix(w.Name, "w-")
			blocks = append(blocks, m{"id": id, "type": vocab.TypeRecordV1,
				"label": strings.TrimSuffix(w.Title, " ("+strings.ToLower(st.label)+")"),
				"props": m{
					"fields": []m{
						{"field": "status", "label": "Status", "value": st.label},
						{"field": "covers", "label": "Halyard", "value": w.covers}},
				},
				"decor": []m{{"name": vocab.TypeLooksV1, "props": m{"looks": []m{{"key": "status", "tone": st.tone}}}}},
			})
			if first == "" {
				first = id
			}
			last = id
			n++
		}
		if n > 0 {
			markup = append(markup, m{"id": "g:" + c.id, "kind": vocab.TypeGroupV1, "label": c.title,
				"start": first, "end": last, "props": m{"count": n}})
		}
	}
	page := m{"halyard": halyard.Version, "path": widgetIndex, "title": "Rela widget gallery", "position": "p1",
		"lens": vocab.TypeTableV1,
		"props": m{
			"columns": []m{{"field": "status", "label": "Status"}, {"field": "covers", "label": "Halyard"}},
			"header":  "Every kind of block and widget of the Vue app of rela, with the Halyard types that draw it. See `gallery/INVENTORY.md`.",
		},
		"blocks": blocks, "markup": markup,
		"actions": []m{{"id": "open", "kind": "open", "label": "Open",
			"scope": m{"level": "block", "target": m{"type": vocab.TypeRecordV1}}, "to": widgetIndex + "/{id}"}},
	}
	b, err := json.Marshal(page)
	if err != nil {
		panic(err)
	}
	var p halyard.Page
	if err := json.Unmarshal(b, &p); err != nil {
		panic(err)
	}
	return &p
}
