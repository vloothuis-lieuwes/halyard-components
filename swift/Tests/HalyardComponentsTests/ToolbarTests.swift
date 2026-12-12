import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private func input(_ name: String, _ type: String, label: String = "", value: String = "", values: [String] = [],
    choices: [String] = []) -> Block
{
    var props: Props = ["name": .string(name), "input": .string(type)]
    if !value.isEmpty { props["value"] = .string(value) }
    if !values.isEmpty { props["values"] = .array(values.map(JSONValue.string)) }
    if !choices.isEmpty {
        props["choices"] = .array(choices.map { .object(["label": .string($0.isEmpty ? "Any" : $0.capitalized), "value": .string($0)]) })
    }
    return Block(id: ID("in:\(name)"), type: "halyard.input@1", label: label.isEmpty ? name.capitalized : label, props: props)
}

/// Adds a page form at the root with inputs and form actions.
private func addForm(_ p: inout Page, _ id: ID, _ inputs: [Block], open: String? = nil, submit: Bool = false) {
    p.blocks.append(contentsOf: inputs)
    var m = Markup(id: id, kind: "halyard.form@1", label: id.string.capitalized)
    m.start = inputs.first?.id
    m.end = inputs.last?.id
    p.markup = (p.markup ?? []) + [m]
    let scope = Scope(level: "markup", target: .string(id.string))
    if let open {
        var a = Action(id: ID("\(id.string):open"), kind: "open", label: "Apply", scope: scope, to: open)
        a.form = id
        p.actions = (p.actions ?? []) + [a]
    }
    if submit {
        var a = Action(id: ID("\(id.string):add"), kind: "submit", label: "Add", scope: scope)
        a.form = id
        p.actions = (p.actions ?? []) + [a]
    }
}

/// The query form of a table: search, sort, and a filter of each kind.
private func tableToolbar(_ p: inout Page) {
    addForm(&p, "find", [
        input("q", "text", label: "Search"),
        input("sort", "choice", value: "priority", choices: ["", "priority", "-priority", "status"]),
        input("status", "multichoice", values: ["ready"], choices: ["ready", "doing", "done"]),
        input("mine", "boolean"),
        input("due", "date"),
        input("effort", "number"),
    ], open: "/table")
}

@MainActor
private func lens<P: LensProps>(_ file: String, _ type: P.Type, edit: (inout Page) -> Void) async throws
    -> (LensItem<P>, () -> [Nav])
{
    var f = try #require(fixtures().first { $0.file == file })
    edit(&f.page)
    let client = StubClient(f.page)
    let r = Renderers.components()
    let session = PageSession(client: client, path: f.page.path, options: r.optimisticOptions)
    try await session.load()
    var navs: [Nav] = []
    let context = PageContext(session: session, renderers: r, hooks: ScreenHooks(navigate: { n, _ in navs.append(n) }))
    let props = try #require(P.decode(f.page.props))
    return (LensItem(page: f.page, props: props, root: try tree(f.page), context: context), { navs })
}

@MainActor @Test func listLensesClaimToolbarFormsAndLeaveTheRest() async throws {
    let (table, _) = try await lens("table.json", Components.TableV1.self) { p in
        tableToolbar(&p)
        addForm(&p, "quick", [input("title", "text")], submit: true)
        addForm(&p, "notes", [input("why", "longtext")], open: "/table")
    }
    #expect(listKeep(table) == ["find"])
    // The quick add and a query form with another input type stay above the lens.
    #expect(table.pageForms(skip: listKeep(table)).compactMap(\.markup?.id) == ["quick", "notes"])

    let (board, _) = try await lens("board.json", Components.BoardV1.self) { p in
        addForm(&p, "period", [input("view", "choice"), input("anchor", "date")], open: "/board")
    }
    #expect(listKeep(board).isEmpty)
    #expect(ListToolbar(page: board.page, forms: board.pageFormList(), pageActions: board.pageActions).isEmpty)

    let (timeline, _) = try await lens("timeline.json", Components.TimelineV1.self) { p in
        addForm(&p, "period", [input("view", "choice"), input("anchor", "date")], open: "/timeline")
        addForm(&p, "find", [input("q", "text")], open: "/timeline")
    }
    #expect(listKeep(timeline, period: true) == ["period", "find"])
}

@MainActor @Test func aPageWithoutToolbarFormsKeepsItsFormsAbove() async throws {
    let (item, _) = try await lens("table.json", Components.TableV1.self) { p in
        addForm(&p, "who", [input("owner", "relation")], open: "/table")
    }
    #expect(listKeep(item).isEmpty)
    #expect(item.pageForms(skip: listKeep(item)).compactMap(\.markup?.id) == ["who"])
    #expect(ListToolbar(page: item.page, forms: item.pageFormList(), pageActions: item.pageActions, sortFields: tableSortFields(item)).isEmpty)
}

@MainActor @Test func theToolbarSplitsSearchSortAndFilters() async throws {
    let (item, _) = try await lens("table.json", Components.TableV1.self) { tableToolbar(&$0) }
    let t = ListToolbar(page: item.page, forms: item.pageFormList(), pageActions: item.pageActions, sortFields: tableSortFields(item))
    #expect(t.searches.map(\.input.name) == ["q"])
    #expect(t.sort?.input.name == "sort")
    #expect(t.filters.map(\.input.name) == ["status", "mine", "due", "effort"])
    #expect(t.filters.filter(\.isSet).map(\.valueText) == ["Ready"])
    #expect(t.period == nil)
}

@Test func aSortInputNamesFieldsOrComesInPairs() throws {
    func form(_ choices: [String]) -> PageForm {
        let b = input("order", "choice", choices: choices)
        return PageForm(id: "f", label: "F", inputs: [try! #require(FormInput(b))],
            query: Action(id: "a", kind: "open", label: "A", scope: Scope(level: "markup", target: .string("f")), to: "/x"), submit: nil)
    }
    #expect(sortInput([form(["", "due", "-due"])])?.input.name == "order")
    #expect(sortInput([form(["due", "title"])]) == nil)
    #expect(sortInput([form(["due", "title"])], fields: ["due"])?.input.name == "order")
    #expect(sortInput([form(["a", "b"])], fields: ["due"]) == nil)
}

@MainActor @Test func eachToolbarControlOpensItsQuery() async throws {
    let (item, navs) = try await lens("table.json", Components.TableV1.self) { tableToolbar(&$0) }
    let t = ListToolbar(page: item.page, forms: item.pageFormList(), pageActions: item.pageActions, sortFields: tableSortFields(item))
    let search = try #require(t.searches.first)
    let sort = try #require(t.sort)
    let f = Dictionary(uniqueKeysWithValues: t.filters.map { ($0.input.name, $0) })
    let day = try #require(Calendar.current.date(from: DateComponents(year: 2026, month: 12, day: 24)))

    item.run(search.send(.string("a b")))
    item.run(sort.send(.string("-priority")))
    item.run(f["status"]?.toggled("done", on: true))
    item.run(f["status"]?.toggled("ready", on: false))
    item.run(f["mine"]?.send(.bool(true)))
    item.run(f["due"]?.day(day))
    item.run(f["effort"]?.send(.string("3")))
    item.run(f["status"]?.cleared())
    #expect(navs().map(\.to) == [
        "/table?q=a%20b&sort=priority&status=ready",
        "/table?sort=-priority&status=ready",
        "/table?sort=priority&status=ready&status=done",
        "/table?sort=priority",
        "/table?sort=priority&status=ready&mine=true",
        "/table?sort=priority&status=ready&due=2026-12-24",
        "/table?sort=priority&status=ready&effort=3",
        "/table?sort=priority",
    ])
    // The page's own path: the query replaces the screen.
    #expect(navs().allSatisfy { $0.intent == "replace" })
}

@MainActor @Test func timelinePeriodControlsStepAndPickTheView() async throws {
    let (item, navs) = try await lens("timeline.json", Components.TimelineV1.self) { p in
        p.path = "/timeline?view=month&anchor=2026-12-01"
        addForm(&p, "period", [
            input("view", "choice", value: "month", choices: ["week", "month", "quarter"]),
            input("anchor", "date", value: "2026-12-01"),
        ], open: "/timeline")
        let page = Scope(level: "page")
        p.actions = (p.actions ?? []) + [
            Action(id: "prev", kind: "open", label: "Previous", scope: page, to: "/timeline?view=month&anchor=2026-11-01"),
            Action(id: "next", kind: "open", label: "Next", scope: page, to: "/timeline?view=month&anchor=2027-01-01"),
            Action(id: "drill", kind: "open", label: "All work", scope: page, to: "/timeline?team=core"),
        ]
    }
    let forms = item.pageFormList()
    let p = try #require(ListToolbar(page: item.page, forms: forms, pageActions: item.pageActions, period: true).period)
    #expect(p.previous?.id == "prev")
    #expect(p.next?.id == "next")
    #expect(p.mode == "month")
    #expect(p.modes.map(\.value) == ["week", "month", "quarter"])
    #expect(item.pageActions.filter { isPeriodStep($0, item.page, forms) }.map(\.id) == ["prev", "next"])

    let now = try #require(Calendar.current.date(from: DateComponents(year: 2026, month: 12, day: 6)))
    item.run(p.today(now))
    item.run(p.view("week", now: now))
    #expect(navs().map(\.to) == ["/timeline?view=month&anchor=2026-12-06", "/timeline?view=week&anchor=2026-12-01"])
}

/// Adds a one-text-input form whose submit action has props.lane.
private func addLaneForm(_ p: inout Page, _ id: ID, lane: JSONValue) {
    addForm(&p, id, [input("title-\(id.string)", "text")])
    var a = Action(id: ID("\(id.string):add"), kind: "submit", label: "Add", scope: Scope(level: "markup", target: .string(id.string)))
    a.form = id
    a.props = ["lane": lane]
    p.actions = (p.actions ?? []) + [a]
}

@MainActor @Test func aBoardClaimsTheFirstLaneFormPerLaneAndTheAddColumnForm() async throws {
    let (board, _) = try await lens("board.json", Components.BoardV1.self) { p in
        addLaneForm(&p, "ready", lane: .string("lane:ready"))
        addLaneForm(&p, "ready2", lane: .string("lane:ready"))
        addLaneForm(&p, "ghost", lane: .string("lane:ghost"))
        addLaneForm(&p, "self", lane: .string("ready"))
        addLaneForm(&p, "number", lane: .number(3))
        addLaneForm(&p, "column", lane: .string(""))
        addLaneForm(&p, "column2", lane: .string(""))
        addForm(&p, "two", [input("a", "text"), input("b", "text")])
        var a = Action(id: "two:add", kind: "submit", label: "Add", scope: Scope(level: "markup", target: .string("two")))
        a.form = "two"
        a.props = ["lane": .string("lane:done")]
        p.actions = (p.actions ?? []) + [a]
    }
    let lf = board.laneFormList()
    #expect(lf.byLane.mapValues(\.form) == ["lane:ready": "ready"])
    #expect(lf.byLane["lane:ready"]?.input.id == "in:title-ready")
    #expect(lf.addColumn?.form == "column")
    #expect(lf.ids == ["ready", "column"])
    let keep = listKeep(board).union(lf.ids)
    #expect(board.pageForms(skip: keep).compactMap(\.markup?.id) == ["ready2", "ghost", "self", "number", "column2", "two"])
}

@MainActor @Test func timelineAndCalendarClaimThePeriodStepsTheyDraw() async throws {
    let (item, _) = try await lens("timeline.json", Components.TimelineV1.self) { p in
        p.path = "/timeline?view=month&anchor=2026-12-01"
        addForm(&p, "period", [
            input("view", "choice", value: "month", choices: ["week", "month", "quarter"]),
            input("anchor", "date", value: "2026-12-01"),
        ], open: "/timeline")
        let page = Scope(level: "page")
        p.actions = (p.actions ?? []) + [
            Action(id: "prev", kind: "open", label: "Previous", scope: page, to: "/timeline?view=month&anchor=2026-11-01"),
            Action(id: "next", kind: "open", label: "Next", scope: page, to: "/timeline?view=month&anchor=2027-01-01"),
            Action(id: "drill", kind: "open", label: "All work", scope: page, to: "/timeline?team=core"),
        ]
    }
    // The drill link is not a period step: the toolbar keeps it.
    #expect(claimedActions("halyard-components.timeline@1", item.page) == ["prev", "next"])
    let cal = try #require(fixtures().first { $0.file == "widgets/calendar-month.json" }).page
    #expect(claimedActions("halyard-components.calendar@1", cal) == ["prev", "next"])
    // The core toolbar asks the registered lens.
    let r = Renderers.components()
    #expect(r.claimed(cal) == ["prev", "next"])
    #expect(r.claimed(item.page) == ["prev", "next"])
    // A page that fails the lens check is drawn as the outline and claims nothing.
    #expect(claimedActions("halyard-components.timeline@1", cal).isEmpty)
}

@MainActor @Test func theNavHeadIsTheSwitcherAndThePageActions() async throws {
    let (menu, _) = try await lens("menu.json", Components.NavV1.self) { _ in }
    let head = try #require(menuHead(menu))
    #expect(head.after != nil)
    #expect(menuSwitchers(menu.root).map(\.id) == ["space"])
    // Without places@1 the sidebar keeps the app's name.
    let (plain, _) = try await lens("menu.json", Components.NavV1.self) { p in
        p.blocks.removeAll { $0.type == Components.PlacesV1.typeName }
    }
    #expect(menuHead(plain) == nil)
}
