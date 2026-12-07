import Halyard
import HalyardUI
import SwiftUI

/// The prefix that marks a menu entry current (section 11.1): `current`, or
/// the path of its first navigation action without the query.
func currentPrefix(_ props: Components.MenuitemV1?, navigation: String?) -> String {
    if let c = props?.current, !c.isEmpty { return c }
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

/// The entries of a menu a phone keeps in reach (section 11.1): those with
/// weight `main`, level 0 and no `href`, whose first navigation action has no
/// `region` and no `intent` `task`, at most 3 in menu order. nav gives an
/// entry's first navigation action and its path.
func menuMains(_ root: TreeNode, nav: (Block) -> (action: Action, path: String)?)
    -> [(block: Block, props: Components.MenuitemV1, path: String)]
{
    var out: [(block: Block, props: Components.MenuitemV1, path: String)] = []
    for b in allBlocks(root) where b.type == "halyard-components.menuitem@1" && out.count < PhoneTabs.maxMain {
        guard let p = Components.MenuitemV1.decode(b.props), p.weight == .main, p.level == 0, p.href.isEmpty,
            let n = nav(b), n.action.region == nil, n.action.intent != "task", validPath(n.path),
            !out.contains(where: { $0.path == n.path })
        else { continue }
        out.append((b, p, n.path))
    }
    return out
}

/// The page actions of a menu a phone offers as quick actions (section
/// 11.1): `open` actions with weight `main` whose `to` is a path, at most 3.
func menuQuickActions(_ actions: [Action], path: (Action) -> String?) -> [PhoneAction] {
    actions.filter { $0.kind == "open" && $0.weight == "main" }.compactMap { a in
        path(a).flatMap { validPath($0) ? PhoneAction(id: a.id.string, label: a.label, path: $0, intent: a.intent) : nil }
    }.prefix(PhoneTabs.maxActions).map { $0 }
}

/// What a menu gives a phone's tab bar (section 17.1): its main entries,
/// its switcher and its quick actions.
@MainActor
func menuPhoneTabs(_ item: LensItem<Components.MenuV1>) -> PhoneTabs {
    let mains = menuMains(item.root) { b in
        item.primaryAction(b.id).flatMap { a in item.path(of: a, subject: b.id).map { (a, $0) } }
    }
    let tabs = mains.map { m in
        PhoneTab(id: m.block.id.string, label: m.block.name, symbol: symbol(m.props.icon) ?? "circle",
            badge: m.props.badge < 0 ? nil : (m.props.badgeLabel.isEmpty ? "\(m.props.badge)" : m.props.badgeLabel),
            path: m.path)
    }
    var switcher: PhoneSwitcher?
    if let b = blocks(item.root).first(where: { $0.type == "halyard-components.switch@1" }),
        let p = Components.SwitchV1.decode(b.props)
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

/// menu@1: the sidebar. The switcher and presence on top, then headed lists
/// of entries with icons and badges. Selecting an entry runs its first
/// navigation action, which from the sidebar region replaces the stack.
struct MenuLens: View {
    let item: LensItem<Components.MenuV1>
    @Environment(\.halyardCurrentPath) private var path
    /// The page shows in a phone's Menu tab: the switcher is in the title
    /// menu and headed sections fold.
    @Environment(\.halyardTabbed) private var tabbed
    /// The headed sections the user opened in a phone's Menu tab, by id.
    @SceneStorage("halyard-components.menu.open") private var opened = ""

    var body: some View {
        let top = blocks(item.root).filter { !tabbed || $0.type != "halyard-components.switch@1" }
        let sections = item.root.children.filter { $0.markup != nil }
        let entries: [(id: ID, prefix: String)] = allBlocks(item.root).compactMap { b in
            guard b.type == "halyard-components.menuitem@1" else { return nil }
            let nav = item.primaryAction(b.id).flatMap { item.path(of: $0, subject: b.id) }
            return (b.id, currentPrefix(Components.MenuitemV1.decode(b.props), navigation: nav))
        }
        let current = currentEntry(entries, path: path)
        List {
            if !top.isEmpty || (!tabbed && !item.pageActions.isEmpty) {
                Section {
                    ForEach(top) { b in
                        HStack {
                            item.content(for: b)
                            Spacer()
                            if b.id == top.first?.id, !item.pageActions.isEmpty { ActionMenu(actions: item.pageActions) }
                        }
                    }
                }
            }
            ForEach(sections, id: \.markup!.id) { s in
                let rows = ForEach(allBlocks(s)) { b in
                    MenuRow(item: item, block: b, current: b.id == current).reviewTarget(b.id)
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

/// One sidebar entry: icon, label and badge; the current one is marked.
struct MenuRow: View {
    let item: LensItem<Components.MenuV1>
    let block: Block
    let current: Bool

    var body: some View {
        let props = Components.MenuitemV1.decode(block.props)
        let actions = item.blockActions(block.id)
        let primary = item.primaryAction(block.id)
        let href = props?.href ?? ""
        Button {
            // An external entry shows its address and opens it only if the user agrees (section 15).
            if !href.isEmpty { item.openExternal(href) } else if let primary { item.perform(primary, subject: block.id) }
        } label: {
            HStack(spacing: 8) {
                if let s = props.flatMap({ symbol($0.icon) }) {
                    Image(systemName: s).frame(width: 20).foregroundStyle(current ? Color.accentColor : .secondary)
                } else {
                    Color.clear.frame(width: 20, height: 1)
                }
                Text(verbatim: block.name).lineLimit(1)
                if !href.isEmpty {
                    Image(systemName: "arrow.up.right.square").font(.caption).foregroundStyle(.tertiary)
                }
                Spacer(minLength: 4)
                if let badge = props?.badge, badge >= 0 {
                    HStack(spacing: 4) {
                        if props?.tone != .neutral { ToneDot(tone: props?.tone.rawValue ?? "neutral") }
                        Text(verbatim: props?.badgeLabel.isEmpty == false ? props!.badgeLabel : "\(badge)").font(.caption).monospacedDigit().foregroundStyle(.secondary)
                    }
                }
            }
            .contentShape(Rectangle())
            .padding(.leading, CGFloat(min(max(props?.level ?? 0, 0), 3)) * 16)
        }
        .buttonStyle(.plain)
        .listRowBackground(current ? Color.accentColor.opacity(0.15) : nil)
        .accessibilityAddTraits(current ? .isSelected : [])
        .contextMenu {
            ActionItems(actions: actions.filter { $0.id != primary?.id }) { item.perform($0, subject: block.id) }
        }
    }
}
