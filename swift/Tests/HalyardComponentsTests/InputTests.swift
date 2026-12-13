import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

@Test func hexColoursRoundTrip() {
    let p = parseHex("#2F6FEB")
    #expect(p != nil)
    if let p { #expect(hex(p.r, p.g, p.b) == "#2f6feb") }
    for s in ["", "#fff", "2f6feb", "#2f6feg", "#2f6feb ", "#２f6feb", "#+f6feb"] { #expect(parseHex(s) == nil, "\(s)") }
}

@Test func wallClockValuesDoNotShift() {
    let d = DatetimeControl.parse("2026-03-29T02:30")
    #expect(d != nil)
    if let d { #expect(DatetimeControl.format(d) == "2026-03-29T02:30") }
    for s in ["", "2026-02-30T10:00", "2026-12-03T24:00", "2026-12-03 10:00", "2026-12-03T10:00:00", "2026-12-03T10:00Z"] {
        #expect(DatetimeControl.parse(s) == nil, "\(s)")
    }
}

@MainActor @Test func inputControlsRegister() {
    let r = Renderers.components()
    for type in [inputColor, inputDatetime, inputOrder, inputRadio] {
        #expect(r.inputFor(Baseline.InputV1(["name": .string("x"), "input": .string(type)])) != nil, "\(type)")
    }
}

@Test func radioValuesAreChoicesOrEmpty() {
    let choices = ["a", "b", "c"]
    #expect(parseRadio("b", choices: choices) == "b")
    #expect(parseRadio(" c ", choices: choices) == "c")
    for s in ["", "d", "A", "a,b", "ab"] { #expect(parseRadio(s, choices: choices) == "", "\(s)") }
    #expect(parseRadio("a", choices: []) == "")
}

@MainActor @Test func verdictIsClaimedAndMarksChoices() throws {
    let r = Renderers.components()
    #expect(r.caps.contains("halyard-components.verdict@1"))
    let f = try #require(fixtures().first { $0.file == "widgets/input-radio-verdict.json" })
    let answer = try #require(f.page.blocks.first { $0.id == "in:answer" })
    let marks = verdictMarks(r.controlDecor(answer), choices: ["a", "b", "c", "d"])
    #expect(marks == ["a": .incorrect, "b": .correct])
}

@MainActor @Test func verdictKeepsTheFirstKnownMarkPerChoice() {
    let r = Renderers.components()
    func entry(_ k: String, _ m: String) -> JSONValue { .object(["key": .string(k), "mark": .string(m)]) }
    var b = Block(id: "in:x", type: "halyard.input@1")
    b.decor = [
        Halyard.Decoration(name: "halyard-components.verdict@1",
                           props: ["marks": .array([entry("a", "maybe"), entry("a", "correct"), entry("a", "incorrect"), entry("x", "correct")])]),
        Halyard.Decoration(name: "halyard-components.verdict@1", props: ["marks": .array([entry("b", "correct")])]),
    ]
    #expect(verdictMarks(r.controlDecor(b), choices: ["a", "b"]) == ["a": .correct])
    // On a block that is not an input it does not apply.
    b.type = "halyard-components.record@1"
    #expect(verdictMarks(r.controlDecor(b), choices: ["a", "b"]).isEmpty)
    let many: [JSONValue] = (0..<201).map { entry("v\($0)", "correct") }
    b.type = "halyard.input@1"
    b.decor = [Halyard.Decoration(name: "halyard-components.verdict@1", props: ["marks": .array(many)])]
    #expect(verdictMarks(r.controlDecor(b), choices: ["v199", "v200"]) == ["v199": .correct])
}
