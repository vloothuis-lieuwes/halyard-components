package tuilens

import (
	"strconv"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Task ticks (vocabulary 5.3) in the terminal: x on a text@1 block with a
// tick action lists its task items; picking one sends the tick with
// values.task, values.done and values.text. The block shows the new state
// at once and goes back to the page's state when the tick is refused or
// not sent.

// tickAction returns the tick action of block id, or nil.
func (b *base) tickAction(id string) *halyard.Action {
	for _, a := range b.p.Res.BlockActions(id) {
		if vocab.TickAction(a) {
			return a
		}
	}
	return nil
}

// chooseTick lists the task items of text@1 block id to tick, or returns
// false when it has no tick action or no task items. A source longer than
// the terminal draws is cut, so its boxes stay read-only.
func (b *base) chooseTick(id string) (tea.Cmd, bool) {
	rb := b.rawBlock(id)
	if rb == nil || rb.Type != vocab.TypeTextV1 {
		return nil, false
	}
	a := b.tickAction(id)
	if a == nil {
		return nil, false
	}
	src, _ := rb.Props["markdown"].(string)
	if len(src) > maxMarkdown {
		return nil, false
	}
	tasks := vocab.Tasks(src)
	if len(tasks) == 0 {
		return nil, false
	}
	shown := ""
	if blk := b.block(id); blk != nil {
		shown, _ = blk.Props["markdown"].(string)
	}
	// A tick still under way shows its state; the next one builds on it.
	var states []vocab.Task
	if md, ok := b.ticked[id]; ok {
		shown = md
		if st := vocab.Tasks(md); len(st) == len(tasks) {
			states = st
		}
	}
	cs := make([]tui.Choice, len(tasks))
	for i, t := range tasks {
		done := t.Done
		if states != nil {
			done = states[i].Done
		}
		box := "☐ "
		if done {
			box = "☑ "
		}
		cs[i] = tui.Choice{Label: box + tui.Line(t.Text), Run: func() tea.Cmd {
			return b.tick(a, id, i, !done, t.Text, shown)
		}}
	}
	return b.env.Choose(one(a.Label), cs), true
}

// tick sends the tick of task i of block id and shows it at once.
func (b *base) tick(a *halyard.Action, id string, i int, done bool, text, shown string) tea.Cmd {
	// The cleaned source has the same task items unless cleaning joined
	// lines; then the block waits for the page instead.
	if len(vocab.Tasks(shown)) > i {
		if md, ok := vocab.TickTask(shown, i, done); ok {
			if b.ticked == nil {
				b.ticked = map[string]string{}
			}
			b.ticked[id] = md
			b.redrawRows()
		}
	}
	want := b.ticked[id]
	values := map[string]any{"task": strconv.Itoa(i), "done": boolString(done), "text": text}
	return b.env.Submit(a, id, values, func(out *halyard.Outcome) tea.Cmd {
		if out == nil || out.Outcome != halyard.Stored {
			if b.ticked[id] == want {
				delete(b.ticked, id)
				b.redrawRows()
			}
		}
		return nil
	})
}

func (b *base) redrawRows() {
	if b.redraw != nil {
		b.redraw()
	}
}

// block returns block id of the cleaned page, or nil.
func (b *base) block(id string) *halyard.Block {
	for i := range b.p.Page.Blocks {
		if b.p.Page.Blocks[i].ID == id {
			return &b.p.Page.Blocks[i]
		}
	}
	return nil
}

// withMarkdown returns a copy of text@1 block blk showing md: its
// markdown, and its text when that was the source (vocabulary 12.2).
func withMarkdown(blk *halyard.Block, md string) *halyard.Block {
	c := *blk
	c.Props = make(map[string]any, len(blk.Props))
	for k, v := range blk.Props {
		c.Props[k] = v
	}
	if t, _ := blk.Props["text"].(string); t == blk.Props["markdown"] {
		c.Props["text"] = md
	}
	c.Props["markdown"] = md
	return &c
}

func boolString(v bool) string {
	if v {
		return "true"
	}
	return "false"
}
