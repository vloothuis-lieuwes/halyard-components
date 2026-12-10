import Halyard
import HalyardUI
import SwiftUI

// aside@1 (vocabulary 11.9): content that supports what is around it. The
// item lens lifts the leading asides of the open tab, or of the root of a
// page that is not tabbed, into a column beside the body when the lens is
// expanded or wider. Every other aside is drawn in place.

let asideType = "halyard-components.aside@1"

/// At most this many asides are lifted per page (vocabulary 13).
let maxLiftedAsides = 8

/// Whether aside n holds only blocks other than inputs, and unlabelled stack@1 and grid@1 markup.
func asideWellFormed(_ n: TreeNode) -> Bool {
    func ok(_ c: TreeNode) -> Bool {
        if let b = c.block { return b.type != "halyard.input@1" && c.children.allSatisfy(ok) }
        guard let m = c.markup, m.isLayout,
            m.kind == "halyard-components.stack@1" || m.kind == "halyard-components.grid@1"
        else { return false }
        return c.children.allSatisfy(ok)
    }
    return n.markup?.kind == asideType && n.children.allSatisfy(ok)
}

/// The leading asides among nodes: well-formed asides with only asides,
/// or page forms, before them, at most maxLiftedAsides.
func leadingAsides(_ nodes: [TreeNode]) -> [TreeNode] {
    var out: [TreeNode] = []
    for n in nodes {
        if n.markup?.kind == "halyard.form@1" { continue }
        guard asideWellFormed(n), out.count < maxLiftedAsides else { break }
        out.append(n)
    }
    return out
}

/// The children of the body as drawn: of the open tab when every child,
/// page forms aside, is a tab, else of the root.
func drawnBody(_ root: TreeNode, open: ([TreeNode]) -> TreeNode?) -> [TreeNode] {
    let body = root.children.filter { $0.markup?.kind != "halyard.form@1" }
    if !body.isEmpty, body.allSatisfy({ isKind($0.markup, "halyard-components.tab@1") }) {
        return open(body)?.children ?? []
    }
    return root.children
}

/// Whether the body, or any of its tabs, has a leading aside: the column then stays for the whole page.
func hasLeadingAsides(_ root: TreeNode) -> Bool {
    let body = root.children.filter { $0.markup?.kind != "halyard.form@1" }
    if !body.isEmpty, body.allSatisfy({ isKind($0.markup, "halyard-components.tab@1") }) {
        return body.contains { !leadingAsides($0.children).isEmpty }
    }
    return !leadingAsides(root.children).isEmpty
}

/// The ids of the forms drawn in nodes, outside nested tab bars, which may be closed.
func drawnForms(_ nodes: [TreeNode]) -> Set<ID> {
    var out: Set<ID> = []
    func walk(_ ns: [TreeNode]) {
        for n in ns {
            if isKind(n.markup, "halyard-components.tab@1") { continue }
            if let m = n.markup, m.kind == "halyard.form@1" { out.insert(m.id) }
            walk(n.children)
        }
    }
    walk(nodes)
    return out
}

/// The markup actions an aside offers: a form action only while its form is drawn (vocabulary 11.9).
func asideActions(_ actions: [Action], forms: Set<ID>) -> [Action] {
    actions.filter { a in a.formID.map { forms.contains($0) } ?? true }
}

/// A well-formed aside: a group named by its label, with a small heading
/// unless it repeats the label of the first block, its blocks, then its
/// markup actions. An unlabelled aside is its blocks only.
struct AsideView: View {
    let item: LensItem<Components.ItemV1>
    let node: TreeNode
    /// The forms drawn with the aside, for its form actions.
    let forms: Set<ID>
    let nodes: AnyView

    var body: some View {
        let m = node.markup!
        let label = (m.label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let first = firstBlock(node)?.label?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let actions = m.isLayout ? [] : asideActions(item.markupActions(m.id), forms: forms)
        let content = VStack(alignment: .leading, spacing: 8) {
            if !label.isEmpty, label != first {
                Text(verbatim: label).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
            }
            nodes
            if !actions.isEmpty {
                HStack {
                    ForEach(actions) { a in
                        Button(role: a.weight == "danger" ? .destructive : nil) { item.perform(a, subject: m.id) } label: {
                            Text(verbatim: a.label).fontWeight(a.weight == "main" ? .semibold : .regular)
                        }
                        .buttonStyle(.bordered)
                    }
                }
            }
        }
        if m.isLayout {
            content
        } else {
            content
                .accessibilityElement(children: .contain)
                .accessibilityLabel(Text(verbatim: m.label ?? ""))
        }
    }

    private func firstBlock(_ n: TreeNode) -> Block? {
        for c in n.children {
            if let b = c.block { return b }
            if let b = firstBlock(c) { return b }
        }
        return nil
    }
}
