package tuilens

import (
	"cmp"
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
)

func markContent(page *halyard.Page, id string) string {
	for _, b := range page.Blocks {
		if id != "" && b.Type == vocab.TypeMessageV1 && b.Props["mark"] == id {
			if m, _, ok := vocab.DecodeMessageV1(b.Props); ok {
				return cmp.Or(m.Text, m.Markdown)
			}
		}
	}
	return ""
}

type conditionExpr struct {
	Op, Text string
	Args     []conditionExpr
}
type draftConfig struct {
	Prefix string
	Kinds  map[string]string
	Rules  []struct {
		Name, Confirm     string
		Always            bool
		Visible, Required *conditionExpr
	}
}

func draftPresentation(props halyard.Props, draft map[string]any) map[string]tui.InputState {
	raw, ok := props["halyard-components.conditions"]
	if !ok {
		return nil
	}
	data, err := json.Marshal(raw)
	var cfg draftConfig
	if err != nil || json.Unmarshal(data, &cfg) != nil {
		return nil
	}
	states := map[string]tui.InputState{}
	for _, r := range cfg.Rules {
		visible, ok := cfg.truth(r.Visible, draft, true)
		if !ok {
			continue
		}
		required := false
		if visible {
			required, ok = cfg.truth(r.Required, draft, r.Always)
			if !ok {
				continue
			}
		}
		states[r.Name] = tui.InputState{Hidden: !visible, Required: visible && (required || r.Always)}
		if r.Confirm != "" {
			states[r.Confirm] = tui.InputState{Hidden: visible, Required: !visible}
		}
	}
	return states
}

func (cfg draftConfig) truth(e *conditionExpr, draft map[string]any, fallback bool) (bool, bool) {
	if e == nil {
		return fallback, true
	}
	v, valid := cfg.eval(*e, draft, 0)
	b, ok := v.(bool)
	return b, ok && valid
}

var draftDecimal = regexp.MustCompile("^[+-]?[0-9]+([.][0-9]+)?([eE][+-]?[0-9]+)?$")

func draftNumber(s string) (float64, bool) {
	n, err := strconv.ParseFloat(s, 64)
	return n, err == nil && !math.IsInf(n, 0) && draftDecimal.MatchString(s)
}

func (cfg draftConfig) eval(e conditionExpr, values map[string]any, depth int) (any, bool) {
	if depth > 64 {
		return nil, false
	}
	switch e.Op {
	case "field":
		v := values[cfg.Prefix+e.Text]
		if v == nil {
			return nil, true
		}
		s := fmt.Sprint(v)
		if list, ok := v.([]any); ok {
			var texts []string
			for _, x := range list {
				texts = append(texts, fmt.Sprint(x))
			}
			s = strings.Join(texts, ", ")
		}
		switch cfg.Kinds[e.Text] {
		case "integer", "decimal":
			if s == "" {
				return nil, true
			}
			return draftNumber(s)
		case "boolean":
			if s == "" {
				return nil, true
			}
			return s == "true", s == "true" || s == "false"
		}
		return s, true
	case "nil":
		return nil, true
	case "true", "false":
		return e.Op == "true", true
	case "string":
		return e.Text, true
	case "number":
		return draftNumber(e.Text)
	}
	if len(e.Args) == 0 {
		return nil, false
	}
	a, ok := cfg.eval(e.Args[0], values, depth+1)
	if !ok {
		return nil, false
	}
	b, boolean := a.(bool)
	if e.Op == "not" {
		return !b, boolean
	}
	if len(e.Args) != 2 {
		return nil, false
	}
	if boolean && (e.Op == "and" && !b || e.Op == "or" && b) {
		return b, true
	}
	other, ok := cfg.eval(e.Args[1], values, depth+1)
	if !ok {
		return nil, false
	}
	if e.Op == "and" || e.Op == "or" {
		return other, boolean
	}
	x, y := fmt.Sprint(a), fmt.Sprint(other)
	nx, xok := draftNumber(x)
	ny, yok := draftNumber(y)
	if e.Op == "==" || e.Op == "!=" || e.Op == "~=" {
		equal := a == other
		if a != nil && other != nil {
			_, yb := other.(bool)
			_, xn := a.(float64)
			_, yn := other.(float64)
			if boolean || yb {
				equal = strings.EqualFold(x, y)
			} else if xn || yn {
				equal = xok && yok && nx == ny
			}
		}
		return equal == (e.Op == "=="), true
	}
	if a == nil || other == nil {
		return false, true
	}
	c := strings.Compare(x, y)
	if xok && yok {
		c = cmp.Compare(nx, ny)
	}
	switch e.Op {
	case "=~":
		if len(x) > 10000 {
			return false, true
		}
		matched, err := regexp.MatchString(y, x)
		return matched, err == nil
	case "<":
		return c < 0, true
	case ">":
		return c > 0, true
	case "<=":
		return c <= 0, true
	case ">=":
		return c >= 0, true
	}
	return nil, false
}
