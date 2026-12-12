package tuilens

import (
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// menuLens draws nav@1, the sidebar (vocabulary 11.1): the space switch,
// people present, then sections of entries with icons and their field values as badges. The
// entry for the current screen is marked.
type menuLens struct {
	listLens
	prefixes map[string]string // entry id → current prefix (raw path)
	current  string            // the marked entry
	lastPath string
}

func newMenu(env tui.LensEnv) tui.LensView {
	v := &menuLens{}
	v.env = env
	v.build = v.rows
	return v
}

func (v *menuLens) rows() []item {
	v.prefixes = map[string]string{}
	v.lastPath = "\x00" // recompute the mark
	var items []item
	for _, c := range v.root().Children {
		if c.Block != nil {
			items = append(items, v.entry(c.Block))
			continue
		}
		if len(items) > 0 {
			items = append(items, blank())
		}
		m := c.Markup
		if v.rawLabel(m.ID) != "" {
			items = append(items, item{draw: func(w int, _, _ bool) []string {
				return []string{" " + stDim.Render(cut(strings.ToUpper(m.Name()), w-1))}
			}})
		}
		items = v.entries(c, 0, items)
	}
	return items
}

// entries adds the entries under n; a group@1 inside indents its entries
// one level more, at most vocab.MaxNavDepth, under its label if it has one.
func (v *menuLens) entries(n *page.Node, level int, items []item) []item {
	for _, c := range n.Children {
		if c.Block != nil {
			items = append(items, v.entryAt(c.Block, level))
			continue
		}
		if c.Markup == nil || level >= vocab.MaxNavDepth {
			continue
		}
		m, ind := c.Markup, strings.Repeat("  ", level+1)
		if v.rawLabel(m.ID) != "" {
			items = append(items, item{draw: func(w int, _, _ bool) []string {
				return []string{" " + ind + stDim.Render(cut(m.Name(), w-1-len(ind)))}
			}})
		}
		items = v.entries(c, level+1, items)
	}
	return items
}

func (v *menuLens) entry(blk *halyard.Block) item { return v.entryAt(blk, 0) }

func (v *menuLens) entryAt(blk *halyard.Block, level int) item {
	switch {
	case isType(&page.Node{Block: blk}, vocab.TypeRecordV1):
		p := navEntryOf(blk)
		prefix, _, _ := strings.Cut(v.navPath(blk.ID), "?")
		v.prefixes[blk.ID] = prefix
		ind := strings.Repeat("  ", min(max(level, 0), vocab.MaxNavDepth))
		href := ""
		if rb := v.rawBlock(blk.ID); rb != nil {
			rp, _, _ := vocab.DecodeRecordV1(rb.Props)
			href = rp.Href
		}
		it := item{id: blk.ID, selectable: true, draw: func(w int, sel, _ bool) []string {
			label := itemName(blk)
			if href != "" {
				label += " ↗"
			}
			line := ind + menuLine(label, p, w-2-len(ind), blk.ID == v.current)
			g := "  "
			if blk.ID == v.current {
				g = stCurrent.Render("▎ ")
			}
			return []string{highlight(g+line, sel, w)}
		}}
		if href != "" {
			// An external entry opens in the browser after asking
			// (vocabulary 15); OpenURL refuses other addresses.
			it.act = func() tea.Cmd { return v.env.OpenURL(href) }
		}
		return it
	case isType(&page.Node{Block: blk}, vocab.TypePlacesV1):
		p, _, _ := vocab.DecodePlacesV1(blk.Props)
		return item{id: blk.ID, selectable: true, draw: func(w int, sel, _ bool) []string {
			return []string{highlight(" "+cut(switchLine(blk.Label, p), w-1), sel, w)}
		}, act: func() tea.Cmd { return v.chooseSpace(blk) }}
	case isType(&page.Node{Block: blk}, vocab.TypePresenceV1):
		p, _, _ := vocab.DecodePresenceV1(blk.Props)
		return item{id: blk.ID, selectable: false, draw: func(w int, _, _ bool) []string {
			return []string{" " + avatarsLine(p, w-1)}
		}}
	}
	return v.blockItem(blk, "")
}

// mark finds the current entry for path: equal to its prefix or below it,
// the longest prefix winning, then the first entry.
func (v *menuLens) mark(path string) {
	if path == v.lastPath {
		return
	}
	v.lastPath = path
	best := v.match(path, func(s string) string { return s })
	if best == "" {
		// The shell's home and other pages outside a space have no
		// space in their path; compare without it.
		best = v.match(unspaced(path), unspaced)
	}
	if best != v.current {
		v.current = best
		v.l.cache = map[cacheKey][]string{}
	}
}

// match returns the entry whose prefix, after norm, path equals or lies
// under; the longest prefix wins, then the first entry.
func (v *menuLens) match(path string, norm func(string) string) string {
	best, bestLen := "", -1
	for _, it := range v.l.items {
		pre, ok := v.prefixes[it.id]
		if !ok || pre == "" {
			continue
		}
		pre = norm(pre)
		if (path == pre || strings.HasPrefix(path, strings.TrimSuffix(pre, "/")+"/")) && len(pre) > bestLen {
			best, bestLen = it.id, len(pre)
		}
	}
	return best
}

// unspaced drops a leading /s/<space> from a path.
func unspaced(p string) string {
	if rest, ok := strings.CutPrefix(p, "/s/"); ok {
		if i := strings.IndexByte(rest, '/'); i >= 0 {
			return rest[i:]
		}
		return "/"
	}
	return p
}

func (v *menuLens) View(width, height int, st tui.LensState) string {
	v.mark(st.Current)
	return v.listLens.View(width, height, st)
}

// chooseSpace opens the switch's options as a list: arrows move, Enter
// opens the chosen option as a new stack, Esc closes the list (vocabulary
// 11.1). The selected option is marked. Labels come from the cleaned page,
// paths from the raw page; an option whose path breaks the path rules is
// left out.
func (v *menuLens) chooseSpace(blk *halyard.Block) tea.Cmd {
	rb := v.rawBlock(blk.ID)
	if rb == nil {
		return nil
	}
	p, _, _ := vocab.DecodePlacesV1(blk.Props)
	rp, _, _ := vocab.DecodePlacesV1(rb.Props)
	var cs []tui.Choice
	for i, o := range rp.Options {
		if i >= maxOptions || i >= len(p.Options) {
			break
		}
		if !halyard.ValidPath(o.Path) {
			continue
		}
		mark := "  "
		if int64(i) == p.Selected {
			mark = "✓ "
		}
		path := o.Path
		cs = append(cs, tui.Choice{Label: mark + p.Options[i].Label, Run: func() tea.Cmd { return v.env.Reset(path) }})
	}
	return v.env.Choose(itemName(blk), cs)
}

// Key: left and right on the switch open the previous or next option as a
// new stack (vocabulary 11.1).
func (v *menuLens) Key(k string) (bool, tea.Cmd) {
	if k == "left" || k == "right" || k == "h" || k == "l" {
		id := v.l.selected()
		rb := v.rawBlock(id)
		if rb == nil || !isType(&page.Node{Block: rb}, vocab.TypePlacesV1) {
			return false, nil
		}
		p, _, _ := vocab.DecodePlacesV1(rb.Props)
		opts := p.Options
		if len(opts) > maxOptions {
			opts = opts[:maxOptions]
		}
		if len(opts) == 0 {
			return true, nil
		}
		cur := min(max(int(p.Selected), -1), len(opts)-1)
		d := 1
		if k == "left" || k == "h" {
			d = -1
		}
		for range opts {
			cur = (cur + d + len(opts)) % len(opts)
			if halyard.ValidPath(opts[cur].Path) {
				return true, v.env.Reset(opts[cur].Path)
			}
		}
		return true, nil
	}
	return v.listLens.Key(k)
}
