import HalyardUI
import SwiftUI

/// Rank nodes along the direction of travel. Back edges and self loops
/// share the outside gutter instead of creating additional ranks.
struct WorkshopGraph {
    struct Link {
        let source: Components.Vertex
        let target: Components.Vertex
        let label: String
        let route: [CGPoint]
        let badge: CGPoint
    }

    let nodes: [Components.Vertex]
    let frames: [String: CGRect]
    let links: [Link]
    let size: CGSize

    init(_ p: Components.DiagramV1, vertical: Bool, scale: CGFloat = 1) {
        var index: [String: Components.Vertex] = [:]
        let vertices = p.nodes.prefix(100).filter { node in
            guard !node.id.isEmpty, index[node.id] == nil else { return false }
            index[node.id] = node
            return true
        }
        let edges = p.edges.prefix(300).filter { index[$0.from] != nil && index[$0.to] != nil }
        let outgoing = Dictionary(grouping: edges, by: \.from)
        let incoming = Dictionary(grouping: edges, by: \.to)
        var seen = Set<String>()
        var order: [String] = []
        func visit(_ id: String) {
            guard seen.insert(id).inserted else { return }
            for edge in outgoing[id] ?? [] { visit(edge.to) }
            order.append(id)
        }
        for node in vertices { visit(node.id) }
        var rank: [String: Int] = [:]
        for id in order.reversed() {
            rank[id] = 1 + ((incoming[id] ?? []).compactMap { rank[$0.from] }.max() ?? -1)
        }

        // Work in (along, across) coordinates so narrow views can run top to bottom.
        let length: CGFloat = vertical ? 104 : 156
        let breadth: CGFloat = vertical ? 174 : 104
        func point(_ along: CGFloat, _ across: CGFloat) -> CGPoint {
            CGPoint(x: (vertical ? across : along) * scale, y: (vertical ? along : across) * scale)
        }
        func dimensions(_ along: CGFloat, _ across: CGFloat) -> CGSize {
            let p = point(along, across)
            return CGSize(width: p.x, height: p.y)
        }
        var offsets: [Int: CGFloat] = [:]
        var boxes: [String: CGRect] = [:]
        for node in vertices {
            let column = rank[node.id] ?? 0
            let offset = offsets[column] ?? 24
            let extent = max(breadth, CGFloat(incoming[node.id]?.count ?? 0) * 32)
            boxes[node.id] = CGRect(x: 44 + CGFloat(column) * (length + 72), y: offset, width: length, height: extent)
            offsets[column] = offset + extent + 18
        }
        var ports: [String: Int] = [:]
        var connections: [Link] = []
        for edge in edges {
            guard let a = boxes[edge.from], let b = boxes[edge.to],
                  let from = index[edge.from], let to = index[edge.to] else { continue }
            let port = ports[edge.to, default: 0]
            ports[edge.to] = port + 1
            let end = b.minY + b.height * (CGFloat(port) + 0.5) / CGFloat(incoming[edge.to]?.count ?? 1)
            var route = [point(a.maxX, a.midY), point(a.maxX + 18, a.midY)]
            if b.minX == a.maxX + 72 {
                route.append(point(a.maxX + 18, end))
            } else {
                route += [point(a.maxX + 18, 9), point(b.minX - 40, 9), point(b.minX - 40, end)]
            }
            route.append(point(b.minX, end))
            connections.append(Link(source: from, target: to, label: edge.label, route: route, badge: point(b.minX - 23, end)))
        }
        nodes = Array(vertices)
        frames = boxes.mapValues { CGRect(origin: point($0.minX, $0.minY), size: dimensions($0.width, $0.height)) }
        links = connections
        size = dimensions((boxes.values.map(\.maxX).max() ?? 0) + 20, offsets.values.max() ?? 0)
    }
}

struct WorkshopDiagram: View {
    let item: BlockItem<Components.DiagramV1>
    @Environment(\.halyardStrings) private var strings
    @Environment(\.halyardPalette) private var palette
    @ScaledMetric private var unit: CGFloat = 1
    @State private var width: CGFloat = 0

    var body: some View {
        let vertical = width < 500 * unit
        let graph = WorkshopGraph(item.props, vertical: vertical, scale: unit)
        VStack(alignment: .leading, spacing: 10) {
            NameText(item.name).font(.headline)
            if !graph.nodes.isEmpty {
                ScrollView(.horizontal) {
                    drawing(graph, vertical: vertical)
                        .frame(width: graph.size.width, height: graph.size.height)
                        .frame(minWidth: width)
                }
                .background(.quaternary.opacity(0.35), in: RoundedRectangle(cornerRadius: 12))
            }
            if !graph.links.isEmpty {
                Text(verbatim: strings(.connections)).font(.subheadline.bold())
                ForEach(Array(graph.links.enumerated()), id: \.offset) { i, link in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        badge(i)
                        Text(verbatim: "\(link.source.label) → \(link.target.label)")
                        if !link.label.isEmpty { Text(verbatim: link.label).foregroundStyle(.secondary) }
                    }.font(.callout).accessibilityElement(children: .combine)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    }

    private func badge(_ index: Int) -> some View {
        let colors = palette.tone(.info)
        return Text(verbatim: String(index + 1)).font(.caption.bold()).minimumScaleFactor(0.6).lineLimit(1)
            .frame(width: 24 * unit, height: 24 * unit)
            .foregroundStyle(colors.text).background(colors.background, in: Circle())
            .overlay { Circle().strokeBorder(colors.mark) }
    }

    private func drawing(_ graph: WorkshopGraph, vertical: Bool) -> some View {
        ZStack(alignment: .topLeading) {
            Path { path in
                for link in graph.links {
                    path.addLines(link.route)
                    if let tip = link.route.last {
                        let dx = vertical ? 4 * unit : 7 * unit
                        let dy = vertical ? 7 * unit : 4 * unit
                        path.addLines([CGPoint(x: tip.x - dx, y: tip.y - dy), tip,
                                       CGPoint(x: tip.x + (vertical ? dx : -dx), y: tip.y + (vertical ? -dy : dy))])
                    }
                }
            }.stroke(.secondary, style: StrokeStyle(lineWidth: 1.5, lineCap: .round, lineJoin: .round))
            ForEach(Array(graph.links.enumerated()), id: \.offset) { i, link in
                badge(i).position(link.badge).accessibilityHidden(true)
            }
            ForEach(graph.nodes, id: \.id) { node in
                if let rect = graph.frames[node.id] {
                    let colors = palette.tone(node.region.isEmpty ? .neutral : .info)
                    VStack(spacing: 4) {
                        if !node.region.isEmpty { Text(verbatim: node.region).font(.caption.bold()).lineLimit(1) }
                        Text(verbatim: node.label).font(.headline).lineLimit(2)
                        if !node.detail.isEmpty { Text(verbatim: node.detail).font(.caption).lineLimit(2) }
                    }
                    .multilineTextAlignment(.center).minimumScaleFactor(0.75).padding(6)
                    .frame(width: rect.width, height: rect.height)
                    .foregroundStyle(colors.text).background(colors.background, in: RoundedRectangle(cornerRadius: 12))
                    .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(colors.mark.opacity(0.6)) }
                    .accessibilityElement(children: .combine)
                    .position(x: rect.midX, y: rect.midY)
                }
            }
        }
    }
}
