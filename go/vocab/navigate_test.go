package vocab_test

import (
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func reviewPage(t *testing.T) *halyard.Page {
	t.Helper()
	raw, err := os.ReadFile("../../fixtures/item-review.json")
	if err != nil {
		t.Fatal(err)
	}
	var fx struct {
		Page halyard.Page `json:"page"`
	}
	if err := json.Unmarshal(raw, &fx); err != nil {
		t.Fatal(err)
	}
	return &fx.Page
}

func TestNavigateOf(t *testing.T) {
	p := &halyard.Page{Lens: vocab.TypeItemV1, Props: halyard.Props{"navigate": []any{"changes", "outline"}}}
	if got := vocab.NavigateOf(p); got != (vocab.NavOffer{Changes: true}) {
		t.Errorf("NavigateOf = %+v", got)
	}
	p.Lens = vocab.TypeTableV1
	if vocab.NavigateOf(p).Any() {
		t.Error("another lens offers no aid")
	}
}

func TestBuildNavReviewFixture(t *testing.T) {
	p := reviewPage(t)
	res, err := action.NewResolver(p)
	if err != nil {
		t.Fatal(err)
	}
	m := vocab.BuildNav(res.Root(), nil)
	type e struct {
		label   string
		level   int
		changed bool
	}
	var got []e
	for _, x := range m.Entries {
		got = append(got, e{x.Label, x.Level, x.Changed})
	}
	want := []e{
		{"Basic details", 0, true}, {"Name of the processing", 1, true}, {"Purpose", 1, true},
		{"Legal basis", 0, false}, {"Retention", 0, true}, {"Security", 0, true}, {"Measures", 1, true},
		{"Recipients", 0, true}, {"Internal", 1, true}, {"Notes", 0, false},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("entries\n got %v\nwant %v", got, want)
	}
	var blocks []string
	for _, c := range m.Changes {
		blocks = append(blocks, c.Block+"/"+c.Section)
	}
	wantBlocks := []string{"d:name/Name of the processing", "d:purpose/Purpose", "d:purpose/Purpose",
		"d:retention/Retention", "d:retention/Retention", "d:retention/Retention", "d:sec/Measures", "d:int/Internal", "d:leads/Team leads"}
	if !reflect.DeepEqual(blocks, wantBlocks) {
		t.Errorf("changes\n got %v\nwant %v", blocks, wantBlocks)
	}
	if r := m.Changes[3:5]; r[0].Key != r[1].Key || r[0].Nth != 0 || r[1].Nth != 1 {
		t.Errorf("equal-text changes: %+v", r)
	}
	if m.Changes[0].Text != "support" || m.Incomplete || m.EntriesCut || m.ChangesCut {
		t.Errorf("model: %+v", m)
	}
}

func node(kind, id, label string, kids ...*page.Node) *page.Node {
	return &page.Node{Markup: &halyard.Markup{ID: id, Kind: kind, Label: label}, Children: kids}
}

func diffNode(id string, ops ...string) *page.Node {
	var hunks []any
	for i := 0; i+1 < len(ops); i += 2 {
		hunks = append(hunks, map[string]any{"op": ops[i], "text": ops[i+1]})
	}
	return &page.Node{Block: &halyard.Block{ID: id, Type: vocab.TypeDiffV1, Props: halyard.Props{"hunks": hunks}}}
}

func TestBuildNavCounting(t *testing.T) {
	tabA := node(vocab.TypeTabV1, "ta", "A", node(vocab.TypeSection, "sa", "In A", diffNode("da", "insert", "x")))
	tabB := node(vocab.TypeTabV1, "tb", "B", node(vocab.TypeSection, "sb", "In B", diffNode("db", "delete", "y")))
	root := &page.Node{Children: []*page.Node{
		node(vocab.TypeSection, "blank", "  ", diffNode("d0", "equal", "a", "delete", "b", "insert", "c", "equal", "d", "insert", "e")),
		node(vocab.TypeStackV1, "layout", "", node(vocab.TypeGroupV1, "p", "Part", diffNode("d1", "equal", "same"))),
		node(vocab.TypeGroupV1, "g", "Group"),
		node("halyard.form@1", "f", "Form"),
		tabA, tabB,
	}}
	openB := func(_ *page.Node, tabs []*page.Node) *page.Node { return tabs[1] }
	m := vocab.BuildNav(root, openB)
	var ids []string
	for _, e := range m.Entries {
		ids = append(ids, e.ID)
	}
	// A blank label, forms, layout and tabs add no entry; the layout's
	// group counts at the root level; only the open tab counts.
	if want := []string{"p", "g", "sb"}; !reflect.DeepEqual(ids, want) {
		t.Errorf("entries = %v, want %v", ids, want)
	}
	if m.Entries[0].Level != 0 || m.Entries[0].Changed || m.Entries[1].Changed || !m.Entries[2].Changed {
		t.Errorf("entries: %+v", m.Entries)
	}
	var runs []string
	for _, c := range m.Changes {
		runs = append(runs, c.Block)
	}
	// A replaced word is one change; an equal hunk ends it.
	if want := []string{"d0", "d0", "db"}; !reflect.DeepEqual(runs, want) {
		t.Errorf("changes = %v, want %v", runs, want)
	}
	if m.Changes[0].First != 1 || m.Changes[0].Last != 2 {
		t.Errorf("run: %+v", m.Changes[0])
	}
}

func TestBuildNavCaps(t *testing.T) {
	var kids []*page.Node
	for range vocab.MaxNavEntries + 5 {
		kids = append(kids, node(vocab.TypeSection, "s", "S"))
	}
	var ops []string
	for range vocab.MaxDiffHunks + 10 {
		ops = append(ops, "insert", "x", "equal", "y")
	}
	kids = append(kids, diffNode("big", ops...))
	m := vocab.BuildNav(&page.Node{Children: kids}, nil)
	if len(m.Entries) != vocab.MaxNavEntries || !m.EntriesCut {
		t.Errorf("entries %d cut %v", len(m.Entries), m.EntriesCut)
	}
	if !m.Incomplete || len(m.Changes) != vocab.MaxDiffHunks/2 || m.ChangesCut {
		t.Errorf("changes %d incomplete %v cut %v", len(m.Changes), m.Incomplete, m.ChangesCut)
	}
	more := []*page.Node{diffNode("a", ops[:vocab.MaxDiffHunks*2]...), diffNode("b", ops[:vocab.MaxDiffHunks*2]...), diffNode("c", ops[:vocab.MaxDiffHunks*2]...)}
	m = vocab.BuildNav(&page.Node{Children: more}, nil)
	if len(m.Changes) != vocab.MaxNavChanges || !m.ChangesCut {
		t.Errorf("changes %d cut %v", len(m.Changes), m.ChangesCut)
	}
}

func TestKeepChange(t *testing.T) {
	before := vocab.BuildNav(&page.Node{Children: []*page.Node{
		diffNode("d", "delete", "30", "insert", "90", "equal", " and ", "delete", "30", "insert", "90"),
	}}, nil)
	cur := before.Changes[1]
	// A new change before both moves the current one to index 2.
	after := vocab.BuildNav(&page.Node{Children: []*page.Node{
		diffNode("d", "insert", "new", "equal", " ", "delete", "30", "insert", "90", "equal", " and ", "delete", "30", "insert", "90"),
	}}, nil)
	if got := vocab.KeepChange(cur, after.Changes); got != 2 {
		t.Errorf("KeepChange = %d, want 2", got)
	}
	// With one equal-text change left, the second one is gone.
	gone := vocab.BuildNav(&page.Node{Children: []*page.Node{diffNode("d", "delete", "30", "insert", "90")}}, nil)
	if got := vocab.KeepChange(cur, gone.Changes); got != -1 {
		t.Errorf("KeepChange = %d, want -1", got)
	}
	// Another block with the same text is another change.
	other := vocab.BuildNav(&page.Node{Children: []*page.Node{diffNode("e", "delete", "30", "insert", "90", "equal", " ", "delete", "30", "insert", "90")}}, nil)
	if got := vocab.KeepChange(cur, other.Changes); got != -1 {
		t.Errorf("KeepChange = %d, want -1", got)
	}
}

// TestBuildNavWorstCase counts a page at the hunk limit in every diff: the
// work stays linear and the lists stay at their caps.
func TestBuildNavWorstCase(t *testing.T) {
	var ops []string
	for range vocab.MaxDiffHunks / 2 {
		ops = append(ops, "insert", " x\u0085<b>", "equal", " ")
	}
	var kids []*page.Node
	for range 300 {
		kids = append(kids, node(vocab.TypeSection, "s", "S", node(vocab.TypeGroupV1, "p", "P", diffNode("d", ops...))))
	}
	start := time.Now()
	m := vocab.BuildNav(&page.Node{Children: kids}, nil)
	if d := time.Since(start); d > 5*time.Second {
		t.Errorf("BuildNav took %v", d)
	}
	if len(m.Entries) != vocab.MaxNavEntries || len(m.Changes) != vocab.MaxNavChanges || !m.ChangesCut || !m.EntriesCut {
		t.Errorf("entries %d changes %d", len(m.Entries), len(m.Changes))
	}
	if strings.ContainsAny(m.Changes[0].Text, " \u0085") {
		t.Errorf("snippet keeps line separators: %q", m.Changes[0].Text)
	}
}

func TestNavigateOfWrongType(t *testing.T) {
	for _, v := range []any{"contents", 3, []any{1, nil, map[string]any{"contents": true}}} {
		p := &halyard.Page{Lens: vocab.TypeItemV1, Props: halyard.Props{"navigate": v}}
		if vocab.NavigateOf(p).Any() {
			t.Errorf("navigate %v offers an aid", v)
		}
	}
}

// TestBuildNavSkipsAsides: an aside and all it holds add no entry, also a
// malformed one that holds a section; its changes count (vocabulary 11.9).
func TestBuildNavSkipsAsides(t *testing.T) {
	root := &page.Node{Children: []*page.Node{
		node(vocab.TypeAsideV1, "side", "Status", diffNode("d1", "insert", "x")),
		node(vocab.TypeAsideV1, "bad", "", node(vocab.TypeSection, "inner", "Inner", diffNode("d2", "delete", "y"))),
		node(vocab.TypeSection, "s", "Body"),
	}}
	m := vocab.BuildNav(root, nil)
	if len(m.Entries) != 1 || m.Entries[0].ID != "s" {
		t.Errorf("entries = %+v, want only s", m.Entries)
	}
	if len(m.Changes) != 2 || m.Changes[0].Block != "d1" || m.Changes[1].Block != "d2" {
		t.Errorf("changes = %+v", m.Changes)
	}
}
