package vocab

import "slices"

// Limits of swatches, scales and field looks (vocabulary 2.1, 2.2 and 13).
const (
	// MaxSlots is the highest slot of a swatch and the largest set.
	MaxSlots = 12
	// MaxSteps is the largest number of steps on a scale.
	MaxSteps = 9
)

// SlotOf returns the swatch of v in the set values: its 1-based position
// and the size of the set (vocabulary 2.1). A value that is not in values,
// or past the MaxSlots-th, gets slot 0, the neutral grey. A set larger than
// MaxSlots counts as MaxSlots.
func SlotOf(values []string, v string) Swatch {
	n := min(len(values), MaxSlots)
	i := slices.Index(values, v)
	if i < 0 || i >= MaxSlots {
		return Swatch{Slot: 0, Of: int64(n)}
	}
	return Swatch{Slot: int64(i + 1), Of: int64(n)}
}

// Picked returns the swatch of a slot a user picked (vocabulary 2.1): of
// is MaxSlots. A slot out of range gives slot 0.
func Picked(slot int) Swatch {
	if slot < 1 || slot > MaxSlots {
		slot = 0
	}
	return Swatch{Slot: int64(slot), Of: MaxSlots}
}

// Effective is the slot a client draws: Slot when 1 <= Slot <= MaxSlots
// and 1 <= Of <= MaxSlots, else 0, the neutral grey (vocabulary 2.1).
func (s Swatch) Effective() int {
	if s.Of < 1 || s.Of > MaxSlots || s.Slot < 1 || s.Slot > MaxSlots {
		return 0
	}
	return int(s.Slot)
}

// Effective is the step a client draws: Step when 2 <= Of <= MaxSteps and
// 1 <= Step <= Of, else 0, no colour (vocabulary 2.2).
func (s Scale) Effective() int {
	if s.Of < 2 || s.Of > MaxSteps || s.Step < 1 || s.Step > s.Of {
		return 0
	}
	return int(s.Step)
}

// KnownTone returns tone when it is a tone of vocabulary 2.2, else
// ToneNeutral.
func KnownTone(tone string) string {
	if slices.Contains(Tones, tone) {
		return tone
	}
	return ToneNeutral
}

// Look kinds returned by FieldLookOf.
const (
	LookNone  = ""
	LookColor = "color"
	LookTone  = "tone"
	LookScale = "scale"
)

// LookOf returns how the part key looks (vocabulary 8.1): the first
// entry for key among the first MaxLooks, and which of its members counts.
// A tone other than neutral wins over a scale, and a scale with a step
// wins over a swatch. kind is LookNone when the part has no entry or the
// entry draws nothing.
func LookOf(looks []Look, key string) (l Look, kind string) {
	if key == "" {
		return Look{}, LookNone
	}
	for i, e := range looks {
		if i == MaxLooks {
			break
		}
		if e.Key != key {
			continue
		}
		return lookKind(e)
	}
	return Look{}, LookNone
}

func lookKind(e Look) (Look, string) {
	switch {
	case KnownTone(e.Tone) != ToneNeutral:
		return e, LookTone
	case e.Scale != nil && e.Scale.Effective() > 0:
		return e, LookScale
	case e.Color != nil:
		return e, LookColor
	}
	return e, LookNone
}

// ColorLook is the look that gives the part key a recognition colour.
func ColorLook(key string, s Swatch) Look {
	return Look{Key: key, Color: &s, Tone: ToneNeutral}
}

// ToneLook is the look that gives the part key a tone.
func ToneLook(key, tone string) Look {
	return Look{Key: key, Tone: KnownTone(tone)}
}

// ScaleLooks returns the looks of one field across a view, such as one
// column of a matrix tile (vocabulary 2.2): every value takes the same of,
// from, via and to, so the cells cannot disagree. steps holds the step of
// each cell in order; the result has one look per step. via is
// ToneNeutral for none.
func ScaleLooks(key string, of int, from, via, to string, steps []int) []Look {
	out := make([]Look, len(steps))
	for i, st := range steps {
		s := Scale{Step: int64(st), Of: int64(of), From: KnownTone(from), Via: KnownTone(via), To: KnownTone(to)}
		out[i] = Look{Key: key, Tone: ToneNeutral, Scale: &s}
	}
	return out
}

// Chart forms a client may draw (vocabulary 11.3).
const (
	ChartBars    = "bar"
	ChartStacked = "stacked"
	ChartPie     = "pie"
	ChartLine    = "line"
)

// ChartForm returns the form to draw a chart@1 in for its `shows` and its
// number of series: bars to compare, a line for a trend, and for parts a
// pie of one series or stacked bars of more. An unknown value compares.
func ChartForm(shows string, series int) string {
	switch shows {
	case ChartV1ShowsTrend:
		return ChartLine
	case ChartV1ShowsParts:
		if series <= 1 {
			return ChartPie
		}
		return ChartStacked
	}
	return ChartBars
}
