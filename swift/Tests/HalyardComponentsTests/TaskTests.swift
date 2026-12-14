import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private struct TaskVectors: Decodable {
    struct Case: Decodable {
        struct Item: Decodable {
            let line: Int
            let done: Bool
            let text: String
        }
        let name: String
        let source: String
        let tasks: [Item]
    }
    let cases: [Case]
}

private func taskVectors() throws -> [TaskVectors.Case] {
    let data = try Data(contentsOf: fixtureDir.appending(path: "tasks/tasks.json"))
    return try JSONDecoder().decode(TaskVectors.self, from: data).cases
}

@Test func taskItemsFollowTheVectors() throws {
    let cases = try taskVectors()
    #expect(cases.count > 5)
    for c in cases {
        let want = c.tasks.map { MarkdownTask(line: $0.line, done: $0.done, text: $0.text) }
        #expect(markdownTasks(c.source) == want, "\(c.name)")
    }
}

@Test func taskItemsStayLinearOnHostileInput() {
    let src = String(repeating: ">", count: 100_000) + String(repeating: "- [", count: 50_000) + "\r\r\n\n"
        + String(repeating: "- [x] a\n", count: 20_000)
    #expect(markdownTasks(src).count == 20_000)
    for s in ["-", "- ", "- [", "- [ ", "1", "1.", "1. [x", "\r", ">"] { #expect(markdownTasks(s).isEmpty) }
}

@Test func tickActionNeedsATrueTickWithoutConfirm() {
    var a = Action(id: "t", kind: "submit", label: "Tick", scope: Scope(level: "block"))
    a.props = ["tick": .bool(true)]
    #expect(tickAction([a])?.id == "t")
    var s = a
    s.props = ["tick": .string("true")]
    var c = a
    c.confirm = "Sure?"
    var o = a
    o.kind = "open"
    var f = a
    f.scope = Scope(level: "field", field: "x")
    for bad in [s, c, o, f] { #expect(tickAction([bad]) == nil) }
}

@Test func tickPartsKeepIndexesPastCommentsQuotesAndFences() {
    let src = "Intro\r\n<!--\n- [ ] hidden\n-->\n> - [x] quoted\n```\n- [ ] code\n```\n- [ ] a\n    - [x] b"
    let parts = tickParts(src)
    let tasks = parts.compactMap { p -> (Int, String, Int, Bool)? in
        if case .task(let i, let t, let depth, let quoted) = p { return (i, t.text, depth, quoted) }
        return nil
    }
    #expect(tasks.map(\.0) == [1, 2, 3])
    #expect(tasks.map(\.1) == ["quoted", "a", "b"])
    #expect(tasks.map(\.2) == [0, 0, 2])
    #expect(tasks.map(\.3) == [true, false, false])
    #expect(parts.first == .markdown("Intro"))
    #expect(parts.contains(.markdown("```\n- [ ] code\n```")))
    #expect(!parts.contains { if case .markdown(let m) = $0 { m.contains("hidden") } else { false } })
}

@MainActor @Test func theItemPageSendsATickWithValues() async throws {
    let (item, client) = try await lensItem("widgets/item-task-ticks.json", Components.ItemV1.self)
    let tick = try #require(tickAction(item.blockActions("body")))
    // No class on the criteria: fail closed (core 6.3).
    #expect(tickAction(item.blockActions("criteria")) == nil)
    let body = try #require(item.page.blocks.first { $0.id == "body" })
    let text = try #require(item.blockItem(body, as: Components.TextV1.self))
    let t = markdownTasks(text.props.markdown)
    #expect(t.count == 5 && t.count { $0.done } == 2)
    item.perform(tick, subject: "body", values: ["task": .string("3"), "done": .string("true"), "text": .string(t[3].text)])
    try await settle(client, count: 1)
    let s = try #require(await client.submits.first)
    #expect(s.action == "tick" && s.subject == "body")
    #expect(s.values?["task"] == .string("3") && s.values?["done"] == .string("true") && s.values?["text"] == .string("Refresh before expiry"))
}

@Test func tickValuesAreStrings() {
    #expect(tickValues(3, true, "Ship it") == ["task": .string("3"), "done": .string("true"), "text": .string("Ship it")])
    #expect(tickValues(0, false, "")["done"] == .string("false"))
}

@MainActor @Test func theEditActionIsTheFirstBlockActionWithTheEditIcon() async throws {
    let (item, _) = try await lensItem("widgets/item-body.json", Components.ItemV1.self)
    let actions = item.blockActions("body")
    #expect(editAction(actions)?.id == "edit")
    #expect(editAction(actions.filter { $0.id != "edit" }) == nil)
}

/// Vocabulary 5.5.
@MainActor @Test func theCommentActionIsAnOpenActionOnASectionOrGroup() async throws {
    let (item, _) = try await lensItem("widgets/item-comments.json", Components.ItemV1.self)
    let section = try #require(item.page.markup?.first { $0.id == "s:recipients" })
    let group = try #require(item.page.markup?.first { $0.id == "g:purpose" })
    let found = try #require(commentAction(section, item.markupActions(section.id)))
    #expect(found.id == "c:recipients")
    #expect(commentCount(found) == "2")
    let none = try #require(commentAction(group, item.markupActions(group.id)))
    #expect(commentCount(none) == nil)
    var tab = section
    tab.kind = "halyard-components.tab@1"
    #expect(commentAction(tab, item.markupActions(section.id)) == nil)
}

@Test func aBadCommentCountIsNoneAndALargeOneIsCapped() throws {
    func count(_ json: String) throws -> String? {
        let a = try JSONDecoder().decode(Action.self, from: Data("""
        {"id": "c", "kind": "open", "label": "c", "scope": {"level": "markup"}, "props": {"icon": "comment", "count": \(json)}}
        """.utf8))
        return commentCount(a)
    }
    for bad in ["0", "-1", "1.5", "\"2\"", "null"] { #expect(try count(bad) == nil) }
    #expect(try count("99") == "99")
    #expect(try count("1e30") == "99+")
}
