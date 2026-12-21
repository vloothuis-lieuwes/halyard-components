import Halyard
import HalyardUI
import SwiftUI

/// One task item of a Markdown source (vocabulary 12.1).
struct MarkdownTask: Equatable {
    /// The 0-based number of the source line.
    let line: Int
    /// Whether the box holds x or X.
    let done: Bool
    /// The rest of the line after the box, without leading and trailing spaces and tabs.
    let text: String
}

/// The lines of a source as UTF-8: lines end at `\r\n`, `\r` or `\n`.
private func sourceLines(_ source: String) -> [ArraySlice<UInt8>] {
    let b = Array(source.utf8)
    var out: [ArraySlice<UInt8>] = []
    var start = 0
    var i = 0
    while i < b.count {
        if b[i] == 0x0A || b[i] == 0x0D {
            out.append(b[start..<i])
            if b[i] == 0x0D, i + 1 < b.count, b[i + 1] == 0x0A { i += 1 }
            start = i + 1
        }
        i += 1
    }
    out.append(b[start..<b.count])
    return out
}

private func isBlank(_ c: UInt8) -> Bool { c == 0x20 || c == 0x09 }

/// The rest of a line after its prefix (leading spaces and tabs, then any
/// number of `>` each followed by spaces and tabs), whether the prefix
/// holds a `>`, and the number of blanks just before the rest.
private func taskRest(_ line: ArraySlice<UInt8>) -> (rest: ArraySlice<UInt8>, quoted: Bool, indent: Int) {
    var i = line.startIndex
    var quoted = false
    var indent = 0
    while true {
        let from = i
        while i < line.endIndex, isBlank(line[i]) { i += 1 }
        indent = i - from
        guard i < line.endIndex, line[i] == UInt8(ascii: ">") else { return (line[i...], quoted, indent) }
        quoted = true
        i += 1
    }
}

private func isFence(_ rest: ArraySlice<UInt8>) -> Bool {
    rest.starts(with: "```".utf8) || rest.starts(with: "~~~".utf8)
}

/// The task item of the rest of a line, or nil (vocabulary 12.1, rule 4).
private func taskBox(_ r: ArraySlice<UInt8>) -> (done: Bool, text: String)? {
    let s = r.startIndex
    func at(_ k: Int) -> UInt8? { s + k < r.endIndex ? r[s + k] : nil }
    var i = 0
    if let c = at(0), c == UInt8(ascii: "-") || c == UInt8(ascii: "*") || c == UInt8(ascii: "+") {
        i = 1
    } else {
        while i < 10, let c = at(i), c >= 0x30, c <= 0x39 { i += 1 }
        guard i > 0, i <= 9, let c = at(i), c == UInt8(ascii: ".") || c == UInt8(ascii: ")") else { return nil }
        i += 1
    }
    let ws = i
    while let c = at(i), isBlank(c) { i += 1 }
    guard i > ws, at(i) == UInt8(ascii: "["), at(i + 2) == UInt8(ascii: "]"), let state = at(i + 1),
        state == 0x20 || state == UInt8(ascii: "x") || state == UInt8(ascii: "X"), let after = at(i + 3), isBlank(after)
    else { return nil }
    var text = r[(s + i + 4)...]
    while let c = text.first, isBlank(c) { text = text.dropFirst() }
    while let c = text.last, isBlank(c) { text = text.dropLast() }
    return (state != 0x20, String(decoding: text, as: UTF8.self))
}

/// The task items of a Markdown source in line order, as vocabulary 12.1
/// counts them: item i has index i. Linear in the length of source.
func markdownTasks(_ source: String) -> [MarkdownTask] {
    var out: [MarkdownTask] = []
    var fenced = false
    for (n, line) in sourceLines(source).enumerated() {
        let r = taskRest(line).rest
        if isFence(r) {
            fenced.toggle()
        } else if !fenced, let t = taskBox(r) {
            out.append(MarkdownTask(line: n, done: t.done, text: t.text))
        }
    }
    return out
}

/// The tick of a block among its applicable block actions (vocabulary
/// 5.3): the first action of kind submit at block level whose `props.tick`
/// is true and that has no confirm question.
func tickAction(_ actions: [Action]) -> Action? {
    actions.first { $0.kind == "submit" && $0.scope.level == "block" && $0.props?["tick"] == .bool(true) && ($0.confirm ?? "").isEmpty }
}

/// The values of a tick (vocabulary 5.3): the item's index in decimal, its
/// new state and its text.
func tickValues(_ index: Int, _ done: Bool, _ text: String) -> [String: JSONValue] {
    ["task": .string(String(index)), "done": .string(done ? "true" : "false"), "text": .string(text)]
}

/// A part of the Markdown of a block with a tick: Markdown drawn as usual,
/// or one task item drawn as a box.
enum TickPart: Equatable {
    case markdown(String)
    case task(index: Int, MarkdownTask, depth: Int, quoted: Bool)
}

/// Splits a source into Markdown and task items (vocabulary 5.3). Closed
/// HTML comments go first, keeping the line numbers; a task item that was
/// in a comment is not drawn, but keeps its index.
func tickParts(_ source: String) -> [TickPart] {
    let tasks = markdownTasks(source)
    let byLine = Dictionary(tasks.enumerated().map { ($1.line, $0) }, uniquingKeysWith: { a, _ in a })
    let normal = source.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
    let shown = sourceLines(withoutComments(normal, keepLines: true))
    var out: [TickPart] = []
    var run: [String] = []
    func flush() {
        // Blank lines at the ends only separate the run from the boxes.
        let blank = { (l: String) in l.allSatisfy { $0 == " " || $0 == "\t" } }
        while let l = run.last, blank(l) { run.removeLast() }
        if let first = run.firstIndex(where: { !blank($0) }) { out.append(.markdown(run[first...].joined(separator: "\n"))) }
        run = []
    }
    for (n, line) in shown.enumerated() {
        let (rest, quoted, indent) = taskRest(line)
        if let index = byLine[n], taskBox(rest) != nil {
            flush()
            let depth = min(6, (quoted ? max(0, indent - 1) : indent) / 2)
            out.append(.task(index: index, tasks[index], depth: depth, quoted: quoted))
        } else {
            run.append(String(decoding: line, as: UTF8.self))
        }
    }
    flush()
    return out
}

/// The Markdown of a `text@1` block whose task boxes are buttons
/// (vocabulary 5.3). A click shows the new state at once and calls tick
/// with the item's index, its new state and its text. A refused tick, or
/// one not sent or answered, rolls the box back; a stored one keeps it
/// until the source changes.
struct TickText: View {
    @Environment(\.halyardAccent) private var accent
    @Environment(\.halyardStrings) private var s
    let source: String
    let tick: (Int, Bool, String) async -> Outcome?
    /// The state shown for a task item while its tick is under way, by index.
    @State private var shown: [Int: Bool] = [:]

    private func done(_ index: Int, _ t: MarkdownTask) -> Bool { shown[index] ?? t.done }

    private func press(_ index: Int, _ t: MarkdownTask) {
        let next = !done(index, t)
        shown[index] = next
        Task { @MainActor in
            let out = await tick(index, next, t.text)
            if out?.outcome != "stored", shown[index] == next { shown[index] = nil }
        }
    }

    var body: some View {
        let tasks = markdownTasks(source)
        VStack(alignment: .leading, spacing: 8) {
            if !tasks.isEmpty {
                let done = tasks.enumerated().count { self.done($0.offset, $0.element) }
                Text(verbatim: "\(done)/\(tasks.count)")
                    .font(.caption).foregroundStyle(.secondary)
                    .accessibilityLabel(s.tasksDone(done, tasks.count))
            }
            ForEach(Array(tickParts(source).enumerated()), id: \.offset) { _, part in
                switch part {
                case .markdown(let text):
                    MarkdownView(text)
                case .task(let index, let t, let depth, let quoted):
                    let on = done(index, t)
                    Button { press(index, t) } label: {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Image(systemName: on ? "checkmark.square.fill" : "square")
                                .foregroundStyle(on ? accent : .secondary)
                            MarkdownView(t.text)
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text(verbatim: t.text))
                    .accessibilityValue(Text(verbatim: on ? s(.stepDone) : ""))
                    .accessibilityAddTraits(.isToggle)
                    .padding(.leading, CGFloat(depth) * 16 + (quoted ? 10 : 0))
                    .overlay(alignment: .leading) {
                        if quoted { Rectangle().fill(.tertiary).frame(width: 3) }
                    }
                }
            }
        }
        .onChange(of: source) { shown = [:] }
    }
}
