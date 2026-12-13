import Foundation
import SwiftUI
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

@Test func orderValuesKeepKnownChoicesOnce() {
    let choices = ["a", "b", "c"]
    #expect(parseOrder("c,a,b", choices: choices) == ["c", "a", "b"])
    #expect(parseOrder(" c , a", choices: choices) == ["c", "a"])
    #expect(parseOrder("a,x,a,,c,A", choices: choices) == ["a", "c"])
    #expect(parseOrder("", choices: choices) == [] && parseOrder("a", choices: []) == [])
}

@Test func focusStaysInTheSameList() {
    #expect(OrderSlot.pool("a").next(at: 0, pool: ["b", "c"], placed: ["a"]) == .pool("b"))
    #expect(OrderSlot.pool("c").next(at: 2, pool: ["a", "b"], placed: ["c"]) == .pool("b"))
    #expect(OrderSlot.pool("c").next(at: 0, pool: [], placed: ["a", "c"]) == .placed("c"))
    #expect(OrderSlot.placed("a").next(at: 0, pool: ["a"], placed: ["c"]) == .placed("c"))
    #expect(OrderSlot.placed("a").next(at: 0, pool: ["b", "a"], placed: []) == .pool("a"))
}

/// The order field of the fixture in a form with an autosave action.
@MainActor private func order(_ value: String, readonly: Bool = false) async throws -> (PageContext, StubClient, Block) {
    var p = try #require(fixtures().first { $0.file == "widgets/input-order.json" }).page
    let i = try #require(p.blocks.firstIndex { $0.id == "in:steps" })
    p.blocks[i].props?["value"] = .string(value)
    p.blocks[i].props?["readonly"] = .bool(readonly)
    let (c, client) = try await stageContext(p)
    return (c, client, p.blocks[i])
}

@MainActor private func control(_ c: PageContext, _ b: Block, readonly: Bool = false) throws -> OrderControl {
    OrderControl(c: makeInputControl(c, block: b, input: try #require(FormInput(b)), form: "form:f", autosave: false, readonly: readonly) { $0 })
}

@MainActor @Test func tapsPlaceAndTakeBack() async throws {
    let (c, _, b) = try await order("x, b,b")
    let o = try control(c, b)
    #expect(o.placed == ["b"] && o.pool(o.placed).map(\.value) == ["a", "c", "d"])
    o.tap(.pool("d"))
    o.tap(.pool("a"))
    #expect(c.typed[b.id] == .string("b,d,a"))
    // A second tap on the same button, and a value that is no choice, change nothing.
    o.tap(.pool("a"))
    o.tap(.pool("x"))
    o.tap(.placed("c"))
    #expect(c.typed[b.id] == .string("b,d,a"))
    o.tap(.placed("d"))
    #expect(c.typed[b.id] == .string("b,a"))
    o.tap(.placed("b"))
    o.tap(.placed("a"))
    #expect(c.typed[b.id] == .string(""))
}

@MainActor @Test func everyOrderChangeIsKept() async throws {
    let page = try #require(fixtures().first { $0.file == "widgets/input-order.json" }).page
    let b = try #require(page.blocks.first { $0.id == "in:steps" })
    var value = "", kept: [String] = []
    let base = try control(try await stageContext(page).0, b).c
    let c = InputControl(label: base.label, labelHidden: false, required: false, readonly: false, props: base.props,
        value: Binding(get: { value }, set: { value = $0 }), keep: { kept.append(value) }, enter: {}, focusChanged: { _ in },
        dropDraft: { false }, suggest: nil, preview: nil, openLink: { _ in }, decor: [], apply: { $0 })
    let o = OrderControl(c: c)
    o.tap(.pool("c"))
    o.tap(.pool("a"))
    o.tap(.placed("c"))
    #expect(kept == ["c", "c,a", "a"])
}

@MainActor @Test func aReadOnlyOrderTakesNoTaps() async throws {
    let (c, _, b) = try await order("c,a", readonly: true)
    let o = try control(c, b, readonly: true)
    o.tap(.pool("b"))
    o.tap(.placed("c"))
    #expect(c.typed[b.id] == nil)
}

#if os(macOS)
@MainActor @Test func orderButtonsSayWhatTheyDoAndTheNumber() async throws {
    let (c, _, b) = try await order("b")
    let s = Stage(rows(c, [b]))
    defer { s.close() }
    #expect(try await s.until { s.find("Take back Transcription, number 1") != nil })
    let place = try #require(s.find("Place Translation"))
    #expect(place.frame.height >= 44)
    place.press()
    #expect(try await s.until { s.find("Take back Translation, number 2") != nil })
    #expect(s.find("Place Translation") == nil)
    s.find("Take back Transcription, number 1")?.press()
    #expect(try await s.until { s.find("Take back Translation, number 1") != nil })
    #expect(s.find("Place Transcription") != nil)
}

@MainActor @Test func aReadOnlyOrderHasNoButtons() async throws {
    let (c, _, b) = try await order("c,x,a", readonly: true)
    let s = Stage(rows(c, [b]))
    defer { s.close() }
    #expect(try await s.until { s.text.contains("1. mRNA leaves the nucleus") })
    #expect(s.text.contains("2. Translation"))
    for gone in ["Take back", "Place ", "To place", "Transcription\n"] { #expect(!s.text.contains(gone), "\(gone)") }
}
#endif
