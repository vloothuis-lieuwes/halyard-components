import Halyard
import HalyardUI
import SwiftUI

// Page forms (vocabulary sections 1 and 5.1): root children of kind
// halyard.form@1. A lens draws some of them its own way and every other one
// as a form above its content.

extension LensItem {
    /// The same page without its page forms, except those in keep.
    func withoutPageForms(keep: Set<ID> = []) -> LensItem<P> {
        with(root: TreeNode(children: root.children.filter { n in
            guard isPageForm(n), let m = n.markup else { return true }
            return keep.contains(m.id)
        }))
    }

    /// The page forms, except those in skip.
    func pageForms(skip: Set<ID> = []) -> [TreeNode] {
        root.children.filter { n in isPageForm(n) && !(n.markup.map { skip.contains($0.id) } ?? true) }
    }

    /// The form's actions of form id: the offered form actions that name
    /// it, in action order, wherever their scope draws them (spec 6.5).
    func formActions(_ id: ID) -> [Action] { (try? Resolver(page))?.formActions(id) ?? [] }

    /// The autosave action of form id (spec 6.5.4), as the core client finds it, or nil.
    func autosaveAction(_ id: ID) -> Action? { (try? Resolver(page))?.autosaveAction(id) }

    /// The form actions drawn as buttons after form id: those scoped to the
    /// form itself, its autosave action left out (spec 6.5, 6.5.4). Others
    /// are drawn where their scope places them.
    func buttonActions(_ id: ID) -> [Action] {
        let auto = autosaveAction(id)?.id
        return markupActions(id).filter { $0.formID == id && $0.id != auto }
    }
}

/// The input blocks of a form node, with their decoded props, in block order.
func formInputs(_ node: TreeNode) -> [FormInput] {
    allBlocks(node).compactMap(FormInput.init)
}

/// Page forms drawn as forms above a lens: the label, the blocks, then the
/// form actions as buttons.
struct PageForms<P>: View {
    let item: LensItem<P>
    let forms: [TreeNode]

    var body: some View {
        if !forms.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                ForEach(Array(forms.enumerated()), id: \.offset) { _, n in
                    if let m = n.markup {
                        VStack(alignment: .leading, spacing: 8) {
                            if item.page.lens == Components.ItemV1.typeName, impliedForm(n) {
                                ImpliedLabel(label: m.name ?? "").noRoom(spacing: 8)
                            } else {
                                Text(verbatim: m.name ?? "").font(.headline)
                            }
                            ForEach(allBlocks(n)) { b in item.content(for: b) }
                            FormButtons(item: item, form: m.id)
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
        }
    }
}

/// The actions of a form, after its last block, in action order (spec 6.5).
/// An autosave action has no button (spec 6.5.4).
struct FormButtons<P>: View {
    let item: LensItem<P>
    let form: ID

    var body: some View {
        let actions = item.buttonActions(form)
        if !actions.isEmpty {
            HStack {
                ForEach(actions) { a in
                    Button(role: a.weight == "danger" ? .destructive : nil) { item.perform(a, subject: form) } label: {
                        Text(verbatim: a.label).fontWeight(a.weight == "main" ? .semibold : .regular)
                    }
                    .buttonStyle(.bordered)
                }
            }
        }
    }
}

/// Draws a lens below the page forms it does not draw itself (vocabulary
/// section 1). keep names the forms the lens draws; they stay in its root.
@MainActor @ViewBuilder
func withPageForms<P, V: View>(_ item: LensItem<P>, keep: Set<ID> = [], @ViewBuilder _ view: (LensItem<P>) -> V) -> some View {
    let forms = item.pageForms(skip: keep)
    if forms.isEmpty {
        view(item)
    } else {
        VStack(spacing: 0) {
            PageForms(item: item, forms: forms)
            view(item.withoutPageForms(keep: keep))
        }
    }
}
