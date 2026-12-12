import Foundation
import Testing

import Halyard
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
    for type in [inputColor, inputDatetime, inputRadio] {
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
