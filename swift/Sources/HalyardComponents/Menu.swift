import Halyard
import HalyardUI
import SwiftUI

/// The prefix that marks a nav entry current (section 11.1): the path of
/// its first navigation action without the query.
func currentPrefix(navigation: String?) -> String {
    guard let n = navigation else { return "" }
    return n.firstIndex(of: "?").map { String(n[..<$0]) } ?? n
}

/// Whether path is under prefix: equal, or prefix then `/`.
func under(_ path: String, _ prefix: String) -> Bool {
    !prefix.isEmpty && (path == prefix || path.hasPrefix(prefix.hasSuffix("/") ? prefix : prefix + "/"))
}

/// The current entry among (id, prefix) pairs: the longest matching prefix, then the first.
func currentEntry(_ entries: [(id: ID, prefix: String)], path: String) -> ID? {
    var best: (id: ID, length: Int)?
    for e in entries where under(path, e.prefix) {
        if best == nil || e.prefix.count > best!.length { best = (e.id, e.prefix.count) }
    }
    return best?.id
}

/// Whether a menu section draws a header row: only when it has a label or
/// actions. An empty header would add space above the section.
func hasHeading(label: String, actions: Int) -> Bool {
    !label.isEmpty || actions > 0
}

/// The main entries of a nav page (core 10.6, section 11.1): the record@1
/// entries at the top level of a root section or group, with no `href`,
/// whose entry action has weight `main`, no `region` and no `intent`
/// `task`, at most 3 in page order with distinct valid paths. nav gives an
/// entry's entry action and its path. Core picks the tabs; these give them
/// their symbol and badge.
func menuMains(_ root: TreeNode, nav: (Block) -> (action: Action, path: String)?)
    -> [(block: Block, props: Components.RecordV1, path: String)]
{
    var out: [(block: Block, props: Components.RecordV1, path: String)] = []
    let top = root.children.filter { $0.markup != nil }.flatMap { blocks($0) }
    for b in top where b.type == recordType && out.count < PhoneTabs.maxMain {
        guard let p = Components.RecordV1.decode(b.props), p.href.isEmpty,
            let n = nav(b), n.action.weight == "main", n.action.region == nil, n.action.intent != "task", validPath(n.path),
            !out.contains(where: { $0.path == n.path })
        else { continue }
        out.append((b, p, n.path))
    }
    return out
}

/// The badge text of a nav entry: the non-empty values of its fields (section 11.1).
func entryBadges(_ p: Components.RecordV1?) -> [Baseline.Field] {
    (p?.fields ?? []).filter { !$0.value.isEmpty }
}

/// The page actions of a menu a phone offers as quick actions (section
/// 11.1): `open` actions with weight `main` whose `to` is a path, at most 3.
func menuQuickActions(_ actions: [Action], path: (Action) -> String?) -> [PhoneAction] {
    actions.filter { $0.kind == "open" && $0.weight == "main" }.compactMap { a in
        path(a).flatMap { validPath($0) ? PhoneAction(id: a.id.string, label: a.label, path: $0, intent: a.intent) : nil }
    }.prefix(PhoneTabs.maxActions).map { $0 }
}

/// What a nav page gives a phone's tab bar (section 17.1): the symbol and
/// badge of its main entries, its places@1 switcher and its quick actions.
@MainActor
func menuPhoneTabs(_ item: LensItem<Components.NavV1>) -> PhoneTabs {
    let mains = menuMains(item.root) { b in
        item.primaryAction(b.id).flatMap { a in item.path(of: a, subject: b.id).map { (a, $0) } }
    }
    // A main entry without a label is no menu entry (core 3, 10.6).
    let tabs = mains.filter { $0.block.name != nil }.map { m in
        let badges = entryBadges(m.props).map(\.value)
        return PhoneTab(id: m.block.id.string, label: m.block.name ?? "", symbol: symbol(decorIcon(m.block.decor)) ?? "circle",
            badge: badges.isEmpty ? nil : badges.joined(separator: " "), path: m.path)
    }
    var switcher: PhoneSwitcher?
    if let b = blocks(item.root).first(where: { $0.type == Components.PlacesV1.typeName }),
        let p = Components.PlacesV1.decode(b.props)
    {
        let options = p.options.prefix(50).enumerated().filter { validPath($0.element.path) }.map { i, o in
            PhoneOption(label: o.label, path: o.path, selected: i == p.selected)
        }
        switcher = PhoneSwitcher(options: options)
    }
    let subject = item.page.subject ?? ""
    let actions = menuQuickActions(item.pageActions) { item.path(of: $0, subject: subject) }
    return PhoneTabs(main: tabs, switcher: switcher, actions: actions)
}

/// The head of the sidebar for a nav@1 page whose lead holds places@1
/// (vocabulary 11.1): the switcher, in place of the app's name, then the
/// page actions' menu. Nil when the page has no switcher, or when the lens
/// draws the outline instead, so the head and the page never disagree.
@MainActor
func menuHead(_ item: LensItem<Components.NavV1>) -> MenuHead? {
    let switchers = menuSwitchers(item.root)
    guard !switchers.isEmpty, checkLens(item.page, item.root, "halyard-components.nav@1") == nil else { return nil }
    let actions = item.pageActions
    return MenuHead(
        title: AnyView(HStack(spacing: 4) { ForEach(switchers) { b in item.content(for: b) } }),
        after: actions.isEmpty ? nil : AnyView(ActionMenu(actions: actions)))
}

/// The places@1 blocks of a nav page's lead.
func menuSwitchers(_ root: TreeNode) -> [Block] {
    blocks(root).filter { $0.type == Components.PlacesV1.typeName }
}

/// nav@1: the sidebar. The lead (places@1 and presence@1) on top, then
/// headed lists of entries with icons and badges; a nested group@1 indents
/// its entries. Selecting an entry runs its first navigation action, which
/// from the sidebar region replaces the stack.
struct MenuLens: View {
    let item: LensItem<Components.NavV1>
    @Environment(\.halyardCurrentPath) private var path
    /// The page shows in a phone's Menu tab: the switcher is in the title
    /// menu and headed sections fold.
    @Environment(\.halyardTabbed) private var tabbed
    /// Set at the head of a sidebar: the client draws the switcher and the
    /// page actions there (`menuHead`), so the page leaves them out.
    @Environment(\.halyardMenuHead) private var sidebarHead
    /// The headed sections the user opened in a phone's Menu tab, by id.
    @SceneStorage("halyard-components.menu.open") private var opened = ""

    var body: some View {
        // The switcher is in the title menu on a phone, and at the head of a sidebar.
        let headed = sidebarHead != nil && !menuSwitchers(item.root).isEmpty
        let top = blocks(item.root).filter { !(tabbed || headed) || $0.type != Components.PlacesV1.typeName }
        let rowActions = !tabbed && !headed && !item.pageActions.isEmpty
        let sections = item.root.children.filter { $0.markup != nil }
        let entries: [(id: ID, prefix: String)] = allBlocks(item.root).compactMap { b in
            guard b.type == recordType else { return nil }
            let nav = item.primaryAction(b.id).flatMap { item.path(of: $0, subject: b.id) }
            return (b.id, currentPrefix(navigation: nav))
        }
        let current = currentEntry(entries, path: path)
        List {
            if !top.isEmpty || rowActions {
                Section {
                    ForEach(top) { b in
                        HStack {
                            item.content(for: b)
                            Spacer()
                            if b.id == top.first?.id, rowActions { ActionMenu(actions: item.pageActions) }
                        }
                    }
                }
            }
            ForEach(sections, id: \.markup!.id) { s in
                let rows = ForEach(navRows(s), id: \.id) { r in
                    if let b = r.node.block {
                        MenuRow(item: item, block: b, level: r.level, current: b.id == current).reviewTarget(b.id)
                    } else if let m = r.node.markup {
                        // A nested group's label is a sub-heading; without one it only indents.
                        Text(verbatim: m.name ?? "").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                            .padding(.leading, CGFloat(r.level) * 16 + 28)
                            .reviewTarget(m.id)
                    }
                }
                let label = s.markup!.label ?? ""
                let actions = item.markupActions(s.markup!.id)
                if !hasHeading(label: label, actions: actions.count) {
                    // An unlabelled section has no heading, as in the SPA, and
                    // no empty header row above it.
                    Section { rows }
                } else {
                    let header = HStack {
                        Text(verbatim: label)
                        Spacer()
                        if !actions.isEmpty { ActionMenu(actions: actions, subject: s.markup!.id) }
                    }
                    if tabbed {
                        Section(isExpanded: open(s.markup!.id)) { rows } header: { header }
                    } else {
                        Section { rows } header: { header }
                    }
                }
            }
        }
        #if os(macOS)
        .listStyle(.sidebar)
        #else
        .modifier(MenuListStyle(folding: tabbed))
        #endif
        .navigationTitle(Text(verbatim: item.page.title))
        .toolbar {
            // The switcher row that holds them is in the title menu.
            if tabbed, top.isEmpty, !item.pageActions.isEmpty {
                ToolbarItem(placement: .primaryAction) { ActionMenu(actions: item.pageActions) }
            }
        }
        .phoneTabs(menuPhoneTabs(item))
    }

    /// Whether the headed section id is open in a phone's Menu tab; closed at first.
    private func open(_ id: ID) -> Binding<Bool> {
        Binding(
            get: { openSections(opened).contains(id.string) },
            set: { opened = toggledSections(opened, id.string, $0) })
    }
}

/// The rows of a nav section in order: its entries, and for each nested
/// group@1 its sub-heading when labelled, then its entries one level
/// deeper, at most maxNavDepth levels (section 11.1).
func navRows(_ section: TreeNode) -> [(id: ID, node: TreeNode, level: Int)] {
    var out: [(id: ID, node: TreeNode, level: Int)] = []
    func walk(_ n: TreeNode, _ level: Int) {
        for c in n.children {
            if let b = c.block {
                out.append((b.id, c, level))
            } else if let m = c.markup, m.kind == groupType, level < maxNavDepth {
                if !(m.label ?? "").isEmpty { out.append((m.id, c, level)) }
                walk(c, level + 1)
            }
        }
    }
    walk(section, 0)
    return out
}

/// The ids in a stored list of open sections.
func openSections(_ raw: String) -> Set<String> {
    Set(raw.split(separator: "\n").map(String.init))
}

/// The stored list of open sections with id opened or closed.
func toggledSections(_ raw: String, _ id: String, _ on: Bool) -> String {
    var set = openSections(raw)
    if on { set.insert(id) } else { set.remove(id) }
    return set.sorted().joined(separator: "\n")
}

#if !os(macOS)
/// A sidebar list folds its headed sections; an inset list does not.
private struct MenuListStyle: ViewModifier {
    let folding: Bool

    func body(content: Content) -> some View {
        if folding { content.listStyle(.sidebar) } else { content.listStyle(.insetGrouped) }
    }
}
#endif

/// One sidebar entry: icon, label and badges; the current one is marked.
/// A record's non-empty field values are its badges, each coloured by the
/// looks@1 tone of its field key or the entry's tone@1 (section 11.1).
struct MenuRow: View {
    @Environment(\.halyardAccent) private var accent
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.NavV1>
    let block: Block
    var level = 0
    let current: Bool

    var body: some View {
        let props = block.type == recordType ? Components.RecordV1.decode(block.props) : nil
        let tone = decorTone(block.decor)
        let looks = decorLooks(block.decor)
        let actions = item.blockActions(block.id)
        let primary = item.primaryAction(block.id)
        // href is honoured on a nav page only (section 15).
        let href = props?.href ?? ""
        Button {
            // An external entry shows its address and opens it only if the user agrees (section 15).
            if !href.isEmpty { item.openExternal(href) } else if let primary { item.perform(primary, subject: block.id) }
        } label: {
            HStack(spacing: 8) {
                if let s = symbol(decorIcon(block.decor)) {
                    Image(systemName: s).frame(width: 20).foregroundStyle(current ? accent : .secondary)
                } else {
                    Color.clear.frame(width: 20, height: 1)
                }
                Text(verbatim: strings.itemName(block.name)).lineLimit(1)
                if !href.isEmpty {
                    Image(systemName: "arrow.up.right.square").font(.caption).foregroundStyle(.tertiary)
                }
                Spacer(minLength: 4)
                if tone != "neutral" { ToneDot(tone: tone) }
                ForEach(Array(entryBadges(props).enumerated()), id: \.offset) { _, f in
                    NavBadge(field: f, tone: badgeTone(looks, f.field, entry: tone))
                }
            }
            .contentShape(Rectangle())
            .padding(.leading, CGFloat(min(max(level, 0), maxNavDepth)) * 16)
        }
        .buttonStyle(.plain)
        .listRowBackground(current ? accent.opacity(0.15) : nil)
        .accessibilityAddTraits(current ? .isSelected : [])
        .contextMenu {
            ActionItems(actions: actions.filter { $0.id != primary?.id }) { item.perform($0, subject: block.id) }
        }
    }
}

/// The tone of a nav badge: the looks@1 tone of its field key, else the
/// entry's tone@1.
func badgeTone(_ looks: [Components.Look], _ field: String, entry: String) -> String {
    let own = lookTone(looks, field)
    return own != "neutral" ? own : entry
}

/// One badge of a nav entry: the field value, coloured by its tone. Its
/// accessible name is "label: value".
struct NavBadge: View {
    @Environment(\.halyardPalette) private var palette
    let field: Baseline.Field
    let tone: String

    var body: some View {
        Text(verbatim: field.value).font(.caption).monospacedDigit()
            .foregroundStyle(tone == "neutral" ? Color.secondary : palette.tone(tone).text)
            .accessibilityLabel(Text(verbatim: field.label.isEmpty ? field.value : "\(field.label): \(field.value)"))
    }
}
