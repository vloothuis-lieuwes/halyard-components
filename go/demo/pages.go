package demo

import (
	"encoding/json"
	"fmt"
	"hash/fnv"
	"net/url"
	"slices"
	"sort"
	"strconv"
	"strings"

	halyard "github.com/sourcehaven-bv/halyard/go"
	"github.com/sourcehaven-bv/halyard/go/server"

	"github.com/sourcehaven-bv/halyard-components/go/vocab"
)

func (s *store) page(path string) (*halyard.Page, error) {
	u, err := url.Parse(path)
	if err != nil {
		return nil, server.ErrNotFound
	}
	var p *halyard.Page
	switch {
	case u.Path == "/board":
		limit, _ := strconv.Atoi(u.Query().Get("limit"))
		p = s.board(path, u.Query().Get("swim") == "priority", limit)
	case u.Path == "/timeline":
		p = s.timeline(path)
	case u.Path == "/table":
		p = s.table(path)
	case strings.HasPrefix(u.Path, "/item/"):
		t := s.byID[strings.TrimPrefix(u.Path, "/item/")]
		if t == nil {
			return nil, server.ErrNotFound
		}
		p = s.item(path, t)
	default:
		return nil, server.ErrNotFound
	}
	if err := halyard.Validate(p); err != nil {
		return nil, fmt.Errorf("demo: built an invalid page %s: %w", path, err)
	}
	p.Position = position(p)
	return p, nil
}

func newPage(path, title, lens string) *halyard.Page {
	return &halyard.Page{Halyard: halyard.Version, Path: path, Title: title, Lens: lens,
		Uses: []halyard.Use{{Name: vocab.Name, Version: vocab.Version}}, Classes: map[string]halyard.Class{}}
}

func position(p *halyard.Page) string {
	b, _ := json.Marshal(p)
	h := fnv.New64a()
	_, _ = h.Write(b)
	return fmt.Sprintf("p%012x", h.Sum64()&0xffffffffffff)
}

func finish(p *halyard.Page, root *halyard.Node) {
	p.Blocks, p.Markup = halyard.Flatten(root)
	if p.Blocks == nil {
		p.Blocks = []halyard.Block{}
	}
}

func markupNode(m halyard.Markup) *halyard.Node { return &halyard.Node{Markup: &m} }

func blockNode(b halyard.Block) *halyard.Node { return &halyard.Node{Block: &b} }

type classes map[string]halyard.Class

func (c classes) id(cl halyard.Class) string {
	b, _ := json.Marshal(cl)
	for k, v := range c {
		if vb, _ := json.Marshal(v); string(vb) == string(b) {
			return k
		}
	}
	id := fmt.Sprintf("c%d", len(c)+1)
	c[id] = cl
	return id
}

func field(key, label, value string) map[string]any {
	f := map[string]any{"label": label, "value": value}
	if key != "" {
		f["field"] = key
	}
	return f
}

func choices(values []string) []halyard.Choice {
	out := make([]halyard.Choice, len(values))
	for i, v := range values {
		out[i] = halyard.Choice{Value: v, Label: v}
	}
	return out
}

func fieldAction(id, label, key, fld string, target *halyard.Target, values []string) halyard.Action {
	return halyard.Action{ID: id, Label: label, Key: key, Submit: true, Optimistic: "set", Touches: []string{fld},
		Scope: halyard.Scope{Level: halyard.LevelField, Field: fld, Target: target},
		Form:  []halyard.Input{{Name: "value", Label: label, Type: "choice", Required: true, Choices: choices(values)}}}
}

func sel(k, v string) *halyard.Target { return &halyard.Target{Selector: map[string]string{k: v}} }

func createForm() []halyard.Input {
	return []halyard.Input{
		{Name: "title", Label: "Title", Type: "text", Required: true},
		{Name: "priority", Label: "Priority", Type: "choice", Value: "medium", Choices: choices(priorities)},
	}
}

func laneID(group, status string) string {
	if group == "" {
		return "lane:" + status
	}
	return "lane:" + group + ":" + status
}

func laneParts(id string) (group, status string, ok bool) {
	rest, ok := strings.CutPrefix(id, "lane:")
	if !ok {
		return "", "", false
	}
	if g, st, found := strings.Cut(rest, ":"); found {
		return g, st, slices.Contains(statuses, st)
	}
	return "", rest, slices.Contains(statuses, rest)
}

func (s *store) board(path string, swim bool, limit int) *halyard.Page {
	p := newPage(path, "Board", vocab.LensBoard)
	cl := classes{}
	root := &halyard.Node{}
	groups := []string{""}
	if swim {
		p.Title = "Board by priority"
		groups = priorities
	}
	truncated := false
	for _, g := range groups {
		parent := root
		if g != "" {
			parent = markupNode(halyard.Markup{ID: "group:" + g, Kind: vocab.KindGroup, Axis: vocab.AxisRow,
				Props: halyard.Props{"title": g}})
			root.Children = append(root.Children, parent)
		}
		total := 0
		for _, st := range statuses {
			var ts []*Ticket
			for _, t := range s.inStatus(st) {
				if g == "" || t.Priority == g {
					ts = append(ts, t)
				}
			}
			total += len(ts)
			props := halyard.Props{"title": statusName[st], "count": len(ts)}
			if st == "blocked" {
				props["tone"] = vocab.ToneAttention
			}
			lane := markupNode(halyard.Markup{ID: laneID(g, st), Kind: vocab.KindLane, Axis: vocab.AxisColumn, Props: props})
			for i, t := range ts {
				if limit > 0 && i >= limit {
					truncated = true
					break
				}
				lane.Children = append(lane.Children, blockNode(s.card(t, g, cl)))
			}
			parent.Children = append(parent.Children, lane)
		}
		if parent.Markup != nil {
			parent.Markup.Props["count"] = total
		}
	}
	finish(p, root)
	p.Classes = cl
	swimTo, swimLabel := "/board?swim=priority", "Swimlanes by priority"
	if swim {
		swimTo, swimLabel = "/board", "No swimlanes"
	}
	p.Actions = []halyard.Action{
		{ID: "create", Label: "Create ticket", Weight: "main", Key: "n", Submit: true,
			Scope: halyard.Scope{Level: halyard.LevelPage}, Form: createForm()},
		{ID: "swim", Label: swimLabel, Key: "w", To: swimTo, Scope: halyard.Scope{Level: halyard.LevelPage}},
		{ID: "add", Label: "Add card", Help: "Create a ticket in this lane", Key: "a", Submit: true,
			Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: sel("kind", vocab.KindLane)}, Form: createForm()[:1]},
		{ID: "open", Label: "Open", Key: "o", To: "/item/{id}",
			Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeCard)}},
		{ID: "move", Label: "Move", Help: "Move to another lane", Weight: "main", Key: "m", Submit: true,
			Optimistic: "move", Touches: []string{"status"},
			Scope: halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrop, Target: sel("kind", vocab.KindLane)}},
		fieldAction("priority", "Change priority", "p", "priority", sel("type", vocab.TypeCard), priorities),
		{ID: "wontdo", Label: "Won't do", Help: "Close without doing it", Weight: "decline", Key: "x", Submit: true,
			Touches: []string{"status"}, Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeCard)},
			Form: []halyard.Input{{Name: "note", Label: "Why not?", Type: "longtext", Required: true}}},
	}
	if truncated {
		more := "/board?limit=0"
		if swim {
			more = "/board?swim=priority"
		}
		p.Actions = append(p.Actions, halyard.Action{ID: "more", Label: "Show all", Key: "+", To: more,
			Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: sel("kind", vocab.KindLane)}})
	}
	return p
}

func (s *store) card(t *Ticket, group string, cl classes) halyard.Block {
	c := halyard.Class{}
	for _, mv := range allowedMoves(t) {
		c.Drop = append(c.Drop, laneID(group, mv))
	}
	if t.Status != "done" {
		c.Actions = []string{"wontdo"}
		c.Edit = []string{"priority"}
	}
	return halyard.Block{ID: t.ID, Type: vocab.TypeCard, Class: cl.id(c), V: t.versions(),
		Props: halyard.Props{"title": t.Title, "key": t.ID, "tone": tone(t), "badges": []string{t.Kind, t.Effort},
			"fields": []any{field("priority", "Priority", t.Priority), field("", "Effort", t.Effort)}},
		Facets: map[string]any{vocab.FacetCat: vocab.CategoryFacet{Axis: "status", Value: t.Status}}}
}

func (s *store) timeline(path string) *halyard.Page {
	p := newPage(path, "Timeline", vocab.LensTimeline)
	cl := classes{}
	plan := cl.id(halyard.Class{Actions: []string{"reschedule", "resize"}})
	locked := cl.id(halyard.Class{})
	byKind := map[string][]*Ticket{}
	for _, t := range s.tickets {
		byKind[t.Kind] = append(byKind[t.Kind], t)
	}
	order := make([]string, 0, len(byKind))
	for k := range byKind {
		order = append(order, k)
	}
	sort.Strings(order)
	root := &halyard.Node{}
	for _, k := range order {
		ts := byKind[k]
		sort.SliceStable(ts, func(i, j int) bool { return ts[i].Start.Before(ts[j].Start) })
		g := markupNode(halyard.Markup{ID: "group:" + k, Kind: vocab.KindGroup, Props: halyard.Props{"title": k, "count": len(ts)}})
		sum := vocab.Span{Start: ts[0].Start, End: ts[0].End, DateOnly: true, HasProgress: true}
		var done, total float64
		for _, t := range ts {
			if t.Start.Before(sum.Start) {
				sum.Start = t.Start
			}
			if t.End.After(sum.End) {
				sum.End = t.End
			}
			d := t.End.Sub(t.Start).Hours() + 24
			total += d
			done += d * progress(t)
			c := plan
			if t.Status == "done" {
				c = locked
			}
			g.Children = append(g.Children, blockNode(halyard.Block{ID: t.ID, Type: vocab.TypeBar, Class: c, V: t.versions(),
				Props: halyard.Props{"title": t.Title, "key": t.ID, "tone": tone(t),
					"fields": []any{field("", "Dates", dates(t)), field("", "Status", t.Status)}},
				Facets: map[string]any{vocab.FacetSpan: vocab.Span{Start: t.Start, End: t.End, Progress: progress(t),
					HasProgress: true, DateOnly: true}}}))
			for _, d := range t.Deps {
				p.Links = append(p.Links, halyard.Link{ID: d + ">" + t.ID, Kind: vocab.LinkDepends, From: d, To: t.ID})
			}
		}
		sum.Progress = done / total
		g.Markup.Props["span"] = sum
		g.Markup.Props["progress"] = sum.Progress
		root.Children = append(root.Children, g)
	}
	finish(p, root)
	p.Classes = cl
	dateForm := []halyard.Input{
		{Name: "start", Label: "Start", Type: "date", Required: true},
		{Name: "end", Label: "End", Type: "date", Required: true},
	}
	p.Actions = []halyard.Action{
		{ID: "reschedule", Label: "Reschedule", Help: "Move the bar; dependants move with it", Weight: "main", Submit: true,
			Optimistic: vocab.OptimisticSpan, Touches: []string{"start", "end"}, Form: dateForm,
			Facets: map[string]any{vocab.FacetDrag: vocab.DragFacet{Axis: vocab.AxisTime, Mode: vocab.DragMove}},
			Scope:  halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrag, Target: sel("type", vocab.TypeBar)}},
		{ID: "resize", Label: "Change end", Submit: true, Optimistic: vocab.OptimisticSpan,
			Touches: []string{"start", "end"}, Form: dateForm,
			Facets: map[string]any{vocab.FacetDrag: vocab.DragFacet{Axis: vocab.AxisTime, Mode: vocab.DragEnd}},
			Scope:  halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrag, Target: sel("type", vocab.TypeBar)}},
		{ID: "open", Label: "Open", Key: "o", To: "/item/{id}", Scope: halyard.Scope{Level: halyard.LevelBlock}},
	}
	return p
}

func (s *store) table(path string) *halyard.Page {
	p := newPage(path, "All tickets", vocab.LensTable)
	p.Facets = map[string]any{vocab.FacetColumns: []vocab.Column{
		{Field: "status", Label: "Status"}, {Field: "priority", Label: "Priority"},
		{Field: "effort", Label: "Effort", Align: "end"}, {Field: "kind", Label: "Kind"},
	}}
	cl := classes{}
	root := &halyard.Node{}
	for _, st := range statuses {
		ts := s.inStatus(st)
		if len(ts) == 0 {
			continue
		}
		g := markupNode(halyard.Markup{ID: "group:" + st, Kind: vocab.KindGroup,
			Props: halyard.Props{"title": statusName[st], "count": len(ts)}})
		for _, t := range ts {
			c := halyard.Class{}
			if t.Status != "done" {
				c.Edit = []string{"priority", "effort"}
			}
			g.Children = append(g.Children, blockNode(halyard.Block{ID: t.ID, Type: vocab.TypeRow, Class: cl.id(c), V: t.versions(),
				Props: halyard.Props{"title": t.Title, "key": t.ID, "tone": tone(t), "fields": []any{
					field("status", "Status", t.Status), field("priority", "Priority", t.Priority),
					field("effort", "Effort", t.Effort), field("kind", "Kind", t.Kind)}}}))
		}
		root.Children = append(root.Children, g)
	}
	finish(p, root)
	p.Classes = cl
	p.Actions = []halyard.Action{
		{ID: "open", Label: "Open", Key: "o", To: "/item/{id}", Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeRow)}},
		fieldAction("priority", "Change priority", "p", "priority", nil, priorities),
		fieldAction("effort", "Change effort", "e", "effort", nil, efforts),
	}
	return p
}

func (s *store) item(path string, t *Ticket) *halyard.Page {
	p := newPage(path, t.ID+" "+t.Title, vocab.LensItem)
	p.Subject = t.ID
	hc := halyard.Class{}
	if t.Status != "done" {
		hc.Edit = []string{"priority", "effort", "kind"}
	}
	for _, mv := range allowedMoves(t) {
		hc.Actions = append(hc.Actions, "to:"+mv)
	}
	p.Classes["header"] = hc
	root := &halyard.Node{}
	root.Children = append(root.Children, blockNode(halyard.Block{ID: "header", Type: vocab.TypeHeader, Class: "header", V: t.versions(),
		Props: halyard.Props{"title": t.Title, "key": t.ID, "tone": tone(t), "badges": []string{t.Kind},
			"fields": []any{field("status", "Status", statusName[t.Status]), field("priority", "Priority", t.Priority),
				field("effort", "Effort", t.Effort), field("kind", "Kind", t.Kind), field("", "Planned", dates(t))}}}))
	about := markupNode(halyard.Markup{ID: "sec:about", Kind: vocab.KindSection, Props: halyard.Props{"title": "About"}})
	text := fmt.Sprintf("%s work of effort %s, planned %s.", t.Kind, t.Effort, dates(t))
	about.Children = append(about.Children, blockNode(halyard.Block{ID: "desc", Type: vocab.TypeText,
		Props: halyard.Props{"title": "Description", "text": text, "markdown": "*" + t.Kind + "* work of effort **" + t.Effort + "**."}}))
	related := markupNode(halyard.Markup{ID: "sec:related", Kind: vocab.KindSection, Props: halyard.Props{"title": "Related"}})
	deps := markupNode(halyard.Markup{ID: "part:deps", Kind: vocab.KindPart, Props: halyard.Props{"title": "Depends on"}})
	for _, d := range t.Deps {
		if o := s.byID[d]; o != nil {
			deps.Children = append(deps.Children, blockNode(relatedRow("dep:", o)))
		}
	}
	blocks := markupNode(halyard.Markup{ID: "part:blocks", Kind: vocab.KindPart, Props: halyard.Props{"title": "Blocks"}})
	for _, o := range s.dependants(t.ID) {
		blocks.Children = append(blocks.Children, blockNode(relatedRow("blk:", o)))
	}
	related.Children = append(related.Children, deps, blocks)
	root.Children = append(root.Children, about, related)
	finish(p, root)
	p.Actions = []halyard.Action{
		{ID: "board", Label: "Board", Key: "b", To: "/board", Scope: halyard.Scope{Level: halyard.LevelPage}},
		{ID: "wontdo", Label: "Won't do", Help: "Close without doing it", Weight: "decline", Key: "x", Submit: true,
			Scope: halyard.Scope{Level: halyard.LevelPage},
			Form:  []halyard.Input{{Name: "note", Label: "Why not?", Type: "longtext", Required: true}}},
	}
	main := forward(t)
	for i, st := range statuses {
		w := "other"
		if st == main {
			w = "main"
		}
		p.Actions = append(p.Actions, halyard.Action{ID: "to:" + st, Label: transitionName[st], Weight: w,
			Key: strconv.Itoa(i + 1), Submit: true, Touches: []string{"status"},
			Scope: halyard.Scope{Level: halyard.LevelBlock, Target: &halyard.Target{ID: "header"}}})
	}
	header := &halyard.Target{ID: "header"}
	p.Actions = append(p.Actions,
		fieldAction("priority", "Change priority", "p", "priority", header, priorities),
		fieldAction("effort", "Change effort", "e", "effort", header, efforts),
		fieldAction("kind", "Change kind", "k", "kind", header, kinds),
		halyard.Action{ID: "adddep", Label: "Add dependant", Help: "Create a ticket that waits for this one", Key: "a",
			Submit: true, To: "/item/{subject}", Form: createForm(),
			Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: "part:blocks"}}},
		halyard.Action{ID: "open", Label: "Open", Key: "o", To: "/item/{props.key}",
			Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeRow)}},
	)
	return p
}

func forward(t *Ticket) string {
	cur := slices.Index(statuses, t.Status)
	for _, mv := range allowedMoves(t) {
		if mv != "blocked" && slices.Index(statuses, mv) > cur {
			return mv
		}
	}
	return ""
}

func relatedRow(prefix string, o *Ticket) halyard.Block {
	return halyard.Block{ID: prefix + o.ID, Type: vocab.TypeRow,
		Props: halyard.Props{"title": o.Title, "key": o.ID, "tone": tone(o),
			"fields": []any{field("", "Status", statusName[o.Status]), field("", "Planned", dates(o))}}}
}
