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

/// menu@1: the sidebar. The switcher and presence on top, then headed lists
/// of entries with icons and badges. Selecting an entry runs its first
/// navigation action, which from the sidebar region replaces the stack.
struct MenuLens: View {
    let item: LensItem<Components.MenuV1>
    @Environment(\.halyardCurrentPath) private var path

    var body: some View {
        let top = blocks(item.root)
        let sections = item.root.children.filter { $0.markup != nil }
        let entries: [(id: ID, prefix: String)] = allBlocks(item.root).compactMap { b in
            guard b.type == "halyard-components.menuitem@1" else { return nil }
            let nav = item.primaryAction(b.id).flatMap { item.path(of: $0, subject: b.id) }
            return (b.id, currentPrefix(Components.MenuitemV1.decode(b.props), navigation: nav))
        }
        let current = currentEntry(entries, path: path)
        List {
            if !top.isEmpty || !item.pageActions.isEmpty {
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
                    Section {
                        rows
                    } header: {
                        HStack {
                            Text(verbatim: label)
                            Spacer()
                            if !actions.isEmpty { ActionMenu(actions: actions, subject: s.markup!.id) }
                        }
                    }
                }
            }
        }
        #if os(macOS)
        .listStyle(.sidebar)
        #else
        .listStyle(.insetGrouped)
        #endif
        .navigationTitle(Text(verbatim: item.page.title))
    }
}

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
