package tui

import (
	"encoding/json"
	"errors"
	"strings"
)

// sanitize removes C0 and C1 control characters and DEL from every string
// and map key in v, so server text cannot inject terminal escape sequences.
// It fails closed: when v cannot be cleaned, it is set to its zero value.
func sanitize[T any](v *T) {
	if v == nil {
		return
	}
	var zero T
	raw, err := json.Marshal(v)
	if err != nil {
		*v = zero
		return
	}
	var tree any
	if err := json.Unmarshal(raw, &tree); err != nil {
		*v = zero
		return
	}
	clean, err := json.Marshal(scrub(tree))
	if err != nil {
		*v = zero
		return
	}
	var out T
	if err := json.Unmarshal(clean, &out); err != nil {
		*v = zero
		return
	}
	*v = out
}

func scrubString(s string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r == '\n' || r == '\t':
			return ' '
		case r < 0x20 || (r >= 0x7f && r <= 0x9f):
			return -1
		}
		return r
	}, s)
}

func scrubErr(err error) error {
	if err == nil {
		return nil
	}
	return errors.New(scrubString(err.Error()))
}

func scrub(v any) any {
	switch x := v.(type) {
	case string:
		return scrubString(x)
	case []any:
		for i := range x {
			x[i] = scrub(x[i])
		}
		return x
	case map[string]any:
		out := make(map[string]any, len(x))
		for k, e := range x {
			out[scrubString(k)] = scrub(e)
		}
		return out
	}
	return v
}
