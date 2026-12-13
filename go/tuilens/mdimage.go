package tuilens

import (
	"strings"

	"charm.land/lipgloss/v2"
	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/yuin/goldmark/util"
)

// Images in Markdown (vocabulary 12). The parser keeps the path of an
// image beside its alt text. A view that can draw images puts the drawing
// in the place of the alt text; every other view, and an image that is not
// ready, shows the alt text.

// maxImageText is the most bytes of one text and its drawings, so the
// limits on the text of a row never cut a drawing.
const maxImageText = 56 << 10

// imageDrawer draws images as text: a *tui.Images, also when it is nil.
type imageDrawer interface {
	Draw(path string, width, share int) (lines []string, ok bool)
}

var _ imageDrawer = (*tui.Images)(nil)

// drawImages draws the images of one text.
type drawImages struct {
	im imageDrawer
	// share is the number of images in the text, left the bytes it may
	// still draw.
	share, left int
}

// imagesOf prepares the images of the parsed lines of a source of size
// bytes, or returns nil when there are none to draw.
func imagesOf(im imageDrawer, lines []mdLine, size int) *drawImages {
	n := 0
	for _, l := range lines {
		for _, r := range l.runs {
			if r.image != "" {
				n++
			}
		}
	}
	if im == nil || n == 0 {
		return nil
	}
	return &drawImages{im: im, share: n, left: maxImageText - size}
}

// draw returns the drawing of path in at most width cells.
func (d *drawImages) draw(path string, width int) ([]string, bool) {
	if d == nil {
		return nil, false
	}
	lines, ok := d.im.Draw(path, width, d.share)
	if !ok {
		return nil, false
	}
	n := 0
	for _, l := range lines {
		n += len(l) + 1
	}
	if n > d.left {
		return nil, false
	}
	d.left -= n
	return lines, true
}

// split cuts line l at its images that are ready. It returns the text
// lines and drawings in order, or nil when l has none. A cut line keeps
// its lead on the first part; the rest starts with its hang.
func (d *drawImages) split(l mdLine, width int) []mdPart {
	if d == nil {
		return nil
	}
	var parts []mdPart
	lead, leadSt := l.lead, l.leadSt
	rest := l
	rest.runs = nil
	flush := func() {
		if strings.TrimSpace(runsText(rest.runs)) != "" {
			rest.lead, rest.leadSt = lead, leadSt
			parts = append(parts, mdPart{text: rest})
			lead, leadSt = l.hang, l.hangSt
		}
		rest.runs = nil
	}
	found := false
	for _, r := range l.runs {
		if r.image != "" {
			if pic, ok := d.draw(r.image, width-lipgloss.Width(l.hang)); ok {
				found = true
				flush()
				parts = append(parts, mdPart{image: pic, lead: leadSt, hang: l.hangSt})
				lead, leadSt = l.hang, l.hangSt
				continue
			}
		}
		if found && len(rest.runs) == 0 {
			// The blank after the image.
			n := len(r.text) - len(strings.TrimLeft(r.text, " "))
			r.text = r.text[n:]
			if r.src >= 0 {
				r.src += n
			}
		}
		rest.runs = append(rest.runs, r)
	}
	if !found {
		return nil
	}
	flush()
	return parts
}

// mdPart is a part of a line: text, or a drawing with what goes before its
// first and its other rows.
type mdPart struct {
	text       mdLine
	image      []string
	lead, hang string
}

// rows are the rows of a drawing.
func (p mdPart) rows() []string {
	out := make([]string, len(p.image))
	for i, row := range p.image {
		if i == 0 {
			out[i] = p.lead + row
		} else {
			out[i] = p.hang + row
		}
	}
	return out
}

func runsText(rs []mdRun) string {
	var sb strings.Builder
	for _, r := range rs {
		sb.WriteString(r.text)
	}
	return sb.String()
}

// imagePath is the server path that the destination of an image names, with
// its character references resolved, or "" when the client may not load it
// (the path rules of thumb@1, vocabulary 2 and 12).
func imagePath(dest []byte) string {
	return vocab.ThumbPath(string(util.ResolveEntityNames(util.ResolveNumericReferences(dest))))
}
