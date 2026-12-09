import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private func entry(_ id: String, pin: Bool = true, href: String = "", type: String = "halyard-components.record@1") -> TreeNode {
    // An entry that is not main carries a label starting with "~"; nav reads it.
    TreeNode(block: Block(id: ID(stringLiteral: id), type: type, label: pin ? id : "~" + id, props: ["href": .string(href)]))
}

private func section(_ entries: [TreeNode]) -> TreeNode {
    TreeNode(markup: Markup(id: "s", kind: "halyard.section@1", label: "S"), children: entries)
}

private func group(_ entries: [TreeNode]) -> TreeNode {
    TreeNode(markup: Markup(id: "g", kind: "halyard-components.group@1", label: "G"), children: entries)
}

/// Each entry opens /<id>; "region", "task", "bad" and "same" break a rule.
private func nav(_ b: Block) -> (action: Action, path: String)? {
    let id = b.id.string
    if id == "none" { return nil }
    var a = Action(id: "open", kind: "open", label: "", scope: Scope(level: "block"), to: "/" + id)
    if b.label?.hasPrefix("~") != true { a.weight = "main" }
    if id == "region" { a.region = "peek" }
    if id == "task" { a.intent = "task" }
    let path = id == "bad" ? "//evil" : id.hasPrefix("same") ? "/same" : "/" + id
    return (a, path)
}

@Test func mainEntriesFollowTheRule() {
    let root = TreeNode(children: [
        entry("lead"),
        section([
            entry("plain", pin: false), entry("a"), group([entry("nested")]), entry("link", href: "https://x.example"),
            entry("none"), entry("region"), entry("task"), entry("bad"), entry("entry", type: "halyard.entry@1"),
            entry("same1"), entry("same2"), entry("b"),
        ]),
    ])
    #expect(menuMains(root, nav: nav).map(\.path) == ["/a", "/same", "/b"])
}

@Test func navRowsIndentNestedGroups() {
    let inner = TreeNode(markup: Markup(id: "g2", kind: "halyard-components.group@1"), children: [entry("c")])
    let s = section([entry("a"), TreeNode(markup: Markup(id: "g1", kind: "halyard-components.group@1", label: "Sub"), children: [entry("b"), inner])])
    #expect(navRows(s).map { "\($0.id.string):\($0.level)" } == ["a:0", "g1:0", "b:1", "c:2"])
}

@Test func badgesAreTheNonEmptyFieldValues() {
    let field = { (k: String, v: String) in JSONValue.object(["field": .string(k), "label": .string(k), "value": .string(v)]) }
    let p = Components.RecordV1.decode(["fields": .array([field("open", "4"), field("none", ""), field("late", "1 overdue")])])
    #expect(entryBadges(p).map(\.value) == ["4", "1 overdue"])
    let looks = [Components.Look(["key": .string("late"), "tone": .string("danger")])]
    #expect(badgeTone(looks, "late", entry: "info") == "danger")
    #expect(badgeTone(looks, "open", entry: "info") == "info")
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
