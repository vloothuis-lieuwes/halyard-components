import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private func editAction(_ edit: JSONValue, confirm: String? = nil, level: String = "field") -> Action {
    var a = Action(id: "e", kind: "submit", label: "Set", scope: Scope(level: level, field: "f"))
    a.props = ["edit": edit]
    a.confirm = confirm
    return a
}

@Test func actionEditDecodesAndRefusesWhatItCannotDraw() {
    #expect(actionEdit(editAction(.object([:])))?.input == .text)
    let n = actionEdit(editAction(.object(["input": .string("number"), "min": .string("0"), "step": .string("0.5")])))
    #expect(n?.input == .number && n?.min == "0" && n?.step == "0.5")
    let many = JSONValue.array(Array(repeating: .object(["value": .string("v"), "label": .string("L")]), count: 250))
    #expect(actionEdit(editAction(.object(["input": .string("choice"), "choices": many])))?.choices.count == maxEditChoices)
    #expect(actionEdit(editAction(.string("number"))) == nil)
    #expect(actionEdit(editAction(.object(["input": .string("relation")]))) == nil)
    #expect(actionEdit(editAction(.object(["input": .number(3)]))) == nil)
    #expect(actionEdit(editAction(.object(["input": .string("choice")]))) == nil)
    #expect(actionEdit(editAction(.object([:]), confirm: "Sure?")) == nil)
    #expect(actionEdit(editAction(.object([:]), level: "block")) == nil)
}

@Test func editStartsFromRawThenLabel() {
    var price = Baseline.Field(["field": .string("p"), "label": .string("P"), "value": .string("€ 12.50"), "kind": .string("money"), "raw": .string("12.50")])
    let num = Components.Edit(["input": .string("number")])
    #expect(editStart(num, price) == "12.50")
    price.kind = .x
    #expect(editStart(num, price) == "€ 12.50")
    let unit = Components.Edit(["input": .string("choice"), "choices": .array([
        .object(["value": .string("h"), "label": .string("hour")]), .object(["value": .string("d"), "label": .string("day")]),
    ])])
    #expect(editStart(unit, Baseline.Field(["label": .string("U"), "value": .string("day")])) == "d")
    #expect(editStart(unit, Baseline.Field(["label": .string("U"), "value": .string("h")])) == "h")
    #expect(editStart(unit, nil) == "")
}

@Test func numberHintsAreChecked() {
    let s = UIStrings(lang: "en", timeZone: nil)
    let e = Components.Edit(["input": .string("number"), "min": .string("0"), "max": .string("24"), "step": .string("0.25")])
    #expect(numberProblem(e, "7.5", s) == nil)
    #expect(numberProblem(e, "", s) == nil)
    #expect(numberProblem(e, "abc", s) == "Enter a number.")
    #expect(numberProblem(e, "-1", s) == "At least 0.")
    #expect(numberProblem(e, "25", s) == "At most 24.")
    #expect(numberProblem(e, "1.1", s) == "Use steps of 0.25.")
    #expect(numberProblem(Components.Edit(["input": .string("text")]), "abc", s) == nil)
}

@MainActor @Test func theGridOffersInlineEditsWhereTheClassAllows() async throws {
    let (item, client) = try await lensItem("widgets/table-grid.json", Components.TableV1.self)
    let mon = try #require(item.fieldActions("ann", "mon").first)
    #expect(actionEdit(mon)?.input == .number)
    #expect(item.fieldActions("day-total", "mon").isEmpty)
    #expect(item.fieldActions("ann", "total").isEmpty)
    item.perform(mon, subject: "ann", field: "mon", values: ["value": .string("7.5")])
    try await settle(client, count: 1)
    let s = try #require(await client.submits.first)
    #expect(s.action == "set-mon" && s.subject == "ann" && s.field == "mon")
    #expect(s.values?["value"] == .string("7.5"))
}

@Test func anOutcomeSetsTheCellState() {
    #expect(EditState(Outcome(outcome: "stored")) == .saved)
    #expect(EditState(Outcome(outcome: "refused")) == .failed)
    #expect(EditState(nil) == .failed)
    #expect(EditState(Outcome(outcome: "needs_input")) == .idle)
}
