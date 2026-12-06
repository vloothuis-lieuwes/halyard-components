import Halyard
import HalyardUI
import SwiftUI

/// Whether a markup entry is of kind name (canonical).
func isKind(_ m: Markup?, _ name: String) -> Bool { m.map { $0.kind == name } ?? false }

/// The open tab of sibling tab@1 nodes (section 11.5): the user's choice
/// while that tab is on the page, else the first with `open`, else the first.
func openTab(_ tabs: [TreeNode], chosen: ID?) -> TreeNode? {
    if let chosen, let t = tabs.first(where: { $0.markup?.id == chosen }) { return t }
    return tabs.first { Components.TabV1.decode($0.markup?.props)?.open == true } ?? tabs.first
}

/// A tab bar over sibling tab@1 nodes, then the open tab's panel.
struct TabBar: View {
    let tabs: [TreeNode]
    @Binding var chosen: ID?
    /// Runs a closed tab's first navigation action, if it has one (section 14). True when it did.
    var navigate: (ID) -> Bool = { _ in false }

    var body: some View {
        let open = openTab(tabs, chosen: chosen)?.markup?.id
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 2) {
                ForEach(tabs, id: \.markup!.id) { t in
                    let m = t.markup!
                    let count = Components.TabV1.decode(m.props)?.count ?? -1
                    Button {
                        if m.id != open, navigate(m.id) { return }
                        chosen = m.id
                    } label: {
                        HStack(spacing: 4) {
                            Text(verbatim: m.name)
                            if count >= 0 { Text(verbatim: "\(count)").foregroundStyle(.secondary).font(.caption) }
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .overlay(alignment: .bottom) {
                            if m.id == open { Rectangle().fill(Color.accentColor).frame(height: 2) }
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .fontWeight(m.id == open ? .semibold : .regular)
                    .accessibilityAddTraits(m.id == open ? .isSelected : [])
                }
            }
        }
        Divider()
    }
}

/// item@1: the header with its actions, then sections of text, related
/// rows, threads and diffs. Sibling tabs show as a tab bar.
struct ItemLens: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.ItemV1>

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Notices(problems: item.problems, warnings: item.warnings)
                ItemNodes(item: item, nodes: item.root.children, depth: 0)
                let files = (item.page.links ?? []).filter { $0.kind == "halyard-components.download@1" }
                if !files.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(verbatim: strings(.files)).font(.headline)
                        ForEach(files) { l in item.view(for: l) }
                    }
                }
            }
            .padding()
            .frame(maxWidth: 900, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
    }
}

/// The nodes of an item page in order. Runs of tab@1 siblings form a tab bar.
struct ItemNodes: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.ItemV1>
    let nodes: [TreeNode]
    let depth: Int
    /// The label of the enclosing section, if any.
    var section: String? = nil
    @State private var chosen: ID?

    var body: some View {
        let tabs = nodes.filter { isKind($0.markup, "halyard-components.tab@1") }
        let firstTab = nodes.firstIndex { isKind($0.markup, "halyard-components.tab@1") }
        ForEach(Array(nodes.enumerated()), id: \.offset) { i, n in
            if let b = n.block {
                ItemBlock(item: item, block: b)
            } else if let m = n.markup {
                if isKind(m, "halyard-components.tab@1") {
                    if i == firstTab {
                        VStack(alignment: .leading, spacing: 10) {
                            TabBar(tabs: tabs, chosen: $chosen, navigate: { tabNavigation(item, $0) })
                            if let open = openTab(tabs, chosen: chosen), let om = open.markup {
                                let actions = item.markupActions(om.id)
                                if !actions.isEmpty {
                                    HStack { ForEach(actions) { a in Button { item.perform(a, subject: om.id) } label: { Text(verbatim: a.label) } } }
                                        .buttonStyle(.bordered)
                                }
                                ItemNodes(item: item, nodes: open.children, depth: depth + 1)
                            }
                        }
                    }
                } else if isKind(m, "halyard.form@1") {
                    // A form as the core client draws one: its header without
                    // form actions, its blocks (core inputs, with autosave),
                    // then its buttons (spec 6.5, 6.5.4).
                    // A form label that repeats the section label is left
                    // out, as one that repeats the page title (spec 6.5); it
                    // stays the form's accessibility label.
                    VStack(alignment: .leading, spacing: 8) {
                        if repeatsSectionLabel(m, section) {
                            let form = Set(item.formActions(m.id).map(\.id))
                            let actions = item.markupActions(m.id).filter { !form.contains($0.id) }
                            if !actions.isEmpty { HStack { Spacer(); ActionMenu(actions: actions, subject: m.id) } }
                        } else {
                            item.header(for: m)
                        }
                        ItemNodes(item: item, nodes: n.children, depth: depth + 1)
                        FormButtons(item: item, form: m.id)
                    }
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel(Text(verbatim: m.name))
                } else {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(verbatim: m.name)
                                .font(depth == 0 ? .headline : .subheadline.weight(.semibold))
                                .foregroundStyle(depth == 0 ? .primary : .secondary)
                            Spacer()
                            let actions = item.markupActions(m.id)
                            if !actions.isEmpty { ActionMenu(actions: actions, subject: m.id) }
                        }
                        if n.children.isEmpty {
                            Text(verbatim: strings(.none)).font(.callout).foregroundStyle(.tertiary)
                        }
                        ItemNodes(item: item, nodes: n.children, depth: depth + 1, section: m.label)
                    }
                }
            }
        }
    }
}

/// Whether form markup m has the same label as its enclosing section
/// (trimmed, exact text).
func repeatsSectionLabel(_ m: Markup, _ section: String?) -> Bool {
    let label = (m.label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    return !label.isEmpty && label == (section ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
}

/// One block on an item page: the header with its actions as buttons, rows
/// that open, and other blocks as drawn by the registry.
struct ItemBlock: View {
    let item: LensItem<Components.ItemV1>
    let block: Block

    var body: some View {
        let actions = item.blockActions(block.id)
        switch block.type {
        case "halyard-components.header@1":
            VStack(alignment: .leading, spacing: 10) {
                item.content(for: block)
                if !actions.isEmpty {
                    HStack {
                        ForEach(actions) { a in
                            Button(role: a.weight == "decline" ? .destructive : nil) { item.perform(a, subject: block.id) } label: {
                                Text(verbatim: a.label)
                            }
                            .buttonStyle(.bordered)
                            .tint(a.weight == "main" ? .accentColor : nil)
                        }
                    }
                }
            }
            .padding(.bottom, 4)
        case "halyard-components.row@1", "halyard.entry@1":
            item.view(for: block)
                .padding(.vertical, 6)
                .padding(.horizontal, 10)
                .background(.quaternary.opacity(0.3), in: RoundedRectangle(cornerRadius: 6))
        default:
            item.view(for: block)
        }
    }
}

/// Wraps a lens for tabbed pages: when every root child is tab@1 markup,
/// the page shows a tab bar and the lens draws the open tab's children.
struct Tabbed<P, Content: View>: View {
    let item: LensItem<P>
    @ViewBuilder let lens: (LensItem<P>) -> Content
    @State private var chosen: ID?

    var body: some View {
        let kids = item.root.children
        if !kids.isEmpty, kids.allSatisfy({ isKind($0.markup, "halyard-components.tab@1") }) {
            VStack(spacing: 0) {
                TabBar(tabs: kids, chosen: $chosen, navigate: { tabNavigation(item, $0) }).padding(.horizontal)
                if let open = openTab(kids, chosen: chosen) {
                    lens(item.with(root: TreeNode(children: open.children)))
                }
            }
        } else {
            lens(item)
        }
    }
}

/// Runs the first navigation action of tab, if any (section 14).
@MainActor func tabNavigation<P>(_ item: LensItem<P>, _ tab: ID) -> Bool {
    guard let a = item.markupActions(tab).first(where: { $0.kind != "submit" && !($0.to ?? "").isEmpty })
    else { return false }
    item.perform(a, subject: tab)
    return true
}
