import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents

// aside@1 (vocabulary 11.9): which asides are well formed and lifted, the
// forms their buttons may send, and the contents that skip them.

private func mk(_ kind: String, _ id: ID, _ label: String = "", _ kids: TreeNode...) -> TreeNode {
    TreeNode(markup: Markup(id: id, kind: kind, label: label), children: kids)
}

private func blk(_ id: ID, _ type: String = "halyard-components.record@1") -> TreeNode {
    TreeNode(block: Block(id: id, type: type))
}

private func aside(_ id: ID, _ kids: TreeNode...) -> TreeNode {
    TreeNode(markup: Markup(id: id, kind: asideType), children: kids)
}

@Test func asideShape() {
    #expect(asideWellFormed(aside("a", blk("b"), mk("halyard-components.grid@1", "g", "", blk("c")))))
    #expect(!asideWellFormed(aside("a", blk("in", "halyard.input@1"))))
    #expect(!asideWellFormed(aside("a", mk("halyard-components.grid@1", "g", "Grid", blk("c")))))
    #expect(!asideWellFormed(aside("a", mk("halyard.section@1", "s", "", blk("c")))))
    #expect(!asideWellFormed(aside("a", aside("b"))))
}

@Test func asideLeading() {
    let ids = { (ns: [TreeNode]) in leadingAsides(ns).compactMap { $0.markup?.id } }
    #expect(ids([aside("a"), aside("b"), blk("x"), aside("c")]) == ["a", "b"])
    #expect(ids([blk("x"), aside("a")]) == [])
    #expect(ids([aside("a"), aside("bad", blk("in", "halyard.input@1")), aside("c")]) == ["a"])
    #expect(ids((0..<12).map { aside("a\($0)") }).count == maxLiftedAsides)
}

@Test func asideBodyAndForms() {
    let tabA = mk("halyard-components.tab@1", "ta", "A", blk("x"))
    let tabB = mk("halyard-components.tab@1", "tb", "B", aside("side", blk("card")), mk("halyard.form@1", "f", "Form"),
        mk("halyard-components.tab@1", "inner", "Inner", mk("halyard.form@1", "g", "Hidden")))
    let root = TreeNode(children: [tabA, tabB])
    let body = drawnBody(root) { $0.last }
    #expect(leadingAsides(body).compactMap { $0.markup?.id } == ["side"])
    #expect(hasLeadingAsides(root))
    #expect(!hasLeadingAsides(TreeNode(children: [tabA])))
    // A form in a nested tab bar may be closed: it does not count.
    #expect(drawnForms(body) == ["f"])
    var send = Action(id: "send", kind: "submit", label: "Send", scope: Scope(level: "markup"))
    send.form = "f"
    var other = Action(id: "other", kind: "submit", label: "Other", scope: Scope(level: "markup"))
    other.form = "g"
    let plain = Action(id: "plain", kind: "submit", label: "Plain", scope: Scope(level: "markup"))
    #expect(asideActions([send, other, plain], forms: drawnForms(body)).map(\.id) == ["send", "plain"])
}

@Test func navSkipsAsides() {
    func diff(_ id: ID) -> TreeNode {
        TreeNode(block: Block(id: id, type: "halyard-components.diff@1", props: ["hunks": .array([.object(["op": .string("insert"), "text": .string("x")])])]))
    }
    let root = TreeNode(children: [
        TreeNode(markup: Markup(id: "side", kind: asideType, label: "Status"), children: [diff("d1")]),
        aside("bad", mk("halyard.section@1", "inner", "Inner", diff("d2"))),
        mk("halyard.section@1", "s", "Body"),
    ])
    let m = buildNav(root) { $0.first }
    #expect(m.entries.map(\.id) == ["s"])
    #expect(m.changes.map(\.block) == ["d1", "d2"])
}
