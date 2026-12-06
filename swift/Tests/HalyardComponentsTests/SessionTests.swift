import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

/// A client that serves one page and records submits.
actor StubClient: SessionClient {
    let page: Page
    var submits: [Submit] = []

    init(_ page: Page) { self.page = page }

    func page(_ path: String) async throws -> Page { page }

    func submit(_ s: Submit) async throws -> Outcome {
        submits.append(s)
        return Outcome(outcome: "stored", frame: Frame(position: page.position, reload: false))
    }

    func stream(path: String, position: String, onOpen: @escaping @Sendable () async -> Void,
        onFrame: @escaping @Sendable (Frame) async throws -> Void) async throws -> StreamEnd { .static }
}

@MainActor
func lensItem<P: LensProps>(_ file: String, _ type: P.Type, edit: (inout Page) -> Void = { _ in }) async throws -> (LensItem<P>, StubClient) {
    var f = try #require(fixtures().first { $0.file == file })
    edit(&f.page)
    let client = StubClient(f.page)
    let r = Renderers.components()
    let session = PageSession(client: client, path: f.page.path, options: r.optimisticOptions)
    try await session.load()
    let context = PageContext(session: session, renderers: r) { _, _ in }
    let props = try #require(P.decode(f.page.props))
    return (LensItem(page: f.page, props: props, root: try tree(f.page), context: context), client)
}

@MainActor func settle(_ client: StubClient, count: Int) async throws {
    for _ in 0..<200 where await client.submits.count < count { try await Task.sleep(for: .milliseconds(5)) }
}

@MainActor @Test func aCardDropOnALaneSubmitsTheMove() async throws {
    let (item, client) = try await lensItem("board.json", Components.BoardV1.self)
    let card = try #require(item.page.blocks.first)
    let lanes = (item.page.markup ?? []).filter { $0.kind == "halyard-components.lane@1" }
    let target = try #require(lanes.first { item.canDrop(card.id, on: $0.id) && $0.start != card.id })
    #expect(item.drop(card.id, on: target.id, before: ""))
    try await settle(client, count: 1)
    let sent = try #require(await client.submits.first)
    #expect(sent.subject == card.id)
    #expect(sent.target == target.id)
}

@MainActor @Test func aSelectionDragDropsTheCardsThatFit() async throws {
    let (item, client) = try await lensItem("board.json", Components.BoardV1.self) { page in
        if let i = page.actions?.firstIndex(where: { $0.id == "move" }) { page.actions?[i].many = true }
    }
    #expect(bulkFit(item, lane: "lane:doing") == nil)
    item.selection.wrappedValue = ["T-1", "T-3"]
    #expect(bulkFit(item, lane: "lane:doing") == "1 of 2")
    #expect(bulkFit(item, lane: "lane:doing", UIStrings(lang: "nl-NL", timeZone: nil)) == "1 van 2")
    #expect(bulkFit(item, lane: "lane:ready") == "1 of 2")
    #expect(item.bulkDrop("T-1", on: "lane:doing"))
    try await settle(client, count: 1)
    let sent = try #require(await client.submits.first)
    #expect(sent.subjects == ["T-1"])
    #expect(sent.target == "lane:doing")
}

@MainActor @Test func aTimelineDragSendsBothEnds() async throws {
    let (item, client) = try await lensItem("timeline.json", Components.TimelineV1.self)
    let bar: ID = "B-2"
    #expect(item.dragAction(bar) != nil)
    item.drag(bar, start: "2026-12-05", end: "2026-12-11")
    try await settle(client, count: 1)
    let sent = try #require(await client.submits.first)
    #expect(sent.values?["start"] == .string("2026-12-05"))
    #expect(sent.values?["end"] == .string("2026-12-11"))
    // A locked bar has no drag.
    #expect(item.dragAction("B-1") == nil)
}

@MainActor @Test func aCalendarDropMovesTheEventKeepingItsLength() async throws {
    let (item, client) = try await lensItem("calendar.json", Components.CalendarV1.self)
    let day = try #require(parseInstant("2026-12-03")?.date)
    #expect(reschedule(item, "SPR-8", to: day))
    try await settle(client, count: 1)
    let sent = try #require(await client.submits.first)
    #expect(sent.values?["start"] == .string("2026-12-03"))
    #expect(sent.values?["end"] == .string("2026-12-14"))
}

@MainActor @Test func externalEntriesAskFirstAndOnlyForWebAddresses() async throws {
    let (item, _) = try await lensItem("menu.json", Components.MenuV1.self)
    for bad in ["javascript:alert(1)", "//evil.example", "/\\evil.example", "file:///etc/passwd", "mailto:a@example.org",
                "data:text/html,x", "", "relative/path", "/a\u{2028}b"] {
        item.openExternal(bad)
        #expect(item.context.external == nil, "\(bad)")
    }
    item.openExternal("https://example.org/help")
    #expect(item.context.external?.absoluteString == "https://example.org/help")
}

@MainActor @Test func aClosedTabWithoutNavigationOnlyOpens() async throws {
    let (item, client) = try await lensItem("item-tabs.json", Components.ItemV1.self)
    let tab = try #require(item.page.markup?.first { $0.kind == "halyard-components.tab@1" })
    let navigates = item.markupActions(tab.id).contains { $0.kind != "submit" && !($0.to ?? "").isEmpty }
    #expect(tabNavigation(item, tab.id) == navigates)
    #expect(await client.submits.isEmpty)
}

@MainActor @Test func tableRowsOfAnotherGroupKeyCannotJoinTheSelection() async throws {
    let (item, _) = try await lensItem("table.json", Components.TableV1.self) { page in
        page.classes = ["a": BlockClass(actions: ["close"], select: "a"), "b": BlockClass(actions: ["close"], select: "b"),
            "n": BlockClass(actions: [])]
        page.blocks[0].`class` = "a"
        page.blocks[1].`class` = "b"
        page.blocks[2].`class` = "n"
        var close = Action(id: "close", kind: "submit", label: "Close", scope: Scope(level: "block"))
        close.many = true
        page.actions = (page.actions ?? []) + [close]
    }
    #expect(!selectionOff(item, "T-3"))
    item.context.selecting = true
    #expect(!selectionOff(item, "T-1"))
    #expect(selectionOff(item, "T-3"))
    item.selection.wrappedValue = ["T-1"]
    #expect(selectionOff(item, "T-2"))
    #expect(!selectionOff(item, "T-1"))
    item.selection.wrappedValue = ["T-1", "T-2"]
    #expect(item.selection.wrappedValue == ["T-1"])
}

@MainActor @Test func theThreadComposerSendsItsForm() async throws {
    let (item, client) = try await lensItem("thread.json", Components.ThreadV1.self)
    let c = try #require(composer(item))
    #expect(c.form == "form:comment")
    #expect(c.action.id == "comment")
    item.context.setTyped(c.input.id, .string("Looks good"))
    item.perform(c.action, subject: c.form)
    try await settle(client, count: 1)
    let sent = try #require(await client.submits.first)
    #expect(sent.subject == "form:comment")
    #expect(sent.values?["text"] == .string("Looks good"))
}

@MainActor @Test func aLaneQuickAddSendsItsFormWithEnterAndClearsOnceStored() async throws {
    let (item, client) = try await lensItem("widgets/board-add-column.json", Components.BoardV1.self)
    let lf = item.laneFormList()
    let q = try #require(lf.byLane["l:doing"])
    #expect(q.form == "form:add:doing")
    #expect(lf.addColumn?.action.id == "add-column")
    item.context.setTyped(q.input.id, .string("New card"))
    item.context.enter(q.input.id, form: q.form)
    try await settle(client, count: 1)
    let sent = try #require(await client.submits.first)
    #expect(sent.action == "add:doing")
    #expect(sent.subject == "form:add:doing")
    #expect(sent.values?["title"] == .string("New card"))
    for _ in 0..<200 where item.context.typed[q.input.id] != nil { try await Task.sleep(for: .milliseconds(5)) }
    #expect(item.context.typed[q.input.id] == nil)
}

@MainActor @Test func pageFormsAreDrawnAboveTheLens() async throws {
    let (item, _) = try await lensItem("calendar.json", Components.CalendarV1.self)
    #expect(item.pageForms().compactMap(\.markup?.id) == ["form:period"])
    #expect(!item.withoutPageForms().root.children.contains(where: isPageForm))
    #expect(item.formActions("form:period").map(\.id) == ["period"])
}

@MainActor @Test func anAutosaveFormInASectionHasNoButton() async throws {
    let (item, _) = try await lensItem("item-form.json", Components.ItemV1.self)
    #expect(item.autosaveAction("form:task")?.id == "save:task")
    #expect(item.buttonActions("form:task").isEmpty)
    #expect(item.autosaveAction("form:note") == nil)
    #expect(item.buttonActions("form:note").map(\.id) == ["note:add"])
}

@MainActor @Test func aFormLabelThatRepeatsItsSectionIsLeftOut() async throws {
    let (item, _) = try await lensItem("item-form.json", Components.ItemV1.self)
    let markup = item.page.markup ?? []
    let form = try #require(markup.first { $0.id == "form:task" })
    #expect(!repeatsSectionLabel(form, "Task"))
    var same = form
    same.label = " Task "
    #expect(repeatsSectionLabel(same, "Task"))
    #expect(!repeatsSectionLabel(same, nil))
    same.label = ""
    #expect(!repeatsSectionLabel(same, ""))
}

@MainActor @Test func onlyAManualOrderDropSendsBefore() async throws {
    let (wall, wallClient) = try await lensItem("board-wall.json", Components.BoardV1.self)
    let card = try #require(wall.page.blocks.first)
    let lane = try #require((wall.page.markup ?? []).first { wall.canDrop(card.id, on: $0.id) && $0.start != card.id })
    #expect(wall.orderedDrop(card.id, on: lane.id, before: ""))
    try await settle(wallClient, count: 1)
    #expect(await wallClient.submits.first?.values?["before"] == .string(""))

    let (board, boardClient) = try await lensItem("board.json", Components.BoardV1.self)
    let first = try #require(board.page.blocks.first)
    let target = try #require((board.page.markup ?? []).first { board.canDrop(first.id, on: $0.id) && $0.start != first.id })
    #expect(board.orderedDrop(first.id, on: target.id, before: ""))
    try await settle(boardClient, count: 1)
    #expect(await boardClient.submits.first?.values?["before"] == nil)
}
