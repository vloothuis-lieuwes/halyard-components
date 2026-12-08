package vocab

import "slices"

// Limits of swatches, scales and field looks (vocabulary 2.1, 2.2 and 13).
const (
	// MaxSlots is the highest slot of a swatch and the largest set.
	MaxSlots = 12
	// MaxSteps is the largest number of steps on a scale.
	MaxSteps = 9
	// MaxFieldLooks is the number of fieldLooks entries a client reads.
	MaxFieldLooks = 50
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

// FieldLookOf returns how the value of field key looks (vocabulary 2):
// the first entry for key among the first MaxFieldLooks, and which of its
// members counts. A tone other than neutral wins over a scale, and a scale
// with a step wins over a swatch. kind is LookNone when the field has no
// entry or the entry draws nothing.
func FieldLookOf(looks []Fieldlook, key string) (l Fieldlook, kind string) {
	if key == "" {
		return Fieldlook{}, LookNone
	}
	for i, e := range looks {
		if i == MaxFieldLooks {
			break
		}
		if e.Field != key {
			continue
		}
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
	return Fieldlook{}, LookNone
}

// ColorLook is the fieldLooks entry that gives field a recognition colour.
func ColorLook(field string, s Swatch) Fieldlook {
	return Fieldlook{Field: field, Color: &s, Tone: ToneNeutral}
}

// ToneLook is the fieldLooks entry that gives field a tone.
func ToneLook(field, tone string) Fieldlook {
	return Fieldlook{Field: field, Tone: KnownTone(tone)}
}

// ScaleLooks returns the fieldLooks entries of one field across a view,
// such as one column of a matrix tile (vocabulary 2.2): every value takes
// the same of, from, via and to, so the cells cannot disagree. steps
// holds the step of each cell in order; the result has one entry per step.
// via is ToneNeutral for none.
func ScaleLooks(field string, of int, from, via, to string, steps []int) []Fieldlook {
	out := make([]Fieldlook, len(steps))
	for i, st := range steps {
		s := Scale{Step: int64(st), Of: int64(of), From: KnownTone(from), Via: KnownTone(via), To: KnownTone(to)}
		out[i] = Fieldlook{Field: field, Tone: ToneNeutral, Scale: &s}
	}
	return out
}
