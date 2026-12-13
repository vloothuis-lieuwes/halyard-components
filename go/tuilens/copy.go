package tuilens

import (
	"fmt"

	tea "charm.land/bubbletea/v2"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// registerCopy registers the action kind copy@1 (vocabulary 19). A
// terminal has no web address for a page, so only the text counts here.
func registerCopy(r *tui.Renderers) {
	tui.Action(r, vocab.TypeCopyV1, vocab.DecodeCopyV1, func(p vocab.CopyV1) bool {
		_, ok := vocab.CopyText(p.Text)
		return ok
	}, runCopy)
}

// runCopy sends the cleaned text to the terminal's clipboard with OSC 52.
// Bubble Tea writes it as base64, so no server text reaches the terminal
// raw.
func runCopy(it tui.ActionItem[vocab.CopyV1]) tea.Cmd {
	s, ok := vocab.CopyText(it.Props.Text)
	if !ok {
		return nil
	}
	it.Notice(copyNotice(s))
	return tea.SetClipboard(s)
}

// copyNotice says what was sent: all of a short text; the length, the start
// and the end of a longer one. A terminal does not answer whether it put
// the text on the clipboard, so the notice does not say "copied".
func copyNotice(s string) string {
	nl := tui.Lang() == "nl"
	all := []rune(s)
	if len(all) <= 120 {
		if nl {
			return fmt.Sprintf("Naar het klembord van de terminal gestuurd: “%s”", s)
		}
		return fmt.Sprintf("Sent to the terminal's clipboard: “%s”", s)
	}
	part := string(all[:80]) + " … " + string(all[len(all)-30:])
	if nl {
		return fmt.Sprintf("%d tekens naar het klembord van de terminal gestuurd: “%s”", len(all), part)
	}
	return fmt.Sprintf("Sent %d characters to the terminal's clipboard: “%s”", len(all), part)
}
