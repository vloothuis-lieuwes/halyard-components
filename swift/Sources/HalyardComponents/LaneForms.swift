import Halyard
import HalyardUI
import SwiftUI

// A board's lane forms (vocabulary section 5.1): a page form with one text
// input whose first submit form action has `props.lane`. A lane id makes it
// that lane's quick add; the empty string makes it the add-column form.

/// One lane form: the form, its input block and its submit action.
struct LaneForm {
    let form: ID
    let label: String
    let input: Block
    let action: Action
}

/// The lane forms of a board page.
struct LaneForms {
    /// The quick add of each lane, by lane id.
    var byLane: [ID: LaneForm] = [:]
    /// The add-column form, or nil.
    var addColumn: LaneForm?

    /// The ids of the forms the board draws itself.
    var ids: Set<ID> { Set(byLane.values.map(\.form) + (addColumn.map { [$0.form] } ?? [])) }
}

/// Finds the lane forms among forms. lanes holds the lane ids of the page;
/// the first form for a lane, and the first add-column form, count. The
/// lane is compared as an exact id only.
func laneForms(_ forms: [PageForm], lanes: Set<ID>, blocks: [Block]) -> LaneForms {
    var out = LaneForms()
    for f in forms {
        guard let a = f.submit, f.inputs.count == 1, inputKind(f.inputs[0]) == "text",
            let lane = a.props?["lane"]?.stringValue,
            let input = blocks.first(where: { $0.id == f.inputs[0].id })
        else { continue }
        let lf = LaneForm(form: f.id, label: f.label, input: input, action: a)
        if lane.isEmpty {
            if out.addColumn == nil { out.addColumn = lf }
        } else if lanes.contains(ID(lane)), out.byLane[ID(lane)] == nil {
            out.byLane[ID(lane)] = lf
        }
    }
    return out
}

extension LensItem {
    /// The lane forms of this board page, from its root's page forms.
    func laneFormList() -> LaneForms {
        let lanes = Set(laneMarkup(page).map(\.id))
        return laneForms(pageFormList(), lanes: lanes, blocks: page.blocks)
    }
}

/// A lane's quick add: the form's input at the lane foot. The core input
/// keeps what the user typed, Enter runs the form's main action, a stored
/// outcome clears it and a refusal shows under it (spec 6.5, 7.3).
struct QuickAdd<P>: View {
    let item: LensItem<P>
    let form: LaneForm

    var body: some View {
        item.content(for: form.input)
            .accessibilityElement(children: .contain)
            .accessibilityLabel(Text(verbatim: form.label))
            .padding(.horizontal, 4)
    }
}

/// The add-column control after the last lane: a button with the action's
/// label that opens the form's input, with Cancel.
struct AddColumn<P>: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<P>
    let form: LaneForm
    @State private var open = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if open {
                item.content(for: form.input)
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel(Text(verbatim: form.label))
                    .onKeyPress(.escape) {
                        open = false
                        return .handled
                    }
                Button(strings(.cancel)) { open = false }
                    .buttonStyle(.borderless)
                    .controlSize(.small)
            } else {
                Button {
                    open = true
                } label: {
                    Label { Text(verbatim: form.action.label) } icon: { Image(systemName: "plus") }
                }
                .buttonStyle(.borderless)
            }
        }
        .frame(width: 240, alignment: .leading)
        .padding(.top, 4)
    }
}

/// The lanes of a board page, also inside tabs: the group@1 markup that
/// holds no group@1 (vocabulary 1).
func laneMarkup(_ page: Page) -> [Markup] {
    let groups = (page.markup ?? []).filter { $0.kind == groupType }
    let parents = Set(groups.compactMap(\.parent))
    return groups.filter { !parents.contains($0.id) }
}
