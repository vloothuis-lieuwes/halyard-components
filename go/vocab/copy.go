package vocab

import (
	"strings"
	"unicode/utf8"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// MaxCopy is the most characters copy@1 copies (vocabulary 19).
const MaxCopy = 4096

// Copy returns an action of kind copy@1 (vocabulary 19) with scope page;
// set Scope for another place. It leaves out a text that cannot be copied
// and a path that breaks the rules of core 10.1. ok is false when neither
// is left. Give both when every client must offer the action: only a client
// with web addresses for pages uses the path. A server leaves the action
// out when the client's caps lack TypeCopyV1 (core 18.3).
func Copy(id, label string, c CopyV1) (a halyard.Action, ok bool) {
	props := halyard.Props{}
	if s, ok := CopyText(c.Text); ok {
		props["text"] = s
	}
	if halyard.ValidPath(c.Path) {
		props["path"] = c.Path
	}
	if len(props) == 0 {
		return halyard.Action{}, false
	}
	return halyard.Action{ID: id, Kind: TypeCopyV1, Label: label, Scope: halyard.Scope{Level: halyard.LevelPage}, Props: props}, true
}

// CopyText returns what a client copies for a copy@1 text (vocabulary 19):
// one line, without control, bidi and invisible characters. ok is false
// when nothing is left, or when s has more than MaxCopy characters: a
// longer text is never cut, as a part of it may mean something else.
func CopyText(s string) (text string, ok bool) {
	if len(s) > MaxCopy*utf8.UTFMax || utf8.RuneCountInString(s) > MaxCopy {
		return "", false
	}
	var sb strings.Builder
	broke := false
	for _, r := range s {
		if copyHidden(r) {
			continue
		}
		isBreak := r >= '\t' && r <= '\r' || r == 0x85 || r == 0x2028 || r == 0x2029
		switch {
		case !isBreak:
			sb.WriteRune(r)
		case !broke:
			sb.WriteByte(' ')
		}
		broke = isBreak
	}
	text = strings.Trim(sb.String(), " ")
	return text, text != ""
}

// copyHidden reports whether r is left out of a copied text: a control
// character that is no line break or tab, a bidi control, or a character
// that draws nothing and could hide data. The zero-width joiners stay:
// emoji and Persian need them.
func copyHidden(r rune) bool {
	switch {
	case r < '\t', r > '\r' && r < ' ', r >= 0x7f && r <= 0x9f && r != 0x85,
		r == 0xad, r == 0x61c, r == 0x180e, r == 0x200b, r == 0x200e, r == 0x200f,
		r >= 0x202a && r <= 0x202e, r >= 0x2060 && r <= 0x206f, r == 0xfeff,
		r >= 0xfff9 && r <= 0xfffb, r >= 0xe0000 && r <= 0xe007f:
		return true
	}
	return false
}
