import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private func entry(_ id: String, main: Bool = true, level: Double = 0, href: String = "") -> TreeNode {
    var props: Props = ["level": .number(level), "href": .string(href)]
    if main { props["weight"] = .string("main") }
    return TreeNode(block: Block(id: ID(stringLiteral: id), type: "halyard-components.menuitem@1", label: id, props: props))
}

private func section(_ entries: [TreeNode]) -> TreeNode {
    TreeNode(markup: Markup(id: "s", kind: "halyard-components.section@1", label: "S"), children: entries)
}

/// Each entry opens /<id>; "region", "task", "bad" and "same" break a rule.
private func nav(_ b: Block) -> (action: Action, path: String)? {
    let id = b.id.string
    if id == "none" { return nil }
    var a = Action(id: "open", kind: "open", label: "", scope: Scope(level: "block"), to: "/" + id)
    if id == "region" { a.region = "peek" }
    if id == "task" { a.intent = "task" }
    let path = id == "bad" ? "//evil" : id.hasPrefix("same") ? "/same" : "/" + id
    return (a, path)
}

@Test func mainEntriesFollowTheRule() {
    let root = TreeNode(children: [section([
        entry("plain", main: false), entry("a"), entry("nested", level: 1), entry("link", href: "https://x.example"),
        entry("none"), entry("region"), entry("task"), entry("bad"), entry("same1"), entry("same2"), entry("b"),
    ])])
    #expect(menuMains(root, nav: nav).map(\.path) == ["/a", "/same", "/b"])
}

@Test func atMostThreeMainEntries() {
    let root = TreeNode(children: [section(["a", "b", "c", "d"].map { entry($0) })])
    #expect(menuMains(root, nav: nav).map(\.path) == ["/a", "/b", "/c"])
}

@Test func quickActionsAreMainOpenActionsWithAPath() {
    func act(_ id: String, kind: String = "open", weight: String? = "main") -> Action {
        var a = Action(id: ID(stringLiteral: id), kind: kind, label: id, scope: Scope(level: "page"), to: "/" + id)
        a.weight = weight
        if id == "t" { a.intent = "task" }
        return a
    }
    let actions = [act("x", weight: nil), act("s", kind: "submit"), act("t"), act("bad"), act("u"), act("v"), act("w")]
    let q = menuQuickActions(actions) { $0.id.string == "bad" ? "nope" : $0.to }
    #expect(q.map(\.path) == ["/t", "/u", "/v"])
    #expect(q.first?.intent == "task")
}

@Test func openSectionsRoundTrip() {
    var raw = toggledSections("", "b", true)
    raw = toggledSections(raw, "a", true)
    #expect(openSections(raw) == ["a", "b"])
    raw = toggledSections(raw, "b", false)
    #expect(raw == "a")
    #expect(openSections("").isEmpty)
}
