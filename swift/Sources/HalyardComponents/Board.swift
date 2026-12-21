import Halyard
import HalyardUI
import SwiftUI

/// board@1: lanes of cards, optionally in swimlanes, as columns or a
/// wall. Cards drag between lanes (the drop gesture, with `before` when it
/// orders by hand); every drag also has its menu twin in the card menu.
/// Dragging a selected card drags the selection (spec 6.8): a lane shows
/// "n of m" for the selected cards that may drop there, and a drop sends
/// those cards. A lane's quick add sits at its foot, and the add-column
/// form follows the last lane (vocabulary section 5.1).
struct BoardLens: View {
    let item: LensItem<Components.BoardV1>
    var forms = LaneForms()
    @State private var userCollapsed: [ID: Bool] = [:]
    /// The swimlanes the user opened or closed, by id.
    @State private var swimOpen: [ID: Bool] = [:]
    @Environment(\.horizontalSizeClass) private var size

    var body: some View {
        // Root groups that hold groups are swimlanes; else every root group is a lane (vocabulary 1).
        let groups = swimlanes(item.root) ? lanes(item.root) : []
        Group {
            if !groups.isEmpty {
                ScrollView(.vertical) {
                    LazyVStack(alignment: .leading, spacing: 16) {
                        ForEach(groups, id: \.markup!.id) { g in swimlane(g, first: g.markup?.id == groups.first?.markup?.id) }
                    }
                    .padding()
                }
            } else if item.props.layout == .wall && size != .compact {
                ScrollView(.vertical) {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 280), spacing: 16, alignment: .top)], spacing: 16) {
                        ForEach(lanes(item.root), id: \.markup!.id) { lane in
                            LaneView(item: item, lane: lane, collapsed: binding(lane), scrolls: false, quickAdd: quickAdd(lane))
                                .reviewTarget(lane.markup!.id)
                        }
                        if let f = forms.addColumn { AddColumn(item: item, form: f) }
                    }
                    .padding()
                }
            } else {
                ScrollView(.horizontal) {
                    HStack(alignment: .top, spacing: 16) {
                        ForEach(lanes(item.root), id: \.markup!.id) { lane in
                            LaneView(item: item, lane: lane, collapsed: binding(lane), scrolls: true, quickAdd: quickAdd(lane))
                                .reviewTarget(lane.markup!.id)
                        }
                        if let f = forms.addColumn { AddColumn(item: item, form: f) }
                    }
                    .padding()
                }
            }
        }
        .safeAreaInset(edge: .top) { Notices(problems: item.problems, warnings: item.warnings) }
    }

    private func lanes(_ node: TreeNode) -> [TreeNode] {
        node.children.filter { $0.markup.map { $0.kind == groupType } ?? false }
    }

    private func quickAdd(_ lane: TreeNode) -> LaneForm? {
        lane.markup.flatMap { forms.byLane[$0.id] }
    }

    private func binding(_ lane: TreeNode) -> Binding<Bool> {
        let id = lane.markup!.id
        let initial = Components.GroupV1.decode(lane.markup?.props)?.collapsed ?? false
        return Binding(get: { userCollapsed[id] ?? initial }, set: { userCollapsed[id] = $0 })
    }

    @ViewBuilder
    private func swimlane(_ g: TreeNode, first: Bool) -> some View {
        let m = g.markup!
        let props = Components.GroupV1.decode(m.props)
        // The server suggests the first state; the user's choice is kept.
        let open = swimOpen[m.id] ?? !(props?.collapsed ?? false)
        VStack(alignment: .leading, spacing: 8) {
            // A swimlane heading draws no actions, as on the web.
            Button {
                swimOpen[m.id] = !open
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: open ? "chevron.down" : "chevron.right").font(.caption)
                    ToneDot(tone: decorTone(m.decor))
                    Text(verbatim: m.name ?? "").font(.headline)
                    if let c = props?.count, c >= 0 { Text(verbatim: "\(c)").foregroundStyle(.secondary) }
                    if let s = props?.summary, !s.isEmpty { Text(verbatim: s).font(.caption).foregroundStyle(.secondary) }
                }
            }
            .buttonStyle(.plain)
            .reviewTarget(m.id)
            if open {
                ScrollView(.horizontal) {
                    HStack(alignment: .top, spacing: 16) {
                        ForEach(lanes(g), id: \.markup!.id) { lane in
                            LaneView(item: item, lane: lane, collapsed: binding(lane), scrolls: false, quickAdd: quickAdd(lane))
                                .reviewTarget(lane.markup!.id)
                        }
                        if first, let f = forms.addColumn { AddColumn(item: item, form: f) }
                    }
                }
            }
        }
    }
}

/// One lane: header with tone, label, count, summary and collapse; cards
/// below, then the lane's quick add.
struct LaneView: View {
    @Environment(\.halyardAccent) private var accent
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.BoardV1>
    let lane: TreeNode
    @Binding var collapsed: Bool
    let scrolls: Bool
    var quickAdd: LaneForm? = nil
    @State private var targeted = false

    var body: some View {
        let m = lane.markup!
        let props = Components.GroupV1.decode(m.props)
        let tone = decorTone(m.decor)
        let cards = blocks(lane)
        Group {
            if collapsed {
                VStack(spacing: 8) {
                    Button { collapsed = false } label: { Image(systemName: "chevron.right") }
                        .buttonStyle(.borderless)
                        .accessibilityLabel(Text(verbatim: strings.open(strings.itemName(m.name))))
                    ToneDot(tone: tone)
                    Text(verbatim: m.name ?? "").font(.headline).fixedSize().rotationEffect(.degrees(90)).frame(width: 24, height: 120)
                    Text(verbatim: count(props, cards.count)).font(.caption).foregroundStyle(.secondary)
                    if let s = props?.summary, !s.isEmpty { Text(verbatim: s).font(.caption2).foregroundStyle(.secondary) }
                }
                .padding(.vertical, 8)
                .frame(width: 44)
                .background(.quaternary.opacity(0.4), in: RoundedRectangle(cornerRadius: 8))
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    header(m, props, tone, cards.count)
                    if scrolls {
                        ScrollView(.vertical) { list(cards, m, props) }
                    } else {
                        list(cards, m, props)
                    }
                    if let f = quickAdd { QuickAdd(item: item, form: f) }
                }
                .frame(width: 300)
                .containerRelativeFrame(.horizontal) { w, _ in min(300, w * 0.86) }
            }
        }
        .background(targeted ? accent.opacity(0.08) : .clear, in: RoundedRectangle(cornerRadius: 8))
        .overlay(alignment: .top) {
            if targeted, let fit = bulkFit(item, lane: m.id, strings) {
                Text(verbatim: fit).font(.caption.bold()).padding(.horizontal, 8).padding(.vertical, 2)
                    .background(.tint, in: Capsule()).foregroundStyle(.white).offset(y: -10)
            }
        }
        .dropDestination(for: String.self) { ids, _ in
            guard let id = ids.first.map({ ID($0) }) else { return false }
            return item.bulkDrop(id, on: m.id) || item.orderedDrop(id, on: m.id, before: "")
        } isTargeted: { targeted = $0 }
    }

    private func count(_ p: Components.GroupV1?, _ shown: Int) -> String {
        guard let c = p?.count, c >= 0 else { return "\(shown)" }
        return "\(c)"
    }

    private func header(_ m: Markup, _ p: Components.GroupV1?, _ tone: String, _ shown: Int) -> some View {
        HStack(spacing: 6) {
            ToneDot(tone: tone)
            Text(verbatim: m.name ?? "").font(.headline)
            Text(verbatim: count(p, shown)).foregroundStyle(.secondary)
            if let s = p?.summary, !s.isEmpty { Text(verbatim: s).font(.caption).foregroundStyle(.secondary) }
            Spacer()
            let actions = item.markupActions(m.id)
            if !actions.isEmpty { ActionMenu(actions: actions, subject: m.id) }
            Button { collapsed = true } label: { Image(systemName: "chevron.left") }
                .buttonStyle(.borderless)
                .accessibilityLabel(Text(verbatim: strings.collapse(strings.itemName(m.name))))
        }
        .padding(.horizontal, 4)
    }

    private func list(_ cards: [Block], _ m: Markup, _ p: Components.GroupV1?) -> some View {
        LazyVStack(alignment: .leading, spacing: 8) {
            ForEach(cards) { card in
                CardShell(item: item, block: card, lane: m.id).reviewTarget(card.id)
            }
            if let c = p?.count, c > cards.count {
                Text(verbatim: strings.more(c - cards.count)).font(.caption).foregroundStyle(.secondary).padding(.horizontal, 4)
            }
        }
        .padding(.bottom, 8)
    }
}

/// A card on a board: the registered card view in a panel, a tap opens its
/// first navigation action, the context menu holds its actions, and it
/// drags to other lanes. A drop on a card puts the dragged card before it.
struct CardShell: View {
    @Environment(\.halyardAccent) private var accent
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.BoardV1>
    let block: Block
    let lane: ID
    @State private var targeted = false

    var body: some View {
        let actions = item.blockActions(block.id)
        item.content(for: block)
            .environment(\.recordRole, .card)
            .padding(12)
            .background(.background, in: RoundedRectangle(cornerRadius: 8))
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(item.highlighted == block.id ? accent : Color.secondary.opacity(0.25)))
            .overlay(alignment: .top) {
                if targeted { Rectangle().fill(accent).frame(height: 3).offset(y: -5) }
            }
            .contentShape(RoundedRectangle(cornerRadius: 8))
            .onTapGesture { if let a = item.primaryAction(block.id) { item.perform(a, subject: block.id) } }
            .contextMenu { ActionItems(actions: actions) { item.perform($0, subject: block.id) } }
            .draggable(block.id.string) {
                Text(verbatim: dragLabel).padding(8).background(.background, in: RoundedRectangle(cornerRadius: 6))
            }
            .dropDestination(for: String.self) { ids, _ in
                guard let id = (ids.first.map { ID($0) }), id != block.id else { return false }
                return item.bulkDrop(id, on: lane) || item.orderedDrop(id, on: lane, before: block.id)
            } isTargeted: { targeted = $0 }
            .accessibilityElement(children: .combine)
            .accessibilityActions { ActionItems(actions: actions) { item.perform($0, subject: block.id) } }
    }
}

extension CardShell {
    /// The drag preview: the card's name, or the selection's size when the
    /// card is part of a selection that drags as one.
    var dragLabel: String {
        let n = item.selection.wrappedValue.count
        return n > 1 && !item.bulkDropZones(for: block.id).isEmpty ? strings.cards(n) : strings.itemName(block.name)
    }
}

/// "n of m" for a selection dragged over lane: n selected cards may drop
/// there, of m selected. Nil when no selection drags as one.
@MainActor func bulkFit<P>(_ item: LensItem<P>, lane: ID, _ strings: UIStrings = .en) -> String? {
    guard let any = item.selection.wrappedValue.first else { return nil }
    let zones = item.bulkDropZones(for: any)
    guard !zones.isEmpty else { return nil }
    let n = zones.first { $0.target == lane }?.subjects.count ?? 0
    return strings.nOfM(n, item.selection.wrappedValue.count)
}

/// Refusals and warnings of the last submit, above a lens.
struct Notices: View {
    let problems: [Problem]
    let warnings: [Problem]

    var body: some View {
        if !problems.isEmpty || !warnings.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                ForEach(Array(problems.enumerated()), id: \.offset) { _, p in
                    Label { Text(verbatim: p.detail ?? p.code) } icon: { ToneIcon(tone: "danger") }
                }
                ForEach(Array(warnings.enumerated()), id: \.offset) { _, p in
                    Label { Text(verbatim: p.detail ?? p.code) } icon: { ToneIcon(tone: "warning") }
                }
            }
            .font(.callout)
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.bar)
        }
    }
}
