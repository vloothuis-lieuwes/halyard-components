import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private func swatch(_ slot: Int, _ of: Int = 12) -> JSONValue {
    .object(["slot": .number(Double(slot)), "of": .number(Double(of))])
}

@Test func choiceSwatchTakesTheFirstEntry() {
    let colors = [("open", 2), ("open", 8), ("odd", 40)].map {
        Components.Look(["key": .string($0.0), "color": swatch($0.1)])
    }
    #expect(choiceSwatch(colors, "open")?.slot == 2)
    // A slot out of range draws as slot 0, the neutral grey.
    #expect(choiceSwatch(colors, "odd").map(Palette.slot(of:)) == 0)
    #expect(choiceSwatch(colors, "done") == nil)
    let many = (0..<201).map { Components.Look(["key": .string("v\($0)"), "color": swatch(7)]) }
    #expect(choiceSwatch(many, "v199")?.slot == 7)
    #expect(choiceSwatch(many, "v200") == nil)
    // An entry without a swatch gives no colour.
    #expect(choiceSwatch([Components.Look(["key": .string("x")])], "x") == nil)
}

@MainActor @Test func looksIsClaimedAndColoursTheChosenValue() throws {
    let r = Renderers.components()
    #expect(r.caps.contains("halyard-components.looks@1"))
    let f = try #require(fixtures().first { $0.file == "widgets/input-choice-colors.json" })
    let status = try #require(f.page.blocks.first { $0.id == "in:status" })
    let choices = ["open", "progress", "blocked", "done"].map { Baseline.Choice(["value": .string($0), "label": .string($0)]) }
    #expect(r.choiceColor(status, choices, "progress") != nil)
    // An entry for a value the choices do not have is ignored.
    var extra = status
    extra.decor = [Halyard.Decoration(name: "halyard-components.looks@1",
                              props: ["looks": .array([.object(["key": .string("gone"), "color": swatch(8)])])])]
    #expect(r.choiceColor(extra, choices, "gone") == nil)
    var plain = status
    plain.decor = []
    #expect(r.choiceColor(plain, choices, "progress") == nil)
}
