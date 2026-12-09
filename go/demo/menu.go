package demo

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// menuPath is the path of the menu page (core 10.6).
const menuPath = "/_menu"

// menuEntry is one entry of the menu page.
type menuEntry struct {
	id, label, path, key string
	main                 bool
}

var menuEntries = []menuEntry{
	{"board", "Board", "/board", "b", true},
	{"swim", "Board by priority", "/board?swim=priority", "p", false},
	{"limit", "Board, 5 per lane", "/board?limit=5", "", false},
	{"timeline", "Timeline", "/timeline", "t", true},
	{"table", "Table", "/table", "l", true},
}

// menu builds the menu page: one section of views, each an entry with its
// own open action.
func (s *store) menu(path string) *halyard.Page {
	p := newPage(path, "Tickets", vocab.TypeNavV1)
	sec := markupNode(halyard.Markup{ID: "sec:views", Kind: vocab.TypeSection, Label: "Views"})
	for _, e := range menuEntries {
		sec.Children = append(sec.Children, blockNode(halyard.Block{ID: e.id, Type: vocab.TypeRecordV1, Label: e.label}))
		a := halyard.Action{ID: "go-" + e.id, Kind: halyard.KindOpen, Label: e.label, To: e.path, Key: e.key,
			Prefetch: halyard.PrefetchIntent, Scope: halyard.Scope{Level: halyard.LevelBlock, Target: &halyard.Target{ID: e.id}}}
		if e.main {
			a.Weight = "main"
		}
		p.Actions = append(p.Actions, a)
	}
	finish(p, &page.Node{Children: []*page.Node{sec}})
	return p
}
