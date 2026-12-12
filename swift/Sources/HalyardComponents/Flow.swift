import Halyard
import HalyardUI
import SwiftUI

/// A sankey layout (section 11.6): node columns and the edges to draw.
struct FlowLayout: Equatable {
    /// Column of each drawn node, by id.
    var column: [String: Int] = [:]
    /// The edges drawn: both ends are nodes, value above 0, no cycle.
    var edges: [Components.Edge] = []
    var columns: Int { (column.values.max() ?? -1) + 1 }
}

/// Lays out a flow: edges whose end is not a node, whose value is 0 or less,
/// or that close a cycle are dropped; nodes sit in columns by their longest
/// path from a node without incoming edges.
func flowLayout(_ nodes: [Components.Node], _ edges: [Components.Edge]) -> FlowLayout {
    let ids = Set(nodes.prefix(500).map(\.id))
    var kept: [Components.Edge] = []
    var out: [String: [String]] = [:]
    // Adding edges in order, one that would close a cycle is dropped.
    func reaches(_ from: String, _ to: String) -> Bool {
        var seen: Set<String> = []
        var stack = [from]
        while let n = stack.popLast() {
            if n == to { return true }
            if seen.insert(n).inserted { stack += out[n] ?? [] }
        }
        return false
    }
    for e in edges.prefix(2000) where ids.contains(e.from) && ids.contains(e.to) && e.value > 0 && e.from != e.to {
        if reaches(e.to, e.from) { continue }
        kept.append(e)
        out[e.from, default: []].append(e.to)
    }
    var column: [String: Int] = [:]
    // Longest path by relaxing in topological order (Kahn).
    var indegree: [String: Int] = Dictionary(uniqueKeysWithValues: ids.map { ($0, 0) })
    for e in kept { indegree[e.to, default: 0] += 1 }
    var queue = nodes.prefix(500).map(\.id).filter { indegree[$0] == 0 }
    for id in queue { column[id] = 0 }
    while !queue.isEmpty {
        let n = queue.removeFirst()
        for m in out[n] ?? [] {
            column[m] = max(column[m] ?? 0, (column[n] ?? 0) + 1)
            indegree[m]! -= 1
            if indegree[m] == 0 { queue.append(m) }
        }
    }
    return FlowLayout(column: column, edges: kept)
}

/// flow@1: a sankey drawn on a Canvas. Bands follow edge values; the fields
/// list the same data as text for screen readers.
struct FlowView: View {
    @Environment(\.halyardPalette) private var palette
    @Environment(\.halyardStrings) private var strings
    let item: BlockItem<Components.FlowV1>
    @State private var selected: (id: ID, label: String)?

    var body: some View {
        let p = item.props
        let layout = flowLayout(p.nodes, p.edges)
        VStack(alignment: .leading, spacing: 8) {
            NameText(item.name).font(.subheadline.weight(.medium))
                .confirmationDialog(Text(verbatim: selected?.label ?? ""),
                    isPresented: Binding(get: { selected != nil }, set: { if !$0 { selected = nil } }),
                    presenting: selected) { node in
                    ForEach(item.actions(of: node.id)) { a in
                        Button { item.perform(a, subject: node.id) } label: { Text(verbatim: a.label) }
                    }
                }
            GeometryReader { geo in
                Canvas { ctx, size in draw(ctx, size, p.nodes, layout) }
                    .contentShape(Rectangle())
                    .onTapGesture { at in select(at, geo.size, p.nodes, layout) }
            }
                .frame(minHeight: 220)
                .accessibilityName(item.name)
                .accessibilityValue(Text(verbatim: p.fields.map { "\($0.label) \($0.value)" }.joined(separator: ", ")))
        }
    }

    /// Selecting a node selects the block with the node's id, so its actions apply (section 14).
    private func select(_ at: CGPoint, _ size: CGSize, _ nodes: [Components.Node], _ layout: FlowLayout) {
        let frames = nodeFrames(size, nodes, layout).frames
        guard let hit = frames.first(where: { $0.value.insetBy(dx: -8, dy: -4).contains(at) }) else { return }
        let id = ID(hit.key)
        guard item.hasBlock(id) else { return }
        let actions = item.actions(of: id)
        let nav = actions.first { $0.kind != "submit" && !($0.to ?? "").isEmpty }
        if let nav, actions.count == 1 {
            item.perform(nav, subject: id)
        } else if !actions.isEmpty {
            let n = nodes.first { $0.id == hit.key }
            // A node without a label is named by the neutral word, never its id (core 3).
            selected = (id, strings.itemName(n?.label))
        }
    }

    private func nodeFrames(_ size: CGSize, _ nodes: [Components.Node], _ layout: FlowLayout)
        -> (frames: [String: CGRect], scale: CGFloat, total: (String) -> Double)
    {
        let cols = max(layout.columns, 1)
        let nodeWidth: CGFloat = 12
        let gap: CGFloat = 14
        let labelRoom: CGFloat = 90
        let usable = max(size.width - nodeWidth - labelRoom, 1)
        let drawn = nodes.prefix(500).filter { layout.column[$0.id] != nil }
        let total: (String) -> Double = { id in
            max(layout.edges.filter { $0.from == id }.reduce(0) { $0 + $1.value },
                layout.edges.filter { $0.to == id }.reduce(0) { $0 + $1.value })
        }
        var scale = CGFloat.infinity
        for c in 0..<cols {
            let inCol = drawn.filter { layout.column[$0.id] == c }
            let sum = inCol.reduce(0.0) { $0 + total($1.id) }
            if sum > 0 { scale = min(scale, (size.height - gap * CGFloat(max(inCol.count - 1, 0))) / CGFloat(sum)) }
        }
        if !scale.isFinite { scale = 1 }
        var frame: [String: CGRect] = [:]
        for c in 0..<cols {
            var y: CGFloat = 0
            let x = cols == 1 ? 0 : CGFloat(c) / CGFloat(cols - 1) * usable
            for n in drawn where layout.column[n.id] == c {
                let h = max(2, CGFloat(total(n.id)) * scale)
                frame[n.id] = CGRect(x: x, y: y, width: nodeWidth, height: h)
                y += h + gap
            }
        }
        return (frame, scale, total)
    }

    private func draw(_ ctx: GraphicsContext, _ size: CGSize, _ nodes: [Components.Node], _ layout: FlowLayout) {
        let (frame, scale, total) = nodeFrames(size, nodes, layout)
        let drawn = nodes.prefix(500).filter { layout.column[$0.id] != nil }
        if layout.edges.isEmpty && drawn.isEmpty { return }
        var outOffset: [String: CGFloat] = [:]
        var inOffset: [String: CGFloat] = [:]
        for e in layout.edges {
            guard let a = frame[e.from], let b = frame[e.to] else { continue }
            let w = CGFloat(e.value) * scale
            let y0 = a.minY + (outOffset[e.from] ?? 0)
            let y1 = b.minY + (inOffset[e.to] ?? 0)
            outOffset[e.from, default: 0] += w
            inOffset[e.to, default: 0] += w
            let x0 = a.maxX, x1 = b.minX, mid = (x0 + x1) / 2
            var band = Path()
            band.move(to: CGPoint(x: x0, y: y0))
            band.addCurve(to: CGPoint(x: x1, y: y1), control1: CGPoint(x: mid, y: y0), control2: CGPoint(x: mid, y: y1))
            band.addLine(to: CGPoint(x: x1, y: y1 + w))
            band.addCurve(to: CGPoint(x: x0, y: y0 + w), control1: CGPoint(x: mid, y: y1 + w), control2: CGPoint(x: mid, y: y0 + w))
            band.closeSubpath()
            let to = nodes.first { $0.id == e.to }
            ctx.fill(band, with: .color(nodeColor(to).opacity(0.25)))
        }
        for n in drawn {
            guard let r = frame[n.id] else { continue }
            ctx.fill(Path(roundedRect: r, cornerRadius: 2), with: .color(nodeColor(n)))
            var text = Text(verbatim: "\(strings.itemName(n.label)) \(Int(total(n.id)))")
            let tone = lookTone(looks, n.id)
            if let icon = Tone(tone).icon {
                text = Text(Image(systemName: icon)).foregroundStyle(palette.tone(tone).mark) + Text(verbatim: " ") + text
            }
            text = text.font(.caption)
            ctx.draw(text, at: CGPoint(x: r.maxX + 4, y: r.midY), anchor: .leading)
        }
    }

    /// looks@1 keyed by node id (vocabulary 8).
    private var looks: [Components.Look] { decorLooks(item.block.decor) }

    /// A node's colour from its look: a tone when not neutral, else its
    /// swatch, else the active tone. A scale does not apply.
    private func nodeColor(_ n: Components.Node?) -> Color {
        guard let n else { return palette.tone(.active).mark }
        switch valueLook(looks, n.id) {
        case .tone(let t): return palette.tone(t).mark
        case .swatch(let c): return palette.swatch(c)?.mark ?? palette.tone(.active).mark
        default: return palette.tone(.active).mark
        }
    }
}
