package vocab

import (
	"errors"
	"strings"

	halyard "github.com/sourcehaven-bv/halyard/go"
)

// CheckLens reports whether the page has the shape its lens needs (section
// 7). code is CheckOK or the first problem. The list lens and lenses this
// vocabulary does not define always pass. An invalid page fails with the
// core validation code.
func CheckLens(p *halyard.Page) (ok bool, code string) {
	root, err := halyard.Tree(p)
	if err != nil {
		var inv *halyard.InvalidPage
		if errors.As(err, &inv) {
			return false, inv.Code
		}
		return false, halyard.CodeInvalid
	}
	var problem string
	switch p.Lens {
	case LensBoard:
		problem = checkBoard(root)
	case LensTimeline:
		problem = checkTimeline(p)
	case LensItem:
		problem = checkItem(p)
	case LensTable:
		problem = checkTable(p)
	}
	if problem != "" {
		return false, problem
	}
	return true, CheckOK
}

func checkBoard(root *halyard.Node) string {
	for _, c := range root.Children {
		switch {
		case isKind(c, KindLane):
			if !laneOK(c) {
				return BoardShape
			}
		case isKind(c, KindGroup):
			for _, l := range c.Children {
				if !isKind(l, KindLane) || !laneOK(l) {
					return BoardShape
				}
			}
		default:
			return BoardShape
		}
	}
	return ""
}

func isKind(n *halyard.Node, kind string) bool { return n.Markup != nil && n.Markup.Kind == kind }

func laneOK(n *halyard.Node) bool {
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
		if b.Type != TypeBar {
			return TimelineShape
		}
		if _, ok := BlockSpan(b); !ok {
			return TimelineShape
		}
	}
	return ""
}

func checkItem(p *halyard.Page) string {
	if p.Subject == "" || len(p.Blocks) == 0 || p.Blocks[0].Type != TypeHeader {
		return ItemShape
	}
	return ""
}

func checkTable(p *halyard.Page) string {
	if _, ok := Columns(p); !ok {
		return TableShape
	}
	for _, b := range p.Blocks {
		if b.Type != TypeRow {
			return TableShape
		}
	}
	return ""
}

// Known reports whether lens is one this vocabulary defines.
func Known(lens string) bool {
	switch lens {
	case LensList, LensBoard, LensTimeline, LensItem, LensTable:
		return true
	}
	return false
}

// Uses reports whether the page declares a major version of this
// vocabulary that this package understands.
func Uses(p *halyard.Page) bool {
	for _, u := range p.Uses {
		if u.Name == Name && major(u.Version) == major(Version) {
			return true
		}
	}
	return false
}

func major(v string) string {
	m, _, _ := strings.Cut(v, ".")
	return m
}

// EffectiveLens returns the lens a client draws: the page's lens when the
// page uses this vocabulary, the lens is known and CheckLens passes, else
// LensList. code is the CheckLens problem, if any.
func EffectiveLens(p *halyard.Page) (lens, code string) {
	if p.Lens == "" || !Known(p.Lens) || !Uses(p) {
		return LensList, ""
	}
	if ok, c := CheckLens(p); !ok {
		return LensList, c
	}
	return p.Lens, ""
}
