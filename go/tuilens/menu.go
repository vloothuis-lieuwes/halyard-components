package tuilens

import (
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// menuLens draws menu@1, the sidebar (vocabulary 11.1): the space switch,
// people present, then sections of entries with icons and badges. The
// entry for the current screen is marked.
type menuLens struct {
	listLens
	prefixes map[string]string // menuitem id → current prefix (raw path)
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
		for _, b := range c.Children {
			if b.Block != nil {
				items = append(items, v.entry(b.Block))
			}
		}
	}
	return items
}

func (v *menuLens) entry(blk *halyard.Block) item {
	switch {
	case isType(&halyard.Node{Block: blk}, vocab.TypeMenuitemV1):
		p, _, _ := vocab.DecodeMenuitemV1(blk.Props)
		prefix := ""
		if rb := v.rawBlock(blk.ID); rb != nil {
			rp, _, _ := vocab.DecodeMenuitemV1(rb.Props)
			prefix = rp.Current
		}
		if prefix == "" {
			prefix, _, _ = strings.Cut(v.navPath(blk.ID), "?")
		}
		v.prefixes[blk.ID] = prefix
		return item{id: blk.ID, selectable: true, draw: func(w int, sel, _ bool) []string {
			line := menuLine(blk.Name(), p, w-2, blk.ID == v.current)
			g := "  "
			if blk.ID == v.current {
				g = stCurrent.Render("▎ ")
			}
			return []string{highlight(g+line, sel, w)}
		}}
	case isType(&halyard.Node{Block: blk}, vocab.TypeSwitchV1):
		p, _, _ := vocab.DecodeSwitchV1(blk.Props)
		return item{id: blk.ID, selectable: true, draw: func(w int, sel, _ bool) []string {
			return []string{highlight(" "+cut(switchLine(blk.Name(), p), w-1), sel, w)}
		}}
	case isType(&halyard.Node{Block: blk}, vocab.TypeAvatarsV1):
		p, _, _ := vocab.DecodeAvatarsV1(blk.Props)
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
	best, bestLen := "", -1
	for _, it := range v.l.items {
		pre, ok := v.prefixes[it.id]
		if !ok || pre == "" {
			continue
		}
		if (path == pre || strings.HasPrefix(path, strings.TrimSuffix(pre, "/")+"/")) && len(pre) > bestLen {
			best, bestLen = it.id, len(pre)
		}
	}
	if best != v.current {
		v.current = best
		v.l.cache = map[cacheKey][]string{}
	}
}

func (v *menuLens) View(width, height int, st tui.LensState) string {
	v.mark(st.Current)
	return v.listLens.View(width, height, st)
}

// Key: left and right on the switch open the previous or next option as a
// new stack (vocabulary 11.1).
func (v *menuLens) Key(k string) (bool, tea.Cmd) {
	if k == "left" || k == "right" || k == "h" || k == "l" {
		id := v.l.selected()
		rb := v.rawBlock(id)
		if rb == nil || !isType(&halyard.Node{Block: rb}, vocab.TypeSwitchV1) {
			return false, nil
		}
		p, _, _ := vocab.DecodeSwitchV1(rb.Props)
		opts := p.Options
		if len(opts) > maxOptions {
			opts = opts[:maxOptions]
		}
		if len(opts) == 0 {
			return true, nil
		}
		cur := int(p.Selected)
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
