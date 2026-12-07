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
                        .reviewTarget(m.id)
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
    @State private var folds: [ID: Fold] = [:]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Notices(problems: item.problems, warnings: item.warnings)
                ItemNodes(item: item, nodes: item.root.children, depth: 0, folds: $folds)
                let onCards = cardDownloads(item.root, links: item.page.links ?? [])
                let files = (item.page.links ?? []).filter { $0.kind == downloadKind && !onCards.contains($0.id) }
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
    /// The user's choices for parts with a twisty, kept by ItemLens.
    @Binding var folds: [ID: Fold]
    /// The label of the enclosing section, if any.
    var section: String? = nil
    @State private var chosen: ID?

    var body: some View {
        let tabs = nodes.filter { isKind($0.markup, "halyard-components.tab@1") }
        let firstTab = nodes.firstIndex { isKind($0.markup, "halyard-components.tab@1") }
        let parts = partFolds(nodes)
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
                                ItemNodes(item: item, nodes: open.children, depth: depth + 1, folds: $folds)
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
                        ItemNodes(item: item, nodes: n.children, depth: depth + 1, folds: $folds)
                        FormButtons(item: item, form: m.id)
                    }
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel(Text(verbatim: m.name))
                } else if case let pf = parts[i], pf.foldable {
                    // A part with a twisty (vocabulary 2, `collapsed`).
                    DisclosureGroup(isExpanded: expanded(m.id, prop: pf.collapsed)) {
                        VStack(alignment: .leading, spacing: 8) { children(n, m) }
                            .padding(.top, 4)
                    } label: {
                        heading(n, m).reviewTarget(m.id)
                    }
                    .onChange(of: pf.collapsed) { folds[m.id] = nil }
                } else {
                    VStack(alignment: .leading, spacing: 8) {
                        heading(n, m).reviewTarget(m.id)
                        children(n, m)
                    }
                    // A part without a twisty keeps no choice.
                    .onAppear { if folds[m.id] != nil { folds[m.id] = nil } }
                }
            }
        }
    }
}

extension ItemNodes {
    /// A part's open state: the user's choice, else the prop. A frame that
    /// changes the prop drops the choice (onChange in body).
    func expanded(_ id: ID, prop: Bool) -> Binding<Bool> {
        Binding(get: { !(folds[id]?.closed ?? prop) }, set: { folds[id] = Fold(closed: !$0) })
    }

    /// A section or part heading: its label, count, what is not on the page, and its actions.
    @ViewBuilder func heading(_ n: TreeNode, _ m: Markup) -> some View {
        HStack {
            Text(verbatim: m.name)
                .font(depth == 0 ? .headline : .subheadline.weight(.semibold))
                .foregroundStyle(depth == 0 ? .primary : .secondary)
            if isKind(m, "halyard-components.part@1"), let c = Components.PartV1.decode(m.props)?.count, c >= 0 {
                Text(verbatim: "\(c)").font(.caption).foregroundStyle(.secondary)
                let shown = blockCount(n)
                if c > shown { Text(verbatim: strings.more(Int(c) - shown)).font(.caption).foregroundStyle(.secondary) }
            }
            Spacer()
            let actions = item.markupActions(m.id)
            if !actions.isEmpty { ActionMenu(actions: actions, subject: m.id) }
        }
    }

    @ViewBuilder func children(_ n: TreeNode, _ m: Markup) -> some View {
        if n.children.isEmpty {
            Text(verbatim: strings(.none)).font(.callout).foregroundStyle(.tertiary)
        }
        ItemNodes(item: item, nodes: n.children, depth: depth + 1, folds: $folds, section: m.label)
    }
}

/// The user's choice to open or close a part with a twisty.
struct Fold: Equatable {
    var closed: Bool
}

/// Returns the fold of each of nodes, the children of one node (vocabulary
/// 2, `collapsed`). A labelled part@1 whose subtree holds no input block can
/// fold. It has a twisty when it, or another part among nodes that can fold,
/// has `collapsed` set. A part that holds an input never folds and its
/// `collapsed` is ignored, because core 6.5 lets no prop hide an input whose
/// value is sent. A part without a label is layout (core 4.6).
func partFolds(_ nodes: [TreeNode]) -> [(foldable: Bool, collapsed: Bool)] {
    let can = nodes.map { n -> Bool? in
        guard let m = n.markup, m.kind == "halyard-components.part@1", !(m.label ?? "").isEmpty, !holdsInput(n) else { return nil }
        return Components.PartV1.decode(m.props)?.collapsed ?? false
    }
    let someClosed = can.contains { $0 == true }
    return can.map { ($0 != nil && someClosed, $0 ?? false) }
}

private func holdsInput(_ n: TreeNode) -> Bool {
    n.block?.type == "halyard.input@1" || n.children.contains(where: holdsInput)
}

/// The blocks in n's subtree.
func blockCount(_ n: TreeNode) -> Int {
    (n.block == nil ? 0 : 1) + n.children.reduce(0) { $0 + blockCount($1) }
}

/// Whether form markup m has the same label as its enclosing section
/// (trimmed, exact text).
func repeatsSectionLabel(_ m: Markup, _ section: String?) -> Bool {
    let label = (m.label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    return !label.isEmpty && label == (section ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
}

/// The link kind of a download (vocabulary 4).
let downloadKind = "halyard-components.download@1"

/// The block types an item page draws as a card.
private let cardTypes: Set<String> = ["halyard-components.row@1", "halyard.entry@1"]

/// The ids of the download links whose file block is drawn as a card inside
/// markup. The card shows the download, so the page's list of files leaves
/// it out, as on the web.
func cardDownloads(_ root: TreeNode, links: [Halyard.Link]) -> Set<ID> {
    let targets = Dictionary(links.filter { $0.kind == downloadKind }.map { ($0.to, $0.id) }, uniquingKeysWith: { a, _ in a })
    guard !targets.isEmpty else { return [] }
    var cards: Set<ID> = []
    func walk(_ n: TreeNode, inMarkup: Bool) {
        if let b = n.block, inMarkup, cardTypes.contains(b.type) { cards.insert(b.id) }
        for c in n.children { walk(c, inMarkup: inMarkup || n.markup != nil) }
    }
    walk(root, inMarkup: false)
    return Set(links.filter { $0.kind == downloadKind && cards.contains($0.to) }.map(\.id))
}

/// The downloads drawn on the card of block id.
@MainActor func blockDownloads(_ item: LensItem<Components.ItemV1>, _ id: ID) -> [Halyard.Link] {
    let links = (item.page.links ?? []).filter { $0.kind == downloadKind && $0.to == id }
    guard !links.isEmpty else { return [] }
    let onCards = cardDownloads(item.root, links: links)
    return links.filter { onCards.contains($0.id) }
}

/// The edit action of a block among its applicable block actions
/// (vocabulary 5.4): the first block action whose `props.icon` is `edit`.
func editAction(_ actions: [Action]) -> Action? {
    actions.first { $0.scope.level == "block" && $0.props?["icon"] == .string("edit") }
}

/// A block's edit action as a pen in its top-right corner (vocabulary 5.4).
/// The label is the accessible name and, with the key hint, the tooltip.
struct EditCorner: View {
    let action: Action
    let run: () -> Void

    var body: some View {
        let tip = (action.key ?? "").isEmpty ? action.label : "\(action.label) (\(action.key ?? ""))"
        Button(action: run) {
            Image(systemName: "pencil")
        }
        .buttonStyle(.borderless)
        .help(Text(verbatim: tip))
        .accessibilityLabel(Text(verbatim: action.label))
    }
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
            let edit = editAction(actions)
            let rest = actions.filter { $0.id != edit?.id }
            VStack(alignment: .leading, spacing: 10) {
                item.content(for: block)
                if !rest.isEmpty {
                    HStack {
                        ForEach(rest) { a in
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
            .overlay(alignment: .topTrailing) {
                if let edit { EditCorner(action: edit) { item.perform(edit, subject: block.id) } }
            }
        case "halyard-components.text@1":
            // A tick is drawn as the task boxes, not in the menu (vocabulary 5.3).
            if let tick = tickAction(actions), let text = item.blockItem(block, as: Components.TextV1.self), !text.props.markdown.isEmpty {
                let edit = editAction(actions)
                let rest = actions.filter { $0.id != tick.id && $0.id != edit?.id }
                VStack(alignment: .leading, spacing: 8) {
                    TickText(source: text.props.markdown) { index, done, label in
                        await item.submit(tick, subject: block.id, values: tickValues(index, done, label))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if !rest.isEmpty {
                        HStack {
                            ForEach(rest) { a in
                                Button { item.perform(a, subject: block.id) } label: { Text(verbatim: a.label) }
                                    .buttonStyle(.bordered)
                            }
                        }
                    }
                }
                .overlay(alignment: .topTrailing) {
                    if let edit { EditCorner(action: edit) { item.perform(edit, subject: block.id) } }
                }
            } else {
                item.view(for: block)
            }
        case "halyard-components.row@1", "halyard.entry@1":
            let downloads = blockDownloads(item, block.id)
            VStack(alignment: .leading, spacing: 4) {
                item.view(for: block)
                ForEach(downloads) { l in item.view(for: l) }
            }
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
