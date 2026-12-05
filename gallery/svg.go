package main

import (
	"fmt"
	"html"
	"image/color"
	"strings"

	uv "github.com/charmbracelet/ultraviolet"
	"github.com/charmbracelet/x/ansi"
)

// Terminal picture metrics and default colours.
const (
	cellW    = 8.4
	cellH    = 18.0
	fontSize = 14
	padding  = 12.0
	defaultF = "#d4d4d4"
	defaultB = "#1e1e1e"
)

// The 16 ANSI colours (VS Code dark).
var ansi16 = [16]string{
	"#000000", "#cd3131", "#0dbc79", "#e5e510", "#2472c8", "#bc3fbc", "#11a8cd", "#e5e5e5",
	"#666666", "#f14c4c", "#23d18b", "#f5f543", "#3b8eea", "#d670d6", "#29b8db", "#e5e5e5",
}

// screenSVG draws the screen as an SVG picture of a terminal window.
func screenSVG(em *screen) string {
	w := float64(tuiWidth)*cellW + 2*padding
	h := float64(tuiHeight)*cellH + 2*padding
	var b strings.Builder
	fmt.Fprintf(&b, `<svg xmlns="http://www.w3.org/2000/svg" width="%.0f" height="%.0f" viewBox="0 0 %.0f %.0f">`, w, h, w, h)
	fmt.Fprintf(&b, `<rect width="100%%" height="100%%" rx="8" fill="%s"/>`, defaultB)
	fmt.Fprintf(&b, `<g font-family="SFMono-Regular,Menlo,Consolas,'DejaVu Sans Mono',monospace" font-size="%d">`, fontSize)
	for y := range tuiHeight {
		drawRow(&b, em, y)
	}
	b.WriteString("</g></svg>\n")
	return b.String()
}

// drawRow draws backgrounds, then text runs of one style.
func drawRow(b *strings.Builder, em *screen, y int) {
	type run struct {
		x0, x1 int
		st     uv.Style
		cells  []string // content per column; "" for the second half of a wide cell
	}
	var runs []*run
	for x := 0; x < tuiWidth; {
		c := em.at(x, y)
		width, content := 1, " "
		var st uv.Style
		if c != nil {
			st = c.Style
			if c.Width > 1 {
				width = c.Width
			}
			if c.Content != "" {
				content = c.Content
			}
		}
		var r *run
		if n := len(runs); n > 0 && runs[n-1].st.Equal(&st) {
			r = runs[n-1]
		} else {
			r = &run{x0: x, st: st}
			runs = append(runs, r)
		}
		r.cells = append(r.cells, content)
		for range width - 1 {
			r.cells = append(r.cells, "")
		}
		r.x1 = x + width
		x += width
	}
	top := padding + float64(y)*cellH
	for _, r := range runs {
		fg, bg := colours(r.st)
		if bg != defaultB {
			fmt.Fprintf(b, `<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="%s"/>`,
				padding+float64(r.x0)*cellW, top, float64(r.x1-r.x0)*cellW, cellH, bg)
		}
		attrs := textAttrs(r.st)
		// One element per word, placed on the cell grid, so a viewer that
		// collapses spaces or lacks the font cannot shift the columns.
		for i := 0; i < len(r.cells); {
			if r.cells[i] == " " {
				i++
				continue
			}
			j := i
			var word strings.Builder
			for j < len(r.cells) && r.cells[j] != " " {
				word.WriteString(r.cells[j])
				j++
			}
			fmt.Fprintf(b, `<text x="%.1f" y="%.1f" fill="%s" textLength="%.1f" lengthAdjust="spacingAndGlyphs"%s>%s</text>`,
				padding+float64(r.x0+i)*cellW, top+cellH*0.75, fg, float64(j-i)*cellW, attrs, html.EscapeString(word.String()))
			i = j
		}
	}
}

// textAttrs returns the SVG attributes of st's text attributes.
func textAttrs(st uv.Style) string {
	attrs := ""
	if st.Attrs&uv.AttrBold != 0 {
		attrs += ` font-weight="bold"`
	}
	if st.Attrs&uv.AttrItalic != 0 {
		attrs += ` font-style="italic"`
	}
	if st.Attrs&uv.AttrFaint != 0 {
		attrs += ` opacity="0.6"`
	}
	var deco []string
	if st.Underline != uv.UnderlineNone {
		deco = append(deco, "underline")
	}
	if st.Attrs&uv.AttrStrikethrough != 0 {
		deco = append(deco, "line-through")
	}
	if len(deco) > 0 {
		attrs += ` text-decoration="` + strings.Join(deco, " ") + `"`
	}
	return attrs
}

// colours returns the foreground and background of st as hex, with
// reverse video applied.
func colours(st uv.Style) (fg, bg string) {
	fg, bg = hexColor(st.Fg, defaultF), hexColor(st.Bg, defaultB)
	if st.Attrs&uv.AttrReverse != 0 {
		fg, bg = bg, fg
	}
	return fg, bg
}

func hexColor(c color.Color, def string) string {
	if c == nil {
		return def
	}
	switch v := c.(type) {
	case ansi.BasicColor:
		if int(v) < len(ansi16) {
			return ansi16[v]
		}
	case ansi.IndexedColor:
		if int(v) < len(ansi16) {
			return ansi16[v]
		}
	}
	r, g, b, a := c.RGBA()
	if a == 0 {
		return def
	}
	return fmt.Sprintf("#%02x%02x%02x", r>>8, g>>8, b>>8)
}
