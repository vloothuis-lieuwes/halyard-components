package tuilens

import (
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// The key bar labels of the lenses (tui.KeyHint) and the texts of a card, in
// English and Dutch.
var keyLabels = map[string]string{
	"links":    "koppelingen",
	"tick":     "afvinken",
	"move":     "verplaatsen",
	"Unplaced": "Niet geplaatst",
	"add":      "toevoegen",
	"column":   "kolom",
	"lane":     "baan",
	"tab":      "tabblad",
	"fold":     "in-/uitklappen",
	"switch":   "wisselen",
	"zoom":     "zoomen",
	"period":   "periode",
	"back":     "terug",
	"next":     "volgende",
	"previous": "vorige",
	"changes":  "wijzigingen",
	"contents": "inhoud",
	"flip":     "omdraaien",

	"Front":                "Voorkant",
	"Back":                 "Achterkant",
	"Enter or Space: flip": "Enter of spatie: omdraaien",
	"image":                "afbeelding",
}

// say answers label en in the app's language.
func say(en string) string {
	if tui.Lang() == "nl" {
		if s, ok := keyLabels[en]; ok {
			return s
		}
	}
	return en
}

func hint(label string, keys ...string) tui.KeyHint {
	return tui.KeyHint{Keys: keys, Label: say(label)}
}

// keys are the keys every list lens handles for its selection: o for
// the links of a row, x to tick a task or place a card.
func (b *base) keys(id string) []tui.KeyHint {
	var out []tui.KeyHint
	if _, a := b.placement(id); a != nil {
		out = append(out, hint("move", "x"))
	}
	if len(b.links(id)) > 0 {
		out = append(out, hint("links", "o"))
	}
	if rb := b.rawBlock(id); rb != nil && rb.Type == vocab.TypeTextV1 && b.tickAction(id) != nil {
		out = append(out, hint("tick", "x"))
	}
	return out
}

func (v *listLens) Keys() []tui.KeyHint { return v.keys(v.l.selected()) }

func (b *board) Keys() []tui.KeyHint {
	var out []tui.KeyHint
	if r, c, _ := b.pos(); r < len(b.rows) && c < len(b.rows[r].lanes) {
		if b.forms.ByLane[b.rows[r].lanes[c].m.ID] != "" {
			out = append(out, hint("add", "n"))
		}
		if _, ok := b.focusedLane(); ok && b.foldable {
			out = append(out, hint("fold", "enter"))
		}
		if len(b.rows[r].lanes) > 1 {
			out = append(out, hint("lane", "h", "l"))
		}
	}
	if len(b.rows) > 0 {
		// One lane: h and l still move, with nothing to show.
		out = append(out, tui.KeyHint{Keys: []string{"h", "l"}})
	}
	if b.forms.AddColumn != "" {
		out = append(out, hint("column", "+"))
	}
	return append(out, b.keys(b.focus)...)
}

// Keys of a calendar: h and l move like up and down.
func (c *calendar) Keys() []tui.KeyHint {
	return []tui.KeyHint{{Keys: []string{"h", "l"}}}
}

func (v *itemLens) Keys() []tui.KeyHint {
	var out []tui.KeyHint
	n := &v.nav
	if n.offer.Any() {
		if !n.gAt.IsZero() && now().Sub(n.gAt) < prefixFor {
			if n.offer.Changes {
				out = append(out, hint("next", "n"), hint("previous", "N"), hint("changes", "l"))
			}
			if n.offer.Contents {
				out = append(out, hint("contents", "c"))
			}
			return out
		}
		if n.detail != nil {
			return []tui.KeyHint{hint("back", "h")}
		}
	}
	id := v.l.selected()
	if _, _, ok := v.foldAt(id); ok {
		out = append(out, hint("fold", "h", "l"))
	} else if len(v.bars) > 0 {
		out = append(out, hint("tab", "h", "l"))
	}
	return append(out, v.keys(id)...)
}

func (v *menuLens) Keys() []tui.KeyHint {
	if rb := v.rawBlock(v.l.selected()); rb != nil && rb.Type == vocab.TypePlacesV1 {
		return append([]tui.KeyHint{hint("switch", "h", "l")}, v.listLens.Keys()...)
	}
	return v.listLens.Keys()
}

func (t *timeline) Keys() []tui.KeyHint {
	return append([]tui.KeyHint{
		hint("period", "[", "]"),
		hint("zoom", "+", "-"),
		{Keys: []string{"=", "h", "l"}},
	}, t.listLens.Keys()...)
}

func (t *tabbed) Keys() []tui.KeyHint {
	var out []tui.KeyHint
	if t.tabs != nil {
		out = append(out, hint("tab", "<", ">"))
	}
	return append(out, t.inner.Keys()...)
}
