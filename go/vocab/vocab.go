// Package vocab implements the halyard-components vocabulary: names, typed
// accessors for its props and facets, and the lens shape check.
package vocab

// Name and Version identify the vocabulary in Page.uses.
const (
	Name    = "halyard-components"
	Version = "1.0"
)

// Lenses.
const (
	LensList     = "list"
	LensBoard    = "board"
	LensTimeline = "timeline"
	LensItem     = "item"
	LensTable    = "table"
)

// Block types.
const (
	TypeCard   = "card"
	TypeBar    = "bar"
	TypeRow    = "row"
	TypeHeader = "header"
	TypeText   = "text"
)

// Markup kinds.
const (
	KindLane      = "lane"
	KindGroup     = "group"
	KindSection   = "section"
	KindPart      = "part"
	KindHighlight = "highlight"
)

// Link kinds.
const (
	LinkDepends = "depends"
	LinkRelates = "relates"
)

// Tones.
const (
	ToneNeutral   = "neutral"
	ToneAttention = "attention"
	ToneActive    = "active"
	ToneWaiting   = "waiting"
	ToneDone      = "done"
)

// Axes and drag modes.
const (
	AxisRow    = "row"
	AxisColumn = "column"
	AxisTime   = "time"
	DragMove   = "move"
	DragStart  = "start"
	DragEnd    = "end"
)

// Prop and facet names.
const (
	PropTone     = "tone"
	PropBadges   = "badges"
	PropKey      = "key"
	PropMarkdown = "markdown"
	PropCount    = "count"
	PropSpan     = "span"
	PropProgress = "progress"
	FacetSpan    = "span"
	FacetCat     = "category"
	FacetColumns = "columns"
	FacetDrag    = "drag"
)

// Lens shape check results (section 7).
const (
	CheckOK       = "ok"
	BoardShape    = "board_shape"
	TimelineShape = "timeline_shape"
	ItemShape     = "item_shape"
	TableShape    = "table_shape"
)
