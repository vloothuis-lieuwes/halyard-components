package vocab

import (
	"errors"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
)

// CheckLens reports whether the page has the shape its lens needs
// (vocabulary section 6). code is CheckOK or the first problem. A page
// without a lens, or with a lens this vocabulary does not define, passes. An
// invalid page fails with the core validation code.
func CheckLens(p *halyard.Page) (ok bool, code string) {
	root, err := page.Tree(p)
	if err != nil {
		var inv *page.InvalidPage
		if errors.As(err, &inv) {
			return false, inv.Code
		}
		return false, halyard.CodeInvalid
	}
	parts := PrepareLens(root)
	if len(parts.Tabs) > 0 && Lens(p.Lens) {
		return checkTabs(p, parts.Tabs)
	}
	if len(parts.Body) == len(root.Children) {
		return checkShape(p, root)
	}
	return checkSubtree(p, parts.Body)
}

// LensParts separates page-level content from the nodes checked by a lens.
// Tabs is the body when it consists exclusively of tabs, otherwise nil.
type LensParts struct {
	Forms, Lead, Body, Tabs []*page.Node
}

// PrepareLens partitions an already validated root without changing its nodes.
func PrepareLens(root *page.Node) LensParts {
	// Reuse the root slice for the common case without forms.
	children := root.Children
	var parts LensParts
	for i, c := range root.Children {
		if IsPageForm(c) {
			if len(parts.Forms) == 0 {
				children = make([]*page.Node, i, len(root.Children))
				copy(children, root.Children[:i])
			}
			parts.Forms = append(parts.Forms, c)
		} else if len(parts.Forms) > 0 {
			children = append(children, c)
		}
	}
	n := 0
	for n < len(children) && isBlock(children[n], LeadTypes...) {
		n++
	}
	parts.Lead, parts.Body = children[:n:n], children[n:]
	parts.Tabs = rootTabs(&page.Node{Children: parts.Body})
	return parts
}

// Only the flat checks need updated block and markup slices. The tree
// checks can use the original nodes, including empty groups.
func checkSubtree(p *halyard.Page, children []*page.Node) (bool, string) {
	root := &page.Node{Children: children}
	sub := *p
	switch p.Lens {
	case TypeTimelineV1, TypeTableV1, TypeCalendarV1:
		sub.Blocks, sub.Markup = page.Flatten(root)
	}
	return checkShape(&sub, root)
}

// LeadTypes are the block types a page may lead with: at the root, before
// the body, in every lens (vocabulary 15). The lead is not part of the lens
// shape.
var LeadTypes = []string{TypeTextV1, TypeStepsV1, TypePresenceV1, TypePlacesV1}

// Lead returns the lead of root: its first children that are blocks of a
// lead type, skipping page forms.
func Lead(root *page.Node) []*page.Node {
	return PrepareLens(root).Lead
}

// IsPageForm reports whether root child n is a page form (section 1).
func IsPageForm(n *page.Node) bool { return n.Markup != nil && action.IsForm(n.Markup) }

// rootTabs returns the root's children when every one is tab@1 markup,
// and nil otherwise (section 1, tabbed pages).
func rootTabs(root *page.Node) []*page.Node {
	if len(root.Children) == 0 {
		return nil
	}
	for _, c := range root.Children {
		if !isKind(c, TypeTabV1) {
			return nil
		}
	}
	return root.Children
}

// checkTabs applies the lens check to each tab's children as if they were
// the whole page. A closed tab may be empty (section 1), so empty tabs are
// skipped; when every tab is empty, the empty page is checked. Tabs do not
// nest: a tab@1 root inside a tab is checked as ordinary markup by the lens.
func checkTabs(p *halyard.Page, tabs []*page.Node) (bool, string) {
	checked := 0
	for _, t := range tabs {
		if len(t.Children) == 0 {
			continue
		}
		checked++
		if ok, code := checkSubtree(p, t.Children); !ok {
			return false, code
		}
	}
	if checked == 0 {
		return checkSubtree(p, nil)
	}
	return true, CheckOK
}

func checkShape(p *halyard.Page, root *page.Node) (bool, string) {
	var problem string
	switch p.Lens {
	case TypeBoardV1:
		problem = checkBoard(root)
	case TypeTimelineV1:
		problem = checkTimeline(p)
	case TypeItemV1:
		problem = checkItem(p)
	case TypeTableV1:
		problem = checkTable(p)
	case TypeNavV1:
		problem = checkNav(root)
	case TypeCalendarV1:
		problem = checkCalendar(p)
	case TypeDashboardV1:
		problem = checkDashboard(root)
	case TypeThreadV1:
		problem = checkThread(root)
	}
	if problem != "" {
		return false, problem
	}
	return true, CheckOK
}

// checkBoard: every root child is a group@1. When one holds a group the
// board has swimlanes, and then every root group holds only groups that
// hold blocks only. Otherwise every root group holds blocks only.
func checkBoard(root *page.Node) string {
	swim := Swimlanes(root)
	for _, c := range root.Children {
		if !isKind(c, TypeGroupV1) {
			return BoardShape
		}
		if !swim {
			if !laneOK(c) {
				return BoardShape
			}
			continue
		}
		for _, l := range c.Children {
			if !isKind(l, TypeGroupV1) || !laneOK(l) {
				return BoardShape
			}
		}
	}
	return ""
}

// Swimlanes reports whether a board's root groups are swimlanes: some root
// group@1 holds a group@1.
func Swimlanes(root *page.Node) bool {
	for _, c := range root.Children {
		if !isKind(c, TypeGroupV1) {
			continue
		}
		for _, l := range c.Children {
			if isKind(l, TypeGroupV1) {
				return true
			}
		}
	}
	return false
}

// BoardLanes returns the lanes of a board in order: the root groups, or on
// a board with swimlanes the groups inside them.
func BoardLanes(root *page.Node) []*page.Node {
	var out []*page.Node
	swim := Swimlanes(root)
	for _, c := range root.Children {
		if !isKind(c, TypeGroupV1) {
			continue
		}
		if !swim {
			out = append(out, c)
			continue
		}
		for _, l := range c.Children {
			if isKind(l, TypeGroupV1) {
				out = append(out, l)
			}
		}
	}
	return out
}

func isKind(n *page.Node, kind string) bool {
	return n.Markup != nil && n.Markup.Kind == kind
}

func laneOK(n *page.Node) bool {
	for _, c := range n.Children {
		if c.Markup != nil {
			return false
		}
	}
	return true
}

func checkTimeline(p *halyard.Page) string {
	for i := range p.Blocks {
		b := &p.Blocks[i]
		if b.Type == TypeEntry {
			continue
		}
		if !(b.Type == TypeRecordV1) {
			return TimelineShape
		}
		if _, ok := BlockPeriod(b); !ok {
			return TimelineShape
		}
	}
	return ""
}

// checkItem needs only a subject: no block of an item page is special by
// its position (vocabulary 1, Item pages).
func checkItem(p *halyard.Page) string {
	if p.Subject == "" {
		return ItemShape
	}
	return ""
}

func checkTable(p *halyard.Page) string {
	if _, ok := PageColumns(p); !ok {
		return TableShape
	}
	for _, b := range p.Blocks {
		if !(b.Type == TypeRecordV1) && !(b.Type == TypeEntry) {
			return TableShape
		}
	}
	return ""
}

// isBlock reports whether n is a block of one of the types.
func isBlock(n *page.Node, types ...string) bool {
	if n.Block == nil {
		return false
	}
	for _, t := range types {
		if n.Block.Type == t {
			return true
		}
	}
	return false
}

// holds reports whether every child of n is a block of one of the types.
func holds(n *page.Node, types ...string) bool {
	for _, c := range n.Children {
		if !isBlock(c, types...) {
			return false
		}
	}
	return true
}

// MaxNavDepth is how deep group@1 markup may nest inside a section of a
// nav@1 page: entries indent at most this many levels.
const MaxNavDepth = 3

// checkNav: places@1 and presence@1 blocks may come first; then every root
// child is a group@1 or section@1 holding entries (navEntries).
func checkNav(root *page.Node) string {
	for _, c := range root.Children {
		if !(isKind(c, TypeGroupV1) || isKind(c, TypeSection)) || !navEntries(c, 0) {
			return NavShape
		}
	}
	return ""
}

// navEntries reports whether every child of n is a record@1 or entry@1
// block, or a group@1 at most MaxNavDepth deep that holds entries.
func navEntries(n *page.Node, depth int) bool {
	for _, c := range n.Children {
		if isBlock(c, TypeRecordV1, TypeEntry) {
			continue
		}
		if !isKind(c, TypeGroupV1) || depth >= MaxNavDepth || !navEntries(c, depth+1) {
			return false
		}
	}
	return true
}

func checkCalendar(p *halyard.Page) string {
	if len(p.Markup) > 0 {
		return CalendarShape
	}
	if v, _, _ := DecodeCalendarV1(map[string]any(p.Props)); v.Anchor != "" {
		if _, date, err := parseTime(v.Anchor); err != nil || !date {
			return CalendarShape
		}
	}
	if checkTimeline(p) != "" {
		return CalendarShape
	}
	return ""
}

func checkDashboard(root *page.Node) string {
	for _, c := range root.Children {
		if !isKind(c, TypeGroupV1) || !holds(c, TypeMetricV1, TypeChartV1, TypeRecordV1, TypeEntry) {
			return DashboardShape
		}
	}
	return ""
}

func checkThread(root *page.Node) string {
	for _, c := range root.Children {
		switch {
		case isBlock(c, TypeMessageV1, TypeEntry):
		case isKind(c, TypeGroupV1) || isKind(c, TypeSection):
			if !holds(c, TypeMessageV1, TypeEntry) {
				return ThreadShape
			}
		default:
			return ThreadShape
		}
	}
	return ""
}

// Lens reports whether name is a lens this vocabulary defines.
func Lens(name string) bool {
	_, ok := Manifest.Type(manifest.KindLens, name)
	return ok
}

// EffectiveLens returns the canonical lens a client draws, or "" for the
// outline. It is the page's lens when this vocabulary defines it, renders
// reports it (nil renders means every lens) and CheckLens passes. code is
// the CheckLens problem, if any.
func EffectiveLens(p *halyard.Page, renders func(name string) bool) (lens, code string) {
	lens = p.Lens
	if p.Lens == "" || !Lens(lens) || renders != nil && !renders(lens) {
		return "", ""
	}
	if ok, c := CheckLens(p); !ok {
		return "", c
	}
	return lens, ""
}
