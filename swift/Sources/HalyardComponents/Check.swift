import Foundation
import Halyard

private let lenses: Set<String> = [
    "halyard-components.board@1", "halyard-components.timeline@1", "halyard-components.item@1", "halyard-components.table@1", "halyard-components.menu@1", "halyard-components.calendar@1", "halyard-components.dashboard@1", "halyard-components.thread@1",
]

private func kind(_ n: TreeNode, _ name: String) -> Bool { n.markup.map { $0.kind == name } ?? false }
private func type(_ b: Block, _ names: String...) -> Bool { names.contains(b.type) }
private func isBlock(_ n: TreeNode, _ names: [String]) -> Bool { n.block.map { names.contains($0.type) } ?? false }
private func holds(_ n: TreeNode, _ names: [String]) -> Bool { n.children.allSatisfy { isBlock($0, names) } }

/// Whether root child n is a page form: markup of kind halyard.form@1 (vocabulary section 1).
func isPageForm(_ n: TreeNode) -> Bool { kind(n, "halyard.form@1") }

/// The lens shape check (vocabulary section 6): nil when the page has the
/// shape of lens, else the problem code. Page forms and their blocks are
/// left out first. A page whose root children are all tab@1 markup passes
/// when each tab's children have the shape.
func checkLens(_ page: Page, _ root: TreeNode, _ lens: String) -> String? {
    var page = page
    var root = root
    if root.children.contains(where: isPageForm) {
        let flat = flatten(TreeNode(children: root.children.filter { !isPageForm($0) }))
        page.blocks = flat.blocks
        page.markup = flat.markup
        guard let r = try? tree(page) else { return "invalid" }
        root = r
    }
    if lenses.contains(lens), !root.children.isEmpty, root.children.allSatisfy({ kind($0, "halyard-components.tab@1") }) {
        for t in root.children {
            var sub = page
            let flat = flatten(TreeNode(children: t.children))
            sub.blocks = flat.blocks
            sub.markup = flat.markup
            guard let subRoot = try? tree(sub) else { return "invalid" }
            if let problem = checkShape(sub, subRoot, lens) { return problem }
        }
        return nil
    }
    return checkShape(page, root, lens)
}

private func checkShape(_ p: Page, _ root: TreeNode, _ lens: String) -> String? {
    switch lens {
    case "halyard-components.board@1":
        for c in root.children {
            if kind(c, "halyard-components.lane@1") {
                if c.children.contains(where: { $0.markup != nil }) { return "board_shape" }
            } else if kind(c, "halyard-components.group@1") {
                for l in c.children where !kind(l, "halyard-components.lane@1") || l.children.contains(where: { $0.markup != nil }) {
                    return "board_shape"
                }
            } else {
                return "board_shape"
            }
        }
    case "halyard-components.timeline@1":
        if !barsOK(p) { return "timeline_shape" }
    case "halyard-components.item@1":
        guard !(p.subject ?? "").isEmpty, let first = p.blocks.first, type(first, "halyard-components.header@1", "halyard.entry@1") else { return "item_shape" }
    case "halyard-components.table@1":
        let columns = p.props?["columns"]?.arrayValue ?? []
        if columns.isEmpty || !p.blocks.allSatisfy({ type($0, "halyard-components.row@1", "halyard.entry@1") }) { return "table_shape" }
    case "halyard-components.menu@1":
        var sections = false
        for c in root.children {
            if isBlock(c, ["halyard-components.switch@1", "halyard-components.avatars@1"]) {
                if sections { return "menu_shape" }
            } else if kind(c, "halyard-components.part@1") || kind(c, "halyard.section@1") {
                sections = true
                if !holds(c, ["halyard-components.menuitem@1", "halyard.entry@1"]) { return "menu_shape" }
            } else {
                return "menu_shape"
            }
        }
    case "halyard-components.calendar@1":
        if !(p.markup ?? []).isEmpty { return "calendar_shape" }
        if let anchor = p.props?["anchor"]?.stringValue, !anchor.isEmpty, parseInstant(anchor)?.allDay != true {
            return "calendar_shape"
        }
        if !barsOK(p) { return "calendar_shape" }
    case "halyard-components.dashboard@1":
        for c in root.children where !kind(c, "halyard-components.tile@1") || !holds(c, ["halyard-components.metric@1", "halyard-components.chart@1", "halyard-components.row@1", "halyard.entry@1"]) {
            return "dashboard_shape"
        }
    case "halyard-components.thread@1":
        // steps@1 blocks may come first, at the root, before the first message or group.
        for c in root.children.drop(while: { isBlock($0, ["halyard-components.steps@1"]) }) {
            if isBlock(c, ["halyard-components.message@1", "halyard.entry@1"]) { continue }
            if (kind(c, "halyard-components.group@1") || kind(c, "halyard.section@1")) && holds(c, ["halyard-components.message@1", "halyard.entry@1"]) { continue }
            return "thread_shape"
        }
    default: break
    }
    return nil
}

/// Every block is an entry@1 or a bar@1 with a valid span.
private func barsOK(_ p: Page) -> Bool {
    p.blocks.allSatisfy { b in
        if type(b, "halyard.entry@1") { return true }
        guard type(b, "halyard-components.bar@1"), let span = b.props?["span"]?.objectValue else { return false }
        return validSpan(Components.Span(span))
    }
}

/// Both ends parse, the end is not before the start and progress is -1 or 0 to 1.
func validSpan(_ s: Components.Span) -> Bool {
    guard let a = strictInstant(s.start), let b = strictInstant(s.end), b >= a else { return false }
    return s.progress == -1 || (0...1).contains(s.progress)
}

/// A date (as UTC midnight) or an RFC 3339 date-time, as the Go check reads them.
private func strictInstant(_ s: String) -> Date? {
    if s.count == 10 {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f.date(from: s)
    }
    let f = ISO8601DateFormatter()
    if let d = f.date(from: s) { return d }
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f.date(from: s)
}
