import Halyard
import HalyardUI
import SwiftUI

// Marks on Markdown (vocabulary 12.2). A block's marks count code points of
// its `text`; on a `text@1` block with marks the server sends `text` equal
// to `markdown`, so they count the Markdown source. `markSource` puts a
// marker in the source at the start of every run of marks and of every
// line's content, after the line's block prefix and never in fenced code or
// rules. The view parses the marked source by blocks and inline Markdown,
// then turns the text between markers into marked runs.

/// A marker is `open`, the run's index in digits from `digit0`, `close`.
private let markOpen: Unicode.Scalar = "\u{E000}"
private let markClose: Unicode.Scalar = "\u{E001}"
private let digit0: UInt32 = 0xE010

private func isMarkerScalar(_ u: Unicode.Scalar) -> Bool {
    u == markOpen || u == markClose || (digit0...digit0 + 9).contains(u.value)
}

/// A source with markers and the mark indices of each run.
struct MarkedSource: Equatable {
    var source: String
    var runs: [[Int]]
}

/// The length in scalars of the block prefix of line: quote markers, a
/// heading, or a list marker with its task box.
func markdownPrefix(_ line: [Unicode.Scalar]) -> Int {
    var i = 0
    func spaces() { while i < line.count, line[i] == " " || line[i] == "\t" { i += 1 } }
    spaces()
    while i < line.count, line[i] == ">" {
        i += 1
        if i < line.count, line[i] == " " || line[i] == "\t" { i += 1 }
    }
    spaces()
    let save = i
    var hashes = 0
    while i < line.count, line[i] == "#", hashes < 7 { i += 1; hashes += 1 }
    if (1...6).contains(hashes), i < line.count, line[i] == " " || line[i] == "\t" {
        spaces()
        return i
    }
    i = save
    if i < line.count, "-*+".unicodeScalars.contains(line[i]) {
        i += 1
    } else {
        var digits = 0
        while i < line.count, ("0"..."9").contains(line[i]), digits < 10 { i += 1; digits += 1 }
        guard (1...9).contains(digits), i < line.count, line[i] == "." || line[i] == ")" else { return save }
        i += 1
    }
    guard i < line.count, line[i] == " " || line[i] == "\t" else { return save }
    spaces()
    if i + 2 < line.count, line[i] == "[", " xX".unicodeScalars.contains(line[i + 1]), line[i + 2] == "]",
        i + 3 < line.count, line[i + 3] == " " || line[i + 3] == "\t"
    {
        i += 3
        spaces()
    }
    return i
}

private func isFenceLine(_ t: String) -> Bool { t.hasPrefix("```") || t.hasPrefix("~~~") }

private func isRule(_ t: String) -> Bool {
    let s = t.filter { $0 != " " }
    return s.count >= 3 && Set(s).count == 1 && "-*_".contains(s.first!)
}

/// Puts the markers of marks into source. Linear in the source plus the
/// marks. Marker characters already in source become U+FFFD.
func markSource(_ source: String, _ marks: [Mark]) -> MarkedSource {
    let scalars = source.unicodeScalars.map { isMarkerScalar($0) ? "\u{FFFD}" : $0 }
    let n = scalars.count
    var starts: [Int: [Int]] = [:]
    var ends: [Int: [Int]] = [:]
    for (i, m) in marks.enumerated() where m.start >= 0 && m.start < m.end && m.end <= n {
        starts[m.start, default: []].append(i)
        ends[m.end, default: []].append(i)
    }
    let cuts = Set([0, n]).union(starts.keys).union(ends.keys).sorted()
    var runAt = [Int](repeating: 0, count: n)
    var runs: [[Int]] = []
    var active = Set<Int>()
    for (k, (a, b)) in zip(cuts, cuts.dropFirst()).enumerated() {
        for i in ends[a] ?? [] { active.remove(i) }
        for i in starts[a] ?? [] { active.insert(i) }
        runs.append(active.sorted())
        for p in a..<b { runAt[p] = k }
    }
    var out = String.UnicodeScalarView()
    func marker(_ run: Int) {
        out.append(markOpen)
        for c in String(run).unicodeScalars { out.append(Unicode.Scalar(digit0 + (c.value - 48))!) }
        out.append(markClose)
    }
    var fenced = false
    var start = 0
    while start <= n {
        var end = start
        while end < n, scalars[end] != "\n" { end += 1 }
        let line = Array(scalars[start..<end])
        var view = String.UnicodeScalarView()
        view.append(contentsOf: line)
        let trimmed = String(view).trimmingCharacters(in: .whitespaces)
        let fence = isFenceLine(trimmed)
        if fence { fenced.toggle() }
        if fence || fenced || trimmed.isEmpty || isRule(trimmed) {
            out.append(contentsOf: line)
        } else {
            let p = start + markdownPrefix(line)
            out.append(contentsOf: scalars[start..<p])
            for i in p..<end {
                if i == p || runAt[i] != runAt[i - 1] { marker(runAt[i]) }
                out.append(scalars[i])
            }
        }
        if end < n { out.append("\n") }
        start = end + 1
    }
    return MarkedSource(source: String(out), runs: runs)
}

/// One block of a marked Markdown source.
enum MarkedBlock: Equatable {
    case heading(Int, String)
    case paragraph(String)
    case item(marker: String, depth: Int, String)
    case quote(String)
    case code(String)
    case rule
}

/// Splits Markdown into blocks by lines, as HalyardUI's Markdown view does.
func markedBlocks(_ source: String) -> [MarkedBlock] {
    var out: [MarkedBlock] = []
    var paragraph: [String] = []
    var code: [String]?
    func flush() {
        if !paragraph.isEmpty { out.append(.paragraph(paragraph.joined(separator: "\n"))) }
        paragraph = []
    }
    for raw in source.split(separator: "\n", omittingEmptySubsequences: false) {
        let line = String(raw)
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        if code != nil {
            if isFenceLine(trimmed) {
                out.append(.code(code!.joined(separator: "\n")))
                code = nil
            } else {
                code!.append(line)
            }
            continue
        }
        if isFenceLine(trimmed) {
            flush()
            code = []
            continue
        }
        if trimmed.isEmpty {
            flush()
            continue
        }
        let scalars = Array(line.unicodeScalars)
        let p = markdownPrefix(scalars)
        var body = String.UnicodeScalarView()
        body.append(contentsOf: scalars[p...])
        let prefix = String(String.UnicodeScalarView(scalars[..<p])).trimmingCharacters(in: .whitespaces)
        if isRule(trimmed) {
            flush()
            out.append(.rule)
        } else if prefix.hasPrefix("#") {
            flush()
            out.append(.heading(prefix.prefix { $0 == "#" }.count, String(body)))
        } else if prefix.hasPrefix(">") {
            flush()
            out.append(.quote(String(body)))
        } else if let first = prefix.first, "-*+0123456789".contains(first) {
            flush()
            let indent = line.prefix { $0 == " " || $0 == "\t" }.count
            let box = prefix.hasSuffix("]") ? (prefix.lowercased().hasSuffix("[x]") ? "☑" : "☐") : nil
            let marker = box ?? ("-*+".contains(first) ? "•" : String(prefix.prefix { $0.isNumber }) + ".")
            out.append(.item(marker: marker, depth: min(indent / 2, 6), String(body)))
        } else {
            paragraph.append(trimmed)
        }
    }
    if let code { out.append(.code(code.joined(separator: "\n"))) }
    flush()
    return out
}

/// Whether a link target may stay a link (vocabulary 12): a server path
/// without `#`, or an http(s) URL with a host. The app checks it again
/// when it opens.
private func allowedLink(_ url: URL) -> Bool {
    switch url.scheme?.lowercased() {
    case nil: return validPath(url.relativeString) && !url.relativeString.contains("#")
    case "http", "https": return url.host?.isEmpty == false
    default: return false
    }
}

/// text with the markers in each link or image target, `](...)`, moved to
/// just after it, so the target stays a valid link.
func moveMarkersOutOfTargets(_ text: String) -> String {
    let u = Array(text.unicodeScalars)
    var out = String.UnicodeScalarView()
    var i = 0
    while i < u.count {
        out.append(u[i])
        guard u[i] == "]", i + 1 < u.count, u[i + 1] == "(" else { i += 1; continue }
        out.append(u[i + 1])
        var j = i + 2
        var moved = String.UnicodeScalarView()
        while j < u.count, u[j] != ")", u[j] != " ", u[j] != "\n" {
            if isMarkerScalar(u[j]) { moved.append(u[j]) } else { out.append(u[j]) }
            j += 1
        }
        if j < u.count, u[j] == ")" {
            out.append(u[j])
            j += 1
        }
        out.append(contentsOf: moved)
        i = j
    }
    return String(out)
}

/// Inline Markdown with its markers turned into marked runs: a background,
/// and a `halyard-mark:` link on text that is no link of its own.
func markedInline(_ text: String, runs: [[Int]], run: inout Int) -> AttributedString {
    let options = AttributedString.MarkdownParsingOptions(
        allowsExtendedAttributes: false, interpretedSyntax: .inlineOnlyPreservingWhitespace,
        failurePolicy: .returnPartiallyParsedIfPossible)
    let source = moveMarkersOutOfTargets(text)
    let parsed = (try? AttributedString(markdown: source, options: options)) ?? AttributedString(source)
    var out = AttributedString()
    for r in parsed.runs {
        var attrs = r.attributes
        // An image from a server path is drawn as one (vocabulary 12), without marks.
        let picture = attrs.imageURL.map { $0.scheme == nil && allowedLink($0) } ?? false
        if let image = attrs.imageURL, !picture {
            attrs.imageURL = nil
            // A remote image becomes a link the user confirms; never loaded.
            if image.scheme?.lowercased() == "http" || image.scheme?.lowercased() == "https" { attrs.link = image }
            attrs.underlineStyle = .single
        }
        if let link = attrs.link, !allowedLink(link) { attrs.link = nil }
        var piece = ""
        var scalars = String(parsed[r.range].characters).unicodeScalars.makeIterator()
        func flush() {
            guard !piece.isEmpty else { return }
            var a = AttributedString(piece)
            a.mergeAttributes(attrs)
            if !picture, runs.indices.contains(run), !runs[run].isEmpty {
                a.backgroundColor = Color.yellow.opacity(0.35)
                if attrs.link == nil { a.link = URL(string: "halyard-mark:\(run)") }
            }
            out += a
            piece = ""
        }
        while let u = scalars.next() {
            guard u == markOpen else {
                if !isMarkerScalar(u) { piece.unicodeScalars.append(u) }
                continue
            }
            flush()
            var k = 0
            while let d = scalars.next(), d != markClose {
                if (digit0...digit0 + 9).contains(d.value) { k = k * 10 + Int(d.value - digit0) }
            }
            run = k
        }
        flush()
    }
    return out
}

/// The Markdown of a `text@1` block with its marks drawn as a background
/// (vocabulary 12.2). A tap on marked text runs the mark's only action, or
/// asks which mark and action to run. Links keep their own tap.
struct MarkedMarkdownView: View {
    let item: BlockItem<Components.TextV1>
    let marks: [Mark]
    @Environment(\.openURL) private var outer
    @State private var choice: [Mark]?
    @State private var cache = DrawnCache()

    /// The drawn source, computed again only when the source or the marks change.
    var drawn: MarkedDrawing {
        let key = DrawnKey(source: item.props.markdown, marks: marks)
        if let hit = cache.get(key) { return hit }
        let d = markedDrawing(item.props.markdown, marks)
        cache.set(key, d)
        return d
    }

    var body: some View {
        let d = drawn
        let (blocks, runs) = (d.blocks, d.runs)
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(blocks.enumerated()), id: \.offset) { _, b in
                view(b.0, b.1)
            }
        }
        .environment(\.openURL, OpenURLAction { url in
            guard url.scheme == "halyard-mark" else {
                outer(url)
                return .handled
            }
            tapped(url, runs)
            return .handled
        })
        .sheet(isPresented: Binding(get: { choice != nil }, set: { if !$0 { choice = nil } })) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    ForEach(choice ?? []) { m in
                        Text(verbatim: m.label).font(.headline)
                        if let message = markedMessage(m.id, blocks: item.page?.blocks ?? []) {
                            RichText(text: message.text, markdown: message.markdown)
                        }
                        ForEach(item.markActions(m.id)) { action in
                            Button(role: action.weight == "danger" ? .destructive : nil) {
                                choice = nil
                                item.perform(action, mark: m.id)
                            } label: { Text(verbatim: action.label) }
                        }
                    }
                    Button("Cancel", role: .cancel) { choice = nil }
                }
                .frame(maxWidth: .infinity, alignment: .leading).padding()
            }
            .frame(minWidth: 260, minHeight: 220)
        }
    }

    @ViewBuilder private func view(_ b: MarkedBlock, _ text: AttributedString) -> some View {
        switch b {
        case .heading(let level, _):
            MarkdownInline(text).font(level <= 1 ? .title2.bold() : level == 2 ? .title3.bold() : .headline)
        case .paragraph:
            MarkdownInline(text)
        case .item(let marker, let depth, _):
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(verbatim: marker).foregroundStyle(.secondary)
                MarkdownInline(text)
            }
            .padding(.leading, CGFloat(depth) * 16)
        case .quote:
            MarkdownInline(text).foregroundStyle(.secondary).padding(.leading, 10)
                .overlay(alignment: .leading) { Rectangle().fill(.tertiary).frame(width: 3) }
        case .code:
            Text(text).font(.system(.callout, design: .monospaced)).padding(8)
                .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 6))
        case .rule:
            Divider()
        }
    }

    private func tapped(_ url: URL, _ runs: [[Int]]) {
        guard let k = Int(url.absoluteString.dropFirst("halyard-mark:".count)), runs.indices.contains(k) else { return }
        let picked = runs[k].compactMap { marks.indices.contains($0) ? marks[$0] : nil }
        let pairs = picked.flatMap { m in item.markActions(m.id).map { (m, $0) } }
        if pairs.count == 1 {
            item.perform(pairs[0].1, mark: pairs[0].0.id)
        } else if pairs.count > 1 {
            choice = picked
        }
    }
}

/// The longest Markdown source, in code points, drawn with marks. A longer
/// one is drawn without marks (vocabulary 12.2), so marking stays bounded.
let maxMarkedSource = 100_000

/// The marks of a `text@1` block to draw on its Markdown: only when `text`
/// is the Markdown source (vocabulary 12.2) and it is not over
/// maxMarkedSource.
@MainActor func markdownMarks(_ item: BlockItem<Components.TextV1>) -> [Mark] {
    marksToDraw(markdown: item.props.markdown, text: item.props.text, marks: item.marks)
}

/// The marks to draw on markdown: none when it is empty, differs from
/// text, or is longer than maxMarkedSource code points.
func marksToDraw(markdown: String, text: String, marks: [Mark]) -> [Mark] {
    guard !markdown.isEmpty, text == markdown,
        markdown.unicodeScalars.count <= maxMarkedSource
    else { return [] }
    return marks
}

/// The blocks of a marked source with their inline text, and the runs of marks.
struct MarkedDrawing {
    var blocks: [(MarkedBlock, AttributedString)]
    var runs: [[Int]]
}

private struct DrawnKey: Equatable {
    var source: String
    var marks: [Mark]
}

/// One drawn source per view, so a body evaluation does not mark it again.
private final class DrawnCache {
    private var key: DrawnKey?
    private var value: MarkedDrawing?
    func get(_ k: DrawnKey) -> MarkedDrawing? { key == k ? value : nil }
    func set(_ k: DrawnKey, _ v: MarkedDrawing) { key = k; value = v }
}

/// Marks source and splits it into blocks. Linear in the source plus the marks.
func markedDrawing(_ source: String, _ marks: [Mark]) -> MarkedDrawing {
    // Markers first: the offsets count the source as sent.
    var marked = markSource(source, marks)
    marked.source = withoutComments(marked.source, keepLines: true)
    var run = -1
    let blocks = markedBlocks(marked.source).map { b -> (MarkedBlock, AttributedString) in
        switch b {
        case .heading(_, let s), .paragraph(let s), .item(_, _, let s), .quote(let s):
            return (b, markedInline(s, runs: marked.runs, run: &run))
        case .code(let s):
            return (b, AttributedString(String(String.UnicodeScalarView(s.unicodeScalars.filter { !isMarkerScalar($0) }))))
        case .rule:
            return (b, AttributedString())
        }
    }
    return MarkedDrawing(blocks: blocks, runs: marked.runs)
}

func markedMessage(_ id: ID, blocks: [Block]) -> Components.MessageV1? {
    guard !id.isEmpty else { return nil }
    for block in blocks where block.type == Components.MessageV1.typeName {
        if let props = block.props, props["mark"]?.stringValue.map({ ID($0) }) == id {
            return Components.MessageV1(props)
        }
    }
    return nil
}
