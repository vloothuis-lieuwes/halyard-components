package tui

import (
	"strings"

	"github.com/charmbracelet/lipgloss"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

var surfaceColor = map[string]string{
	vocab.SurfaceV1ToneInfo: "4", vocab.SurfaceV1ToneSuccess: "2",
	vocab.SurfaceV1ToneWarning: "3", vocab.SurfaceV1ToneDanger: "1",
}

// surfaceOf returns the outermost surface@1 this client draws on an item.
// The terminal draws a surface only as a rule: a lane's rule under its
// title and a rule under an item header. It ignores every other decoration.
func surfaceOf(k manifest.Kind, typ string, decor []halyard.Decoration) (vocab.SurfaceV1, bool) {
	for _, d := range page.DecorFor(vocab.Catalog, caps, k, typ, decor) {
		if d.Name == vocab.TypeSurfaceV1 {
			v, _, ok := vocab.DecodeSurfaceV1(d.Props)
			return v, ok
		}
	}
	return vocab.SurfaceV1{}, false
}

// surfaceRule is a rule of width w for a surface: double for a card or a
// well, coloured by the tone. Without a surface it is the plain dim rule.
func surfaceRule(s vocab.SurfaceV1, ok bool, w int) string {
	if !ok || s.Variant == vocab.SurfaceV1VariantPlain && s.Tone == vocab.SurfaceV1ToneNeutral {
		return stDim.Render(strings.Repeat("─", w))
	}
	ch := "─"
	if s.Variant != vocab.SurfaceV1VariantPlain {
		ch = "═"
	}
	st := lipgloss.NewStyle()
	if c, has := surfaceColor[s.Tone]; has {
		st = st.Foreground(lipgloss.Color(c))
	}
	return st.Render(strings.Repeat(ch, w))
}
