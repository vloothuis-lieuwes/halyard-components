package main

import (
	"fmt"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
)

// menuPath is the path of a gallery app's menu page (core 10.6).
const menuPath = "/_menu"

// menuItem is one entry of a generated menu page.
type menuItem struct {
	label, path, group string
}

// menuPage builds a plain menu page: one section per group, in first-seen
// order, with an entry block and an open action per item.
func menuPage(title string, items []menuItem) *halyard.Page {
	p := &halyard.Page{Halyard: halyard.Version, Path: menuPath, Title: title, Position: "m1"}
	root := &page.Node{}
	groups := map[string]*page.Node{}
	for i, it := range items {
		g := groups[it.group]
		if g == nil {
			g = &page.Node{Markup: &halyard.Markup{ID: fmt.Sprintf("g%d", len(groups)), Kind: baseline.TypeSectionV1, Label: it.group}}
			groups[it.group] = g
			root.Children = append(root.Children, g)
		}
		id := fmt.Sprintf("e%d", i)
		g.Children = append(g.Children, &page.Node{Block: &halyard.Block{ID: id, Type: baseline.TypeEntryV1, Label: it.label}})
		p.Actions = append(p.Actions, halyard.Action{ID: "go-" + id, Kind: halyard.KindOpen, Label: it.label, To: it.path,
			Scope: halyard.Scope{Level: halyard.LevelBlock, Target: &halyard.Target{ID: id}}})
	}
	p.Blocks, p.Markup = page.Flatten(root)
	if p.Blocks == nil {
		p.Blocks = []halyard.Block{}
	}
	return p
}
