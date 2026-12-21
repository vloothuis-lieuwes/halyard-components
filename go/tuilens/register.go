package tuilens

import (
	"os"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/shell"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Register adds the vocabulary and every lens, block view, markup header,
// link kind and region type of this package to r. It claims five
// decorations: looks@1, which colours the chosen value of a choice input
// (core 20.5) and the fields of a record; tone@1, icon@1 and surface@1,
// which the block views read from a block's decor; and verdict@1, which the
// radio control draws. It leaves out implied@1: a terminal has no separate
// text for assistive technology, so it draws every label (vocabulary 8.4).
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
	r.MarkContent = markContent
	r.FullPage = func(a *halyard.Action) bool { return a.ID == "open-page" }
	r.FormPresentation = draftPresentation
	r.LongtextEditor = recurrenceEditor

	tui.Block(r, vocab.TypeRecordV1, vocab.DecodeRecordV1, ViewRecord)
	tui.Block(r, vocab.TypeTextV1, vocab.DecodeTextV1, viewText, tui.WithPassage(textPassage), tui.WithHeading[vocab.TextV1]())
	tui.Block(r, vocab.TypePlacesV1, vocab.DecodePlacesV1, viewPlaces)
	tui.Block(r, vocab.TypeMetricV1, vocab.DecodeMetricV1, viewMetric)
	tui.Block(r, vocab.TypeChartV1, vocab.DecodeChartV1, viewChart)
	tui.Block(r, vocab.TypeMessageV1, vocab.DecodeMessageV1, viewMessage)
	tui.Block(r, vocab.TypeDiffV1, vocab.DecodeDiffV1, viewDiff)
	tui.Block(r, vocab.TypeLogV1, vocab.DecodeLogV1, viewLog)
	tui.Block(r, vocab.TypeFlowV1, vocab.DecodeFlowV1, viewFlow)
	tui.Block(r, vocab.TypePresenceV1, vocab.DecodePresenceV1, viewPresence)
	tui.Block(r, vocab.TypeStepsV1, vocab.DecodeStepsV1, viewSteps)
	tui.Block(r, vocab.TypeDiagramV1, vocab.DecodeDiagramV1, viewDiagram)
	tui.Block(r, vocab.TypeQrV1, vocab.DecodeQrV1, viewQR)
	tui.Block(r, vocab.TypeClustersV1, vocab.DecodeClustersV1, viewClusters)
	tui.Block(r, vocab.TypeMatrixV1, vocab.DecodeMatrixV1, viewMatrix)

	tui.Block(r, vocab.TypeFlashcardV1, vocab.DecodeFlashcardV1, viewFlashcard, tui.WithControl(flashcardControl))

	tui.Markup(r, vocab.TypeGroupV1, viewGroup)
	tui.Markup(r, vocab.TypeTabV1, viewTab)

	tui.Link(r, vocab.TypeDependsV1, viewDepends)
	tui.Link(r, vocab.TypeDownloadV1, viewDownload)
	tui.LinkEnter(r, vocab.TypeDownloadV1, enterDownload)

	// Region types (vocabulary 17): placement, navigation rule, pages shown
	// and whether the region closes when the screen changes.
	tui.Region(r, vocab.TypeFlyoutV1, tui.Overlay, shell.RegionReset, tui.RegionPages(2), tui.Transient())
	tui.Region(r, vocab.TypeInspectorV1, tui.Trailing, shell.RegionPush)

	tui.ChoiceColor(r, vocab.TypeLooksV1, choiceColor)
	tui.Decoration(r, vocab.TypeToneV1)
	tui.Decoration(r, vocab.TypeIconV1)
	tui.Decoration(r, vocab.TypeSurfaceV1)
	tui.Decoration(r, vocab.TypeVerdictV1)

	registerCopy(r)

	// App input types (vocabulary 18).
	tui.Input(r, vocab.InputColor, tui.InputControl{Placeholder: "#rrggbb", Swatch: func(v string) (string, bool) {
		c, err := vocab.ParseColor(v)
		return c, err == nil
	}})
	tui.Input(r, vocab.InputDatetime, tui.InputControl{Placeholder: "YYYY-MM-DDTHH:MM"})
	tui.Input(r, vocab.InputOrder, tui.InputControl{Choices: true, Ordered: true})
	tui.Input(r, vocab.InputRadio, tui.InputControl{Choices: true, Marks: verdictMarks})

	for name, open := range lenses {
		if name == vocab.TypeDashboardV1 && len(o.minWidths) > 0 {
			open = withText(func(env tui.LensEnv) tui.LensView {
				d := newDashboard(env).(*dashboard)
				d.minWidths = o.minWidths
				return d
			})
		}
		tui.Lens(r, name, check(name), open)
	}
	// The board draws its lane forms itself, and the table, board and
	// timeline leave their toolbar form to the core filter line
	// (vocabulary 5.1).
	tui.LensForms(r, vocab.TypeBoardV1, func(p *halyard.Page) []string {
		return boardForms(p)
	})
	for _, name := range []string{vocab.TypeTableV1, vocab.TypeTimelineV1} {
		tui.LensForms(r, name, func(p *halyard.Page) []string {
			if id := toolbarForm(p); id != "" {
				return []string{id}
			}
			return nil
		})
	}
}

// boardForms are the forms the board claims: its lane forms and its
// toolbar form.
func boardForms(p *halyard.Page) []string {
	res, err := action.NewResolver(p)
	if err != nil {
		return nil
	}
	ids := vocab.BoardLaneForms(res).IDs()
	if id := toolbarForm(p); id != "" {
		ids = append(ids, id)
	}
	return ids
}

// lenses are the lens views by lens name.
var lenses = map[string]func(tui.LensEnv) tui.LensView{
	vocab.TypeBoardV1:     withText(newBoard),
	vocab.TypeTableV1:     withText(newTable),
	vocab.TypeTimelineV1:  withText(newTimeline),
	vocab.TypeItemV1:      newItem,
	vocab.TypeNavV1:       withTabs(newMenu),
	vocab.TypeCalendarV1:  withText(newCalendar),
	vocab.TypeDashboardV1: withText(newDashboard),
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
// form, which the board draws, or its toolbar form, which the core draws
// as the filter line. A page with any other form, even one without
// inputs, is drawn as the outline, so no form is hidden (core 6.5).
func boardFormsClaimed(p *halyard.Page) bool {
	claimed := map[string]bool{}
	for _, id := range boardForms(p) {
		claimed[id] = true
	}
	for _, m := range p.Markup {
		if m.Kind == baseline.TypeFormV1 && !claimed[m.ID] {
			return false
		}
	}
	return true
}
