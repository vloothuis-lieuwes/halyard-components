package tuilens

import (
	"fmt"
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
//
// With phases, the phases come first, numbered. The steps follow on their
// own line, led by the current phase and numbered within it, such as 2.3,
// and end with the phase after it when that has a valid path
// (vocabulary 11.11).
func stepsLines(label string, p vocab.StepsV1, width int) []string {
	return stepsLinesIn(label, p, "", "", width)
}

// stepsLinesIn draws p with prefix before each number and tail after the
// last step.
func stepsLinesIn(label string, p vocab.StepsV1, prefix, tail string, width int) []string {
	if len(p.Phases) > 0 {
		phases := p.Phases[:min(len(p.Phases), maxSteps)]
		lines := stepsLinesIn(label, vocab.StepsV1{Steps: phases, Numbered: true}, "", "", width)
		lead, prefix, tail := "", "", ""
		for i, ph := range phases {
			if ph.State != vocab.StepStateCurrent {
				continue
			}
			lead = fmt.Sprintf(navText("Phase %d · %s"), i+1, one(ph.Label))
			prefix = strconv.Itoa(i+1) + "."
			if i+1 < len(phases) && phases[i+1].Path != "" && halyard.ValidPath(phases[i+1].Path) {
				tail = fmt.Sprintf(navText("Next: %s"), one(phases[i+1].Label))
			}
			break
		}
		p.Phases = nil
		p.Numbered = true
		return append(lines, stepsLinesIn(lead, p, prefix, tail, width)...)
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
			text = prefix + strconv.Itoa(i+1) + ". " + text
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
	if tail != "" {
		parts = append(parts, stDim.Render(tail))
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
