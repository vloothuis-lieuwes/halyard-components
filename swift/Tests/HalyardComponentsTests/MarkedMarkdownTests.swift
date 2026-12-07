import Foundation
import SwiftUI
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private func mark(_ s: String, in src: String, id: String = "m") -> Mark {
    let r = src.range(of: s)!
    let start = src[..<r.lowerBound].unicodeScalars.count
    return Mark(id: ID(id), start: start, end: start + s.unicodeScalars.count, label: id)
}

/// The marked text of each block: the runs with a background, joined.
private func markedText(_ src: String, _ marks: [Mark]) -> [String] {
    let m = markSource(src, marks)
    var run = -1
    var out: [String] = []
    for b in markedBlocks(m.source) {
        switch b {
        case .heading(_, let s), .paragraph(let s), .item(_, _, let s), .quote(let s):
            let a = markedInline(s, runs: m.runs, run: &run)
            for r in a.runs where r.backgroundColor != nil { out.append(String(a[r.range].characters)) }
        default: break
        }
    }
    return out
}

@Test func marksCoverTheirPassagesAndKeepTheBlocks() {
    let src = "Users are **logged out** here.\n\n- [ ] Wait 30 minutes\n# Head line\n```\ncode\n```\n> quoted text"
    let marks = [mark("logged out", in: src), mark("30 minutes", in: src), mark("line", in: src), mark("quoted", in: src)]
    #expect(markedText(src, marks) == ["logged out", "30 minutes", "line", "quoted"])
    let plain = markedBlocks(src).map { b -> String in
        if case .item(let marker, _, _) = b { return marker }
        return "\(b)".prefix(4).description
    }
    let marked = markedBlocks(markSource(src, marks).source).map { b -> String in
        if case .item(let marker, _, _) = b { return marker }
        return "\(b)".prefix(4).description
    }
    #expect(plain == marked)
    #expect(markedBlocks(markSource(src, marks).source).contains(.code("code")))
}

@Test func aLinkInAMarkKeepsItsTarget() {
    let src = "see [the docs](/w/docs) now"
    let m = markSource(src, [mark("the docs](/w", in: src)])
    var run = -1
    guard case .paragraph(let s) = markedBlocks(m.source).first else { Issue.record("no paragraph"); return }
    let a = markedInline(s, runs: m.runs, run: &run)
    #expect(a.runs.contains { $0.link?.relativeString == "/w/docs" })
    #expect(!String(a.characters).unicodeScalars.contains { (0xE000...0xE019).contains($0.value) })
}

@Test func unsafeLinksAndMarkerCharactersInTheSourceAreDropped() {
    let src = "a\u{E000}\u{E010}\u{E001}b [x](javascript:alert(1))"
    let m = markSource(src, [Mark(id: "m", start: 0, end: 1, label: "m")])
    var run = -1
    guard case .paragraph(let s) = markedBlocks(m.source).first else { Issue.record("no paragraph"); return }
    let a = markedInline(s, runs: m.runs, run: &run)
    #expect(String(a.characters).hasPrefix("a\u{FFFD}\u{FFFD}\u{FFFD}b"))
    #expect(!a.runs.contains { $0.link?.scheme == "javascript" })
}

@Test func markSourceIsLinearOnTheWorstCase() {
    let src = String(repeating: "- [ ] *x* `y` [z](/p)\n", count: 4000)
    let n = src.unicodeScalars.count
    let marks = (0..<maxMarks).map { Mark(id: ID("m\($0)"), start: $0 * 7, end: n - $0 * 5, label: "m") }
    let t0 = Date()
    let m = markSource(src, marks)
    #expect(Date().timeIntervalSince(t0) < 2)
    #expect(m.runs.count <= 2 * maxMarks + 1)
    #expect(m.source.unicodeScalars.count < n + 9 * (4001 + 513))
}

@MainActor @Test func theStoryMarksDrawOnlyOnTheSource() throws {
    let page = try #require(fixtures().first { $0.file == "widgets/thread-anchored-comment.json" }).page
    let body = try #require(page.blocks.first { $0.id == "body" })
    #expect(Halyard.marks(body).count == 2)
    let text = body.props?["text"]?.stringValue ?? ""
    #expect(markedText(text, Halyard.marks(body)) == ["logged out", "Wait 30 minutes"])
}

@Test func aSourceOverTheLimitDrawsNoMarks() {
    let m = [Mark(id: ID("m"), start: 0, end: 1, label: "m")]
    let atLimit = String(repeating: "é", count: maxMarkedSource)
    #expect(marksToDraw(markdown: atLimit, text: atLimit, marks: m) == m)
    let over = atLimit + "x"
    #expect(marksToDraw(markdown: over, text: over, marks: m).isEmpty)
    #expect(marksToDraw(markdown: "ab", text: "a", marks: m).isEmpty)
}
