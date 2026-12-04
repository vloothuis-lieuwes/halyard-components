import Foundation
import Halyard

private let lenses: Set<String> = [
    "board@1", "timeline@1", "item@1", "table@1", "menu@1", "calendar@1", "dashboard@1", "thread@1",
]

private func kind(_ n: TreeNode, _ name: String) -> Bool { n.markup.map { TypeName.canonical($0.kind) == name } ?? false }
private func type(_ b: Block, _ names: String...) -> Bool { names.contains(TypeName.canonical(b.type)) }
private func isBlock(_ n: TreeNode, _ names: [String]) -> Bool { n.block.map { names.contains(TypeName.canonical($0.type)) } ?? false }
private func holds(_ n: TreeNode, _ names: [String]) -> Bool { n.children.allSatisfy { isBlock($0, names) } }

/// The lens shape check (vocabulary section 6): nil when the page has the
/// shape of lens, else the problem code. A page whose root children are all
/// tab@1 markup passes when each tab's children have the shape.
func checkLens(_ page: Page, _ root: TreeNode, _ lens: String) -> String? {
    let lens = TypeName.canonical(lens)
    if lenses.contains(lens), !root.children.isEmpty, root.children.allSatisfy({ kind($0, "tab@1") }) {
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
    case "board@1":
        for c in root.children {
            if kind(c, "lane@1") {
                if c.children.contains(where: { $0.markup != nil }) { return "board_shape" }
            } else if kind(c, "group@1") {
                for l in c.children where !kind(l, "lane@1") || l.children.contains(where: { $0.markup != nil }) {
                    return "board_shape"
                }
            } else {
                return "board_shape"
            }
        }
    case "timeline@1":
        if !barsOK(p) { return "timeline_shape" }
    case "item@1":
        guard !(p.subject ?? "").isEmpty, let first = p.blocks.first, type(first, "header@1", "entry@1") else { return "item_shape" }
    case "table@1":
        let columns = p.props?["columns"]?.arrayValue ?? []
        if columns.isEmpty || !p.blocks.allSatisfy({ type($0, "row@1", "entry@1") }) { return "table_shape" }
    case "menu@1":
        var sections = false
        for c in root.children {
            if isBlock(c, ["switch@1", "avatars@1"]) {
                if sections { return "menu_shape" }
            } else if kind(c, "part@1") || kind(c, "section@1") {
                sections = true
                if !holds(c, ["menuitem@1", "entry@1"]) { return "menu_shape" }
            } else {
                return "menu_shape"
            }
        }
    case "calendar@1":
        if !(p.markup ?? []).isEmpty { return "calendar_shape" }
        if let anchor = p.props?["anchor"]?.stringValue, !anchor.isEmpty, parseInstant(anchor)?.allDay != true {
            return "calendar_shape"
        }
        if !barsOK(p) { return "calendar_shape" }
    case "dashboard@1":
        for c in root.children where !kind(c, "tile@1") || !holds(c, ["metric@1", "chart@1", "row@1", "entry@1"]) {
            return "dashboard_shape"
        }
    case "thread@1":
        for c in root.children {
            if isBlock(c, ["message@1", "entry@1"]) { continue }
            if (kind(c, "group@1") || kind(c, "section@1")) && holds(c, ["message@1", "entry@1"]) { continue }
            return "thread_shape"
        }
    default: break
    }
    return nil
}

/// Every block is an entry@1 or a bar@1 with a valid span.
private func barsOK(_ p: Page) -> Bool {
    p.blocks.allSatisfy { b in
        if type(b, "entry@1") { return true }
        guard type(b, "bar@1"), let span = b.props?["span"]?.objectValue else { return false }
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
