package tuilens

import (
	"fmt"
	"slices"
	"strings"

	"charm.land/lipgloss/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Sizes of a card, in cells.
const (
	maxCard = 64 // the widest card
	// A card has room for at least minFace lines, and for the longest text
	// of both sides up to maxFace, so a flip does not move the page.
	minFace, maxFace = 5, 12
)

// flashcardControl turns a flashcard@1 over (vocabulary 11.10). Its state
// is a bool: whether the back shows. Other content, another `flipped` or
// another block id start it again on the server's side. The card's actions
// are offered on the back only.
var flashcardControl = tui.BlockControl[vocab.FlashcardV1]{
	Start: func(it tui.Item[vocab.FlashcardV1]) any { return it.Props.Flipped },
	Reset: func(it tui.Item[vocab.FlashcardV1]) string {
		p := it.Props
		return fmt.Sprintf("%q %q %q %t", p.Front, p.Back, p.Image, p.Flipped)
	},
	Keys: func(tui.Item[vocab.FlashcardV1]) []tui.KeyHint { return []tui.KeyHint{hint("flip", "enter", "space")} },
	Key:  func(it tui.Item[vocab.FlashcardV1], _ string) any { return !backShows(it) },
	Offers: func(it tui.Item[vocab.FlashcardV1], _ *halyard.Action) bool {
		return backShows(it)
	},
}

func backShows(it tui.Item[vocab.FlashcardV1]) bool {
	back, _ := it.State.(bool)
	return back
}

// viewFlashcard draws the side of a flashcard@1 that shows as a card: the
// block's label and the side in the top edge, the text in the middle, and
// the keys that flip it in the bottom edge.
func viewFlashcard(it tui.Item[vocab.FlashcardV1]) string {
	width := min(it.Width, maxCard)
	pad := 3
	if width < 40 {
		pad = 1
	}
	room := max(1, width-2-2*pad)
	front, back := parseMarkdown(it.Props.Front), parseMarkdown(it.Props.Back)
	var face []string
	side := "Front"
	if backShows(it) {
		side = "Back"
		face = backFace(it.Props, it.Images, back, room)
	} else {
		face = centred(front, room, imagesOf(it.Images, front, len(it.Props.Front)))
		if h := one(it.Props.Hint); h != "" {
			face = append(face, "")
			for _, l := range wrap(h, room, "") {
				face = append(face, stDim.Render(centre(l, room)))
			}
		}
	}
	longest := max(len(drawLines(front, room, nil, nil))+2, len(drawLines(back, room, nil, nil)))
	rows := max(minFace, len(face)+2, min(longest+2, maxFace))

	edge := tui.Styles.Dim
	if it.Selected {
		edge = tui.Styles.Marker
	}
	label := one(it.Block.Label)
	if it.Titled {
		label = ""
	}
	bar := edge.Render("│")
	out := []string{cardEdge(edge, "╭", "╮", stBold.Render(cut(label, width-6)), stDim.Render(say(side)), width)}
	above := (rows - len(face)) / 2
	for i := range rows {
		l := ""
		if j := i - above; j >= 0 && j < len(face) {
			l = face[j]
		}
		out = append(out, bar+strings.Repeat(" ", pad)+fit(l, room)+strings.Repeat(" ", pad)+bar)
	}
	out = append(out, cardEdge(edge, "╰", "╯", "", stDim.Render(say("Enter or Space: flip")), width))
	return strings.Join(out, "\n")
}

// backFace draws the back: its image, or the image's alt text while it is
// not there, then the text.
func backFace(p vocab.FlashcardV1, images imageDrawer, text []mdLine, room int) []string {
	var face []string
	lines := text
	path := vocab.ThumbPath(p.Image)
	if path != "" {
		// The image shares the height with those in the text.
		lines = append([]mdLine{{runs: []mdRun{{image: path}}}}, text...)
	}
	im := imagesOf(images, lines, len(p.Back))
	var pic []string
	if path != "" {
		pic, _ = im.draw(path, room)
	}
	if pic != nil {
		for _, l := range pic {
			face = append(face, centre(l, room))
		}
	} else if alt := one(p.Alt); alt != "" && p.Image != "" {
		for _, l := range wrap("["+say("image")+": "+alt+"]", room, "") {
			face = append(face, stDim.Render(centre(l, room)))
		}
	}
	body := centred(text, room, im)
	if len(face) > 0 && len(body) > 0 {
		face = append(face, "")
	}
	return append(face, body...)
}

// centred draws Markdown lines in the middle of room cells. Text with a
// list, a quotation or code keeps its left edge and moves as one.
func centred(lines []mdLine, room int, im *drawImages) []string {
	out := drawLines(lines, room, nil, im)
	if !slices.ContainsFunc(lines, func(l mdLine) bool { return l.lead != "" || l.kind == lineCode }) {
		for i, l := range out {
			out[i] = centre(l, room)
		}
		return out
	}
	wide := 0
	for _, l := range out {
		wide = max(wide, lipgloss.Width(l))
	}
	ind := strings.Repeat(" ", max(0, room-wide)/2)
	for i, l := range out {
		out[i] = ind + l
	}
	return out
}

// centre puts line s in the middle of room cells.
func centre(s string, room int) string {
	return strings.Repeat(" ", max(0, room-lipgloss.Width(s))/2) + s
}

// cardEdge is the top or bottom edge of a card, width cells wide, with left
// and right, styled text, in it. Text that does not fit is left out, right
// first.
func cardEdge(st lipgloss.Style, open, end, left, right string, width int) string {
	used := 2 // the dashes next to the corners
	if w := lipgloss.Width(left); w > 0 {
		left = " " + left + " "
		used += w + 2
	}
	if w := lipgloss.Width(right); w > 0 && used+w+3 <= width-2 {
		right = " " + right + " "
		used += w + 2
	} else {
		right = ""
	}
	return st.Render(open+"─") + left + st.Render(strings.Repeat("─", max(0, width-2-used))) + right + st.Render("─"+end)
}
