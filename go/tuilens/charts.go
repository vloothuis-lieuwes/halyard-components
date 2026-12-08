package tuilens

import (
	"fmt"
	"strings"

	"charm.land/lipgloss/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// seriesStyle is the colour of series i: its tone, or for a neutral
// series slot i + 1 (palette-slots 3.1). The series label is printed as
// well.
func seriesStyle(i int, tone string) lipgloss.Style {
	return colorStyle(&vocab.Swatch{Slot: int64(i + 1), Of: vocab.MaxSlots}, tone)
}

// seriesMark is the legend mark of series i of n: the tone's icon, or a
// square in the series' colour, or its slot's shape when colour is not
// enough.
func seriesMark(i, n int, tone string) string {
	if toneIcon(tone) != "" {
		return toneDot(tone)
	}
	sym := "■"
	if i+1 <= vocab.MaxSlots && disp().shapes(int64(min(n, vocab.MaxSlots))) {
		sym = slotShapes[i+1]
	}
	return seriesStyle(i, tone).Render(sym)
}

func viewChart(it tui.Item[vocab.ChartV1]) string {
	label := it.Block.Name()
	if it.Titled {
		// The section header above already names it.
		label = ""
	}
	return strings.Join(chartLines(label, it.Props, it.Block.Decor, it.Width), "\n")
}

// maxBar is the longest bar a chart draws, so a wide terminal does not
// stretch a value across the screen.
const maxBar = 40

// chartLines draws a chart (vocabulary 11.3) with Unicode: bar and
// stacked as horizontal bars per x, line as a sparkline per series, pie as
// a bar list of its first series with shares. Order is kept; nothing is
// sorted, summed across x, or filled in.
func chartLines(label string, p vocab.ChartV1, decor []halyard.Decoration, width int) []string {
	tones := seriesTones(decor)
	series := p.Series
	if len(series) > maxSeries {
		series = series[:maxSeries]
	}
	for i := range series {
		if len(series[i].Points) > maxPoints {
			series[i].Points = series[i].Points[:maxPoints]
		}
	}
	var out []string
	switch {
	case label != "":
		head := stBold.Render(label)
		if p.Unit != "" {
			head += stDim.Render(" (" + one(p.Unit) + ")")
		}
		out = append(out, head)
	case p.Unit != "":
		out = append(out, stDim.Render(one(p.Unit)))
	}
	if len(series) == 0 {
		return append(out, fieldLines(p.Fields, true, look{}, width, "  ")...)
	}
	switch vocab.ChartForm(p.Shows, len(series)) {
	case vocab.ChartLine:
		return append(out, lineChart(series, tones, width)...)
	case vocab.ChartPie:
		return append(out, pieChart(series[0], width)...)
	case vocab.ChartStacked:
		return append(out, stackedChart(series, tones, width)...)
	}
	return append(out, barChart(series, tones, width)...)
}

// xs returns the x values in first-seen order across series.
func xs(series []vocab.Series) []string {
	seen := map[string]bool{}
	var out []string
	for _, s := range series {
		for _, pt := range s.Points {
			if !seen[pt.X] {
				seen[pt.X] = true
				out = append(out, pt.X)
			}
		}
	}
	return out
}

// pointMaps returns each series' y by x, the first point of an x winning,
// so charts look values up in constant time and a frame stays linear in
// the points.
func pointMaps(series []vocab.Series) []map[string]float64 {
	out := make([]map[string]float64, len(series))
	for i, s := range series {
		out[i] = make(map[string]float64, len(s.Points))
		for _, pt := range s.Points {
			if _, dup := out[i][pt.X]; !dup {
				out[i][pt.X] = pt.Y
			}
		}
	}
	return out
}

func xWidth(labels []string, width int) int {
	w := 4
	for _, l := range labels {
		w = max(w, lipgloss.Width(one(l)))
	}
	return min(w, max(6, width/3))
}

func legend(series []vocab.Series, tones map[string]string) string {
	if len(series) < 2 {
		return ""
	}
	var parts []string
	for i, s := range series {
		parts = append(parts, seriesMark(i, len(series), tones[s.Label])+" "+one(s.Label))
	}
	return "  " + strings.Join(parts, "  ")
}

func barChart(series []vocab.Series, tones map[string]string, width int) []string {
	labels := xs(series)
	at := pointMaps(series)
	most := 0.0
	for _, s := range series {
		for _, pt := range s.Points {
			most = max(most, pt.Y)
		}
	}
	lw := xWidth(labels, width)
	bw := min(maxBar, max(5, width-lw-12))
	var out []string
	for _, x := range labels {
		for i, s := range series {
			name := ""
			if i == 0 {
				name = one(x)
			}
			v, ok := at[i][x]
			if !ok {
				continue
			}
			out = append(out, "  "+fit(name, lw)+" "+seriesStyle(i, tones[s.Label]).Render(bar(v, most, bw))+" "+stDim.Render(num(v)))
		}
		if len(out) >= maxChartRows {
			break
		}
	}
	if l := legend(series, tones); l != "" {
		out = append(out, l)
	}
	return out
}

func stackedChart(series []vocab.Series, tones map[string]string, width int) []string {
	labels := xs(series)
	at := pointMaps(series)
	most := 0.0
	for _, x := range labels {
		t := 0.0
		for i := range series {
			if v, ok := at[i][x]; ok && v > 0 {
				t += v
			}
		}
		most = max(most, t)
	}
	lw := xWidth(labels, width)
	bw := min(maxBar, max(5, width-lw-12))
	var out []string
	for _, x := range labels {
		var sb strings.Builder
		used, total := 0, 0.0
		for i, s := range series {
			v, ok := at[i][x]
			if !ok || v <= 0 || most <= 0 {
				continue
			}
			total += v
			n := int(total/most*float64(bw)+0.5) - used
			if n > 0 {
				sb.WriteString(seriesStyle(i, tones[s.Label]).Render(strings.Repeat("█", n)))
				used += n
			}
		}
		out = append(out, "  "+fit(one(x), lw)+" "+fit(sb.String(), bw)+" "+stDim.Render(num(total)))
		if len(out) >= maxChartRows {
			break
		}
	}
	if l := legend(series, tones); l != "" {
		out = append(out, l)
	}
	return out
}

// maxChartRows bounds the rows of one chart, so a chart at the limits of
// vocabulary 13 draws in a few milliseconds; the rest is cut.
const maxChartRows = 60

var sparks = []rune("▁▂▃▄▅▆▇█")

func lineChart(series []vocab.Series, tones map[string]string, width int) []string {
	lw := 4
	for _, s := range series {
		lw = max(lw, lipgloss.Width(one(s.Label)))
	}
	lw = min(lw, width/3)
	sw := min(maxBar*3/2, max(5, width-lw-20))
	var out []string
	for i, s := range series {
		pts := s.Points
		if len(pts) > sw {
			pts = pts[len(pts)-sw:]
		}
		lo, hi := 0.0, 0.0
		for j, pt := range pts {
			if j == 0 || pt.Y < lo {
				lo = pt.Y
			}
			if j == 0 || pt.Y > hi {
				hi = pt.Y
			}
		}
		var sb strings.Builder
		for _, pt := range pts {
			k := 0
			if hi > lo {
				k = int((pt.Y - lo) / (hi - lo) * float64(len(sparks)-1))
			}
			sb.WriteRune(sparks[k])
		}
		rng := ""
		if len(pts) > 0 {
			rng = fmt.Sprintf(" %s…%s", num(lo), num(hi))
		}
		out = append(out, "  "+fit(one(s.Label), lw)+" "+seriesStyle(i, tones[s.Label]).Render(sb.String())+stDim.Render(rng))
	}
	if all := xs(series); len(all) > 0 {
		out = append(out, "  "+stDim.Render(fmt.Sprintf("%s %s … %s", strings.Repeat(" ", lw), one(all[0]), one(all[len(all)-1]))))
	}
	return out
}

func pieChart(s vocab.Series, width int) []string {
	total, most := 0.0, 0.0
	for _, pt := range s.Points {
		if pt.Y > 0 {
			total += pt.Y
			most = max(most, pt.Y)
		}
	}
	var labels []string
	for _, pt := range s.Points {
		labels = append(labels, pt.X)
	}
	lw := xWidth(labels, width)
	bw := min(maxBar, max(5, width-lw-18))
	var out []string
	for i, pt := range s.Points {
		if pt.Y <= 0 {
			continue
		}
		share := pt.Y / total * 100
		out = append(out, "  "+fit(one(pt.X), lw)+" "+seriesStyle(i, "").Render(bar(pt.Y, most, bw))+" "+stDim.Render(fmt.Sprintf("%s (%.0f%%)", num(pt.Y), share)))
		if len(out) >= maxChartRows {
			break
		}
	}
	return out
}

// seriesTones maps a series label to the tone of its looks@1 entry on the
// chart, if any (vocabulary 8.1).
func seriesTones(decor []halyard.Decoration) map[string]string {
	out := map[string]string{}
	for _, l := range vocab.DecorLooks(decor) {
		if _, ok := out[l.Key]; !ok && l.Key != "" && l.Tone != "" && l.Tone != vocab.ToneNeutral {
			out[l.Key] = l.Tone
		}
	}
	return out
}
