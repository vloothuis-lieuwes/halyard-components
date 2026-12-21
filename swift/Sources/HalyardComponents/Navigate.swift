import Foundation
import Halyard
import HalyardUI
import SwiftUI

// The reading aids of an item page (vocabulary 11.8): the contents, a
// list of the labelled sections and groups, and a stepper over the changes
// in its diff@1 blocks. The client builds both from the page it holds.

/// Caps of the aids per page (vocabulary 13).
let maxNavEntries = 200
let maxNavChanges = 2000
/// The hunk limit of one diff@1 (vocabulary 13).
let maxDiffHunks = 2000
/// The least time between two recounts.
let recountEvery: Duration = .milliseconds(250)

/// What the page's `navigate` prop offers.
struct NavOffer: Equatable {
    var contents = false
    var changes = false
    var any: Bool { contents || changes }

    init(_ values: [String]) {
        contents = values.contains("contents")
        changes = values.contains("changes")
    }
}

/// One entry of the contents: a labelled section@1 or group@1.
struct NavEntry: Equatable, Identifiable {
    let id: ID
    let label: String
    /// 0 for a first-level entry, 1 for one below it.
    let level: Int
    /// Set when the entry's markup holds a diff@1 with an insert or delete hunk.
    var changed = false
}

/// One change: a run of insert and delete hunks with no equal hunk between them, in one diff@1.
struct NavChange: Equatable {
    let block: ID
    /// The index of the change among the changes of its block.
    let index: Int
    let first: Int
    let last: Int
    /// The change's text: each hunk's op and text.
    let key: String
    /// The position among the changes of the block with the same key.
    let nth: Int
    /// The id and label of the deepest labelled section or group that holds the change, or "".
    let entry: ID
    let section: String
    /// The start of the change's text, on one line.
    let text: String
}

/// What both aids show for the drawn body.
struct NavModel: Equatable {
    var entries: [NavEntry] = []
    var changes: [NavChange] = []
    var entriesCut = false
    var changesCut = false
    /// Set when a diff@1 was cut at its hunk limit.
    var incomplete = false
}

/// Counts the entries and changes under root, the drawn body of an item
/// page. open gives the open tab of a run of sibling tabs; only it counts.
/// Linear in the nodes and hunks.
func buildNav(_ root: TreeNode, open: ([TreeNode]) -> TreeNode?) -> NavModel {
    var m = NavModel()
    /// The entries of the first and second level around a node, or -1, and
    /// the deepest labelled section or group. Copied per node, so each node
    /// costs the same whatever its depth.
    struct Scope { var entries = [-1, -1]; var id: ID = ""; var label = ""; var aside = false }
    func walk(_ nodes: [TreeNode], _ level: Int, _ sc: Scope) {
        var i = 0
        while i < nodes.count {
            let n = nodes[i]
            defer { i += 1 }
            if let b = n.block {
                if b.type == "halyard-components.diff@1" { diff(b, sc) }
                continue
            }
            guard let mk = n.markup else {
                walk(n.children, level, sc)
                continue
            }
            if mk.kind == "halyard-components.tab@1" {
                var j = i
                while j + 1 < nodes.count, nodes[j + 1].markup?.kind == "halyard-components.tab@1" { j += 1 }
                if let t = open(Array(nodes[i...j])) { walk(t.children, level, sc) }
                i = j
                continue
            }
            // An aside and all it holds add no entry; its changes count (vocabulary 11.9).
            if mk.kind == asideType {
                var inner = sc
                inner.aside = true
                walk(n.children, level, inner)
                continue
            }
            let label = (mk.label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if !sc.aside, mk.kind == "halyard.section@1" || mk.kind == groupType, !label.isEmpty {
                var inner = sc
                inner.id = mk.id
                inner.label = label
                if level < 2 {
                    if m.entries.count < maxNavEntries {
                        inner.entries[level] = m.entries.count
                        m.entries.append(NavEntry(id: mk.id, label: label, level: level))
                    } else {
                        m.entriesCut = true
                    }
                }
                walk(n.children, level < 2 ? level + 1 : level, inner)
                continue
            }
            // Forms, groups and layout markup add no entry.
            walk(n.children, level, sc)
        }
    }
    func diff(_ b: Block, _ sc: Scope) {
        let all = Components.DiffV1.decode(b.props)?.hunks ?? []
        let hunks = Array(all.prefix(maxDiffHunks))
        if all.count > maxDiffHunks { m.incomplete = true }
        let runs = changeRuns(hunks)
        var nth: [String: Int] = [:]
        for (index, r) in runs.enumerated() {
            if m.changes.count >= maxNavChanges {
                m.changesCut = true
                break
            }
            var key = "", ins = "", del = ""
            for h in hunks[r.first...r.last] {
                key += "\(h.op.rawValue)\u{0}\(h.text)\u{0}"
                if h.op == .insert { ins += h.text } else { del += h.text }
            }
            let k = nth[key, default: 0]
            nth[key] = k + 1
            let text = ins.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? del : ins
            m.changes.append(NavChange(block: b.id, index: index, first: r.first, last: r.last, key: key, nth: k,
                entry: sc.id, section: sc.label, text: snippet(text)))
        }
        if !runs.isEmpty {
            for e in sc.entries where e >= 0 { m.entries[e].changed = true }
        }
    }
    walk(root.children, 0, Scope())
    return m
}

/// The first and last hunk of each run of insert and delete hunks with no
/// equal hunk between them. An empty hunk does not end a run.
func changeRuns(_ hunks: [Components.Hunk]) -> [(first: Int, last: Int)] {
    var out: [(first: Int, last: Int)] = []
    var start = -1, last = -1
    for (i, h) in hunks.enumerated() {
        if h.op != .equal {
            if start < 0 { start = i }
            last = i
        } else if !h.text.isEmpty, start >= 0 {
            out.append((start, last))
            start = -1
        }
    }
    if start >= 0 { out.append((start, last)) }
    return out
}

private func snippet(_ s: String) -> String {
    let one = s.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    return one.count > 60 ? String(one.prefix(59)) + "…" : one
}

/// The index of the change that stays current after a recount: the change
/// in the same block with the same text at the same position among the
/// changes with that text, or nil.
func keepChange(_ cur: NavChange, _ changes: [NavChange]) -> Int? {
    changes.firstIndex { $0.block == cur.block && $0.key == cur.key && $0.nth == cur.nth }
}

/// The nodes from a child of root down to the node with block or markup id.
func navPath(_ root: TreeNode, _ id: ID) -> [TreeNode]? {
    for c in root.children {
        if c.block?.id == id || c.markup?.id == id { return [c] }
        if c.markup != nil, let p = navPath(c, id) { return [c] + p }
    }
    return nil
}

/// The paragraphs of a diff, split at blank lines, and the paragraph each
/// change starts in. Each paragraph is one Text with an id, so the view
/// can move to the paragraph that holds a change.
func diffParagraphs(_ hunks: [Components.Hunk]) -> (paragraphs: [AttributedString], changeAt: [Int]) {
    var paras: [AttributedString] = [AttributedString()]
    var startOf: [Int] = []
    for h in hunks.prefix(maxDiffHunks) {
        startOf.append(paras.count - 1)
        let pieces = h.text.components(separatedBy: "\n\n")
        for (i, p) in pieces.enumerated() {
            if i > 0 { paras.append(AttributedString()) }
            if !p.isEmpty { paras[paras.count - 1] += diffText([Components.Hunk(["op": .string(h.op.rawValue), "text": .string(p)])]) }
        }
    }
    let at = changeRuns(Array(hunks.prefix(maxDiffHunks))).map { r in
        // A change that starts with a blank line starts in the next paragraph.
        let h = hunks[r.first]
        return startOf[r.first] + (h.text.hasPrefix("\n\n") ? 1 : 0)
    }
    return (paras, at)
}

/// Where the view can move to: a section heading or a paragraph of a diff.
enum NavAnchor: Hashable {
    case entry(ID)
    case paragraph(ID, Int)
}

/// The paragraph of the current change, for the diff that draws it.
struct NavMark: Equatable {
    let block: ID
    let paragraph: Int
}

private struct NavSteppingKey: EnvironmentKey { static let defaultValue = false }
private struct NavMarkKey: EnvironmentKey { static let defaultValue: NavMark? = nil }

extension EnvironmentValues {
    /// Set when the page offers the change stepper: diffs draw one Text per paragraph.
    var navStepping: Bool {
        get { self[NavSteppingKey.self] }
        set { self[NavSteppingKey.self] = newValue }
    }
    /// The paragraph of the current change.
    var navMark: NavMark? {
        get { self[NavMarkKey.self] }
        set { self[NavMarkKey.self] = newValue }
    }
}

/// A diff while the stepper is offered: one Text per paragraph, each with
/// an id, the paragraph of the current change marked.
struct SteppedDiff: View {
    @Environment(\.halyardAccent) private var accent
    @Environment(\.navMark) private var mark
    let block: Block
    let props: Components.DiffV1

    var body: some View {
        let (paras, _) = diffParagraphs(props.hunks)
        VStack(alignment: .leading, spacing: 6) {
            Text(verbatim: block.label ?? "").font(.caption).foregroundStyle(.secondary)
            ForEach(Array(paras.enumerated()), id: \.offset) { i, p in
                let current = mark == NavMark(block: block.id, paragraph: i)
                Text(p)
                    .font(props.format == .markdown ? .system(.callout, design: .monospaced) : .callout)
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(current ? 4 : 0)
                    .overlay {
                        if current { RoundedRectangle(cornerRadius: 4).stroke(accent, lineWidth: 2) }
                    }
                    .id(NavAnchor.paragraph(block.id, i))
            }
            if props.hunks.count > maxDiffHunks {
                Text(verbatim: "…").foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The entries: first-level entries with those below them indented.
/// Changed entries are bold and say so. The current one is marked.
struct ContentsList: View {
    @Environment(\.halyardStrings) private var strings
    let model: NavModel
    let current: ID?
    let choose: (ID) -> Void

    var body: some View {
        List {
            ForEach(model.entries) { e in
                Button { choose(e.id) } label: {
                    HStack {
                        Text(verbatim: e.label)
                            .fontWeight(e.changed ? .bold : .regular)
                            .padding(.leading, CGFloat(e.level) * 14)
                        Spacer()
                        if e.id == current { Image(systemName: "chevron.left").foregroundStyle(.secondary) }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(verbatim: e.changed ? "\(e.label), \(strings(.changed))" : e.label))
                .accessibilityAddTraits(e.id == current ? .isSelected : [])
            }
            if model.entriesCut {
                Text(verbatim: strings(.listIncomplete)).font(.footnote).foregroundStyle(.secondary)
            }
        }
        .navigationTitle(Text(verbatim: strings(.contents)))
    }
}

/// Previous, "n of m", next, and a menu of the changes.
struct ChangeStepper: View {
    @Environment(\.halyardStrings) private var strings
    let model: NavModel
    let current: Int?
    let step: (Int) -> Void
    let go: (Int) -> Void

    var body: some View {
        let m = model.changes.count
        Button { step(-1) } label: { Label(strings(.previousChange), systemImage: "chevron.up") }
            .disabled(m == 0 || current == 0)
        Text(verbatim: status)
            .font(.callout.monospacedDigit())
            .accessibilityLabel(Text(verbatim: status))
        Button { step(1) } label: { Label(strings(.nextChange), systemImage: "chevron.down") }
            .disabled(m == 0 || current == m - 1)
        Menu {
            ForEach(Array(model.changes.enumerated()), id: \.offset) { i, c in
                Button { go(i) } label: {
                    Text(verbatim: c.section.isEmpty ? c.text : "\(c.section): \(c.text)")
                    if i == current { Image(systemName: "checkmark") }
                }
            }
        } label: {
            Label(strings(.changes), systemImage: "list.bullet")
        }
        .disabled(m == 0)
    }

    var status: String {
        let m = model.changes.count
        var s = m == 0 ? strings(.noChanges) : current.map { strings.changeNofM($0 + 1, m) } ?? strings.changeCount(m)
        if model.incomplete || model.changesCut { s += " " + strings(.incomplete) }
        return s
    }
}
