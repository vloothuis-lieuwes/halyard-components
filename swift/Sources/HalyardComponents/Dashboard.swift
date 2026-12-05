import Charts
import Halyard
import HalyardUI
import SwiftUI

/// Packs tiles into grid rows (section 11.3): in page order, each tile spans
/// its width clamped to the grid, and a tile that does not fit starts a new row.
func packTiles(_ widths: [Int], columns: Int) -> [[(index: Int, span: Int)]] {
    let cols = min(max(columns, 1), 4)
    var rows: [[(index: Int, span: Int)]] = []
    var row: [(index: Int, span: Int)] = []
    var used = 0
    for (i, w) in widths.enumerated() {
        let span = min(max(w, 1), cols)
        if used + span > cols, !row.isEmpty {
            rows.append(row)
            row = []
            used = 0
        }
        row.append((i, span))
        used += span
    }
    if !row.isEmpty { rows.append(row) }
    return rows
}

/// dashboard@1: a grid of tiles holding metrics, charts and rows.
struct DashboardLens: View {
    let item: LensItem<Components.DashboardV1>
    @Environment(\.horizontalSizeClass) private var size

    var body: some View {
        let tiles = item.root.children.filter { isKind($0.markup, "halyard-components.tile@1") }
        let columns = size == .compact ? 1 : min(max(item.props.columns, 1), 4)
        let widths = tiles.map { Components.TileV1.decode($0.markup?.props)?.width ?? 1 }
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                ForEach(Array(packTiles(widths, columns: columns).enumerated()), id: \.offset) { _, row in
                    GeometryReader { geo in
                        let unit = (geo.size.width - CGFloat(columns - 1) * 16) / CGFloat(columns)
                        HStack(alignment: .top, spacing: 16) {
                            ForEach(row, id: \.index) { cell in
                                TileView(item: item, node: tiles[cell.index])
                                    .frame(width: unit * CGFloat(cell.span) + CGFloat(cell.span - 1) * 16)
                            }
                        }
                    }
                    .frame(height: rowHeight(row.map { tiles[$0.index] }))
                }
            }
            .padding()
        }
    }

    /// A row is as tall as its tallest tile's content needs, estimated by block types.
    private func rowHeight(_ tiles: [TreeNode]) -> CGFloat {
        tiles.map { t in
            48 + blocks(t).reduce(CGFloat(0)) { h, b in
                switch b.type {
                case "halyard-components.metric@1": h + 70
                case "halyard-components.chart@1": h + 220
                case "halyard-components.flow@1": h + 260
                default: h + 44
                }
            }
        }.max() ?? 120
    }
}

/// One tile: its header with tone and actions, then its blocks.
struct TileView: View {
    let item: LensItem<Components.DashboardV1>
    let node: TreeNode

    var body: some View {
        let m = node.markup!
        let p = Components.TileV1.decode(m.props)
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                if p?.tone != .neutral { ToneDot(tone: p?.tone.rawValue ?? "neutral") }
                Text(verbatim: m.name).font(.headline)
                Spacer()
                let actions = item.markupActions(m.id)
                if !actions.isEmpty { ActionMenu(actions: actions, subject: m.id) }
            }
            ForEach(blocks(node)) { b in
                if b.type == "halyard-components.row@1" || b.type == "halyard.entry@1" {
                    item.view(for: b)
                } else {
                    item.content(for: b)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(.background, in: RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.secondary.opacity(0.2)))
    }
}

/// A chart drawn with Swift Charts (section 11.3). Series and points keep
/// their order; nothing is sorted, summed or filled.
struct ChartView: View {
    let item: BlockItem<Components.ChartV1>

    var body: some View {
        let p = item.props
        let series = Array(p.series.prefix(32))
        VStack(alignment: .leading, spacing: 6) {
            if series.isEmpty || series.allSatisfy({ $0.points.isEmpty }) {
                FieldLines(item: item, fields: p.fields)
            } else {
                chart(p.kind, series, p.unit)
                    .frame(minHeight: 180)
                    .accessibilityLabel(Text(verbatim: item.label))
                    .accessibilityValue(Text(verbatim: p.fields.map { "\($0.label) \($0.value)" }.joined(separator: ", ")))
            }
        }
    }

    @ViewBuilder
    private func chart(_ kind: Components.ChartV1.KindValue, _ series: [Components.Series], _ unit: String) -> some View {
        let order = xOrder(series)
        switch kind {
        case .pie:
            let points = (series.first?.points ?? []).prefix(1000).filter { $0.y > 0 }
            Chart(Array(points.enumerated()), id: \.offset) { _, pt in
                SectorMark(angle: .value(unit.isEmpty ? "Value" : unit, pt.y), innerRadius: .ratio(0.5), angularInset: 1)
                    .foregroundStyle(by: .value("Category", pt.x))
            }
        case .line:
            Chart {
                ForEach(Array(series.enumerated()), id: \.offset) { _, s in
                    ForEach(Array(s.points.prefix(1000).enumerated()), id: \.offset) { _, pt in
                        LineMark(x: .value("x", pt.x), y: .value(unit.isEmpty ? "y" : unit, pt.y))
                            .foregroundStyle(by: .value("Series", s.label))
                        PointMark(x: .value("x", pt.x), y: .value(unit.isEmpty ? "y" : unit, pt.y))
                            .foregroundStyle(by: .value("Series", s.label))
                    }
                }
            }
            .chartXScale(domain: order)
            .chartForegroundStyleScale(domain: series.map(\.label), range: series.map { toneColor($0.tone.rawValue == "neutral" ? "active" : $0.tone.rawValue) })
        case .bar, .stacked:
            Chart {
                ForEach(Array(series.enumerated()), id: \.offset) { _, s in
                    ForEach(Array(s.points.prefix(1000).enumerated()), id: \.offset) { _, pt in
                        if kind == .bar {
                            BarMark(x: .value("x", pt.x), y: .value(unit.isEmpty ? "y" : unit, pt.y))
                                .foregroundStyle(by: .value("Series", s.label))
                                .position(by: .value("Series", s.label))
                        } else {
                            BarMark(x: .value("x", pt.x), y: .value(unit.isEmpty ? "y" : unit, pt.y))
                                .foregroundStyle(by: .value("Series", s.label))
                        }
                    }
                }
            }
            .chartXScale(domain: order)
            .chartForegroundStyleScale(domain: series.map(\.label), range: series.enumerated().map { i, s in
                s.tone == .neutral ? [Color.accentColor, .teal, .purple, .orange, .pink][i % 5] : toneColor(s.tone.rawValue)
            })
        }
    }

    /// The x values in first-seen order across series.
    private func xOrder(_ series: [Components.Series]) -> [String] {
        var seen = Set<String>()
        var out: [String] = []
        for s in series { for p in s.points.prefix(1000) where seen.insert(p.x).inserted { out.append(p.x) } }
        return out
    }
}
