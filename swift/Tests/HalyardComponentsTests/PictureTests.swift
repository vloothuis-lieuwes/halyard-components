#if os(macOS)
import Foundation
import SwiftUI
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

/// A client that serves one page and files, and records which were asked.
private actor Files: SessionClient, FileClient {
    let page: Page
    let files: [String: String]
    private(set) var asked: [String] = []

    init(_ page: Page, _ files: [String: String]) {
        self.page = page
        self.files = files
    }
    func page(_ path: String) async throws -> Page { page }
    func submit(_ s: Submit) async throws -> Outcome { Outcome(outcome: "stored") }
    func stream(path: String, position: String, onOpen: @escaping @Sendable () async -> Void,
        onFrame: @escaping @Sendable (Frame) async throws -> Void) async throws -> StreamEnd { .static }
    func upload(_ data: Data, filename: String, mimeType: String) async throws -> String { "" }
    func download(_ path: String) async throws -> (data: Data, name: String?) {
        asked.append(path)
        guard let f = files[path] else { throw URLError(.fileDoesNotExist) }
        return (Data(f.utf8), nil)
    }
}

private let figure = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 200' width='900'><rect width='400' height='200' fill='#0a0'/></svg>"

@MainActor private func stage(_ blocks: [Block], _ files: [String: String], scheme: ColorScheme = .light) async throws -> (Stage, Files) {
    var p = try #require(fixtures().first { $0.file == "widgets/flashcard.json" }).page
    p.blocks = blocks
    let client = Files(p, files)
    return (Stage(rows(try await stageContext(p, client), blocks).environment(\.colorScheme, scheme)), client)
}

private func text(_ markdown: String, marks: Bool = false) -> Block {
    var b = Block(id: "q", type: Components.TextV1.typeName, label: "Question",
        props: ["text": .string(markdown), "markdown": .string(markdown)])
    if marks { b.marks = .array([.object(["id": .string("m"), "start": .number(0), "end": .number(9), "label": .string("Note")])]) }
    return b
}

extension Stage {
    /// The picture named alt, once it is drawn: until then alt is text.
    func picture(_ alt: String) -> Spoken? { elements.first { $0.label == alt && $0.value != alt && $0.frame.height > 60 } }
}

/// A figure is drawn as wide as the column at most, also between marked text.
@MainActor @Test(arguments: [false, true], [ColorScheme.light, .dark]) func aMarkdownImageFromTheServerIsDrawn(_ marks: Bool, scheme: ColorScheme) async throws {
    let (s, client) = try await stage([text("What is number 3? ![Figure 3](/f/3.svg) Say it.", marks: marks)], ["/f/3.svg": figure], scheme: scheme)
    defer { s.close() }
    #expect(try await s.until { s.picture("Figure 3") != nil })
    let f = try #require(s.picture("Figure 3")).frame
    // ServerPicture surrounds the image with an 8-point white inset in dark mode.
    let image = scheme == .dark ? f.insetBy(dx: 8, dy: 8) : f
    #expect(f.width <= 500 && abs(image.width - 2 * image.height) < 4, "\(f)")
    #expect(s.text.contains("What is number 3?") && s.text.contains("Say it."))
    #expect(await client.asked == ["/f/3.svg"])
}

@MainActor @Test func anImageFromElsewhereIsNotLoaded() async throws {
    let md = "![Remote](https://e.example/a.svg) ![Data](data:image/png;base64,AA) ![Host](//e.example/b.png)"
    let (s, client) = try await stage([text(md)], [:])
    defer { s.close() }
    #expect(try await s.until { s.text.contains("Remote") && s.text.contains("Data") && s.text.contains("Host") })
    try await Task.sleep(for: .milliseconds(300))
    #expect(await client.asked.isEmpty)
}

@MainActor @Test func anImageThatCannotBeDrawnShowsAlt() async throws {
    let big = "<svg xmlns='http://www.w3.org/2000/svg'><!--" + String(repeating: "x", count: SVGLimits.bytes) + "--></svg>"
    let (s, client) = try await stage([text("![Broken](/a.svg) ![Big](/b.svg) ![Missing](/c.svg)")], ["/a.svg": "<svg nope", "/b.svg": big])
    defer { s.close() }
    for _ in 0..<100 where await client.asked.count < 3 { try await Task.sleep(for: .milliseconds(20)) }
    try await Task.sleep(for: .milliseconds(500))
    #expect(try await s.until { ["Broken", "Big", "Missing"].allSatisfy { s.text.contains($0) } })
    #expect(["Broken", "Big", "Missing"].allSatisfy { s.picture($0) == nil })
}

@MainActor @Test(arguments: [ColorScheme.light, .dark]) func aCardDrawsItsSVGOnTheBack(scheme: ColorScheme) async throws {
    let card = Block(id: "c", type: Components.FlashcardV1.typeName, label: "Card", props: [
        "front": .string("het hart"), "back": .string("the heart"), "image": .string("/f/3.svg"), "alt": .string("A heart"), "flipped": .bool(true)])
    let (s, _) = try await stage([card], ["/f/3.svg": figure], scheme: scheme)
    defer { s.close() }
    #expect(try await s.until { s.picture("A heart") != nil })
    let frame = try #require(s.picture("A heart")).frame
    let image = scheme == .dark ? frame.insetBy(dx: 8, dy: 8) : frame
    #expect(image.height <= 201 && abs(image.width - 2 * image.height) < 4)
}
#endif
