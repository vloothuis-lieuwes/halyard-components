import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents

private func reviewRoot() throws -> TreeNode {
    try tree(fixtures().first { $0.file == "item-review.json" }!.page)
}

private func mk(_ kind: String, _ id: ID, _ label: String, _ kids: TreeNode...) -> TreeNode {
    TreeNode(markup: Markup(id: id, kind: kind, label: label), children: kids)
}

private func diff(_ id: ID, _ ops: String...) -> TreeNode {
    var hunks: [JSONValue] = []
    var i = 0
    while i + 1 < ops.count {
        hunks.append(.object(["op": .string(ops[i]), "text": .string(ops[i + 1])]))
        i += 2
    }
    return TreeNode(block: Block(id: id, type: "halyard-components.diff@1", props: ["hunks": .array(hunks)]))
}

private func first(_ tabs: [TreeNode]) -> TreeNode? { tabs.first }

@Test func navCountsTheReviewFixture() throws {
    let m = buildNav(try reviewRoot(), open: first)
    #expect(m.entries.map { "\($0.level)\($0.changed ? "*" : "") \($0.label)" } == [
        "0* Basic details", "1* Name of the processing", "1* Purpose", "0 Legal basis", "0* Retention",
        "0* Security", "1* Measures", "0* Recipients", "1* Internal", "0 Notes",
    ])
    #expect(m.changes.map { "\($0.block) \($0.section)" } == [
        "d:name Name of the processing", "d:purpose Purpose", "d:purpose Purpose",
        "d:retention Retention", "d:retention Retention", "d:retention Retention",
        "d:sec Measures", "d:int Internal", "d:leads Team leads",
    ])
    #expect(m.changes[4].nth == 1 && m.changes[4].key == m.changes[3].key && m.changes[4].index == 1)
    #expect(m.changes[0].text == "support")
}

@Test func navSkipsBlankLabelsLayoutAndClosedTabs() {
    let root = TreeNode(children: [
        mk("halyard.section@1", "blank", "  ", diff("d0", "equal", "a", "delete", "b", "insert", "c", "equal", "d", "insert", "e")),
        mk("halyard-components.stack@1", "layout", "", mk("halyard-components.group@1", "p", "Part", diff("d1", "equal", "same"))),
        mk("halyard-components.grid@1", "g", "Grid"),
        mk("halyard.form@1", "f", "Form"),
        mk("halyard-components.tab@1", "ta", "A", mk("halyard.section@1", "sa", "In A", diff("da", "insert", "x"))),
        mk("halyard-components.tab@1", "tb", "B", mk("halyard.section@1", "sb", "In B", diff("db", "delete", "y"))),
    ])
    let m = buildNav(root) { $0.last }
    #expect(m.entries.map(\.id) == ["p", "sb"])
    #expect(m.entries.map(\.changed) == [false, true])
    #expect(m.changes.map(\.block) == ["d0", "d0", "db"])
}

@Test func navCapsAndCutDiffs() {
    var ops: [String] = []
    for _ in 0..<(maxDiffHunks + 10) { ops += ["insert", "x", "equal", "y"] }
    func big(_ id: ID, _ ops: [String]) -> TreeNode {
        let hunks = stride(from: 0, to: ops.count, by: 2).map { JSONValue.object(["op": .string(ops[$0]), "text": .string(ops[$0 + 1])]) }
        return TreeNode(block: Block(id: id, type: "halyard-components.diff@1", props: ["hunks": .array(hunks)]))
    }
    let many = (0..<(maxNavEntries + 3)).map { _ in mk("halyard.section@1", "s", "S") }
    let m = buildNav(TreeNode(children: many + [big("big", ops)]), open: first)
    #expect(m.entries.count == maxNavEntries && m.entriesCut)
    #expect(m.incomplete && m.changes.count == maxDiffHunks / 2)
    let full = Array(ops.prefix(maxDiffHunks * 2))
    let n = buildNav(TreeNode(children: [big("a", full), big("b", full), big("c", full)]), open: first)
    #expect(n.changes.count == maxNavChanges && n.changesCut)
}

@Test func navKeepsTheCurrentChange() {
    let before = buildNav(TreeNode(children: [diff("d", "delete", "30", "insert", "90", "equal", " and ", "delete", "30", "insert", "90")]), open: first)
    let cur = before.changes[1]
    let after = buildNav(TreeNode(children: [diff("d", "insert", "new", "equal", " ", "delete", "30", "insert", "90", "equal", " and ", "delete", "30", "insert", "90")]), open: first)
    #expect(keepChange(cur, after.changes) == 2)
    let gone = buildNav(TreeNode(children: [diff("d", "delete", "30", "insert", "90")]), open: first)
    #expect(keepChange(cur, gone.changes) == nil)
    let other = buildNav(TreeNode(children: [diff("e", "delete", "30", "insert", "90", "equal", " ", "delete", "30", "insert", "90")]), open: first)
    #expect(keepChange(cur, other.changes) == nil)
}

@Test func navSplitsDiffsIntoParagraphs() {
    func h(_ op: String, _ t: String) -> Components.Hunk { Components.Hunk(["op": .string(op), "text": .string(t)]) }
    let hunks = [h("equal", "One "), h("delete", "a"), h("insert", "b"), h("equal", ".\n\nTwo "), h("insert", "c"), h("equal", ".\n\nThree."), h("insert", "\n\nFour.")]
    let (paras, at) = diffParagraphs(hunks)
    #expect(paras.count == 4)
    #expect(String(paras[1].characters) == "Two c.")
    #expect(at == [0, 1, 3])
}

@Test func navOffer() {
    #expect(NavOffer(["changes", "outline"]) == NavOffer(["changes"]))
    #expect(!NavOffer([]).any)
}

@Test func navOfferOfTheWrongTypeIsEmpty() {
    for v: JSONValue in [.string("contents"), .number(3), .array([.number(1), .null, .object(["contents": .bool(true)])])] {
        let values = Components.ItemV1.decode(["navigate": v])?.navigate ?? []
        let offer = NavOffer(values)
        #expect(!offer.any)
    }
}

@Test func navKeepsHostileTextAsText() {
    let evil = "<img src=x onerror=\"alert(1)\">\u{2028}\u{85}"
    let root = TreeNode(children: [mk("halyard.section@1", "s", evil, diff("d", "insert", evil))])
    let m = buildNav(root, open: first)
    #expect(m.entries.first?.label == "<img src=x onerror=\"alert(1)\">")
    #expect(m.changes.first?.text == "<img src=x onerror=\"alert(1)\">")
}

@Test func navCountsAWorstCasePageInBoundedTime() {
    var ops: [String] = []
    for _ in 0..<(maxDiffHunks / 2) { ops += ["insert", "\u{2028}x<b>", "equal", " "] }
    let hunks = stride(from: 0, to: ops.count, by: 2).map { JSONValue.object(["op": .string(ops[$0]), "text": .string(ops[$0 + 1])]) }
    let d = TreeNode(block: Block(id: "d", type: "halyard-components.diff@1", props: ["hunks": .array(hunks)]))
    let kids = (0..<300).map { _ in mk("halyard.section@1", "s", "S", mk("halyard-components.group@1", "p", "P", d)) }
    let start = ContinuousClock.now
    let m = buildNav(TreeNode(children: kids), open: first)
    #expect(ContinuousClock.now - start < .seconds(10))
    #expect(m.entries.count == maxNavEntries && m.changes.count == maxNavChanges)
    #expect(m.changes[0].text == "x<b>")
}
