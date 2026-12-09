package tuilens

import (
	"strings"
	"testing"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Tests for the fixes from the TUI design review.

func TestMenuBadgeGivesWayToTheLabel(t *testing.T) {
	p := navEntry{badge: "4 · te laat", short: "4", tone: vocab.ToneDanger}
	wide := ansi.Strip(menuLine("Mijn taken", p, 40, false))
	if !strings.Contains(wide, "Mijn taken") || !strings.Contains(wide, "! 4 · te laat") {
		t.Fatalf("wide: %q", wide)
	}
	narrow := ansi.Strip(menuLine("Mijn taken", p, 20, false))
	if !strings.Contains(narrow, "Mijn taken") || strings.Contains(narrow, "te laat") || !strings.Contains(narrow, "! 4") {
		t.Fatalf("narrow: %q", narrow)
	}
	if w := lipgloss.Width(narrow); w > 20 {
		t.Fatalf("narrow is %d wide", w)
	}
}

func TestBarsStayShortOnWideScreens(t *testing.T) {
	p := vocab.ChartV1{Shows: vocab.ChartV1ShowsCompare, Series: []vocab.Series{{Label: "n", Points: []vocab.Point{{X: "Geldig", Y: 12}}}}}
	for _, l := range chartLines("Procedures", p, nil, 200) {
		if n := strings.Count(ansi.Strip(l), "█"); n > maxBar {
			t.Fatalf("bar of %d cells: %q", n, ansi.Strip(l))
		}
	}
}

func TestTitledChartLeavesItsTitleOut(t *testing.T) {
	p := vocab.ChartV1{Shows: vocab.ChartV1ShowsCompare, Series: []vocab.Series{{Label: "n", Points: []vocab.Point{{X: "Geldig", Y: 12}}}}}
	out := ansi.Strip(strings.Join(chartLines("", p, nil, 60), "\n"))
	if strings.Contains(out, "Procedures") || !strings.Contains(out, "Geldig") {
		t.Fatalf("titled chart:\n%s", out)
	}
}

func TestSoleTitled(t *testing.T) {
	m := &halyard.Markup{ID: "s", Label: "Open bugs"}
	same := &page.Node{Block: &halyard.Block{ID: "b", Label: "Open bugs"}}
	other := &page.Node{Block: &halyard.Block{ID: "c", Label: "Other"}}
	if !soleTitled(m, []*page.Node{same}) {
		t.Fatal("sole block with the header's name")
	}
	if soleTitled(m, []*page.Node{same, other}) || soleTitled(m, []*page.Node{other}) {
		t.Fatal("titled with a sibling or another name")
	}
}

func TestNeutralRowsHaveNoDot(t *testing.T) {
	if got := toneDot(""); got != " " {
		t.Fatalf("neutral: %q", got)
	}
}

func TestNavBadgeShortIsItsFirstWord(t *testing.T) {
	b := &halyard.Block{ID: "t", Type: vocab.TypeRecordV1, Props: halyard.Props{"fields": []any{map[string]any{"label": "n", "value": "4 te laat"}}}}
	if e := navEntryOf(b); e.badge != "4 te laat" || e.short != "4" {
		t.Fatalf("%+v", e)
	}
}
