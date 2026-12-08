import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private func row(_ id: String, _ label: String, _ fields: [(String, String, String)]) -> Block {
    let fs: [JSONValue] = fields.map { .object(["field": .string($0.0), "label": .string($0.1), "value": .string($0.2)]) }
    return Block(id: ID(id), type: "halyard-components.record@1", label: label, props: ["fields": .array(fs)])
}

@Test func tileColumnsFollowFirstSeenKeys() {
    let rows = [
        row("high", "High", [("title", "Title", "High"), ("ready", "Ready", "3"), ("", "Note", "x")]),
        row("low", "Low", [("ready", "Other", "6"), ("done", "", "2")]),
    ]
    #expect(tileColumns(rows) == [TileColumn(field: "ready", label: "Ready"), TileColumn(field: "done", label: "done")])
    #expect(tileColumns([]) == nil)
    let metric = Block(id: "m", type: "halyard-components.metric@1", label: "M", props: [:])
    #expect(tileColumns(rows + [metric]) == nil)
    let wide = row("w", "W", (0..<80).map { ("f\($0)", "F", "1") })
    #expect(tileColumns([wide])?.count == 50)
}

@Test func matrixFixtureIsATileTable() throws {
    let page = try #require(fixtures().first { $0.file == "widgets/dashboard-matrix.json" }).page
    let rows = page.blocks.filter { $0.type == "halyard-components.record@1" }
    #expect(tileColumns(rows)?.map(\.label) == ["Ready", "Doing", "Review", "Done"])
}
