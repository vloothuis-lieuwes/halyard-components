import Charts
import Halyard
import HalyardUI
import SwiftUI

/// Packs tiles into grid rows (section 11.3): in page order, each tile spans
/// its colspan@1 columns clamped to the grid, and a tile that does not fit
/// starts a new row.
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

/// dashboard@1: a grid of tiles, the root group@1 markup, holding metrics,
/// charts and records.
struct DashboardLens: View {
    let item: LensItem<Components.DashboardV1>
    @Environment(\.horizontalSizeClass) private var size

    var body: some View {
        let tiles = item.root.children.filter { isKind($0.markup, groupType) }
        let columns = size == .compact ? 1 : min(max(item.props.columns, 1), 4)
        // The grid has a fixed column count, so a tile reads its colspan@1 for the wide class.
        let widths = tiles.map { spanOf($0.markup?.decor, .wide) }
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                ForEach(Array(packTiles(widths, columns: columns).enumerated()), id: \.offset) { _, row in
                    GeometryReader { geo in
                        let unit = (geo.size.width - CGFloat(columns - 1) * 16) / CGFloat(columns)
                        HStack(alignment: .top, spacing: 16) {
                            ForEach(row, id: \.index) { cell in
                                TileView(item: item, node: tiles[cell.index]).reviewTarget(tiles[cell.index].markup!.id)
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
        let tone = decorTone(m.decor)
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                if tone != "neutral" { ToneDot(tone: tone) }
                Text(verbatim: m.name ?? "").font(.headline)
                Spacer()
                let actions = item.markupActions(m.id)
                if !actions.isEmpty { ActionMenu(actions: actions, subject: m.id) }
            }
            let bs = blocks(node)
            if let columns = tileColumns(bs) {
                // A tile table (section 11.3); the rows as lines when the grid does not fit.
                ViewThatFits(in: .horizontal) {
                    TileTable(item: item, rows: bs, columns: columns)
                    VStack(alignment: .leading, spacing: 6) { ForEach(bs) { b in item.view(for: b) } }
                        .environment(\.recordRole, .row)
                }
            } else {
                ForEach(bs) { b in
                    if b.type == recordType || b.type == "halyard.entry@1" {
                        item.view(for: b).environment(\.recordRole, .row)
                    } else {
                        item.content(for: b)
                    }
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

/// A column of a tile table: a field key and its heading.
struct TileColumn: Equatable {
    let field: String
    let label: String
}

/// The columns of a tile table (section 11.3): when every block is a
/// record@1, one per field key in the order the keys first appear, headed by
/// that field's label (else its key), at most 50 (section 13). A field
/// without a key, or whose value equals the row label, is not a column.
/// Nil when there are no blocks or one is not a record@1.
func tileColumns(_ blocks: [Block]) -> [TileColumn]? {
    guard !blocks.isEmpty else { return nil }
    var out: [TileColumn] = []
    var seen = Set<String>()
    for b in blocks {
        guard b.type == recordType else { return nil }
        for f in Components.RecordV1.decode(b.props)?.fields ?? [] where !f.field.isEmpty && f.value != b.name && out.count < 50 {
            if seen.insert(f.field).inserted { out.append(TileColumn(field: f.field, label: f.label.isEmpty ? f.field : f.label)) }
        }
    }
    return out
}

/// A tile table (section 11.3): a title column, then a column per field.
/// A row's title runs its first navigation action. A cell's first field
/// action is the value as a button, as in a table; it applies only where
/// the row's class lists the field in `edit`, so other cells are text.
struct TileTable: View {
    @Environment(\.halyardAccent) private var accent
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.DashboardV1>
    let rows: [Block]
    let columns: [TileColumn]

    var body: some View {
        Grid(alignment: .leading, horizontalSpacing: 14, verticalSpacing: 8) {
            GridRow {
                Text(verbatim: strings(.title))
                ForEach(columns, id: \.field) { c in Text(verbatim: c.label) }
            }
            .font(.caption.weight(.semibold))
            .foregroundStyle(.secondary)
            Divider()
            ForEach(rows) { b in
                GridRow {
                    title(b).reviewTarget(b.id)
                    ForEach(columns, id: \.field) { c in cell(b, c).reviewTarget(b.id) }
                }
                .font(.callout)
            }
        }
    }

    @ViewBuilder private func title(_ b: Block) -> some View {
        if let a = item.primaryAction(b.id) {
            Button { item.perform(a, subject: b.id) } label: {
                Text(verbatim: strings.itemName(b.name)).foregroundStyle(accent).lineLimit(1)
            }
            .buttonStyle(.plain)
        } else {
            NameText(b.name).lineLimit(1)
        }
    }

    @ViewBuilder private func cell(_ b: Block, _ c: TileColumn) -> some View {
        let p = Components.RecordV1.decode(b.props)
        if let row = item.blockItem(b, as: Components.RecordV1.self), let p, let f = p.fields.first(where: { $0.field == c.field }) {
            FieldValue(item: row, field: f, chip: false, look: fieldLook(looks: decorLooks(b.decor), links: p.fieldLinks, tags: p.fieldTags, field: f.field),
                name: "\(strings.itemName(b.name)), \(c.label): \(f.value)")
        } else {
            Text(verbatim: "")
        }
    }
}

/// A chart drawn with Swift Charts (section 11.3). Series and points keep
/// their order; nothing is sorted, summed or filled.
struct ChartView: View {
    @Environment(\.halyardPalette) private var palette
    let item: BlockItem<Components.ChartV1>

    var body: some View {
        let p = item.props
        let series = Array(p.series.prefix(32))
        VStack(alignment: .leading, spacing: 6) {
            if series.isEmpty || series.allSatisfy({ $0.points.isEmpty }) {
                FieldLines(item: item, fields: p.fields)
            } else {
                chart(chartForm(p.shows, series: series.count), series, p.unit)
                    .frame(minHeight: 180)
                    .accessibilityName(item.name)
                    .accessibilityValue(Text(verbatim: p.fields.map { "\($0.label) \($0.value)" }.joined(separator: ", ")))
            }
        }
    }

    @ViewBuilder
    private func chart(_ kind: ChartForm, _ series: [Components.Series], _ unit: String) -> some View {
        let order = xOrder(series)
        switch kind {
        case .pie:
            let points = (series.first?.points ?? []).prefix(1000).filter { $0.y > 0 }
            Chart(Array(points.enumerated()), id: \.offset) { _, pt in
                SectorMark(angle: .value(unit.isEmpty ? "Value" : unit, pt.y), innerRadius: .ratio(0.5), angularInset: 1)
                    .foregroundStyle(by: .value("Category", pt.x))
            }
            .chartForegroundStyleScale(domain: categories(points), range: categories(points).indices.map { palette.series($0, tone: "neutral") })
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
            .chartForegroundStyleScale(domain: series.map(\.label), range: seriesColors(series))
            .chartLegend(position: .bottom) { SeriesLegend(series: series, looks: looks) }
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
            .chartForegroundStyleScale(domain: series.map(\.label), range: seriesColors(series))
            .chartLegend(position: .bottom) { SeriesLegend(series: series, looks: looks) }
        }
    }

    /// The pie's categories in first-seen order.
    private func categories(_ points: [Components.Point]) -> [String] {
        var seen = Set<String>()
        return points.map(\.x).filter { seen.insert($0).inserted }
    }

    /// looks@1 keyed by series label (vocabulary 8).
    private var looks: [Components.Look] { decorLooks(item.block.decor) }

    private func seriesColors(_ series: [Components.Series]) -> [Color] {
        series.enumerated().map { i, s in seriesColor(looks, s.label, i, palette) }
    }

    /// The x values in first-seen order across series.
    private func xOrder(_ series: [Components.Series]) -> [String] {
        var seen = Set<String>()
        var out: [String] = []
        for s in series { for p in s.points.prefix(1000) where seen.insert(p.x).inserted { out.append(p.x) } }
        return out
    }
}

/// The form a client draws a chart@1 in (vocabulary 11.3).
enum ChartForm: Equatable {
    case bar, stacked, pie, line
}

/// The form for a chart's `shows` and its number of series: bars to
/// compare, a line for a trend, and for parts a pie of one series or
/// stacked bars of more.
func chartForm(_ shows: Components.ChartV1.ShowsValue, series: Int) -> ChartForm {
    switch shows {
    case .trend: .line
    case .parts: series <= 1 ? .pie : .stacked
    case .compare: .bar
    }
}

/// The tone looks@1 gives a series or node by key, or neutral (vocabulary 8).
func lookTone(_ looks: [Components.Look], _ key: String) -> String {
    if case .tone(let t) = valueLook(looks, key) { return t.rawValue }
    return "neutral"
}

/// The colour of series i with label key: its looks@1 tone when not
/// neutral, else its swatch, else slot i + 1.
func seriesColor(_ looks: [Components.Look], _ key: String, _ i: Int, _ palette: Palette) -> Color {
    switch valueLook(looks, key) {
    case .tone(let t): palette.tone(t).mark
    case .swatch(let c): palette.swatch(c)?.mark ?? palette.series(i, tone: "neutral")
    default: palette.series(i, tone: "neutral")
    }
}

/// A chart legend: each series' colour, its tone icon unless neutral, and
/// its name.
struct SeriesLegend: View {
    @Environment(\.halyardPalette) private var palette
    let series: [Components.Series]
    let looks: [Components.Look]

    var body: some View {
        HStack(spacing: 12) {
            ForEach(Array(series.enumerated()), id: \.offset) { i, s in
                HStack(spacing: 4) {
                    Circle().fill(seriesColor(looks, s.label, i, palette)).frame(width: 8, height: 8)
                    ToneIcon(tone: lookTone(looks, s.label))
                    Text(verbatim: s.label)
                }
            }
        }
        .font(.caption)
        .foregroundStyle(.secondary)
    }
}
