package tuilens

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	qrcode "github.com/skip2/go-qrcode"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func viewQR(it tui.Item[vocab.QrV1]) string {
	value := it.Props.Value
	lines := []string{one(it.Block.Label)}
	// A cropped symbol cannot be scanned. Keep the payload readable at every width.
	if len(value) > 0 && len(value) <= 512 && it.Width >= 29 {
		if code, err := qrcode.New(value, qrcode.Medium); err == nil {
			symbol := strings.TrimSuffix(code.ToSmallString(true), "\n")
			if lipgloss.Width(symbol) <= it.Width {
				lines = append(lines, lipgloss.NewStyle().Foreground(lipgloss.Color("#000000")).Background(lipgloss.Color("#ffffff")).Render(symbol))
			}
		}
	}
	return strings.Join(append(lines, one(value)), "\n")
}

func viewDiagram(it tui.Item[vocab.DiagramV1]) string {
	p := it.Props
	lines := []string{one(it.Block.Label)}
	names := map[string]string{}
	for _, n := range p.Nodes[:min(100, len(p.Nodes))] {
		if _, ok := names[n.Id]; ok {
			continue
		}
		names[n.Id] = one(n.Label)
		lines = append(lines, strings.TrimSpace(one(n.Label)+" "+one(n.Detail)+" "+one(n.Region)))
	}
	for _, e := range p.Edges[:min(300, len(p.Edges))] {
		from, ok := names[e.From]
		if to, found := names[e.To]; ok && found {
			lines = append(lines, strings.TrimSpace(from+" → "+to+"  "+one(e.Label)))
		}
	}
	return strings.Join(lines, "\n")
}

type sortingBoard struct {
	items         []vocab.Card
	targets       []vocab.Destination
	waiting, move string
	total         int64
}

func clustersBoard(p vocab.ClustersV1) sortingBoard {
	return sortingBoard{items: p.Items[:min(200, len(p.Items))], targets: p.Groups[:min(50, len(p.Groups))], waiting: p.Waiting, move: p.Move}
}

func matrixBoard(p vocab.MatrixV1) sortingBoard {
	b := sortingBoard{items: p.Items[:min(200, len(p.Items))], waiting: p.Waiting, total: p.Total}
	if len(p.Rows) > 0 && len(p.Rows) <= 9 && len(p.Columns) > 0 && len(p.Columns) <= 9 && len(p.Cells) == len(p.Rows)*len(p.Columns) {
		b.targets, b.move = p.Cells, p.Move
	}
	return b
}

func viewClusters(it tui.Item[vocab.ClustersV1]) string {
	return clustersBoard(it.Props).draw(it.Block.Label)
}
func viewMatrix(it tui.Item[vocab.MatrixV1]) string {
	p := it.Props
	return matrixBoard(p).draw(strings.TrimSpace(it.Block.Label + "  " + p.X + " " + p.Y))
}

func (b sortingBoard) draw(label string) string {
	lines := []string{one(label)}
	names := map[string]string{}
	for _, d := range b.targets {
		names[d.Id] = one(d.Label)
	}
	for _, c := range b.items {
		dest := names[c.Destination]
		if dest == "" {
			dest = one(b.waiting)
		}
		line := one(c.Label)
		if dest != "" {
			line += " → " + dest
		}
		if b.total > 0 {
			line += fmt.Sprintf("  (%d/%d)", min(len(c.Votes), 200), b.total)
		}
		if c.By != "" {
			line += "  · " + one(c.By)
		}
		lines = append(lines, line)
		if c.Detail != "" {
			lines = append(lines, "  "+one(c.Detail))
		}
	}
	return strings.Join(lines, "\n")
}

func (b *base) placement(id string) (sortingBoard, *halyard.Action) {
	var board sortingBoard
	rb := b.rawBlock(id)
	if rb == nil {
		return board, nil
	}
	switch rb.Type {
	case vocab.TypeClustersV1:
		p, _, _ := vocab.DecodeClustersV1(rb.Props)
		board = clustersBoard(p)
	case vocab.TypeMatrixV1:
		p, _, _ := vocab.DecodeMatrixV1(rb.Props)
		board = matrixBoard(p)
	}
	if board.move != "" {
		for _, a := range b.p.Res.BlockActions(id) {
			if a.ID == board.move && a.Kind == halyard.KindSubmit && a.Form == "" && a.Scope.Level == halyard.LevelBlock {
				return board, a
			}
		}
	}
	return board, nil
}

func (b *base) choosePlacement(id string, board sortingBoard, a *halyard.Action) tea.Cmd {
	waiting := board.waiting
	if waiting == "" {
		waiting = say("Unplaced")
	}
	targets := append([]vocab.Destination{{Label: waiting}}, board.targets...)
	var cards []tui.Choice
	for _, c := range board.items {
		cards = append(cards, tui.Choice{Label: one(c.Label), Run: func() tea.Cmd {
			var choices []tui.Choice
			for _, d := range targets {
				if d.Id == c.Destination {
					continue
				}
				choices = append(choices, tui.Choice{Label: one(d.Label), Run: func() tea.Cmd {
					return b.env.Submit(a, id, map[string]any{"item": c.Id, "destination": d.Id}, func(*halyard.Outcome) tea.Cmd { return nil })
				}})
			}
			return b.env.Choose(one(c.Label), choices)
		}})
	}
	return b.env.Choose(one(a.Label), cards)
}
