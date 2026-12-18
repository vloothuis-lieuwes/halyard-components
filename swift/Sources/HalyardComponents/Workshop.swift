import Halyard
import HalyardUI
import SwiftUI

protocol SortingProps {
    var items: [Components.Card] { get }
    var move: String { get }
    var waiting: String { get }
    var total: Int { get }
}

extension Components.ClustersV1: SortingProps { var total: Int { 0 } }
extension Components.MatrixV1: SortingProps {}

/// A compact list with the same placement action as the shared display.
struct SortingList<P: SortingProps>: View {
    let item: BlockItem<P>
    let targets: [Components.Destination]

    var body: some View {
        let move = item.actions.first {
            $0.id == ID(item.props.move) && $0.scope.level == "block" && $0.kind == "submit" && ($0.formID ?? "").isEmpty
        }
        VStack(alignment: .leading, spacing: 10) {
            NameText(item.name).font(.headline)
            ForEach(Array(item.props.items.prefix(200).enumerated()), id: \.offset) { _, card in
                let target = targets.first { $0.id == card.destination }
                VStack(alignment: .leading) {
                    Text(verbatim: card.label)
                    Text(verbatim: [target?.label ?? item.props.waiting, card.by, card.detail].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.caption).foregroundStyle(.secondary)
                    if item.props.total > 0 {
                        Text(verbatim: "\(min(card.votes.count, 200)) / \(item.props.total)").font(.caption)
                    }
                    if let move {
                        Menu {
                            ForEach(Array(targets.enumerated()), id: \.offset) { _, d in
                                Button { place(move, card.id, d.id) } label: { Text(verbatim: d.label) }
                                    .disabled(target?.id == d.id)
                            }
                            if target != nil {
                                Button { place(move, card.id, "") } label: { Text(verbatim: item.props.waiting.isEmpty ? "—" : item.props.waiting) }
                            }
                        } label: { Text(verbatim: move.label) }
                    }
                }
            }
            ForEach(item.actions.filter { $0.id != move?.id }) { action in
                Button { item.perform(action) } label: { Text(verbatim: action.label) }
            }
        }
    }

    private func place(_ action: Action, _ card: String, _ destination: String) {
        Task { await item.submit(action, values: ["item": .string(card), "destination": .string(destination)]) }
    }
}

struct DiagramList: View {
    let item: BlockItem<Components.DiagramV1>

    var body: some View {
        let nodes = item.props.nodes.prefix(100)
        VStack(alignment: .leading, spacing: 10) {
            NameText(item.name).font(.headline)
            ForEach(Array(nodes.enumerated()), id: \.offset) { _, node in
                Text(verbatim: [node.label, node.detail, node.region].filter { !$0.isEmpty }.joined(separator: " · "))
            }
            ForEach(Array(item.props.edges.prefix(300).enumerated()), id: \.offset) { _, edge in
                if let source = nodes.first(where: { $0.id == edge.from }),
                   let target = nodes.first(where: { $0.id == edge.to }) {
                    Text(verbatim: "\(source.label) → \(target.label)  \(edge.label)").font(.caption)
                }
            }
        }
    }
}
