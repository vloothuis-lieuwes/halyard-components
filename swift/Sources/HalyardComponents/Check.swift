import Foundation
import Halyard

private let lenses: Set<String> = [
    "halyard-components.board@1", "halyard-components.timeline@1", "halyard-components.item@1", "halyard-components.table@1", "halyard-components.nav@1", "halyard-components.calendar@1", "halyard-components.dashboard@1", "halyard-components.thread@1",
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
    // Lead blocks are not part of the lens shape either (vocabulary 15).
    let lead = leadOf(root).count
    if lead > 0 {
        let flat = flatten(TreeNode(children: Array(root.children.dropFirst(lead))))
        page.blocks = flat.blocks
        page.markup = flat.markup
        guard let r = try? tree(page) else { return "invalid" }
        root = r
    }
    if lenses.contains(lens), !root.children.isEmpty, root.children.allSatisfy({ kind($0, "halyard-components.tab@1") }) {
        // A closed tab may be empty: skip empty tabs; all empty checks the empty page.
        let filled = root.children.filter { !$0.children.isEmpty }
        if filled.isEmpty {
            var sub = page
            sub.blocks = []
            sub.markup = []
            return checkShape(sub, TreeNode(children: []), lens)
        }
        for t in filled {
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

/// The block types a page may lead with, at the root before the body, in
/// every lens (vocabulary 15).
let leadTypes = ["halyard-components.text@1", "halyard-components.steps@1", "halyard-components.presence@1", "halyard-components.places@1"]

/// The lead of root: its first children that are blocks of a lead type,
/// skipping page forms. They come before the body in every lens and are
/// not part of its shape.
func leadOf(_ root: TreeNode) -> [TreeNode] {
    var out: [TreeNode] = []
    for c in root.children {
        if isPageForm(c) { continue }
        guard isBlock(c, leadTypes) else { break }
        out.append(c)
    }
    return out
}

/// How deep group@1 markup may nest inside a section of a nav@1 page:
/// entries indent at most this many levels (vocabulary 11.1).
let maxNavDepth = 3

/// Whether a board's root groups are swimlanes: some root group@1 holds a
/// group@1 (vocabulary 1).
func swimlanes(_ root: TreeNode) -> Bool {
    root.children.contains { kind($0, groupType) && $0.children.contains { kind($0, groupType) } }
}

/// The lanes of a board in order: the root groups, or on a board with
/// swimlanes the groups inside them.
func boardLanes(_ root: TreeNode) -> [TreeNode] {
    let roots = root.children.filter { kind($0, groupType) }
    return swimlanes(root) ? roots.flatMap { $0.children.filter { kind($0, groupType) } } : roots
}

/// The group@1 markup kind.
let groupType = "halyard-components.group@1"
/// The record@1 block type.
let recordType = "halyard-components.record@1"

private func checkShape(_ p: Page, _ root: TreeNode, _ lens: String) -> String? {
    switch lens {
    case "halyard-components.board@1":
        // Every root child is a group@1. With swimlanes every root group holds
        // only groups that hold blocks only; otherwise every root group holds
        // blocks only.
        let swim = swimlanes(root)
        let laneOK = { (n: TreeNode) in !n.children.contains { $0.markup != nil } }
        for c in root.children {
            guard kind(c, groupType) else { return "board_shape" }
            if swim ? !c.children.allSatisfy({ kind($0, groupType) && laneOK($0) }) : !laneOK(c) { return "board_shape" }
        }
    case "halyard-components.timeline@1":
        if !barsOK(p) { return "timeline_shape" }
    case "halyard-components.item@1":
        // Only a subject: no block is special by its position (vocabulary 1, Item pages).
        if (p.subject ?? "").isEmpty { return "item_shape" }
    case "halyard-components.table@1":
        let columns = p.props?["columns"]?.arrayValue ?? []
        if columns.isEmpty || !p.blocks.allSatisfy({ type($0, recordType, "halyard.entry@1") }) { return "table_shape" }
    case "halyard-components.nav@1":
        // Every root child after the lead is a group@1 or section@1 holding entries.
        if !root.children.allSatisfy({ (kind($0, groupType) || kind($0, "halyard.section@1")) && navEntries($0, 0) }) { return "nav_shape" }
    case "halyard-components.calendar@1":
        if !(p.markup ?? []).isEmpty { return "calendar_shape" }
        if let anchor = p.props?["anchor"]?.stringValue, !anchor.isEmpty, (anchor.count != 10 || strictInstant(anchor) == nil) {
            return "calendar_shape"
        }
        if !barsOK(p) { return "calendar_shape" }
    case "halyard-components.dashboard@1":
        for c in root.children where !kind(c, groupType) || !holds(c, ["halyard-components.metric@1", "halyard-components.chart@1", recordType, "halyard.entry@1"]) {
            return "dashboard_shape"
        }
    case "halyard-components.thread@1":
        for c in root.children {
            if isBlock(c, ["halyard-components.message@1", "halyard.entry@1"]) { continue }
            if (kind(c, "halyard-components.group@1") || kind(c, "halyard.section@1")) && holds(c, ["halyard-components.message@1", "halyard.entry@1"]) { continue }
            return "thread_shape"
        }
    default: break
    }
    return nil
}

/// Whether every child of n is a record@1 or entry@1, or a group@1 at most
/// maxNavDepth deep that holds entries.
private func navEntries(_ n: TreeNode, _ depth: Int) -> Bool {
    n.children.allSatisfy { c in
        isBlock(c, [recordType, "halyard.entry@1"]) || (kind(c, groupType) && depth < maxNavDepth && navEntries(c, depth + 1))
    }
}

/// Every block is an entry@1 or a record@1 with a valid span.
private func barsOK(_ p: Page) -> Bool {
    p.blocks.allSatisfy { b in
        if type(b, "halyard.entry@1") { return true }
        guard type(b, recordType), let span = b.props?["span"]?.objectValue else { return false }
        return validSpan(Components.Span(span))
    }
}

/// Both ends parse, the end is not before the start and progress is -1 or 0 to 1.
func validSpan(_ s: Components.Span) -> Bool {
    guard let a = strictInstant(s.start), let b = strictInstant(s.end), b >= a else { return false }
    return s.progress == -1 || (0...1).contains(s.progress)
}

/// A date (as UTC midnight) or an RFC 3339 date-time, as the Go check reads them.
func strictInstant(_ s: String) -> Date? {
    // Foundation can normalize invalid days and accept trailing characters.
    // Validate the calendar date before applying the time zone offset.
    let day = String(s.prefix(10))
    guard day.wholeMatch(of: /[0-9]{4}-[0-9]{2}-[0-9]{2}/) != nil else { return nil }
    let parts = day.split(separator: "-").compactMap { Int($0) }
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .gmt
    let components = DateComponents(year: parts[0], month: parts[1], day: parts[2])
    guard components.isValidDate(in: calendar) else { return nil }
    if s == day { return calendar.date(from: components) }
    guard s.dropFirst(10).wholeMatch(of: /T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](?:\.[0-9]+)?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])/) != nil else { return nil }
    let f = ISO8601DateFormatter()
    if s.contains(".") { f.formatOptions.insert(.withFractionalSeconds) }
    return f.date(from: s)
}
