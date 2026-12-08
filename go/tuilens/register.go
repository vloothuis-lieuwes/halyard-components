package tuilens

import (
	"os"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Register adds the vocabulary and every lens, block view, markup header,
// link kind and region type of this package to r. Of the decorations it
// claims only choice-colors@1, which colours the chosen value of a choice
// input (core 20.5); the terminal draws no other.
//
// Register also sets how colours are drawn for every view of the package:
// the display of WithDisplay, else the one DetectDisplay finds on the
// standard input and output; WithPalette then sets the palette.
func Register(r *tui.Renderers, opts ...Option) {
	var o options
	for _, opt := range opts {
		opt(&o)
	}
	var d Display
	if o.display != nil {
		d = *o.display
	} else {
		d = DetectDisplay(os.Stdin, os.Stdout, os.Environ())
	}
	if o.palette != nil {
		d.Palette = *o.palette
	}
	setDisplay(d)

	r.Vocabulary(vocab.Manifest)

	tui.Block(r, vocab.TypeCardV1, vocab.DecodeCardV1, viewCard)
	tui.Block(r, vocab.TypeRowV1, vocab.DecodeRowV1, viewRow)
	tui.Block(r, vocab.TypeHeaderV1, vocab.DecodeHeaderV1, viewHeader)
	tui.Block(r, vocab.TypeBarV1, vocab.DecodeBarV1, viewBar)
	tui.Block(r, vocab.TypeTextV1, vocab.DecodeTextV1, viewText, tui.WithPassage(textPassage))
	tui.Block(r, vocab.TypeMenuitemV1, vocab.DecodeMenuitemV1, viewMenuitem)
	tui.Block(r, vocab.TypeSwitchV1, vocab.DecodeSwitchV1, viewSwitch)
	tui.Block(r, vocab.TypeMetricV1, vocab.DecodeMetricV1, viewMetric)
	tui.Block(r, vocab.TypeChartV1, vocab.DecodeChartV1, viewChart)
	tui.Block(r, vocab.TypeMessageV1, vocab.DecodeMessageV1, viewMessage)
	tui.Block(r, vocab.TypeDiffV1, vocab.DecodeDiffV1, viewDiff)
	tui.Block(r, vocab.TypeLogV1, vocab.DecodeLogV1, viewLog)
	tui.Block(r, vocab.TypeFlowV1, vocab.DecodeFlowV1, viewFlow)
	tui.Block(r, vocab.TypeAvatarsV1, vocab.DecodeAvatarsV1, viewAvatars)
	tui.Block(r, vocab.TypeStepsV1, vocab.DecodeStepsV1, viewSteps)

	tui.Markup(r, vocab.TypeLaneV1, viewLane)
	tui.Markup(r, vocab.TypeGroupV1, viewGroup)
	tui.Markup(r, vocab.TypePartV1, viewPart)
	tui.Markup(r, vocab.TypeTabV1, viewTab)
	tui.Markup(r, vocab.TypeTileV1, viewTile)

	tui.Link(r, vocab.TypeDependsV1, viewDepends)
	tui.Link(r, vocab.TypeDownloadV1, viewDownload)
	tui.LinkEnter(r, vocab.TypeDownloadV1, enterDownload)

	// Region types (vocabulary 17): placement, navigation rule, pages shown
	// and whether the region closes when the screen changes.
	tui.Region(r, vocab.TypeSidebarV1, tui.Leading, halyard.RegionReset)
	tui.Region(r, vocab.TypeFlyoutV1, tui.Overlay, halyard.RegionReset, tui.RegionPages(2), tui.Transient())
	tui.Region(r, vocab.TypeInspectorV1, tui.Trailing, halyard.RegionPush)

	tui.ChoiceColor(r, vocab.TypeChoiceColorsV1, choiceColor)

	// App input types (vocabulary 18).
	tui.Input(r, vocab.InputColor, tui.InputControl{Placeholder: "#rrggbb", Swatch: func(v string) (string, bool) {
		c, err := vocab.ParseColor(v)
		return c, err == nil
	}})
	tui.Input(r, vocab.InputDatetime, tui.InputControl{Placeholder: "YYYY-MM-DDTHH:MM"})

	for name, open := range lenses {
		tui.Lens(r, name, check(name), open)
	}
	// The board draws its lane forms itself (vocabulary 5.1).
	tui.LensForms(r, vocab.TypeBoardV1, func(p *halyard.Page) []string {
		res, err := halyard.NewResolver(p)
		if err != nil {
			return nil
		}
		return vocab.BoardLaneForms(res).IDs()
	})
}

// lenses are the lens views by lens name.
var lenses = map[string]func(tui.LensEnv) tui.LensView{
	vocab.TypeBoardV1:     withText(newBoard),
	vocab.TypeTableV1:     withText(newTable),
	vocab.TypeTimelineV1:  withText(newTimeline),
	vocab.TypeItemV1:      newItem,
	vocab.TypeMenuV1:      newMenu,
	vocab.TypeCalendarV1:  withText(newCalendar),
	vocab.TypeDashboardV1: withTabs(newDashboard),
	vocab.TypeThreadV1:    withTabs(newThread),
}

// check is the vocabulary's shape check for lens name. The page given is
// the page as the server sent it.
func check(name string) func(*halyard.Page) bool {
	return func(p *halyard.Page) bool {
		if !(p.Lens == name) {
			return false
		}
		ok, _ := vocab.CheckLens(p)
		if ok && name == vocab.TypeBoardV1 {
			return boardFormsClaimed(p)
		}
		return ok
	}
}

// boardFormsClaimed reports whether every form on board page p is a lane
// form, which the board draws. A page with any other form, even one
// without inputs, is drawn as the outline, so no form is hidden (core 6.5).
func boardFormsClaimed(p *halyard.Page) bool {
	res, err := halyard.NewResolver(p)
	if err != nil {
		return false
	}
	claimed := map[string]bool{}
	for _, id := range vocab.BoardLaneForms(res).IDs() {
		claimed[id] = true
	}
	for _, m := range p.Markup {
		if m.Kind == baseline.TypeFormV1 && !claimed[m.ID] {
			return false
		}
	}
	return true
}
