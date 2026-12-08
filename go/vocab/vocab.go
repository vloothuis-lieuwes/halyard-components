// Package vocab implements the halyard-components vocabulary. The types,
// decoders and encoders in vocab_gen.go are generated from
// spec/manifest. This package adds views over them, the lens shape
// check and the span optimistic kind.
package vocab

import (
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
)

//go:generate go run github.com/vloothuis-lieuwes/halyard/go/cmd/halyard gen -go vocab_gen.go -package vocab -ts ../../web/src/vocab.gen.ts ../../spec/manifest

// Name is the vocabulary name.
const Name = "halyard-components"

// Catalog holds the baseline and this vocabulary. Its PropTypes method
// fits halyard.PropTypes.
var Catalog = manifest.MustCatalog(Manifest)

// Baseline type names, for convenience.
const (
	TypeEntry   = baseline.TypeEntryV1
	TypeSection = baseline.TypeSectionV1
	TypeRelated = baseline.TypeRelatedV1
)

// Tones (vocabulary 2.2). Every type with a tone prop uses these values.
const (
	ToneNeutral = CardV1ToneNeutral
	ToneInfo    = CardV1ToneInfo
	ToneActive  = CardV1ToneActive
	ToneWaiting = CardV1ToneWaiting
	ToneSuccess = CardV1ToneSuccess
	ToneWarning = CardV1ToneWarning
	ToneDanger  = CardV1ToneDanger
)

// Tones lists every tone, in the order of vocabulary 2.2.
var Tones = []string{ToneNeutral, ToneInfo, ToneActive, ToneWaiting, ToneSuccess, ToneWarning, ToneDanger}

// Axes of markup layout.
const (
	AxisRow    = "row"
	AxisColumn = "column"
)

// Lens shape check results (vocabulary section 6).
const (
	CheckOK        = "ok"
	BoardShape     = "board_shape"
	TimelineShape  = "timeline_shape"
	ItemShape      = "item_shape"
	TableShape     = "table_shape"
	MenuShape      = "menu_shape"
	CalendarShape  = "calendar_shape"
	DashboardShape = "dashboard_shape"
	ThreadShape    = "thread_shape"
)
