import Halyard
import HalyardUI
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

// The layout kinds of vocabulary 16: stack@1 and grid@1, with the grow@1
// and colspan@1 decorations of their children. The class comes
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

/// The grow@1 share of a child: 1 to 12, else 1. For a block 0 is kept:
/// a content-sized block (vocabulary 16). On markup 0 reads as 1.
func weightOf(_ decor: [Decoration]?, block: Bool = false) -> Int {
    let raw = decorProp(decor, Components.GrowV1.typeName, "grow")
    if block, case .number(let n)? = raw, n == 0 { return 0 }
    return raw.flatMap(layoutCount) ?? 1
}

/// The colspan@1 columns of a grid child, or of a dashboard group, for
/// class c, before clamping.
func spanOf(_ decor: [Decoration]?, _ c: SizeClass) -> Int {
    countFor(decorProp(decor, Components.ColspanV1.typeName, "cols"), c)
}

/// The layout kinds.
enum LayoutKind: Equatable { case stack, grid }

/// Where one child goes: 0-based column and row, and the tracks it covers.
struct LayoutCell: Equatable {
    var column: Int
    var row: Int
    var span = 1
}

/// A layout for one width: the share of each column track and a cell per
/// child, in block order. One track means the children stack. A track of
/// share 0 holds a content-sized block.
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
/// cell may be, spacing the gap between cells. blocks says which children
/// are blocks: only a block can be content-sized.
func planLayout(_ kind: LayoutKind, props: Props?, width: CGFloat, minCell: CGFloat = 160, spacing: CGFloat = 16, children: [[Decoration]?], blocks: [Bool] = []) -> LayoutPlan {
    let n = children.count
    // An area with no finite width, such as inside an HStack, stacks.
    guard width.isFinite, width >= 0 else { return .column(n) }
    let cls = SizeClass(width: width)
    switch kind {
    case .stack:
        if props?["workshop"] == .bool(true), (2...3).contains(n) {
            let shares = n == 3 ? [2, 5, 3] : [1, 3]
            let available = width - spacing * CGFloat(n - 1)
            guard available >= max(200, minCell) * CGFloat(n == 3 ? 5 : 4) else { return .column(n) }
            return LayoutPlan(tracks: shares, cells: (0..<n).map { LayoutCell(column: $0, row: 0) })
        }
        // One child in a row is a full line too, unless it is content-sized.
        guard n > 0, resolveClass(props?["axis"], cls, layoutAxis) == "row" else { return .column(n) }
        let tracks = children.indices.map { weightOf(children[$0], block: $0 < blocks.count && blocks[$0]) }
        return LayoutPlan(tracks: tracks, cells: (0..<n).map { LayoutCell(column: $0, row: 0) })
    case .grid:
        let fit = Int(min(12, max(1, ((width + spacing) / max(1, minCell + spacing)).rounded(.down))))
        let limit = props?["proportional"] == .bool(true) ? 12 : fit
        let cols = max(1, min(countFor(props?["cols"], cls), limit))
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
    /// Which children are blocks, in block order.
    var blocks: [Bool] = []
    var minCell: CGFloat = 160
    var spacing: CGFloat = 16

    init(kind: LayoutKind, props: Props?, decor: [[Decoration]?], blocks: [Bool] = [], minCell: CGFloat = 160, spacing: CGFloat = 16) {
        self.kind = kind
        self.props = props
        self.decor = decor
        self.blocks = blocks
        self.minCell = minCell
        self.spacing = spacing
    }

    /// The layout of placed markup: its raw props and its children's
    /// decorations, with the minimum cell scaled for Dynamic Type.
    @MainActor init<P>(_ kind: LayoutKind, _ item: PlaceItem<P>) {
        self.init(kind: kind, props: item.markup.props, decor: item.children.map { $0.block?.decor ?? $0.markup?.decor },
                  blocks: item.children.map { $0.block != nil }, minCell: minimumCellWidth())
    }

    private func frames(width: CGFloat, subviews: Subviews) -> (rects: [CGRect], size: CGSize) {
        // A child the server sent no decorations for counts as undecorated.
        let ds = (0..<subviews.count).map { $0 < decor.count ? decor[$0] : nil }
        let plan = planLayout(kind, props: props, width: width, minCell: minCell, spacing: spacing, children: ds, blocks: blocks)
        return cellFrames(plan, width: width, spacing: spacing, ideal: { subviews[$0].sizeThatFits(.unspecified).width }) { i, w in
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
/// grows its last row when it needs more. A track of share 0 is as wide
/// as ideal gives for its child, at most the share of weight 1; the other
/// tracks share the rest.
func cellFrames(_ plan: LayoutPlan, width: CGFloat, spacing: CGFloat, ideal: (Int) -> CGFloat = { _ in 0 }, height: (Int, CGFloat) -> CGFloat) -> (rects: [CGRect], size: CGSize) {
    let free = max(0, width - spacing * CGFloat(plan.tracks.count - 1))
    // The share of weight 1, with content-sized tracks counted as 1.
    let one = free / CGFloat(max(1, plan.tracks.reduce(0) { $0 + max($1, 1) }))
    var widths = plan.tracks.indices.map { plan.tracks[$0] == 0 ? min(max(0, ideal($0)), one) : 0 }
    let rest = max(0, free - widths.reduce(0, +))
    let grow = CGFloat(plan.tracks.reduce(0, +))
    for (i, t) in plan.tracks.enumerated() where t > 0 { widths[i] = rest * CGFloat(t) / grow }
    var xs: [CGFloat] = []
    var x: CGFloat = 0
    for w in widths { xs.append(x); x += w + spacing }
    let rows = plan.cells.map { $0.row + 1 }.max() ?? 0
    var heights = Array(repeating: CGFloat(0), count: rows)
    let cw = plan.cells.map { c in widths[c.column..<(c.column + c.span)].reduce(0, +) + spacing * CGFloat(c.span - 1) }
    let ch = cw.indices.map { height($0, cw[$0]) }
    for (i, c) in plan.cells.enumerated() { heights[c.row] = max(heights[c.row], ch[i]) }
    var ys: [CGFloat] = []
    var y: CGFloat = 0
    for h in heights { ys.append(y); y += h + spacing }
    let rects = plan.cells.enumerated().map { i, c in CGRect(x: xs[c.column], y: ys[c.row], width: cw[i], height: ch[i]) }
    return (rects, CGSize(width: width, height: max(0, y - spacing)))
}
