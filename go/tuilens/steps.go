package tuilens

import (
	"strconv"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func viewSteps(it tui.Item[vocab.StepsV1]) string {
	return strings.Join(stepsLines(it.Block.Label, it.Props, it.Width), "\n")
}

// stepSymbols mark a step's state by shape, so it does not rely on colour.
var stepSymbols = map[string]string{
	vocab.StepStateDone:    "✓",
	vocab.StepStateCurrent: "●",
	vocab.StepStateNext:    "○",
	vocab.StepStateTodo:    "·",
}

// stepsLines draws steps@1 as one line after the label, such as
// "Session  ✓ Proposed → ● Discussing → ○ Decided". It wraps between steps
// when the line is too wide. A done step is ticked, the current one bold,
// a next step open and a later step dimmed. A numbered block puts the number before each label. At most 50
// steps count (vocabulary 13).
func stepsLines(label string, p vocab.StepsV1, width int) []string {
	if len(p.Phases) > 0 {
		phases := stepsLines(label, vocab.StepsV1{Steps: p.Phases, Numbered: true}, width)
		p.Phases = nil
		return append(phases, stepsLines("", p, width)...)
	}
	var parts []string
	for i, s := range p.Steps {
		if i == maxSteps {
			break
		}
		sym, ok := stepSymbols[s.State]
		if !ok {
			sym = stepSymbols[vocab.StepStateTodo]
		}
		text := one(s.Label)
		if p.Numbered {
			text = strconv.Itoa(i+1) + ". " + text
		}
		part := sym + " " + text
		switch s.State {
		case vocab.StepStateCurrent:
			part = stCurrent.Render(part)
		case vocab.StepStateTodo:
			part = stDim.Render(part)
		case vocab.StepStateDone:
			part = toneStyle(vocab.ToneSuccess, true).Render(sym) + " " + text
		}
		parts = append(parts, part)
	}
	cur := stDim.Render(one(label))
	if cur != "" {
		cur += "  "
	}
	if width <= 0 {
		return []string{cur + strings.Join(parts, stDim.Render(" → "))}
	}
	var lines []string
	fresh := true // no step on cur yet
	for _, part := range parts {
		sep := stDim.Render(" → ")
		if fresh {
			sep = ""
		}
		if ansi.StringWidth(cur+sep+part) > width && strings.TrimSpace(cur) != "" {
			lines = append(lines, cut(cur+stDim.Render(" →"), width))
			cur, sep = "  ", ""
		}
		cur += sep + part
		fresh = false
	}
	return append(lines, cut(cur, width))
}

// stepChoices returns a choice per step of raw block rb, when it is a
// steps@1, whose path passes the core 10.1 path rules. Each opens its path
// as navigation (vocabulary 11.7).
func stepChoices(env tui.LensEnv, rb *halyard.Block) []tui.Choice {
	if rb.Type != vocab.TypeStepsV1 {
		return nil
	}
	p, _, _ := vocab.DecodeStepsV1(rb.Props)
	var out []tui.Choice
	for _, steps := range [][]vocab.Step{p.Phases, p.Steps} {
		for i, s := range steps {
			if i == maxSteps {
				break
			}
			if s.Path == "" || !halyard.ValidPath(s.Path) {
				continue
			}
			path := s.Path
			out = append(out, tui.Choice{Label: one(s.Label) + "  " + one(path), Run: func() tea.Cmd { return env.Open(path) }})
		}
	}
	return out
}
