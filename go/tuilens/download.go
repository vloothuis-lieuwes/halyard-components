package tuilens

import (
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// registerDownload registers the action kind download@1 (vocabulary
// 19.2): the terminal asks where to save the file, then fetches it. An
// action whose path breaks the core 10.1 rules is not offered.
func registerDownload(r *tui.Renderers) {
	tui.Action(r, vocab.TypeDownloadV1, vocab.DecodeDownloadV1, downloadable, runDownload)
}

func downloadable(p vocab.DownloadV1) bool {
	return halyard.ValidPath(p.Path) && !strings.Contains(p.Path, "#")
}

func runDownload(it tui.ActionItem[vocab.DownloadV1]) tea.Cmd {
	if !downloadable(it.Props) || it.Save == nil {
		return nil
	}
	return it.Save(it.Props.Path, vocab.FileName(it.Props.Name))
}
