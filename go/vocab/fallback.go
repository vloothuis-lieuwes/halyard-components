package vocab

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
)

// Fallbacks are code for the declared steps to entry@1 whose result the
// manifest's expressions cannot fully express (spec/manifest.md 6.6): a
// Key field before the fields, a field or text built from several props,
// or a part that depends on a value. They give the entries that
// spec/vocabulary.md section 7 lists. A server passes them to
// halyard.Fallback, or to server.Options.Fallbacks, with Catalog. They
// read only the item, so they need no authorization of their own.
var Fallbacks = func() []halyard.CodeFallback {
	var out []halyard.CodeFallback
	for _, t := range []string{TypeCardV1, TypeBarV1, TypeRowV1, TypeHeaderV1,
		TypeMetricV1, TypeFlowV1, TypeMenuitemV1, TypeSwitchV1, TypeAvatarsV1, TypeMessageV1, TypeDiffV1, TypeLogV1} {
		out = append(out, halyard.CodeFallback{From: t, To: TypeEntry, Map: entryFallback})
	}
	return out
}()

// NewFallback returns the type fallback for this vocabulary: Catalog with
// Fallbacks. report may be nil.
func NewFallback(report func(halyard.FallbackProblem)) *halyard.Fallback {
	return &halyard.Fallback{Catalog: Catalog, Code: Fallbacks, Report: report}
}

// entryFallback builds the entry@1 of a block (vocabulary section 7): a
// Key field when there is a key, the fields and the text, plus what the
// block's type adds.
func entryFallback(_ context.Context, it halyard.FallbackItem) (string, halyard.Props, error) {
	p := canonical(it.Type, it.Props)
	e := baseline.EntryV1{Fields: []baseline.Field{}}
	add := func(label, value string) {
		e.Fields = append(e.Fields, baseline.Field{Label: label, Value: value})
	}
	if k := str(p["key"]); k != "" {
		add("Key", k)
	}
	for _, f := range list(p["fields"]) {
		e.Fields = append(e.Fields, baseline.FieldFromValue(f))
	}
	e.Text = str(p["text"])
	switch it.Type {
	case TypeMetricV1:
		v := str(p["value"])
		if u := str(p["unit"]); u != "" {
			v += " " + u
		}
		if d := str(p["delta"]); d != "" {
			v += " (" + d + ")"
		}
		add("Value", v)
	case TypeFlowV1:
		if len(e.Fields) == 0 {
			names := map[string]string{}
			for _, n := range list(p["nodes"]) {
				id := str(obj(n)["id"])
				names[id] = id
				if l := str(obj(n)["label"]); l != "" {
					names[id] = l
				}
			}
			for _, x := range list(p["edges"]) {
				ed := obj(x)
				v, _ := ed["value"].(float64)
				add(names[str(ed["from"])]+" to "+names[str(ed["to"])], strconv.FormatFloat(v, 'f', -1, 64))
			}
		}
	case TypeMenuitemV1:
		if n, ok := p["badge"].(int64); ok && n >= 0 {
			add("Count", strconv.FormatInt(n, 10))
		}
	case TypeSwitchV1:
		opts := list(p["options"])
		if n, ok := p["selected"].(int64); ok && n >= 0 && n < int64(len(opts)) {
			add("Current", str(obj(opts[n])["label"]))
		}
		for _, o := range opts {
			add(str(obj(o)["label"]), str(obj(o)["path"]))
		}
	case TypeAvatarsV1:
		var names []string
		for _, x := range list(p["people"]) {
			n := str(obj(x)["name"])
			if b, _ := obj(x)["agent"].(bool); b {
				n += " (agent)"
			}
			names = append(names, n)
		}
		e.Text = strings.Join(names, ", ")
	case TypeMessageV1:
		e.Fields = []baseline.Field{{Label: "Author", Value: str(p["author"])}}
		if at := str(p["at"]); at != "" {
			add("At", at)
		}
		var rs []string
		for _, x := range list(p["reactions"]) {
			n, _ := obj(x)["count"].(int64)
			rs = append(rs, str(obj(x)["label"])+" "+strconv.FormatInt(n, 10))
		}
		if len(rs) > 0 {
			add("Reactions", strings.Join(rs, ", "))
		}
		if b, _ := p["edited"].(bool); b {
			e.Text += " (edited)"
		}
	case TypeDiffV1:
		var sb strings.Builder
		for _, x := range list(p["hunks"]) {
			t := str(obj(x)["text"])
			switch str(obj(x)["op"]) {
			case "insert":
				t = "{+" + t + "+}"
			case "delete":
				t = "[-" + t + "-]"
			}
			sb.WriteString(t)
		}
		e.Text = sb.String()
	case TypeLogV1:
		lines := []string{}
		if n, _ := p["dropped"].(int64); n > 0 {
			lines = append(lines, "("+strconv.FormatInt(n, 10)+" earlier lines)")
		}
		for _, l := range list(p["lines"]) {
			lines = append(lines, str(l))
		}
		e.Text = strings.Join(lines, "\n")
		status := "running"
		if b, _ := p["done"].(bool); b {
			status = "done"
		}
		add("Status", status)
	}
	return it.Label, e.Encode(), nil
}

func str(v any) string {
	s, _ := v.(string)
	return s
}

func list(v any) []any {
	l, _ := v.([]any)
	return l
}

func obj(v any) map[string]any {
	m, _ := v.(map[string]any)
	return m
}

// canonical returns props as the manifest decodes them from JSON: lists
// as []any, integers as int64, objects as map[string]any. A server may
// hand over props straight from a generated Encode, which holds typed Go
// values such as []string, so they go through JSON first. Props that do
// not encode are returned as they are.
func canonical(typ string, props halyard.Props) map[string]any {
	raw, err := json.Marshal(props)
	if err != nil {
		return props
	}
	var plain map[string]any
	if err := json.Unmarshal(raw, &plain); err != nil {
		return props
	}
	if r, ok := Manifest.Decode(manifest.KindBlock, typ, plain); ok && r.Value != nil {
		return r.Value
	}
	return plain
}
