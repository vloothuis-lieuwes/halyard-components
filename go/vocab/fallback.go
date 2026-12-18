package vocab

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/server/fit"
)

// Labels are the words the code fallbacks write into an entry@1: field
// labels, the status of a log, and the words in brackets after a name or
// text. An app that shows another language passes its own to
// FallbacksWith. An empty field, or a nil EarlierLines, uses the English
// word from English.
type Labels struct {
	// Field labels.
	Key, Value, Current, Author, At, Reactions, Status string
	// Front and Back label the two sides of a flashcard.
	Front, Back string
	// Running, Succeeded and Failed are the values of a log's Status
	// field.
	Running, Succeeded, Failed string
	// Agent follows an agent's name and Edited an edited message's text,
	// both in brackets.
	Agent, Edited string
	// To joins the two node labels of a flow edge, with a space on each
	// side.
	To string
	// EarlierLines is the text of a log's first line when lines were
	// dropped, such as "(3 earlier lines)".
	EarlierLines func(n int64) string
}

// English are the labels of Fallbacks, as spec/vocabulary.md section 7
// lists them.
var English = Labels{
	Key: "Key", Value: "Value", Current: "Current",
	Author: "Author", At: "At", Reactions: "Reactions", Status: "Status",
	Front: "Front", Back: "Back",
	Running: "running", Succeeded: "succeeded", Failed: "failed", Agent: "agent", Edited: "edited", To: "to",
	EarlierLines: func(n int64) string { return "(" + strconv.FormatInt(n, 10) + " earlier lines)" },
}

// withDefaults fills each empty field of l from English.
func (l Labels) withDefaults() Labels {
	def := func(s *string, d string) {
		if *s == "" {
			*s = d
		}
	}
	def(&l.Key, English.Key)
	def(&l.Value, English.Value)
	def(&l.Current, English.Current)
	def(&l.Author, English.Author)
	def(&l.At, English.At)
	def(&l.Reactions, English.Reactions)
	def(&l.Status, English.Status)
	def(&l.Front, English.Front)
	def(&l.Back, English.Back)
	def(&l.Running, English.Running)
	def(&l.Succeeded, English.Succeeded)
	def(&l.Failed, English.Failed)
	def(&l.Agent, English.Agent)
	def(&l.Edited, English.Edited)
	def(&l.To, English.To)
	if l.EarlierLines == nil {
		l.EarlierLines = English.EarlierLines
	}
	return l
}

// Fallbacks are code for the declared steps to entry@1 whose result the
// manifest's expressions cannot fully express (spec/manifest.md 6.6): a
// Key field before the fields, a field or text built from several props,
// or a part that depends on a value. They give the entries that
// spec/vocabulary.md section 7 lists, with the English labels. A server
// passes them to fit.Fallback, or to server.Options.Fallbacks, with
// Catalog. They read only the item, so they need no authorization of their
// own.
var Fallbacks = FallbacksWith(nil)

// FallbacksWith returns Fallbacks with the labels that labels returns for
// the request's context, so a server can write them in the language of the
// request. labels may be nil: then the labels are English.
func FallbacksWith(labels func(context.Context) Labels) []fit.CodeFallback {
	fn := func(ctx context.Context, it fit.FallbackItem) (string, halyard.Props, error) {
		l := English
		if labels != nil {
			l = labels(ctx).withDefaults()
		}
		return entryFallback(l, it)
	}
	var out []fit.CodeFallback
	for _, t := range []string{TypeRecordV1,
		TypeMetricV1, TypeFlowV1, TypePlacesV1, TypePresenceV1, TypeMessageV1, TypeDiffV1, TypeLogV1, TypeFlashcardV1,
		TypeDiagramV1, TypeMatrixV1, TypeClustersV1} {
		out = append(out, fit.CodeFallback{From: t, To: TypeEntry, Map: fn})
	}
	return out
}

// NewFallback returns the type fallback for this vocabulary: Catalog with
// Fallbacks, so with English labels. report may be nil.
func NewFallback(report func(fit.FallbackProblem)) *fit.Fallback {
	return &fit.Fallback{Catalog: Catalog, Code: Fallbacks, Report: report}
}

// entryFallback builds the entry@1 of a block (vocabulary section 7): a
// Key field when there is a key, the fields and the text, plus what the
// block's type adds. l holds the words it writes.
func entryFallback(l Labels, it fit.FallbackItem) (string, halyard.Props, error) {
	p := canonical(it.Type, it.Props)
	e := baseline.EntryV1{Fields: []baseline.Field{}}
	add := func(label, value string) {
		e.Fields = append(e.Fields, baseline.Field{Label: label, Value: value})
	}
	if k := str(p["key"]); k != "" {
		add(l.Key, k)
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
		add(l.Value, v)
	case TypeClustersV1, TypeMatrixV1:
		targets := "groups"
		if it.Type == TypeMatrixV1 {
			targets = "cells"
		}
		labels := map[string]string{}
		for _, d := range list(p[targets]) {
			labels[str(obj(d)["id"])] = str(obj(d)["label"])
		}
		for _, c := range list(p["items"]) {
			card := obj(c)
			dest := labels[str(card["destination"])]
			if dest == "" {
				dest = str(p["waiting"])
			}
			if detail := str(card["detail"]); detail != "" {
				dest = strings.TrimSpace(dest + " " + detail)
			}
			if dest == "" {
				dest = l.Value
			}
			add(dest, str(card["label"]))
		}
	case TypeFlowV1, TypeDiagramV1:
		if len(e.Fields) == 0 {
			names := map[string]string{}
			for _, n := range list(p["nodes"]) {
				id := str(obj(n)["id"])
				names[id] = id
				if lb := str(obj(n)["label"]); lb != "" {
					names[id] = lb
				}
				if it.Type == TypeDiagramV1 {
					description := strings.TrimSpace(str(obj(n)["region"]) + " " + str(obj(n)["detail"]))
					if description == "" {
						description = l.Value
					}
					add(description, names[id])
				}
			}
			for _, x := range list(p["edges"]) {
				ed := obj(x)
				if it.Type == TypeDiagramV1 {
					caption := str(ed["label"])
					if caption == "" {
						caption = l.Value
					}
					add(caption, names[str(ed["from"])]+" "+l.To+" "+names[str(ed["to"])])
					continue
				}
				v, _ := ed["value"].(float64)
				add(names[str(ed["from"])]+" "+l.To+" "+names[str(ed["to"])], strconv.FormatFloat(v, 'f', -1, 64))
			}
		}
	case TypePlacesV1:
		opts := list(p["options"])
		if n, ok := p["selected"].(int64); ok && n >= 0 && n < int64(len(opts)) {
			add(l.Current, str(obj(opts[n])["label"]))
		}
		for _, o := range opts {
			add(str(obj(o)["label"]), str(obj(o)["path"]))
		}
	case TypePresenceV1:
		var names []string
		for _, x := range list(p["people"]) {
			n := str(obj(x)["name"])
			if b, _ := obj(x)["agent"].(bool); b {
				n += " (" + l.Agent + ")"
			}
			names = append(names, n)
		}
		e.Text = strings.Join(names, ", ")
	case TypeMessageV1:
		e.Fields = []baseline.Field{{Label: l.Author, Value: str(obj(p["author"])["name"])}}
		if at := str(p["at"]); at != "" {
			add(l.At, at)
		}
		var rs []string
		for _, x := range list(p["reactions"]) {
			n, _ := obj(x)["count"].(int64)
			rs = append(rs, str(obj(x)["label"])+" "+strconv.FormatInt(n, 10))
		}
		if len(rs) > 0 {
			add(l.Reactions, strings.Join(rs, ", "))
		}
		if b, _ := p["edited"].(bool); b {
			e.Text += " (" + l.Edited + ")"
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
			lines = append(lines, l.EarlierLines(n))
		}
		for _, ln := range list(p["lines"]) {
			lines = append(lines, str(ln))
		}
		e.Text = strings.Join(lines, "\n")
		status := l.Running
		switch str(p["state"]) {
		case LogV1StateSucceeded:
			status = l.Succeeded
		case LogV1StateFailed:
			status = l.Failed
		}
		add(l.Status, status)
	case TypeFlashcardV1:
		add(l.Front, str(p["front"]))
		if b := str(p["back"]); b != "" {
			add(l.Back, b)
		}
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
