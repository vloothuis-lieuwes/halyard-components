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
                            if let s = symbol(decorIcon(m.decor)) { Image(systemName: s).accessibilityHidden(true) }
                            Text(verbatim: m.name ?? "")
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

/// item@1: the page's parts in order, such as the item's record, sections of
/// text, related records, threads and diffs. No block is special by its
/// position. Sibling tabs show as a tab bar. With
/// `navigate`, the page offers its reading aids (vocabulary 11.8).
struct ItemLens: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.ItemV1>
    @State private var folds: [ID: Fold] = [:]
    /// The open tab of each tab bar, by the id of its first tab.
    @State private var tabs: [ID: ID] = [:]
    @State private var nav = NavModel()
    /// The current change, nil before the first move or after it went away.
    @State private var change: NavChange?
    /// The entry the user last chose.
    @State private var entry: ID?
    @State private var showContents = false
    @State private var counted = ContinuousClock.now - .seconds(1)
    @State private var announcing: Task<Void, Never>?
    /// Where to move the view: set by the user's choice in an aid only.
    @State private var target: NavAnchor?
    @AccessibilityFocusState private var focus: NavAnchor?
    /// The width the lens is drawn in, for its size class.
    @State private var width: CGFloat = 0

    /// The open tab of a run of tabs, as its tab bar shows it.
    private func open(_ run: [TreeNode]) -> TreeNode? {
        openTab(run, chosen: run.first?.markup.flatMap { tabs[$0.id] })
    }

    var body: some View {
        let offer = NavOffer(item.props.navigate)
        // Leading asides go to a column beside the body when the lens is
        // expanded or wider (vocabulary 11.9). The column stays while any
        // tab has one.
        let side = SizeClass(width: width) >= .expanded && hasLeadingAsides(item.root)
        let body = drawnBody(item.root, open: open)
        let lifted = side ? leadingAsides(body) : []
        let workshop = body.contains { isKind($0.markup, Components.StackV1.typeName) && $0.markup?.props?["workshop"] == .bool(true) }
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    // Notices are read first, then the side column, then the body.
                    Notices(problems: item.problems, warnings: item.warnings)
                        .frame(maxWidth: side ? 1212 : 900, alignment: .leading)
                    HStack(alignment: .top, spacing: 32) {
                        VStack(alignment: .leading, spacing: 18) {
                            ItemNodes(item: item, nodes: item.root.children, depth: 0, folds: $folds, tabChoices: $tabs, focus: $focus,
                                lifted: Set(lifted.compactMap { $0.markup?.id }), forms: drawnForms(item.root.children))
                            let onCards = cardDownloads(item.root, links: item.page.links ?? [])
                            let files = (item.page.links ?? []).filter { $0.kind == downloadKind && !onCards.contains($0.id) }
                            if !files.isEmpty {
                                VStack(alignment: .leading, spacing: 6) {
                                    Text(verbatim: strings(.files)).font(.headline)
                                    ForEach(files) { l in item.view(for: l) }
                                }
                            }
                        }
                        .frame(maxWidth: workshop ? 1500 : 900, alignment: .leading)
                        if side {
                            // One group named by the client; read first, as the
                            // leading asides come first in block order.
                            let forms = drawnForms(body)
                            VStack(alignment: .leading, spacing: 16) {
                                ForEach(lifted, id: \.markup?.id) { n in
                                    AsideView(item: item, node: n, forms: forms,
                                        nodes: AnyView(ItemNodes(item: item, nodes: n.children, depth: 1, folds: $folds, tabChoices: $tabs, focus: $focus, forms: forms)))
                                }
                            }
                            .frame(width: 280, alignment: .leading)
                            .accessibilityElement(children: .contain)
                            .accessibilityLabel(Text(verbatim: strings(.details)))
                            .accessibilitySortPriority(1)
                        }
                    }
                }
                .padding()
                .frame(maxWidth: .infinity)
            }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .onChange(of: target) { _, t in
                guard let t else { return }
                target = nil
                // The view moves after the parts it opened are drawn.
                Task { @MainActor in
                    withAnimation {
                        if case .entry = t { proxy.scrollTo(t, anchor: .top) } else { proxy.scrollTo(t, anchor: .center) }
                    }
                    if case .entry = t { focus = t }
                }
            }
        }
        .environment(\.navStepping, offer.changes)
        .environment(\.navMark, mark)
        .task(id: NavTrigger(page: item.page, tabs: tabs)) {
            guard offer.any else { return }
            let wait = counted + recountEvery - ContinuousClock.now
            if wait > .zero { try? await Task.sleep(for: wait) }
            if Task.isCancelled { return }
            recount()
        }
        .modifier(NavChrome(item: item, offer: offer, nav: nav, current: currentIndex, entry: entry, show: $showContents,
            step: step, go: goToChange, choose: goToEntry))
    }
}

/// What a recount depends on: the page and the open tabs.
private struct NavTrigger: Equatable {
    let page: Page
    let tabs: [ID: ID]
}

extension ItemLens {
    var currentIndex: Int? { change.flatMap { keepChange($0, nav.changes) } }

    /// The paragraph of the current change.
    var mark: NavMark? {
        guard let c = change, let b = item.page.blocks.first(where: { $0.id == c.block }),
              let p = Components.DiffV1.decode(b.props) else { return nil }
        let at = diffParagraphs(p.hunks).changeAt
        return c.index < at.count ? NavMark(block: c.block, paragraph: at[c.index]) : nil
    }

    /// Counts the drawn body again. The current change stays current when it
    /// is still on the page; the view never moves here.
    func recount() {
        counted = .now
        let m = buildNav(item.root) { ts in openTab(ts, chosen: ts.first?.markup.flatMap { tabs[$0.id] }) }
        if let c = change { change = keepChange(c, m.changes).map { m.changes[$0] } }
        if m != nav { nav = m }
    }

    /// Steps to the next (1) or previous (-1) change. Before the first
    /// move, previous goes to the last change.
    func step(_ d: Int) {
        let m = nav.changes.count
        guard m > 0 else { return }
        let i = currentIndex.map { $0 + d } ?? (d < 0 ? m - 1 : 0)
        goToChange(max(0, min(m - 1, i)))
    }

    func goToChange(_ i: Int) {
        guard i < nav.changes.count else { return }
        let c = nav.changes[i]
        change = c
        reveal(c.block)
        if let m = mark { target = .paragraph(m.block, m.paragraph) }
        let text = strings.changeNofM(i + 1, nav.changes.count)
        announcing?.cancel()
        announcing = Task { @MainActor in
            try? await Task.sleep(for: recountEvery)
            if Task.isCancelled { return }
            AccessibilityNotification.Announcement(text).post()
        }
    }

    func goToEntry(_ id: ID) {
        entry = id
        reveal(id)
        target = .entry(id)
        #if os(iOS)
        // On a phone the contents are a sheet over the page.
        if UIDevice.current.userInterfaceIdiom == .phone { showContents = false }
        #endif
    }

    /// Opens the closed parts around block or markup id, and id itself.
    func reveal(_ id: ID) {
        guard let path = navPath(item.root, id) else { return }
        var parent = item.root
        for n in path {
            if let m = n.markup, let i = parent.children.firstIndex(where: { $0.markup?.id == m.id }) {
                let f = partFolds(parent.children)[i]
                if f.foldable, folds[m.id]?.closed ?? f.collapsed { folds[m.id] = Fold(closed: false) }
            }
            parent = n
        }
    }
}

/// The aids in the window's chrome: the contents in the inspector column on
/// macOS and iPad, which is a sheet on iPhone, and the stepper in the
/// toolbar. In a region, where the page has no toolbar of its own, they are
/// a bar above the page.
private struct NavChrome: ViewModifier {
    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var sizeClass
    #endif
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.ItemV1>
    let offer: NavOffer
    let nav: NavModel
    let current: Int?
    let entry: ID?
    @Binding var show: Bool
    let step: (Int) -> Void
    let go: (Int) -> Void
    let choose: (ID) -> Void

    func body(content: Content) -> some View {
        if !offer.any {
            content
        } else if item.region != nil {
            content.safeAreaInset(edge: .top, spacing: 0) {
                HStack(spacing: 8) {
                    if offer.contents { contentsMenu }
                    Spacer()
                    if offer.changes { ChangeStepper(model: nav, current: current, step: step, go: go) }
                }
                .padding(.horizontal)
                .padding(.vertical, 6)
                .background(.bar)
            }
        } else {
            content
                .toolbar {
                    ToolbarItemGroup(placement: .automatic) {
                        if offer.changes { ChangeStepper(model: nav, current: current, step: step, go: go) }
                        if offer.contents {
                            Button { show.toggle() } label: { Label(strings(.contents), systemImage: "list.bullet.indent") }
                        }
                    }
                }
                .inspector(isPresented: $show) {
                    NavigationStack {
                        ContentsList(model: nav, current: entry, choose: choose)
                    }
                    .inspectorColumnWidth(min: 200, ideal: 260, max: 360)
                }
                .onAppear { show = offer.contents && wide }
        }
    }

    /// Whether the window has room for the inspector column.
    private var wide: Bool {
        #if os(iOS)
        sizeClass == .regular
        #else
        true
        #endif
    }

    private var contentsMenu: some View {
        Menu {
            ForEach(nav.entries) { e in
                Button { choose(e.id) } label: {
                    Text(verbatim: String(repeating: "   ", count: e.level) + e.label + (e.changed ? " •" : ""))
                }
            }
        } label: {
            Label(strings(.contents), systemImage: "list.bullet.indent")
        }
    }
}

/// The nodes of an item page in order. Runs of tab@1 siblings form a tab bar.
struct ItemNodes: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.ItemV1>
    let nodes: [TreeNode]
    let depth: Int
    /// The user's choices for groups with a twisty, kept by ItemLens.
    @Binding var folds: [ID: Fold]
    /// The open tab of each tab bar, kept by ItemLens.
    @Binding var tabChoices: [ID: ID]
    var focus: AccessibilityFocusState<NavAnchor?>.Binding
    /// The label of the enclosing section, if any.
    var section: String? = nil
    /// The ids of the asides the lens draws beside the body; they are left out here.
    var lifted: Set<ID> = []
    /// The forms drawn with these nodes, for the form actions of asides (vocabulary 11.9).
    var forms: Set<ID> = []

    var body: some View {
        let tabs = nodes.filter { isKind($0.markup, "halyard-components.tab@1") }
        let firstTab = nodes.firstIndex { isKind($0.markup, "halyard-components.tab@1") }
        let parts = partFolds(nodes)
        let tabKey = tabs.first?.markup?.id ?? ""
        let chosen = Binding<ID?>(get: { tabChoices[tabKey] }, set: { tabChoices[tabKey] = $0 })
        ForEach(Array(nodes.enumerated()), id: \.offset) { i, n in
            if let b = n.block {
                ItemBlock(item: item, block: b).modifier(ItemDragSource(item: item, block: b))
            } else if let m = n.markup, lifted.contains(m.id) {
                EmptyView()
            } else if let m = n.markup {
                if asideWellFormed(n) {
                    // An aside drawn in place (vocabulary 11.9).
                    AsideView(item: item, node: n, forms: forms,
                        nodes: AnyView(ItemNodes(item: item, nodes: n.children, depth: depth + 1, folds: $folds, tabChoices: $tabChoices, focus: focus, forms: forms)))
                } else if isKind(m, "halyard-components.tab@1") {
                    if i == firstTab {
                        VStack(alignment: .leading, spacing: 10) {
                            TabBar(tabs: tabs, chosen: chosen, navigate: { tabNavigation(item, $0) })
                            if let open = openTab(tabs, chosen: chosen.wrappedValue), let om = open.markup {
                                let actions = item.markupActions(om.id)
                                if !actions.isEmpty {
                                    HStack { ForEach(actions) { a in Button { item.perform(a, subject: om.id) } label: { Text(verbatim: a.label) } } }
                                        .buttonStyle(.bordered)
                                }
                                ItemNodes(item: item, nodes: open.children, depth: depth + 1, folds: $folds, tabChoices: $tabChoices, focus: focus,
                                    lifted: lifted, forms: drawnForms(open.children))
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
                        let repeats = repeatsSectionLabel(m, section)
                        if repeats || impliedForm(n) {
                            // Implied (vocabulary 8.4): the label stays a heading for assistive technology.
                            if !repeats { ImpliedLabel(label: m.name ?? "").noRoom(spacing: 8) }
                            let actions = item.markupActions(m.id).filter { $0.formID != m.id }
                            if !actions.isEmpty { HStack { Spacer(); ActionMenu(actions: actions, subject: m.id) } }
                        } else {
                            item.header(for: m)
                        }
                        ItemNodes(item: item, nodes: n.children, depth: depth + 1, folds: $folds, tabChoices: $tabChoices, focus: focus, forms: forms)
                        FormButtons(item: item, form: m.id)
                    }
                    .accessibilityElement(children: .contain)
                    .accessibilityName(m.name)
                } else if case let pf = parts[i], pf.foldable {
                    // A part with a twisty (vocabulary 2, `collapsed`).
                    DisclosureGroup(isExpanded: expanded(m.id, prop: pf.collapsed)) {
                        VStack(alignment: .leading, spacing: 8) { children(n, m) }
                            .padding(.top, 4)
                    } label: {
                        heading(n, m).reviewTarget(m.id).modifier(EntryAnchor(id: m.id, focus: focus))
                    }
                    .onChange(of: pf.collapsed) { folds[m.id] = nil }
                    .modifier(ItemDropZone(item: item, markup: m))
                } else {
                    VStack(alignment: .leading, spacing: 8) {
                        heading(n, m, implied: impliedPart(m)).reviewTarget(m.id).modifier(EntryAnchor(id: m.id, focus: focus))
                        children(n, m, implied: impliedPart(m))
                    }
                    // A part without a twisty keeps no choice.
                    .onAppear { if folds[m.id] != nil { folds[m.id] = nil } }
                    .modifier(ItemDropZone(item: item, markup: m))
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

    /// Whether section or group m draws no label because implied@1 says it is clear (vocabulary 8.4).
    func impliedPart(_ m: Markup) -> Bool { (m.kind == groupType || m.kind == "halyard.section@1") && isImplied(m.decor) }

    /// A section or group heading: its tone@1, label, count, what is not on
    /// the page, and its actions. With implied, the label is not drawn.
    @ViewBuilder func heading(_ n: TreeNode, _ m: Markup, implied: Bool = false) -> some View {
        // A malformed aside offers a form action only while its form is drawn (vocabulary 11.9).
        let all = m.kind == asideType ? asideActions(item.markupActions(m.id), forms: forms) : item.markupActions(m.id)
        let comments = commentAction(m, all)
        let actions = all.filter { $0.id != comments?.id }
        let count = isKind(m, groupType) ? Components.GroupV1.decode(m.props)?.count ?? -1 : -1
        HStack {
            ToneIcon(tone: decorTone(m.decor))
            if implied {
                ImpliedLabel(label: m.name ?? "")
            } else {
                Text(verbatim: m.name ?? "")
                    .font(depth == 0 ? .headline : .subheadline.weight(.semibold))
                    .foregroundStyle(depth == 0 ? .primary : .secondary)
            }
            if let c = comments { CommentButton(action: c) { item.perform(c, subject: m.id) } }
            if count >= 0 {
                Text(verbatim: "\(count)").font(.caption).foregroundStyle(.secondary)
                let shown = blockCount(n)
                if count > shown { Text(verbatim: strings.more(Int(count) - shown)).font(.caption).foregroundStyle(.secondary) }
            }
            Spacer()
            if !actions.isEmpty { ActionMenu(actions: actions, subject: m.id) }
        }
        .noRoom(implied && count < 0 && all.isEmpty && Tone(decorTone(m.decor)).icon == nil, spacing: 8)
    }

    @ViewBuilder func children(_ n: TreeNode, _ m: Markup, implied: Bool = false) -> some View {
        if n.children.isEmpty {
            Text(verbatim: strings(.none)).font(.callout).foregroundStyle(.tertiary)
        }
        if m.kind == Components.StackV1.typeName, m.props?["workshop"] == .bool(true), (2...3).contains(n.children.count) {
            MarkupLayout(kind: .stack, props: m.props, decor: [], minCell: minimumCellWidth()) {
                ForEach(Array(n.children.enumerated()), id: \.offset) { i, child in
                    VStack(alignment: .leading, spacing: 10) {
                        ItemNodes(item: item, nodes: [child], depth: depth + 1, folds: $folds, tabChoices: $tabChoices, focus: focus, forms: forms)
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .background(i == 1 ? Color.accentColor.opacity(0.06) : Color.secondary.opacity(0.06),
                                in: RoundedRectangle(cornerRadius: 14))
                }
            }
        } else {
            ItemNodes(item: item, nodes: n.children, depth: depth + 1, folds: $folds, tabChoices: $tabChoices, focus: focus, section: implied ? nil : m.label, forms: forms)
        }
    }
}

/// Lets the aids move the view and the focus to a section heading.
private struct EntryAnchor: ViewModifier {
    let id: ID
    var focus: AccessibilityFocusState<NavAnchor?>.Binding

    func body(content: Content) -> some View {
        content
            .id(NavAnchor.entry(id))
            .accessibilityFocused(focus, equals: .entry(id))
    }
}

/// The user's choice to open or close a part with a twisty.
struct Fold: Equatable {
    var closed: Bool
}

/// Returns the fold of each of nodes, the children of one node (vocabulary
/// 2, `collapsed`). A labelled group@1 whose subtree holds no input block
/// can fold. It has a twisty when it, or another group among nodes that can
/// fold, has `collapsed` set. A group that holds an input never folds and
/// its `collapsed` is ignored, because core 6.5 lets no prop hide an input
/// whose value is sent. A group without a label is layout (core 4.6).
func partFolds(_ nodes: [TreeNode]) -> [(foldable: Bool, collapsed: Bool)] {
    let can = nodes.map { n -> Bool? in
        guard let m = n.markup, m.kind == groupType, !(m.label ?? "").isEmpty, !holdsInput(n) else { return nil }
        return Components.GroupV1.decode(m.props)?.collapsed ?? false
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
private let cardTypes: Set<String> = [recordType, "halyard.entry@1"]

/// The ids of the download links whose file block is drawn as a card. The
/// card shows the download, so the page's list of files leaves it out, as
/// on the web.
func cardDownloads(_ root: TreeNode, links: [Halyard.Link]) -> Set<ID> {
    guard links.contains(where: { $0.kind == downloadKind }) else { return [] }
    let cards = Set(allBlocks(root).filter { cardTypes.contains($0.type) }.map(\.id))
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

/// The comment action of section@1 or group@1 markup m among its markup
/// actions (vocabulary 5.5): the first `open` action without a form whose
/// `props.icon` is `comment`.
func commentAction(_ m: Markup, _ actions: [Action]) -> Action? {
    guard m.kind == groupType || m.kind == "halyard.section@1" else { return nil }
    return actions.first {
        $0.scope.level == "markup" && $0.kind == "open" && ($0.formID ?? "").isEmpty && $0.props?["icon"] == .string("comment")
    }
}

/// The drawn count of a comment action (vocabulary 5.5): nil for 0, no
/// count or a bad one.
func commentCount(_ a: Action) -> String? {
    guard let v = a.props?["count"]?.numberValue, v >= 1, v == v.rounded() else { return nil }
    return v > 99 ? "99+" : String(Int(v))
}

/// A comment action as a speech bubble with its count (vocabulary 5.5). The
/// label is the accessible name and, with the key hint, the tooltip.
struct CommentButton: View {
    let action: Action
    let run: () -> Void

    var body: some View {
        let tip = (action.key ?? "").isEmpty ? action.label : "\(action.label) (\(action.key ?? ""))"
        Button(action: run) {
            HStack(spacing: 3) {
                Image(systemName: "bubble.left")
                if let n = commentCount(action) { Text(verbatim: n).font(.caption).monospacedDigit() }
            }
        }
        .buttonStyle(.borderless)
        .help(Text(verbatim: tip))
        .accessibilityLabel(Text(verbatim: action.label))
    }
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

/// One block on an item page: records with every field, and other blocks as
/// drawn by the registry.
struct ItemBlock: View {
    @Environment(\.navStepping) private var stepping
    let item: LensItem<Components.ItemV1>
    let block: Block

    var body: some View {
        let actions = item.blockActions(block.id)
        switch block.type {
        case "halyard-components.diff@1" where stepping:
            // While the stepper is offered, a diff draws one Text per
            // paragraph, so the view can move to a change (vocabulary 11.8).
            if let p = Components.DiffV1.decode(block.props) {
                VStack(alignment: .leading, spacing: 6) {
                    SteppedDiff(block: block, props: p)
                    if !actions.isEmpty {
                        HStack {
                            ForEach(actions) { a in
                                Button { item.perform(a, subject: block.id) } label: { Text(verbatim: a.label) }
                                    .buttonStyle(.bordered)
                            }
                        }
                    }
                }
                .reviewTarget(block.id)
            } else {
                item.view(for: block)
            }
        case "halyard-components.text@1":
            // A tick is drawn as the task boxes, not in the menu (vocabulary 5.3).
            if let tick = tickAction(actions), let text = item.blockItem(block, as: Components.TextV1.self), !text.props.markdown.isEmpty {
                let edit = editAction(actions)
                let rest = actions.filter { $0.id != tick.id && $0.id != edit?.id }
                VStack(alignment: .leading, spacing: 8) {
                    // The label is a heading, as TextBlockView draws it.
                    if let name = block.name, !name.isEmpty {
                        Text(verbatim: name).font(.headline).accessibilityAddTraits(.isHeader)
                    }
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
        case recordType, "halyard.entry@1":
            // Every record is drawn the same, wherever it stands (vocabulary 1, Item pages).
            let downloads = blockDownloads(item, block.id)
            let edit = editAction(actions)
            VStack(alignment: .leading, spacing: 4) {
                item.view(for: block).environment(\.recordRole, .detail)
                ForEach(downloads) { l in item.view(for: l) }
            }
                .padding(.vertical, 6)
                .padding(.horizontal, 10)
                .background(.quaternary.opacity(0.3), in: RoundedRectangle(cornerRadius: 6))
                .overlay(alignment: .topTrailing) {
                    if let edit { EditCorner(action: edit) { item.perform(edit, subject: block.id) } }
                }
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
        let parts = LensParts(item.root)
        let kids = parts.tabs
        if !kids.isEmpty {
            VStack(spacing: 0) {
                TabBar(tabs: kids, chosen: $chosen, navigate: { tabNavigation(item, $0) }).padding(.horizontal)
                if let open = openTab(kids, chosen: chosen) {
                    lens(item.with(root: TreeNode(children: parts.lead + parts.forms + open.children)))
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

/// A block a drop action applies to drags onto the sections and groups
/// it may land on (vocabulary 3, Drop on item pages). The twin stays in
/// its action menu.
struct ItemDragSource: ViewModifier {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.ItemV1>
    let block: Block

    func body(content: Content) -> some View {
        if item.blockActions(block.id).contains(where: { $0.scope.level == "gesture" && $0.scope.gesture == "drop" }) {
            content.draggable(block.id.string) {
                Text(verbatim: strings.itemName(block.name)).padding(8).background(.background, in: RoundedRectangle(cornerRadius: 6))
            }
        } else {
            content
        }
    }
}

/// A section or group as a drop zone: a drop runs the first drop action
/// that allows the block there (spec 6.4); others are refused.
struct ItemDropZone: ViewModifier {
    let item: LensItem<Components.ItemV1>
    let markup: Markup
    @State private var targeted = false

    func body(content: Content) -> some View {
        if markup.kind == groupType || markup.kind == "halyard.section@1" {
            content
                .background(targeted ? Color.accentColor.opacity(0.08) : .clear, in: RoundedRectangle(cornerRadius: 8))
                .dropDestination(for: String.self) { ids, _ in
                    guard let id = ids.first.map({ ID($0) }) else { return false }
                    return item.drop(id, on: markup.id)
                } isTargeted: { targeted = $0 }
        } else {
            content
        }
    }
}
