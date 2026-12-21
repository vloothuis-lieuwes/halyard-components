import Halyard
import HalyardUI
import SwiftUI

/// A snapshot of the server's board. Selection is local, placement is not.
struct WorkshopModel {
    let cards: [Components.Card]
    let targets: [Components.Destination]
    let matrix: Components.MatrixV1?
    let pool: Bool
    let move: String
    let waiting: String
    let targetIDs: Set<String>

    init(_ p: Components.ClustersV1) {
        cards = Array(p.items.prefix(200))
        targets = Array(p.groups.prefix(50))
        matrix = nil
        pool = p.pool
        move = p.move
        waiting = p.waiting
        targetIDs = Set(targets.map(\.id))
    }

    init(_ p: Components.MatrixV1) {
        cards = Array(p.items.prefix(200))
        targets = Array(p.cells.prefix(81))
        matrix = p
        pool = false
        move = p.move
        waiting = p.waiting
        targetIDs = Set(targets.map(\.id))
    }

    var valid: Bool {
        if let m = matrix {
            guard (1...9).contains(m.columns.count), (1...9).contains(m.rows.count),
                  m.cells.count == m.columns.count * m.rows.count else { return false }
        }
        func unique(_ ids: [String]) -> Bool { !ids.contains("") && Set(ids).count == ids.count }
        return unique(cards.map(\.id)) && unique(targets.map(\.id))
    }

    func destination(_ card: Components.Card) -> String {
        targetIDs.contains(card.destination) ? card.destination : ""
    }

    func placement(_ id: String, to target: String) -> Props? {
        guard valid, !move.isEmpty, let card = cards.first(where: { $0.id == id }),
              target != destination(card), target.isEmpty || targetIDs.contains(target) else { return nil }
        return ["item": .string(id), "destination": .string(target)]
    }
}

struct WorkshopBoard<P>: View {
    @Environment(\.halyardAccent) private var accent
    @Environment(\.halyardStrings) private var strings
    @Environment(\.halyardPalette) private var palette
    let item: BlockItem<P>
    let board: WorkshopModel
    @State private var selected = ""
    @State private var dragPrefix = UUID().uuidString + "/"
    @State private var highlighted: String?
    @State private var submitting = false
    @State private var width: CGFloat = 0
    @ScaledMetric private var cellWidth: CGFloat = 120

    private var move: Action? {
        item.actions.first {
            !board.move.isEmpty && $0.id == ID(board.move) && $0.scope.level == "block" &&
            $0.kind == "submit" && ($0.formID ?? "").isEmpty
        }
    }

    private var waiting: String { board.waiting.isEmpty ? strings(.unplaced) : board.waiting }
    private var selection: Components.Card? { board.cards.first { $0.id == selected } }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NameText(item.name).font(.headline)
            if !board.valid {
                Text(verbatim: strings(.incomplete)).foregroundStyle(.secondary)
                ForEach(Array(board.cards.enumerated()), id: \.offset) { _, c in
                    Text(verbatim: [c.label, c.by, c.detail].filter { !$0.isEmpty }.joined(separator: " · "))
                }
            } else if let matrix = board.matrix {
                let sidebar = width >= cellWidth * 6 ? width * 0.30 : nil
                let layout = sidebar == nil ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) :
                    AnyLayout(HStackLayout(alignment: .top, spacing: 12))
                layout {
                    grid(matrix, available: width - (sidebar.map { $0 + 12 } ?? 0))
                    waitingPanel.frame(width: sidebar)
                }
            } else if board.pool {
                let layout = width >= cellWidth * 4 ? AnyLayout(HStackLayout(alignment: .top, spacing: 12)) :
                    AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
                layout {
                    VStack { ForEach(board.targets, id: \.id) { zone($0) } }
                    waitingPanel
                }
            } else {
                waitingPanel
                let count = max(1, min(board.targets.count, Int(width / (cellWidth * 1.65))))
                let columns = Array(repeating: GridItem(.flexible(), spacing: 12, alignment: .top), count: count)
                LazyVGrid(columns: columns, spacing: 12) {
                    ForEach(board.targets, id: \.id) { zone($0) }
                }
            }
            ForEach(item.actions.filter { $0.id != move?.id }) { action in
                Button { item.perform(action) } label: { Text(verbatim: action.label) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    }

    private var waitingPanel: some View {
        VStack(alignment: .leading, spacing: 8) {
            zone(nil)
            details
        }
    }

    private func grid(_ m: Components.MatrixV1, available: CGFloat) -> some View {
        let rowWidth = cellWidth * 0.6
        let n = CGFloat(m.columns.count)
        let size = max(cellWidth, (available - rowWidth - 8 * n) / n)
        return VStack(alignment: .leading, spacing: 6) {
            HStack {
                if !m.y.isEmpty { Label { Text(verbatim: m.y) } icon: { Image(systemName: "arrow.up") } }
                Spacer()
                if !m.x.isEmpty {
                    Text(verbatim: m.x)
                    Image(systemName: "arrow.right")
                }
            }.font(.subheadline.bold())
            ScrollView(.horizontal) {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(m.rows.indices, id: \.self) { row in
                        MatrixRow(labelWidth: rowWidth, cellWidth: size) {
                            Text(verbatim: m.rows[row]).frame(width: rowWidth, alignment: .trailing)
                            ForEach(m.columns.indices, id: \.self) { column in
                                zone(m.cells[row * m.columns.count + column]).frame(width: size)
                            }
                        }
                    }
                    HStack(spacing: 8) {
                        Color.clear.frame(width: rowWidth, height: 1)
                        ForEach(m.columns.indices, id: \.self) { i in Text(verbatim: m.columns[i]).frame(width: size) }
                    }
                }
                .font(.caption.weight(.medium)).padding(.bottom, 6)
            }
        }
    }

    @ViewBuilder private func zone(_ target: Components.Destination?) -> some View {
        let key = target?.id ?? ""
        let cards = board.cards.filter { board.destination($0) == key }
        let title = target?.label ?? waiting
        let tone = palette.tone(target?.tone ?? "")
        let cell = board.matrix != nil && target != nil
        let panel = VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                ToneIcon(tone: target?.tone ?? "")
                Text(verbatim: title).font(.caption.bold()).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if let action = move, let card = selection, board.destination(card) != key {
                    Button { place(card.id, key) } label: {
                        Image(systemName: "arrow.down.circle.fill").font(.title3).frame(minWidth: 28, minHeight: 28)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(verbatim: [action.label, card.label, title].joined(separator: " · ")))
                    .disabled(submitting)
                } else if !cell { Text(verbatim: String(cards.count)).font(.caption.monospacedDigit()) }
            }.foregroundStyle(tone.text)
            if let card = selection, cell { votes(card, key) }
            if cell || (target != nil && !board.pool) {
                ForEach(cards, id: \.id) { cardView($0) }
            } else if !cards.isEmpty {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: cellWidth), alignment: .top)], spacing: 8) {
                    ForEach(cards, id: \.id) { cardView($0) }
                }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(10)
        .frame(maxWidth: .infinity, minHeight: cell ? 108 : 52, alignment: .topLeading)
        .frame(maxHeight: cell ? .infinity : nil, alignment: .topLeading)
        .background(tone.background, in: RoundedRectangle(cornerRadius: 12))
        .overlay {
            RoundedRectangle(cornerRadius: 12).strokeBorder(highlighted == key ? accent : tone.mark.opacity(0.35),
                                                            lineWidth: highlighted == key ? 3 : 1)
        }
        if move != nil && !submitting {
            panel.dropDestination(for: String.self) { values, _ in
                guard values.count == 1, let value = values.first, value.hasPrefix(dragPrefix) else { return false }
                return place(String(value.dropFirst(dragPrefix.count)), key)
            } isTargeted: { over in
                if over { highlighted = key } else if highlighted == key { highlighted = nil }
            }
        } else { panel }
    }

    @ViewBuilder private func cardView(_ card: Components.Card) -> some View {
        let sticky = board.matrix == nil && !board.pool
        let color = palette.slot(sticky ? 6 : 1)
        let active = card.id == selected
        let total = board.matrix?.total ?? 0
        let count = min(card.votes.count, 200)
        let progress = total > 0 ? "\(strings(.votes)) · \(count)/\(total)" : ""
        let shape = RoundedRectangle(cornerRadius: sticky ? 4 : 9)
        let button = Button {
            selected = active ? "" : card.id
        } label: {
            VStack(alignment: .leading, spacing: 5) {
                Text(verbatim: card.label).font(.callout.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                if !card.by.isEmpty { Text(verbatim: card.by).font(.caption) }
                if total > 0 {
                    ProgressView(value: Double(min(count, total)), total: Double(total))
                        .progressViewStyle(.linear).tint(color.mark).controlSize(.small)
                    Text(verbatim: progress).font(.caption2.monospacedDigit())
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(9)
            .frame(maxWidth: .infinity, minHeight: sticky ? 84 : 40, alignment: .topLeading)
            .foregroundStyle(color.text)
            .background(color.background, in: shape)
            .overlay { shape.strokeBorder(active ? accent : color.mark.opacity(0.4), lineWidth: active ? 2 : 1) }
            .shadow(color: .black.opacity(sticky ? 0.13 : 0), radius: 2, y: 2)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: [card.label, card.by].filter { !$0.isEmpty }.joined(separator: ", ")))
        .accessibilityValue(Text(verbatim: progress))
        .accessibilityAddTraits(active ? .isSelected : [])
        if move != nil && !submitting { button.draggable(dragPrefix + card.id) } else { button }
    }

    @ViewBuilder private func votes(_ card: Components.Card, _ cell: String) -> some View {
        let count = card.votes.prefix(200).filter { $0 == cell }.count
        if count > 0 {
            let mine = card.mine == cell
            HStack(spacing: 3) {
                ForEach(0..<min(5, count), id: \.self) { i in
                    if i == 0 && mine { Image(systemName: "person.fill") }
                    else { Circle().frame(width: 7, height: 7) }
                }
                if count > 5 { Text(verbatim: "+\(count - 5)") }
            }
            .font(.caption).foregroundStyle(accent)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: "\(strings(.votes)) \(count)" + (mine ? ", " + strings(.yourVote) : "")))
        }
    }

    @ViewBuilder private var details: some View {
        if let card = selection {
            let current = board.destination(card)
            VStack(alignment: .leading, spacing: 6) {
                Text(verbatim: card.label).font(.headline)
                Text(verbatim: board.targets.first { $0.id == current }?.label ?? waiting).foregroundStyle(.secondary)
                if !card.detail.isEmpty { Text(verbatim: card.detail) }
                if let action = move {
                    Menu {
                        ForEach(board.targets, id: \.id) { d in
                            Button { place(card.id, d.id) } label: { Text(verbatim: d.label) }.disabled(current == d.id)
                        }
                        if !current.isEmpty { Button { place(card.id, "") } label: { Text(verbatim: waiting) } }
                    } label: { Text(verbatim: action.label) }
                    .disabled(submitting)
                }
            }.padding(10).frame(maxWidth: .infinity, alignment: .leading)
            .background(.quaternary.opacity(0.4), in: RoundedRectangle(cornerRadius: 10))
        }
    }

    @discardableResult private func place(_ id: String, _ target: String) -> Bool {
        guard !submitting, let action = move, let values = board.placement(id, to: target) else { return false }
        submitting = true
        Task {
            defer { submitting = false }
            await item.submit(action, values: values)
        }
        return true
    }
}

/// Match the tallest cell, including wrapped labels and any selected vote markers.
private struct MatrixRow: Layout {
    let labelWidth: CGFloat
    let cellWidth: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let height = subviews.indices.map { i in
            subviews[i].sizeThatFits(.init(width: i == 0 ? labelWidth : cellWidth, height: nil)).height
        }.max() ?? 0
        return CGSize(width: labelWidth + CGFloat(subviews.count - 1) * (cellWidth + 8), height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX
        for i in subviews.indices {
            let width = i == 0 ? labelWidth : cellWidth
            subviews[i].place(at: CGPoint(x: x, y: bounds.midY), anchor: .leading,
                              proposal: .init(width: width, height: bounds.height))
            x += width + 8
        }
    }
}
