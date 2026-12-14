package vocab

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// MaxLooks is the most entries a server sends in one looks@1 (vocabulary
// 13). A client reads no more.
const MaxLooks = 200

// Looks returns the decoration looks@1 (vocabulary 8.1) for the decor of
// a record or a choice input. It keeps the first entry for a key and the
// first MaxLooks entries, and drops an entry with no look and no icon. ok is
// false when nothing is left, so the item gets no decoration. Send it
// only when the client's caps include TypeLooksV1 (core 20.2).
func Looks(looks []Look) (d halyard.Decoration, ok bool) {
	seen := map[string]bool{}
	var list []Look
	for _, l := range looks {
		if l.Key == "" || seen[l.Key] {
			continue
		}
		if _, kind := lookKind(l); kind == LookNone && l.Icon == "" {
			continue
		}
		seen[l.Key] = true
		if l.Tone == "" {
			l.Tone = ToneNeutral
		}
		list = append(list, l)
		if len(list) == MaxLooks {
			break
		}
	}
	if len(list) == 0 {
		return halyard.Decoration{}, false
	}
	return halyard.Decoration{Name: TypeLooksV1, Props: LooksV1{Looks: list}.Encode()}, true
}

// Tone returns the decoration tone@1 for tone, or false for neutral or an
// unknown tone, which draw nothing.
func Tone(tone string) (halyard.Decoration, bool) {
	t := KnownTone(tone)
	if t == ToneNeutral {
		return halyard.Decoration{}, false
	}
	return halyard.Decoration{Name: TypeToneV1, Props: ToneV1{Tone: t}.Encode()}, true
}

// Color returns the decoration color@1 for the swatch s.
func Color(s Swatch) halyard.Decoration {
	return halyard.Decoration{Name: TypeColorV1, Props: ColorV1{Color: &s}.Encode()}
}

// Thumb returns the decoration thumb@1 for the server path p, or false
// when p is empty.
func Thumb(p string) (halyard.Decoration, bool) {
	if p == "" {
		return halyard.Decoration{}, false
	}
	return halyard.Decoration{Name: TypeThumbV1, Props: ThumbV1{Path: p}.Encode()}, true
}

// DecorTone returns the tone of the first tone@1 in decor, or ToneNeutral.
func DecorTone(decor []halyard.Decoration) string {
	for _, d := range decor {
		if d.Name == TypeToneV1 {
			v, _, _ := DecodeToneV1(map[string]any(d.Props))
			return KnownTone(v.Tone)
		}
	}
	return ToneNeutral
}

// DecorLooks returns the looks of the first looks@1 in decor.
func DecorLooks(decor []halyard.Decoration) []Look {
	for _, d := range decor {
		if d.Name == TypeLooksV1 {
			v, _, _ := DecodeLooksV1(map[string]any(d.Props))
			return v.Looks
		}
	}
	return nil
}

// DecorColor returns the swatch of the first color@1 in decor, or nil.
func DecorColor(decor []halyard.Decoration) *Swatch {
	for _, d := range decor {
		if d.Name == TypeColorV1 {
			v, _, _ := DecodeColorV1(map[string]any(d.Props))
			return v.Color
		}
	}
	return nil
}

// DecorThumb returns the path of the first thumb@1 in decor, or "".
func DecorThumb(decor []halyard.Decoration) string {
	for _, d := range decor {
		if d.Name == TypeThumbV1 {
			v, _, _ := DecodeThumbV1(map[string]any(d.Props))
			return v.Path
		}
	}
	return ""
}

// Implied returns the decoration implied@1 (vocabulary 8.4) for the decor
// of a form, a section or a group: its label is clear from what is around
// it, so the client need not show it. The label stays the accessible name.
// Do not use it for a label that states something the page shows nowhere
// else. Send it only when the client's caps include TypeImpliedV1 (core
// 20.2).
func Implied() halyard.Decoration {
	return halyard.Decoration{Name: TypeImpliedV1}
}

// Icon returns an icon@1 decoration, or false for an empty name.
func Icon(name string) (halyard.Decoration, bool) {
	if name == "" {
		return halyard.Decoration{}, false
	}
	return halyard.Decoration{Name: TypeIconV1, Props: IconV1{Name: name}.Encode()}, true
}

// DecorIcon returns the name of the first icon@1 in decor, or "".
func DecorIcon(decor []halyard.Decoration) string {
	for _, d := range decor {
		if d.Name == TypeIconV1 {
			v, _, _ := DecodeIconV1(map[string]any(d.Props))
			return v.Name
		}
	}
	return ""
}
