package vocab

import (
	"strings"
	"unicode"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
)

// The values of the item@1 lens prop `navigate` (vocabulary 11.8).
const (
	NavContents = "contents"
	NavChanges  = "changes"
)

// Caps of the reading aids per page (vocabulary 13).
const (
	MaxNavEntries = 200
	MaxNavChanges = 2000
	// MaxDiffHunks is the hunk limit of one diff@1 (vocabulary 13).
	MaxDiffHunks = 2000
	// navSnippet is the most runes of a change's text a list item shows.
	navSnippet = 60
)

// NavOffer is what the page's `navigate` prop offers.
type NavOffer struct {
	Contents, Changes bool
}

// Any reports whether the page offers an aid.
func (o NavOffer) Any() bool { return o.Contents || o.Changes }

// NavigateOf reads the `navigate` prop of an item@1 page. Other lenses
// and unknown values offer nothing.
func NavigateOf(p *halyard.Page) NavOffer {
	var o NavOffer
	if p == nil || p.Lens != TypeItemV1 {
		return o
	}
	v, _, _ := DecodeItemV1(map[string]any(p.Props))
	for _, s := range v.Navigate {
		switch s {
		case NavContents:
			o.Contents = true
		case NavChanges:
			o.Changes = true
		}
	}
	return o
}

// NavEntry is one entry of the contents: a labelled section@1 or group@1.
type NavEntry struct {
	ID    string
	Label string
	// Level is 0 for a first-level entry and 1 for one below it.
	Level int
	// Changed is set when the entry's markup holds a diff@1 with an insert
	// or delete hunk.
	Changed bool
}

// NavChange is one change: a run of insert and delete hunks with no equal
// hunk between them, in one diff@1 block.
type NavChange struct {
	// Block is the id of the diff@1 block.
	Block string
	// First and Last are the indexes of the change's first and last hunk.
	First, Last int
	// Key is the change's text: each hunk's op and text.
	Key string
	// Nth is the change's position among the changes in Block with the
	// same Key, from 0.
	Nth int
	// Entry and Section are the id and label of the deepest labelled
	// section or part that holds the change, or "".
	Entry, Section string
	// Text is the start of the change's text, on one line.
	Text string
}

// NavModel is what both aids show for the drawn body of a page.
type NavModel struct {
	Entries []NavEntry
	Changes []NavChange
	// EntriesCut and ChangesCut are set when a cap cut the list.
	EntriesCut, ChangesCut bool
	// Incomplete is set when a diff@1 was cut at its hunk limit.
	Incomplete bool
}

// OpenTab returns the open tab of tabs, sibling tab nodes that are
// children of parent, or nil to count none.
type OpenTab func(parent *page.Node, tabs []*page.Node) *page.Node

// BuildNav counts the entries and changes in the children of root, the
// drawn body of an item page (vocabulary 11.8). Of sibling tabs only the
// tab open gives counts. The work is linear in the nodes and hunks.
func BuildNav(root *page.Node, open OpenTab) NavModel {
	var m NavModel
	if root == nil {
		return m
	}
	b := navBuilder{m: &m, open: open}
	b.walk(root, 0, scope{entries: [2]int{-1, -1}})
	return m
}

type navBuilder struct {
	m    *NavModel
	open OpenTab
}

// scope is what a node needs of the markup around it: the entries of the
// first and second level that hold it, or -1, and the id and label of the
// deepest labelled section or part. It is copied, not shared, so each node
// costs the same whatever its depth.
type scope struct {
	entries   [2]int
	id, label string
	// aside is set inside aside@1 markup, which adds no entries
	// (vocabulary 11.9).
	aside bool
}

func (b *navBuilder) walk(parent *page.Node, level int, sc scope) {
	nodes := parent.Children
	var tabs []*page.Node
	for _, n := range nodes {
		if n != nil && n.Markup != nil && n.Markup.Kind == TypeTabV1 {
			tabs = append(tabs, n)
		}
	}
	tabsDone := false
	for _, n := range nodes {
		switch {
		case n == nil:
		case n.Block != nil:
			if n.Block.Type == TypeDiffV1 {
				b.diff(n.Block, sc)
			}
		case n.Markup == nil:
			b.walk(n, level, sc)
		case n.Markup.Kind == TypeTabV1:
			// Tabs add no entry; the open tab's children count at this level.
			if tabsDone {
				continue
			}
			tabsDone = true
			if b.open == nil {
				continue
			}
			if t := b.open(parent, tabs); t != nil {
				b.walk(t, level, sc)
			}
		case n.Markup.Kind == TypeAsideV1:
			// An aside and all it holds add no entry; its changes count.
			inner := sc
			inner.aside = true
			b.walk(n, level, inner)
		case !sc.aside && (n.Markup.Kind == TypeSection || n.Markup.Kind == TypeGroupV1) && strings.TrimSpace(n.Markup.Label) != "":
			inner := sc
			inner.id, inner.label = n.Markup.ID, strings.TrimSpace(n.Markup.Label)
			next := level
			if level < 2 {
				if len(b.m.Entries) < MaxNavEntries {
					inner.entries[level] = len(b.m.Entries)
					b.m.Entries = append(b.m.Entries, NavEntry{ID: n.Markup.ID, Label: inner.label, Level: level})
				} else {
					b.m.EntriesCut = true
				}
				next = level + 1
			}
			b.walk(n, next, inner)
		default:
			// Forms, groups and layout markup add no entry.
			b.walk(n, level, sc)
		}
	}
}

func (b *navBuilder) diff(blk *halyard.Block, sc scope) {
	p, _, _ := DecodeDiffV1(map[string]any(blk.Props))
	hunks := p.Hunks
	if len(hunks) > MaxDiffHunks {
		hunks = hunks[:MaxDiffHunks]
		b.m.Incomplete = true
	}
	changed := false
	nth := map[string]int{}
	for _, r := range ChangeRuns(hunks) {
		changed = true
		if len(b.m.Changes) >= MaxNavChanges {
			b.m.ChangesCut = true
			break
		}
		c := NavChange{Block: blk.ID, First: r[0], Last: r[1]}
		var key, ins, del strings.Builder
		for _, h := range hunks[r[0] : r[1]+1] {
			key.WriteString(h.Op)
			key.WriteByte(0)
			key.WriteString(h.Text)
			key.WriteByte(0)
			if h.Op == HunkOpInsert {
				ins.WriteString(h.Text)
			} else {
				del.WriteString(h.Text)
			}
		}
		c.Key = key.String()
		c.Nth = nth[c.Key]
		nth[c.Key]++
		text := ins.String()
		if strings.TrimSpace(text) == "" {
			text = del.String()
		}
		c.Text = snippet(text)
		c.Entry, c.Section = sc.id, sc.label
		b.m.Changes = append(b.m.Changes, c)
	}
	if changed {
		for _, e := range sc.entries {
			if e >= 0 {
				b.m.Entries[e].Changed = true
			}
		}
	}
}

// ChangeRuns returns the changes in hunks as the first and last hunk
// index of each run of insert and delete hunks with no equal hunk between
// them. An empty hunk does not end a run.
func ChangeRuns(hunks []Hunk) [][2]int {
	var out [][2]int
	start := -1
	for i, h := range hunks {
		switch {
		case h.Op == HunkOpInsert || h.Op == HunkOpDelete:
			if start < 0 {
				start = i
			}
		case h.Text == "":
		default:
			if start >= 0 {
				out = append(out, [2]int{start, lastChange(hunks, start, i)})
				start = -1
			}
		}
	}
	if start >= 0 {
		out = append(out, [2]int{start, lastChange(hunks, start, len(hunks))})
	}
	return out
}

func lastChange(hunks []Hunk, start, end int) int {
	for i := end - 1; i > start; i-- {
		if hunks[i].Op == HunkOpInsert || hunks[i].Op == HunkOpDelete {
			return i
		}
	}
	return start
}

// snippet is the start of s on one line.
func snippet(s string) string {
	s = strings.Join(strings.FieldsFunc(s, unicode.IsSpace), " ")
	r := []rune(s)
	if len(r) > navSnippet {
		return string(r[:navSnippet-1]) + "…"
	}
	return s
}

// KeepChange returns the index in changes of the change that stays
// current after a recount: the change in the same block with the same
// text at the same position among the changes with that text. It returns
// -1 when there is none, and the client clears the current change.
func KeepChange(cur NavChange, changes []NavChange) int {
	for i, c := range changes {
		if c.Block == cur.Block && c.Key == cur.Key && c.Nth == cur.Nth {
			return i
		}
	}
	return -1
}
