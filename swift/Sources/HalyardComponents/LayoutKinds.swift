import Halyard
import HalyardUI
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

// The layout kinds of vocabulary 16: stack@1, grid@1 and split@1, with
// the weight@1 and span@1 decorations of their children. The class comes
// from the width the markup is drawn in, never from the screen or the
// server. Nothing here reorders children: cells are in block order and
// rows fill in reading order.

/// A layout size class, smallest first (vocabulary 16).
enum SizeClass: Int, CaseIterable, Comparable {
    case slim, compact, medium, expanded, wide

    var name: String { ["slim", "compact", "medium", "expanded", "wide"][rawValue] }

    /// The class of an area that is width dp wide.
    init(width: CGFloat) {
        var c = 0
        for cut in [360.0, 600, 840, 1200] where width >= cut { c += 1 }
        self = SizeClass(rawValue: c)!
    }

    static func < (a: SizeClass, b: SizeClass) -> Bool { a.rawValue < b.rawValue }
}

/// The value of raw for class c: raw itself when valid, else, from an
/// object per class, the largest class sent at or below c, else the
/// smallest sent. Unknown names and invalid values are ignored.
func resolveClass<T>(_ raw: JSONValue?, _ c: SizeClass, _ valid: (JSONValue) -> T?) -> T? {
    guard let raw else { return nil }
    if let v = valid(raw) { return v }
    guard case .object(let obj) = raw else { return nil }
    let sent = SizeClass.allCases.map { cls in obj[cls.name].flatMap(valid) }
    for i in stride(from: c.rawValue, through: 0, by: -1) { if let v = sent[i] { return v } }
    return sent.compactMap { $0 }.first
}

/// A layout count or weight: an integer from 1 to 12.
func layoutCount(_ v: JSONValue) -> Int? {
    guard case .number(let n) = v, n == n.rounded(), n >= 1, n <= 12 else { return nil }
    return Int(n)
}

/// A direction: "row" or "column".
func layoutAxis(_ v: JSONValue) -> String? {
    guard case .string(let s) = v, s == "row" || s == "column" else { return nil }
    return s
}

/// A count from raw for class c; 1 when nothing applies.
func countFor(_ raw: JSONValue?, _ c: SizeClass) -> Int { resolveClass(raw, c, layoutCount) ?? 1 }

private func decorProp(_ decor: [Decoration]?, _ name: String, _ prop: String) -> JSONValue? {
    decor?.first { $0.name == name }?.props?[prop]
}

/// The weight@1 share of a child: 1 to 12, else 1.
func weightOf(_ decor: [Decoration]?) -> Int {
    decorProp(decor, "halyard-components.weight@1", "grow").flatMap(layoutCount) ?? 1
}

/// The span@1 columns of a grid child for class c, before clamping.
func spanOf(_ decor: [Decoration]?, _ c: SizeClass) -> Int {
    countFor(decorProp(decor, "halyard-components.span@1", "cols"), c)
}

/// The layout kinds.
enum LayoutKind: Equatable { case stack, grid, split }

/// Where one child goes: 0-based column and row, and the tracks it covers.
struct LayoutCell: Equatable {
    var column: Int
    var row: Int
    var span = 1
    var rowSpan = 1
}

/// A layout for one width: the share of each column track and a cell per
/// child, in block order. One track means the children stack.
struct LayoutPlan: Equatable {
    var tracks: [Int]
    var cells: [LayoutCell]

    static func column(_ n: Int) -> LayoutPlan {
        LayoutPlan(tracks: [1], cells: (0..<n).map { LayoutCell(column: 0, row: $0) })
    }
}

/// The plan of layout markup of kind for an area width wide (vocabulary
/// 16). It reads only the width, the raw props and the decorations of the
/// direct children, never their content. minCell is the narrowest a grid
/// cell may be, spacing the gap between cells.
func planLayout(_ kind: LayoutKind, props: Props?, width: CGFloat, minCell: CGFloat = 160, spacing: CGFloat = 16, children: [[Decoration]?]) -> LayoutPlan {
    let n = children.count
    // An area with no finite width, such as inside an HStack, stacks.
    guard width.isFinite, width >= 0 else { return .column(n) }
    let cls = SizeClass(width: width)
    switch kind {
    case .stack:
        guard n > 1, resolveClass(props?["axis"], cls, layoutAxis) == "row" else { return .column(n) }
        return LayoutPlan(tracks: children.map(weightOf), cells: (0..<n).map { LayoutCell(column: $0, row: 0) })
    case .split:
        guard n > 1, cls >= .expanded else { return .column(n) }
        // The aside is one column; its share is the largest weight in it.
        let aside = children.dropFirst().map(weightOf).max() ?? 1
        var cells = [LayoutCell(column: 0, row: 0, rowSpan: n - 1)]
        cells += (1..<n).map { LayoutCell(column: 1, row: $0 - 1) }
        return LayoutPlan(tracks: [weightOf(children[0]), aside], cells: cells)
    case .grid:
        let fit = Int(min(12, max(1, ((width + spacing) / max(1, minCell + spacing)).rounded(.down))))
        let cols = max(1, min(countFor(props?["cols"], cls), fit))
        var cells: [LayoutCell] = []
        var row = 0, used = 0
        for d in children {
            let span = min(spanOf(d, cls), cols)
            if used + span > cols { row += 1; used = 0 }
            cells.append(LayoutCell(column: used, row: row, span: span))
            used += span
        }
        return LayoutPlan(tracks: Array(repeating: 1, count: cols), cells: cells)
    }
}

/// The narrowest a grid cell may be: 160 points, scaled with Dynamic Type.
@MainActor func minimumCellWidth() -> CGFloat {
    #if canImport(UIKit)
    UIFontMetrics.default.scaledValue(for: 160)
    #else
    160
    #endif
}

/// A SwiftUI Layout for layout markup: places its subviews, one per child
/// in block order, by planLayout for the width it is offered. Nested
/// layout markup gets the width of its cell, so it takes its own class.
struct MarkupLayout: Layout {
    var kind: LayoutKind
    var props: Props?
    var decor: [[Decoration]?]
    var minCell: CGFloat = 160
    var spacing: CGFloat = 16

    init(kind: LayoutKind, props: Props?, decor: [[Decoration]?], minCell: CGFloat = 160, spacing: CGFloat = 16) {
        self.kind = kind
        self.props = props
        self.decor = decor
        self.minCell = minCell
        self.spacing = spacing
    }

    /// The layout of placed markup: its raw props and its children's
    /// decorations, with the minimum cell scaled for Dynamic Type.
    @MainActor init<P>(_ kind: LayoutKind, _ item: PlaceItem<P>) {
        self.init(kind: kind, props: item.markup.props, decor: item.children.map { $0.block?.decor ?? $0.markup?.decor },
                  minCell: minimumCellWidth())
    }

    private func frames(width: CGFloat, subviews: Subviews) -> (rects: [CGRect], size: CGSize) {
        // A child the server sent no decorations for counts as undecorated.
        let ds = (0..<subviews.count).map { $0 < decor.count ? decor[$0] : nil }
        let plan = planLayout(kind, props: props, width: width, minCell: minCell, spacing: spacing, children: ds)
        return cellFrames(plan, width: width, spacing: spacing) { i, w in
            subviews[i].sizeThatFits(ProposedViewSize(width: w, height: nil)).height
        }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard !subviews.isEmpty else { return .zero }
        if let w = proposal.width, w.isFinite { return frames(width: w, subviews: subviews).size }
        // Without a finite offered width, one column as wide as the widest
        // child. The class never comes from the children's content.
        let width = subviews.map { $0.sizeThatFits(.unspecified).width }.max() ?? 0
        let plan = LayoutPlan.column(subviews.count)
        return cellFrames(plan, width: width, spacing: spacing) { i, w in
            subviews[i].sizeThatFits(ProposedViewSize(width: w, height: nil)).height
        }.size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let f = frames(width: bounds.width, subviews: subviews)
        for (i, r) in f.rects.enumerated() {
            subviews[i].place(at: CGPoint(x: bounds.minX + r.minX, y: bounds.minY + r.minY), anchor: .topLeading,
                              proposal: ProposedViewSize(width: r.width, height: r.height))
        }
    }
}

/// The frame of each cell of plan in an area width wide, in block order,
/// and the size of the whole. height gives a child's height at a width.
/// Single-row cells set their row's height; a cell over several rows
/// grows its last row when it needs more.
func cellFrames(_ plan: LayoutPlan, width: CGFloat, spacing: CGFloat, height: (Int, CGFloat) -> CGFloat) -> (rects: [CGRect], size: CGSize) {
    let total = CGFloat(plan.tracks.reduce(0, +))
    let free = max(0, width - spacing * CGFloat(plan.tracks.count - 1))
    let widths = plan.tracks.map { free * CGFloat($0) / total }
    var xs: [CGFloat] = []
    var x: CGFloat = 0
    for w in widths { xs.append(x); x += w + spacing }
    let rows = plan.cells.map { $0.row + $0.rowSpan }.max() ?? 0
    var heights = Array(repeating: CGFloat(0), count: rows)
    let cw = plan.cells.map { c in widths[c.column..<(c.column + c.span)].reduce(0, +) + spacing * CGFloat(c.span - 1) }
    let ch = cw.indices.map { height($0, cw[$0]) }
    for (i, c) in plan.cells.enumerated() where c.rowSpan == 1 { heights[c.row] = max(heights[c.row], ch[i]) }
    for (i, c) in plan.cells.enumerated() where c.rowSpan > 1 {
        let have = heights[c.row..<(c.row + c.rowSpan)].reduce(0, +) + spacing * CGFloat(c.rowSpan - 1)
        if ch[i] > have { heights[c.row + c.rowSpan - 1] += ch[i] - have }
    }
    var ys: [CGFloat] = []
    var y: CGFloat = 0
    for h in heights { ys.append(y); y += h + spacing }
    let rects = plan.cells.enumerated().map { i, c in CGRect(x: xs[c.column], y: ys[c.row], width: cw[i], height: ch[i]) }
    return (rects, CGSize(width: width, height: max(0, y - spacing)))
}
