package tui

import (
	"encoding/json"
	"strings"
)

// sanitize removes C0 and C1 control characters and DEL from every string
// in v, so server text cannot inject terminal escape sequences. v must be a
// pointer to a JSON-serialisable value; on any encoding failure v is left
// unchanged.
func sanitize[T any](v *T) {
	if v == nil {
		return
	}
	raw, err := json.Marshal(v)
	if err != nil {
		return
	}
	var tree any
	if json.Unmarshal(raw, &tree) != nil {
		return
	}
	clean, err := json.Marshal(scrub(tree))
	if err != nil {
		return
	}
	var out T
	if json.Unmarshal(clean, &out) == nil {
		*v = out
	}
}

func scrub(v any) any {
	switch x := v.(type) {
	case string:
		return strings.Map(func(r rune) rune {
			if r < 0x20 || (r >= 0x7f && r <= 0x9f) {
				if r == '\n' || r == '\t' {
					return ' '
				}
				return -1
			}
			return r
		}, x)
	case []any:
		for i := range x {
			x[i] = scrub(x[i])
		}
	case map[string]any:
		for k, e := range x {
			x[k] = scrub(e)
		}
	}
	return v
}
