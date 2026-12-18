import SwiftUI
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

@MainActor
@Test func qrCodeKeepsTheQuietZoneAndBoundsUTF8Input() throws {
    let code = try #require(QRCode.image("Hi"))
    #expect(code.width == code.height)
    #expect(code.width >= 21 + 8)
    #expect(QRCode.image("") == nil)
    #expect(QRCode.image(String(repeating: "é", count: 256)) != nil)
    #expect(QRCode.image(String(repeating: "é", count: 257)) == nil)
}

private func workshopPage() throws -> Page {
    try #require(fixtures().first { $0.file == "widgets/workshop.json" }).page
}

@Test func workshopPlacementChecksShapeAndTargets() throws {
    let block = try #require(workshopPage().blocks.first { $0.id == "goals" })
    var props = try #require(Components.MatrixV1.decode(block.props))
    #expect(WorkshopModel(props).placement("review", to: "a") == nil)
    props.move = "place"
    let board = WorkshopModel(props)
    #expect(board.valid)
    #expect(board.placement("review", to: "a") == ["item": .string("review"), "destination": .string("a")])
    #expect(board.placement("brief", to: "")?["destination"] == .string(""))
    #expect(board.placement("brief", to: "a") == nil)
    #expect(board.placement("review", to: "missing") == nil)
    #expect(board.placement("unknown", to: "a") == nil)
    props.cells.removeLast()
    #expect(!WorkshopModel(props).valid)
    #expect(WorkshopModel(props).placement("review", to: "a") == nil)
}

@Test func workshopGroupsHandleUnknownAndDuplicateIDs() throws {
    let block = try #require(workshopPage().blocks.first { $0.id == "ideas" })
    var props = try #require(Components.ClustersV1.decode(block.props))
    props.pool = true
    props.move = "move"
    props.items[0].destination = "old"
    let board = WorkshopModel(props)
    #expect(board.pool)
    #expect(board.destination(props.items[0]).isEmpty)
    #expect(board.placement("one", to: "review") != nil)
    props.items.append(props.items[0])
    #expect(!WorkshopModel(props).valid)
}

@Test func workshopPanelsAdaptToAvailableWidth() {
    func tracks(_ width: CGFloat, _ count: Int, minimum: CGFloat = 160) -> [Int] {
        planLayout(.stack, props: ["workshop": .bool(true)], width: width, minCell: minimum,
                   children: Array(repeating: nil, count: count)).tracks
    }
    #expect(tracks(390, 3) == [1])
    #expect(tracks(900, 2) == [1, 3])
    #expect(tracks(1150, 3) == [2, 5, 3])
    #expect(tracks(1150, 3, minimum: 250) == [1])
    #expect(tracks(1150, 4) == [1])
}

@Test func workshopGraphRoutesCyclesAndConvergingEdges() throws {
    var p = Components.DiagramV1([:])
    p.nodes = ["a", "b", "c", "a", ""].map { Components.Vertex(["id": .string($0)]) }
    p.edges = [("a", "b"), ("b", "a"), ("c", "b"), ("b", "b"), ("b", "missing")].map {
        Components.Connection(["from": .string($0), "to": .string($1)])
    }
    for vertical in [true, false] {
        let graph = WorkshopGraph(p, vertical: vertical)
        #expect(graph.nodes.count == 3)
        #expect(graph.links.count == 4)
        let bounds = CGRect(origin: .zero, size: graph.size)
        for rect in graph.frames.values { #expect(bounds.contains(rect)) }
        for link in graph.links {
            let frame = try #require(graph.frames[link.target.id])
            let end = try #require(link.route.last)
            #expect(vertical ? end.y == frame.minY : end.x == frame.minX)
            #expect(link.route.allSatisfy { bounds.contains($0) })
        }
        let ports = graph.links.filter { $0.target.id == "b" }.map { vertical ? $0.badge.x : $0.badge.y }
        #expect(Set(ports).count == 3)
    }
}

#if os(macOS)
@MainActor @Test func workshopSelectionShowsVotesWithoutGrantingMoves() async throws {
    let page = try workshopPage()
    let (context, _) = try await stageContext(page)
    let blocks = page.blocks.filter { $0.id == "goals" }
    let stage = Stage(rows(context, blocks))
    defer { stage.close() }
    #expect(try await stage.until { stage.find("Clearer briefs") != nil })
    stage.find("Clearer briefs")?.press()
    #expect(try await stage.until { stage.text.contains("Your vote") })
    #expect(stage.text.contains("Quick win"))
    #expect(!stage.text.contains("Move"))
}

@MainActor @Test func workshopSelectionCanMoveToAnotherCell() async throws {
    var page = try workshopPage()
    var block = try #require(page.blocks.first { $0.id == "goals" })
    block.class = "sortable"
    block.props?["move"] = .string("place")
    page.blocks = [block]
    page.classes = ["sortable": BlockClass(actions: ["place"])]
    page.actions = [Action(id: "place", kind: "submit", label: "Move", scope: Scope(level: "block"))]
    let (context, client) = try await stageContext(page)
    let stage = Stage(rows(context, page.blocks))
    defer { stage.close() }
    #expect(try await stage.until { stage.find("Faster reviews") != nil })
    stage.find("Faster reviews")?.press()
    let label = "Move · Faster reviews · Quick win"
    #expect(try await stage.until { stage.find(label) != nil })
    stage.find(label)?.press()
    try await settle(client, count: 1)
    let submit = try #require(await client.submits.first)
    #expect(submit.action == "place")
    #expect(submit.subject == "goals")
    #expect(submit.values?["item"] == .string("review"))
    #expect(submit.values?["destination"] == .string("a"))
}

@MainActor @Test func workshopItemPlacesThreePanelsAcrossAWidePage() async throws {
    var page = try workshopPage()
    page.blocks = page.blocks.filter { ["ideas", "goals", "process"].contains($0.id) }
    var panels = Markup(id: "panels", kind: Components.StackV1.typeName)
    panels.start = "ideas"
    panels.end = "process"
    panels.props = ["workshop": .bool(true)]
    page.markup = [panels]
    let view = PageView(path: page.path, client: StubClient(page), renderers: .components(), navigate: { _, _ in })
    let stage = Stage(view, width: 1350, height: 900)
    defer { stage.close() }
    #expect(try await stage.until {
        let elements = stage.elements
        @MainActor func heading(_ name: String) -> Spoken? { elements.first { $0.value == name || $0.label == name } }
        guard let a = heading("Ideas"), let b = heading("Priorities"), let c = heading("Process") else { return false }
        return a.frame.maxX < b.frame.minX && b.frame.maxX < c.frame.minX
    })
}
#endif
