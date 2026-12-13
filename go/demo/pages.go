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

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// page builds the page at path for a client that renders caps. Types
// outside caps are sent as their fallback (see degrade).
func (s *store) page(path string, caps manifest.Caps) (*halyard.Page, error) {
	u, err := url.Parse(path)
	if err != nil {
		return nil, server.ErrNotFound
	}
	var p *halyard.Page
	switch {
	case u.Path == "/board":
		limit, _ := strconv.Atoi(u.Query().Get("limit"))
		p = s.board(path, u.Query().Get("swim") == "priority", limit)
	case u.Path == menuPath:
		p = s.menu(path)
	case u.Path == "/timeline":
		p = s.timeline(path)
	case u.Path == "/table":
		p = s.table(path)
	case u.Path == "/new":
		p = s.newTicket(path, u.Query().Get("lane"))
	case strings.HasPrefix(u.Path, "/item/"):
		id, rest, _ := strings.Cut(strings.TrimPrefix(u.Path, "/item/"), "/")
		t := s.byID[id]
		if t == nil {
			return nil, server.ErrNotFound
		}
		if p = s.itemTask(path, t, rest); p == nil {
			return nil, server.ErrNotFound
		}
	default:
		return nil, server.ErrNotFound
	}
	degrade(p, caps)
	if err := page.Validate(p); err != nil {
		return nil, fmt.Errorf("demo: built an invalid page %s: %w", path, err)
	}
	p.Position = position(p)
	return p, nil
}

func newPage(path, title, lens string) *halyard.Page {
	return &halyard.Page{Halyard: halyard.Version, Path: path, Title: title, Lens: lens, Classes: map[string]halyard.Class{}}
}

func position(p *halyard.Page) string {
	b, _ := json.Marshal(p)
	h := fnv.New64a()
	_, _ = h.Write(b)
	return fmt.Sprintf("p%012x", h.Sum64()&0xffffffffffff)
}

func finish(p *halyard.Page, root *page.Node) {
	p.Blocks, p.Markup = page.Flatten(root)
	if p.Blocks == nil {
		p.Blocks = []halyard.Block{}
	}
}

func markupNode(m halyard.Markup) *page.Node { return &page.Node{Markup: &m} }

func blockNode(b halyard.Block) *page.Node { return &page.Node{Block: &b} }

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

func field(key, label, value string) baseline.Field {
	return baseline.Field{Field: key, Label: label, Value: value}
}

func choices(values []string) []baseline.Choice {
	out := make([]baseline.Choice, len(values))
	for i, v := range values {
		out[i] = baseline.Choice{Value: v, Label: v}
	}
	return out
}

// fieldAction opens the page that edits fld of the ticket as a task (core
// 6.5). ticket is the ticket id, or "{id}" where the block id is one.
func fieldAction(id, label, key, fld string, target *halyard.Target, ticket string) halyard.Action {
	return halyard.Action{ID: id, Label: label, Key: key, Kind: halyard.KindOpen, Intent: halyard.IntentTask,
		Prefetch: halyard.PrefetchIntent, To: "/item/" + ticket + "/edit/" + fld,
		Scope: halyard.Scope{Level: halyard.LevelField, Field: fld, Target: target}}
}

func sel(k, v string) *halyard.Target { return &halyard.Target{Selector: map[string]string{k: v}} }

// input is an input block (core 6.5).
func input(id, label string, in baseline.InputV1) halyard.Block {
	return halyard.Block{ID: id, Type: baseline.TypeInputV1, Label: label, Props: in.Encode()}
}

// form is form markup over its blocks (core 6.5).
func form(id, label string, blocks ...halyard.Block) *page.Node {
	n := markupNode(halyard.Markup{ID: id, Kind: baseline.TypeFormV1, Label: label})
	for _, b := range blocks {
		n.Children = append(n.Children, blockNode(b))
	}
	return n
}

// formScope targets form markup id.
func formScope(id string) halyard.Scope {
	return halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: id}}
}

// taskPage is a page that holds one form and its submit action, opened as
// a task (core 6.5). subject is the ticket it changes, or "".
func taskPage(path, title, subject string, f *page.Node, submit halyard.Action) *halyard.Page {
	p := newPage(path, title, "")
	p.Subject = subject
	finish(p, &page.Node{Children: []*page.Node{f}})
	submit.Kind = halyard.KindSubmit
	submit.Weight = "main"
	submit.Scope = formScope(f.Markup.ID)
	submit.Form = f.Markup.ID
	p.Actions = []halyard.Action{submit}
	return p
}

// titleKeys are the characters the title of a new ticket has buttons for
// (vocabulary 18).
var titleKeys = []string{"é", "è", "ë", "ï", "ö", "ü", "ç", "€", "→"}

// newTicket is the form that creates a ticket, in lane when it names one.
func (s *store) newTicket(path, lane string) *halyard.Page {
	title := "New ticket"
	pr := "medium"
	if g, st, ok := laneParts(lane); ok {
		title += " in " + statusName[st]
		if g != "" {
			pr = g
		}
	}
	f := form("form:new", "New ticket",
		input("in:title", "Title", baseline.InputV1{Name: "title", Input: vocab.InputKeys, Required: true, Help: "One line.", Choices: choices(titleKeys)}),
		input("in:priority", "Priority", baseline.InputV1{Name: "priority", Input: "choice", Value: pr, Choices: choices(priorities)}))
	return taskPage(path, title, "", f, halyard.Action{ID: "create", Label: "Create"})
}

// itemTask builds the task pages of ticket t: the item itself when rest is
// empty, else a form that edits a field, adds a dependant, says why it
// will not be done or reschedules it. It returns nil for an unknown rest.
func (s *store) itemTask(path string, t *Ticket, rest string) *halyard.Page {
	switch rest {
	case "":
		return s.item(path, t)
	case "new":
		f := form("form:new", "New dependant",
			input("in:title", "Title", baseline.InputV1{Name: "title", Required: true}),
			input("in:priority", "Priority", baseline.InputV1{Name: "priority", Input: "choice", Value: "medium", Choices: choices(priorities)}))
		return taskPage(path, "Dependant of "+t.ID, t.ID, f, halyard.Action{ID: "adddep", Label: "Add dependant"})
	case "wontdo":
		f := form("form:wontdo", "Won't do",
			input("in:note", "Why not?", baseline.InputV1{Name: "note", Input: "longtext", Required: true}))
		return taskPage(path, "Won't do "+t.ID, t.ID, f, halyard.Action{ID: "wontdo", Label: "Won't do", Touches: []string{"status"}})
	case "reschedule":
		f := form("form:plan", "Plan",
			input("in:start", "Start", baseline.InputV1{Name: "start", Input: "date", Required: true, Value: day(t.Start)}),
			input("in:end", "End", baseline.InputV1{Name: "end", Input: "date", Required: true, Value: day(t.End)}))
		f.Markup.V = t.versions()
		return taskPage(path, "Reschedule "+t.ID, t.ID, f, halyard.Action{ID: "reschedule", Label: "Reschedule", Touches: []string{"start", "end"}})
	}
	fld, ok := strings.CutPrefix(rest, "edit/")
	values := map[string][]string{"priority": priorities, "effort": efforts, "kind": kinds}[fld]
	if !ok || values == nil {
		return nil
	}
	cur := map[string]string{"priority": t.Priority, "effort": t.Effort, "kind": t.Kind}[fld]
	label := fieldName[fld]
	f := form("form:"+fld, label,
		input("in:value", label, baseline.InputV1{Name: "value", Input: "choice", Required: true, Value: cur, Choices: choices(values)}))
	// The form carries the field's token, so a change by someone else is
	// refused as stale (core 6.5).
	f.Markup.V = t.versions()
	return taskPage(path, label+" of "+t.ID, t.ID, f, halyard.Action{ID: fld, Label: "Save", Touches: []string{fld}})
}

var fieldName = map[string]string{"priority": "Priority", "effort": "Effort", "kind": "Kind"}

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
	p := newPage(path, "Board", vocab.TypeBoardV1)
	cl := classes{}
	root := &page.Node{}
	groups := []string{""}
	if swim {
		p.Title = "Board by priority"
		groups = priorities
	}
	truncated := false
	for _, g := range groups {
		parent := root
		if g != "" {
			parent = markupNode(halyard.Markup{ID: "group:" + g, Kind: vocab.TypeGroupV1, Label: g})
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
			lm := halyard.Markup{ID: laneID(g, st), Kind: vocab.TypeGroupV1, Label: statusName[st],
				Props: vocab.GroupV1{Count: int64(len(ts))}.Encode()}
			if st == "blocked" {
				lm.Decor = surface(vocab.SurfaceV1VariantWell, vocab.SurfaceV1ToneDanger)
				if d, ok := vocab.Tone(vocab.ToneDanger); ok {
					lm.Decor = append(lm.Decor, d)
				}
			}
			lane := markupNode(lm)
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
			parent.Markup.Props = vocab.GroupV1{Count: int64(total)}.Encode()
		}
	}
	finish(p, root)
	p.Classes = cl
	swimTo, swimLabel := "/board?swim=priority", "Swimlanes by priority"
	if swim {
		swimTo, swimLabel = "/board", "No swimlanes"
	}
	p.Actions = []halyard.Action{
		{ID: "create", Label: "Create ticket", Weight: "main", Key: "n", Kind: halyard.KindOpen, To: "/new",
			Intent: halyard.IntentTask, Prefetch: halyard.PrefetchIntent, Scope: halyard.Scope{Level: halyard.LevelPage}},
		{ID: "swim", Kind: halyard.KindOpen, Label: swimLabel, Key: "w", To: swimTo, Scope: halyard.Scope{Level: halyard.LevelPage}},
		{ID: "add", Label: "Add card", Help: "Create a ticket in this lane", Key: "a", Kind: halyard.KindOpen, To: "/new?lane={id}",
			Intent: halyard.IntentTask, Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: sel("kind", vocab.TypeGroupV1)}},
		{ID: "open", Kind: halyard.KindOpen, Label: "Open", Key: "o", To: "/item/{id}",
			Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeRecordV1)}},
		{ID: "move", Label: "Move", Help: "Move to another lane", Weight: "main", Key: "m", Kind: halyard.KindSubmit,
			Optimistic: "move", Touches: []string{"status"},
			Scope: halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrop, Target: sel("kind", vocab.TypeGroupV1)}},
		fieldAction("priority", "Change priority", "p", "priority", sel("type", vocab.TypeRecordV1), "{id}"),
		// Without a note the server answers needs_input with the page that
		// asks why (core 7.2).
		{ID: "wontdo", Label: "Won't do", Help: "Close without doing it", Weight: "decline", Key: "x", Kind: halyard.KindSubmit,
			Touches: []string{"status"}, Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeRecordV1)}},
	}
	if truncated {
		more := "/board?limit=0"
		if swim {
			more = "/board?swim=priority"
		}
		p.Actions = append(p.Actions, halyard.Action{ID: "more", Kind: halyard.KindOpen, Label: "Show all", Key: "+", To: more,
			Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: sel("kind", vocab.TypeGroupV1)}})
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
	return halyard.Block{ID: t.ID, Type: vocab.TypeRecordV1, Label: t.Title, Class: cl.id(c), V: t.versions(), Decor: toneDecor(t),
		Props: vocab.RecordV1{Key: t.ID,
			Fields: []baseline.Field{field("kind", "Kind", t.Kind), field("priority", "Priority", t.Priority), field("", "Effort", t.Effort)}}.Encode()}
}

func (s *store) timeline(path string) *halyard.Page {
	p := newPage(path, "Timeline", vocab.TypeTimelineV1)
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
	root := &page.Node{}
	for _, k := range order {
		ts := byKind[k]
		sort.SliceStable(ts, func(i, j int) bool { return ts[i].Start.Before(ts[j].Start) })
		g := markupNode(halyard.Markup{ID: "group:" + k, Kind: vocab.TypeGroupV1, Label: k})
		sum := vocab.Period{Start: ts[0].Start, End: ts[0].End, DateOnly: true, HasProgress: true}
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
			span := vocab.Period{Start: t.Start, End: t.End, Progress: progress(t), HasProgress: true, DateOnly: true}.Span()
			g.Children = append(g.Children, blockNode(halyard.Block{ID: t.ID, Type: vocab.TypeRecordV1, Label: t.Title,
				Class: c, V: t.versions(), Decor: toneDecor(t),
				Props: vocab.RecordV1{Key: t.ID, Span: &span,
					Fields: []baseline.Field{field("", "Dates", dates(t)), field("", "Status", t.Status)}}.Encode()}))
			for _, d := range t.Deps {
				p.Links = append(p.Links, halyard.Link{ID: d + ">" + t.ID, Kind: vocab.TypeDependsV1, From: d, To: t.ID})
			}
		}
		sum.Progress = done / total
		gs := sum.Span()
		g.Markup.Props = vocab.GroupV1{Count: int64(len(ts)), Span: &gs}.Encode()
		root.Children = append(root.Children, g)
	}
	finish(p, root)
	p.Classes = cl
	// A drag sends start and end; its twin sends none, and the server asks
	// for the dates with needs_input (vocabulary 3).
	p.Actions = []halyard.Action{
		{ID: "reschedule", Label: "Reschedule", Help: "Move the bar; dependants move with it", Weight: "main", Kind: halyard.KindSubmit,
			Optimistic: vocab.OptimisticSpan, Touches: []string{"start", "end"},
			Props: halyard.Props{"drag": vocab.Drag{Axis: "time", Mode: vocab.DragModeMove}.Encode()},
			Scope: halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrag, Target: sel("type", vocab.TypeRecordV1)}},
		{ID: "resize", Label: "Change end", Kind: halyard.KindSubmit, Optimistic: vocab.OptimisticSpan,
			Touches: []string{"start", "end"},
			Props:   halyard.Props{"drag": vocab.Drag{Axis: "time", Mode: vocab.DragModeEnd}.Encode()},
			Scope:   halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrag, Target: sel("type", vocab.TypeRecordV1)}},
		{ID: "open", Kind: halyard.KindOpen, Label: "Open", Key: "o", To: "/item/{id}", Scope: halyard.Scope{Level: halyard.LevelBlock}},
	}
	return p
}

func (s *store) table(path string) *halyard.Page {
	p := newPage(path, "All tickets", vocab.TypeTableV1)
	start := vocab.ColumnAlignStart
	p.Props = vocab.TableV1{Columns: []vocab.Column{
		{Field: "status", Label: "Status", Align: start}, {Field: "priority", Label: "Priority", Align: start},
		{Field: "effort", Label: "Effort", Align: vocab.ColumnAlignEnd}, {Field: "kind", Label: "Kind", Align: start},
	}}.Encode()
	cl := classes{}
	root := &page.Node{}
	for _, st := range statuses {
		ts := s.inStatus(st)
		if len(ts) == 0 {
			continue
		}
		g := markupNode(halyard.Markup{ID: "group:" + st, Kind: vocab.TypeGroupV1, Label: statusName[st],
			Props: vocab.GroupV1{Count: int64(len(ts))}.Encode()})
		for _, t := range ts {
			c := halyard.Class{}
			if t.Status != "done" {
				c.Edit = []string{"priority", "effort"}
			}
			g.Children = append(g.Children, blockNode(halyard.Block{ID: t.ID, Type: vocab.TypeRecordV1, Label: t.Title,
				Class: cl.id(c), V: t.versions(), Decor: toneDecor(t),
				Props: vocab.RecordV1{Key: t.ID, Fields: []baseline.Field{
					field("status", "Status", t.Status), field("priority", "Priority", t.Priority),
					field("effort", "Effort", t.Effort), field("kind", "Kind", t.Kind)}}.Encode()}))
		}
		root.Children = append(root.Children, g)
	}
	finish(p, root)
	p.Classes = cl
	p.Actions = []halyard.Action{
		{ID: "open", Kind: halyard.KindOpen, Label: "Open", Key: "o", To: "/item/{id}", Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("type", vocab.TypeRecordV1)}},
		fieldAction("priority", "Change priority", "p", "priority", nil, "{id}"),
		fieldAction("effort", "Change effort", "e", "effort", nil, "{id}"),
	}
	return p
}

func (s *store) item(path string, t *Ticket) *halyard.Page {
	p := newPage(path, t.ID+" "+t.Title, vocab.TypeItemV1)
	p.Subject = t.ID
	p.Facts = []halyard.Fact{{Label: "Status", Value: statusName[t.Status], Tone: halyard.Tone(tone(t))}, {Label: "Planned", Value: dates(t)}}
	ic := halyard.Class{}
	if t.Status != "done" {
		ic.Edit = []string{"priority", "effort", "kind"}
	}
	p.Classes["item"] = ic
	p.Classes["related"] = halyard.Class{}
	// The ticket's own fields are an ordinary record. Its id is the
	// page's subject, so a page action that touches a field sends that
	// field's token (vocabulary 1, Item pages).
	root := &page.Node{}
	root.Children = append(root.Children, blockNode(halyard.Block{ID: t.ID, Type: vocab.TypeRecordV1, Label: t.Title,
		Class: "item", V: t.versions(), Decor: toneDecor(t),
		Props: vocab.RecordV1{Key: t.ID,
			Fields: []baseline.Field{field("status", "Status", statusName[t.Status]), field("priority", "Priority", t.Priority),
				field("effort", "Effort", t.Effort), field("kind", "Kind", t.Kind), field("", "Planned", dates(t))}}.Encode()}))
	about := markupNode(halyard.Markup{ID: "sec:about", Kind: vocab.TypeSection, Label: "About"})
	text := fmt.Sprintf("%s work of effort %s, planned %s.", t.Kind, t.Effort, dates(t))
	about.Children = append(about.Children, blockNode(halyard.Block{ID: "desc", Type: vocab.TypeTextV1, Label: "Description",
		Props: vocab.TextV1{Text: text, Markdown: "*" + t.Kind + "* work of effort **" + t.Effort + "**."}.Encode()}))
	related := markupNode(halyard.Markup{ID: "sec:related", Kind: vocab.TypeSection, Label: "Related"})
	deps := markupNode(halyard.Markup{ID: "part:deps", Kind: vocab.TypeGroupV1, Label: "Depends on"})
	for _, d := range t.Deps {
		if o := s.byID[d]; o != nil {
			deps.Children = append(deps.Children, blockNode(relatedRow(o)))
		}
	}
	blocks := markupNode(halyard.Markup{ID: "part:blocks", Kind: vocab.TypeGroupV1, Label: "Blocks"})
	for _, o := range s.dependants(t.ID) {
		blocks.Children = append(blocks.Children, blockNode(relatedRow(o)))
	}
	related.Children = append(related.Children, deps, blocks)
	root.Children = append(root.Children, about, related)
	finish(p, root)
	p.Actions = []halyard.Action{
		{ID: "board", Kind: halyard.KindOpen, Label: "Board", Key: "b", To: "/board", Scope: halyard.Scope{Level: halyard.LevelPage}},
		{ID: "wontdo", Label: "Won't do", Help: "Close without doing it", Weight: "decline", Key: "x", Kind: halyard.KindSubmit,
			Scope: halyard.Scope{Level: halyard.LevelPage}},
	}
	// The moves are page actions: they act on the ticket, the page's
	// subject. A page action has no class, so only the allowed moves are
	// sent.
	main, moves := forward(t), allowedMoves(t)
	for i, st := range statuses {
		if !slices.Contains(moves, st) {
			continue
		}
		w := "other"
		if st == main {
			w = "main"
		}
		p.Actions = append(p.Actions, halyard.Action{ID: "to:" + st, Label: transitionName[st], Weight: w,
			Key: strconv.Itoa(i + 1), Kind: halyard.KindSubmit, Touches: []string{"status"},
			Scope: halyard.Scope{Level: halyard.LevelPage}})
	}
	rec := &halyard.Target{ID: t.ID}
	p.Actions = append(p.Actions,
		fieldAction("priority", "Change priority", "p", "priority", rec, t.ID),
		fieldAction("effort", "Change effort", "e", "effort", rec, t.ID),
		fieldAction("kind", "Change kind", "k", "kind", rec, t.ID),
		halyard.Action{ID: "adddep", Label: "Add dependant", Help: "Create a ticket that waits for this one", Key: "a",
			Kind: halyard.KindOpen, To: "/item/" + t.ID + "/new", Intent: halyard.IntentTask, Prefetch: halyard.PrefetchIntent,
			Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: "part:blocks"}}},
		halyard.Action{ID: "open", Kind: halyard.KindOpen, Label: "Open", Key: "o", To: "/item/{id}",
			Scope: halyard.Scope{Level: halyard.LevelBlock, Target: sel("class", "related")}},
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

// relatedRow is a row for a ticket related to the item. Its id is the
// ticket id: a ticket is never both a dependency and a dependant.
func relatedRow(o *Ticket) halyard.Block {
	return halyard.Block{ID: o.ID, Type: vocab.TypeRecordV1, Label: o.Title, Class: "related", Decor: toneDecor(o),
		Props: vocab.RecordV1{Key: o.ID,
			Fields: []baseline.Field{field("", "Status", statusName[o.Status]), field("", "Planned", dates(o))}}.Encode()}
}

// toneDecor returns the tone@1 decoration of t's state, or none for a
// neutral one. The state is also in a field or the lane.
func toneDecor(t *Ticket) []halyard.Decoration {
	if d, ok := vocab.Tone(tone(t)); ok {
		return []halyard.Decoration{d}
	}
	return nil
}

// surface returns a surface@1 decoration with the default inset.
func surface(variant, tone string) []halyard.Decoration {
	p := vocab.SurfaceV1{Variant: variant, Inset: vocab.SurfaceV1InsetMd, Tone: tone}
	return []halyard.Decoration{{Name: vocab.TypeSurfaceV1, Props: p.Encode()}}
}
