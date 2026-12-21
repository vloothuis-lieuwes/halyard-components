package vocab

import (
	"strings"
	"unicode/utf8"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// MaxFileName is the most characters of a download@1 name (vocabulary 13).
const MaxFileName = 255

// Download returns an action of kind download@1 (vocabulary 19.2) with
// scope page; set Scope for another place, such as a block action on the
// block that describes the file. ok is false when the path breaks the
// rules of core 10.1. The name is cleaned as a client cleans it. A server
// leaves the action out when the client's caps lack TypeDownloadV1.
func Download(id, label string, d DownloadV1) (a halyard.Action, ok bool) {
	if !halyard.ValidPath(d.Path) || strings.Contains(d.Path, "#") {
		return halyard.Action{}, false
	}
	props := halyard.Props{"path": d.Path}
	if n := FileName(d.Name); n != "" {
		props["name"] = n
	}
	return halyard.Action{ID: id, Kind: TypeDownloadV1, Label: label, Scope: halyard.Scope{Level: halyard.LevelPage}, Props: props}, true
}

// FileName returns a download@1 name as a client uses it: the part after
// the last path separator, without control, bidi and invisible characters,
// at most MaxFileName characters. It is "" when nothing usable is left, so
// the client takes the name the server sends.
func FileName(s string) string {
	if i := strings.LastIndexAny(s, `/\:`); i >= 0 {
		s = s[i+1:]
	}
	var sb strings.Builder
	n := 0
	for _, r := range s {
		if r == utf8.RuneError || copyHidden(r) || r < ' ' || r == 0x85 || r == 0x2028 || r == 0x2029 {
			continue
		}
		if n == MaxFileName {
			break
		}
		sb.WriteRune(r)
		n++
	}
	out := strings.TrimSpace(sb.String())
	if out == "." || out == ".." {
		return ""
	}
	return out
}
