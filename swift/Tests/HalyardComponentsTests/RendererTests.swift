import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

@Test func tilesPackRowByRow() {
    let rows = packTiles([1, 2, 1, 3, 9], columns: 3)
    #expect(rows.map { $0.map(\.index) } == [[0, 1], [2], [3], [4]])
    #expect(rows.last?.first?.span == 3)
    #expect(packTiles([1, 1], columns: 9).map { $0.count } == [2])
}

@Test func flowDropsBadEdgesAndCycles() {
    func node(_ id: String) -> Components.Node { Components.Node(["id": .string(id)]) }
    func edge(_ a: String, _ b: String, _ v: Double) -> Components.Edge {
        Components.Edge(["from": .string(a), "to": .string(b), "value": .number(v)])
    }
    let layout = flowLayout([node("a"), node("b"), node("c"), node("d")],
        [edge("a", "b", 5), edge("b", "c", 3), edge("c", "a", 1), edge("a", "x", 2), edge("b", "d", 0), edge("a", "c", 1)])
    #expect(layout.edges.map { "\($0.from)\($0.to)" } == ["ab", "bc", "ac"])
    #expect(layout.column == ["a": 0, "b": 1, "c": 2, "d": 0])
}

@Test func monthGridsAreWholeWeeks() {
    var cal = Calendar(identifier: .gregorian)
    cal.firstWeekday = 2
    cal.timeZone = TimeZone(identifier: "Europe/Amsterdam")!
    let anchor = cal.date(from: DateComponents(year: 2026, month: 12, day: 15))!
    let days = periodDays(view: "month", anchor: anchor, calendar: cal)
    #expect(days.count % 7 == 0)
    #expect(cal.component(.weekday, from: days[0]) == 2)
    #expect(days.contains { cal.isDate($0, inSameDayAs: cal.date(from: DateComponents(year: 2026, month: 12, day: 31))!) })
    #expect(periodDays(view: "week", anchor: anchor, calendar: cal).count == 7)
    #expect(periodDays(view: "day", anchor: anchor, calendar: cal).count == 1)
}

@Test func theLongestMenuPrefixIsCurrent() {
    let entries: [(id: ID, prefix: String)] = [("a", "/s/eng"), ("b", "/s/eng/board"), ("c", "/s/eng/board")]
    #expect(currentEntry(entries, path: "/s/eng/board/x") == "b")
    #expect(currentEntry(entries, path: "/s/eng/boards") == "a")
    #expect(currentEntry(entries, path: "/s/other") == nil)
    #expect(currentPrefix(navigation: "/list?q=1") == "/list")
}

@Test func unlabelledMenuSectionsHaveNoHeader() {
    #expect(!hasHeading(label: "", actions: 0))
    #expect(hasHeading(label: "Piles", actions: 0))
    #expect(hasHeading(label: "", actions: 1))
}

@Test func spansMoveByWholeDays() throws {
    let span = try #require(SpanRange(Components.Span(["start": .string("2026-12-01"), "end": .string("2026-12-03")])))
    #expect(span.moved(by: 2 * 86400, mode: "move") == ("2026-12-03", "2026-12-05"))
    #expect(span.moved(by: -86400, mode: "start") == ("2026-11-30", "2026-12-03"))
    #expect(span.moved(by: 86400, mode: "end") == ("2026-12-01", "2026-12-04"))
    #expect(span.moved(by: -5 * 86400, mode: "end") == ("2026-12-01", "2026-12-01"))
    #expect(SpanRange(Components.Span(["start": .string("2026-12-03"), "end": .string("2026-12-01")])) == nil)
}

@Test func diffsKeepHunksAndMarkWithoutColourAlone() {
    let hunks = [
        Components.Hunk(["op": .string("equal"), "text": .string("a")]),
        Components.Hunk(["op": .string("delete"), "text": .string("b")]),
        Components.Hunk(["op": .string("insert"), "text": .string("c")]),
    ]
    let text = diffText(hunks)
    #expect(String(text.characters) == "abc")
    let runs = Array(text.runs)
    #expect(runs.contains { $0.strikethroughStyle != nil })
    #expect(runs.contains { $0.underlineStyle != nil })
}

@Test func logLinesLoseControlCharacters() {
    #expect(plainLine("\u{1b}[31mred\u{1b}[0m\tok\u{9b}") == "[31mred[0m\tok")
}

@Test func downloadNamesStayInTheirFolder() {
    #expect(safeFileName("../../etc/passwd") == "passwd")
    #expect(safeFileName("..") == "download")
    #expect(safeFileName("a\u{0}b.txt") == "ab.txt")
    #expect(safeFileName("C:\\x\\report.pdf") == "report.pdf")
    #expect(safeFileName("a\u{85}b\u{2028}c\u{2029}.txt") == "abc.txt")
    #expect(safeFileName("invoice\u{202E}fdp.exe") == "invoicefdp.exe")
    #expect(safeFileName("\u{2066}\u{200F}") == "download")
    let long = safeFileName(String(repeating: "é", count: 1000))
    #expect(long.utf8.count <= 255 && !long.isEmpty)
}

/// Props of the wrong type never crash: a bad optional member takes its
/// default, and a bad core member makes the typed props nil, so the view
/// falls back.
@Test func wrongTypesDecodeToDefaultsOrNothing() throws {
    let dash = try #require(Components.DashboardV1.decode(["columns": .string("x"), "footer": .array([])]))
    #expect(dash.columns == 3 && dash.footer.isEmpty)
    let flow = try #require(Components.FlowV1.decode(["nodes": .string("x"), "edges": .number(1)]))
    #expect(flow.nodes.isEmpty && flow.edges.isEmpty)
    #expect(try #require(Components.RecordV1.decode(["span": .string("2026-12-01")])).span == nil)
    let log = try #require(Components.LogV1.decode(["state": .string("exploded")]))
    #expect(log.state == .running && logTone(log.state) == .active)
    #expect(Components.MetricV1.decode(["value": .object([:])]) == nil)
    #expect(SpanRange(Components.Span(["start": .number(1), "end": .bool(true)])) == nil)
}

/// The largest flow (500 nodes, 2000 edges, long chain plus back edges)
/// lays out quickly; more nodes and edges than that are cut.
@Test func theLargestFlowIsBounded() {
    func node(_ i: Int) -> Components.Node { Components.Node(["id": .string("n\(i)")]) }
    func edge(_ a: Int, _ b: Int) -> Components.Edge {
        Components.Edge(["from": .string("n\(a)"), "to": .string("n\(b)"), "value": .number(1)])
    }
    let nodes = (0..<600).map(node)
    var edges = (0..<599).map { edge($0, $0 + 1) }
    edges += (0..<2000).map { edge(($0 * 7) % 600, ($0 * 13) % 600) }
    let clock = ContinuousClock()
    var layout: HalyardComponents.FlowLayout?
    let took = clock.measure { layout = flowLayout(nodes, edges) }
    #expect(took < .seconds(2))
    #expect((layout?.edges.count ?? .max) <= 2000)
    #expect((layout?.column.count ?? .max) <= 500)
}

/// A timeline from year 1 to 9999 is cut to 3660 days.
@Test func theWidestTimelineIsBounded() throws {
    let span = try #require(SpanRange(Components.Span(["start": .string("0001-01-01"), "end": .string("9999-12-31")])))
    let row = TimelineRow(id: "a", label: "a", key: "", tone: "neutral", span: span, progress: -1, depth: 0, block: nil)
    #expect(timelineBounds([row]).days == 3660)
}

@Test func tabsOpenTheChosenThenTheMarkedTab() throws {
    let f = try #require(fixtures().first { $0.file == "item-tabs.json" })
    let root = try tree(f.page)
    func tabs(_ n: TreeNode) -> [TreeNode] {
        let here = n.children.filter { isKind($0.markup, "halyard-components.tab@1") }
        return here.isEmpty ? n.children.flatMap(tabs) : here
    }
    let list = tabs(root)
    #expect(list.count >= 2)
    let marked = list.first { Components.TabV1.decode($0.markup?.props)?.open == true } ?? list[0]
    #expect(openTab(list, chosen: nil)?.markup?.id == marked.markup?.id)
    #expect(openTab(list, chosen: list.last?.markup?.id)?.markup?.id == list.last?.markup?.id)
    #expect(openTab(list, chosen: "gone")?.markup?.id == marked.markup?.id)
}

@Test func tableGroupsKeepPageOrder() throws {
    let f = try #require(fixtures().first { $0.file == "table.json" })
    let groups = tableGroups(try tree(f.page))
    #expect(groups.map(\.id) == ["g:ready", "g:done"])
    #expect(groups[0].rows.map(\.id) == ["T-1", "T-2"])
    #expect(groups[0].rows[0].cell("priority")?.value == "high")
}

@Test func timelineRowsNestBarsInGroups() throws {
    let f = try #require(fixtures().first { $0.file == "timeline.json" })
    let rows = timelineRows(try tree(f.page))
    #expect(rows.map(\.id) == ["g:core", "B-1", "B-2", "g:docs", "B-3"])
    #expect(rows[1].depth == 1)
    #expect(rows.allSatisfy { $0.span != nil })
}

@MainActor @Test func regionTypesAreClaimed() {
    let caps = Renderers.components().caps
    for name in ["halyard-components.flyout@1", "halyard-components.inspector@1"] { #expect(caps.contains(name), "\(name)") }
}

@MainActor @Test func flyoutIsATransientOverlayWithTwoPages() throws {
    let r = Renderers.components()
    let fly = try #require(r.regionStyle("halyard-components.flyout@1"))
    #expect(fly.placement == .overlay)
    #expect(fly.rule == regionReset)
    #expect(fly.pages == 2)
    #expect(fly.transient)
    // An overlay entry carries no path (vocabulary 17).
    #expect(r.accepts(Region(id: "fly", type: "halyard-components.flyout@1")))
    #expect(!r.accepts(Region(id: "fly", type: "halyard-components.flyout@1", path: "/x")))
}

@Test func ownTextsFollowTheShellLang() {
    let nl = UIStrings(lang: "nl-BE", timeZone: nil)
    #expect(nl(CMsg.zoomIn) == "Inzoomen")
    #expect(nl(CMsg.name) == "Naam")
    #expect(nl.more(3) == "+3 meer")
    #expect(nl.collapse("Backlog") == "Backlog inklappen")
    let other = UIStrings(lang: "de", timeZone: nil)
    #expect(other(CMsg.zoomIn) == "Zoom in")
    #expect(other.open("Backlog") == "Open Backlog")
    // Every text has a Dutch entry.
    for lang in ["en", "nl"] { #expect(componentTables[lang]?.count == CMsg.allCases.count) }
}

@Test func markdownDropsCommentsOutsideCode() {
    let src = "## Log\n\n<!--\nWat is er gedaan?\n-->\n\nNotitie <!-- kort --> hier\n\n```\n<!-- code -->\n```\n<b>x</b> <!-- open"
    #expect(withoutComments(src) == "## Log\n\n\n\nNotitie  hier\n\n```\n<!-- code -->\n```\n<b>x</b> <!-- open")
    #expect(withoutComments("plain") == "plain")
}

@Test func markdownCommentsWorstCaseIsFast() {
    let clock = ContinuousClock()
    for src in [String(repeating: "<!--", count: 20_000), String(repeating: "<!--x-->\n", count: 20_000)] {
        let took = clock.measure { _ = withoutComments(src) }
        #expect(took < .seconds(1))
    }
}

@Test func fieldLinksAllowOnlyWebAndMail() {
    #expect(fieldLink("https://acme.example")?.mail == false)
    #expect(fieldLink("HTTP://acme.example/a?b#c")?.mail == false)
    #expect(fieldLink("mailto:info@acme.example")?.mail == true)
    for bad in [
        "", "mailto:", "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>", "vbscript:x",
        "file:///etc/passwd", "//evil.example", "/w/value-url", "acme.example", "https:acme.example", "https://",
        "https:///path", " https://acme.example", "https://acme.example/a b", "https://acme.example/\u{202E}gnp.exe",
        "https://acme.example/\u{0}", "https://acme.example/\u{2028}", "https://acme.example/\u{200B}",
        "mailto:a@b.example\nBcc:x@y", "https://" + String(repeating: "a", count: 2048),
    ] {
        #expect(fieldLink(bad) == nil, "\(bad.debugDescription)")
    }
}

@Test func fieldLooksPickTagsThenLookAndLink() {
    func sw(_ slot: Int, _ of: Int = 5) -> JSONValue { .object(["slot": .number(Double(slot)), "of": .number(Double(of))]) }
    func tag(_ f: String, _ l: String, _ c: JSONValue = sw(8)) -> Components.Fieldtag {
        Components.Fieldtag(["field": .string(f), "label": .string(l), "color": c])
    }
    func link(_ f: String, _ h: String) -> Components.Fieldlink {
        Components.Fieldlink(["field": .string(f), "href": .string(h)])
    }
    let looks = [Components.Look(["key": .string("l"), "color": sw(7)]),
                 Components.Look(["key": .string("ok"), "tone": .string("warning")])]
    let links = [link("site", "javascript:alert(1)"), link("site", "https://acme.example"), link("l", "https://acme.example"), link("ok", "https://acme.example")]
    let tags = [tag("l", "auth", sw(1)), tag("l", ""), tag("l", "x", sw(40))] + (0...5).map { tag("many", "t\($0)") }
    let l = fieldLook(looks: looks, links: links, tags: tags, field: "l")
    #expect(l.tags.map(\.label) == ["auth", "x"])
    #expect(l.tags.map { $0.color.map(Palette.slot(of:)) } == [1, 0])
    // fieldTags win over looks@1.
    #expect(l.link == nil && l.look == nil)
    #expect(fieldLook(looks: looks, links: links, tags: tags, field: "many").tags.isEmpty)
    #expect(fieldLook(looks: looks, links: links, tags: tags, field: "site").link == nil)
    // A field link keeps the look.
    let ok = fieldLook(looks: looks, links: links, tags: tags, field: "ok")
    #expect(ok.link?.href == "https://acme.example" && ok.look == .tone(.warning))
    #expect(fieldLook(looks: looks, links: links, tags: tags, field: "").link == nil)
}

@Test func recordDecorationsAreReadInPlace() {
    var b = Block(id: "r", type: "halyard-components.record@1", label: "R")
    #expect(RecordDecor(b).tone == "neutral" && RecordDecor(b).thumb == "" && RecordDecor(b).color == nil)
    b.decor = [
        Decoration(name: "halyard-components.tone@1", props: ["tone": .string("danger")]),
        Decoration(name: "halyard-components.tone@1", props: ["tone": .string("info")]),
        Decoration(name: "halyard-components.thumb@1", props: ["path": .string("https://evil.example/a.png")]),
        Decoration(name: "halyard-components.color@1", props: ["color": .object(["slot": .number(3), "of": .number(8)])]),
        Decoration(name: "halyard-components.looks@1", props: ["looks": .array([.object(["key": .string("f"), "tone": .string("success")])])]),
        Decoration(name: "halyard-components.icon@1", props: ["name": .string("inbox")]),
    ]
    let d = RecordDecor(b)
    // The first decoration of a name counts.
    #expect(d.tone == "danger")
    // The thumb is read as sent; Thumb loads only a server path.
    #expect(d.thumb == "https://evil.example/a.png" && thumbPath(d.thumb) == nil)
    #expect(d.color?.slot == 3)
    #expect(valueLook(d.looks, "f") == .tone(.success))
    #expect(decorIcon(b.decor) == "inbox")
    #expect(decorTone([Decoration(name: "halyard-components.tone@1", props: ["tone": .string("loud")])]) == "neutral")
}

@Test func chartFormFollowsShowsAndSeries() {
    #expect(chartForm(.trend, series: 3) == .line)
    #expect(chartForm(.parts, series: 1) == .pie)
    #expect(chartForm(.parts, series: 0) == .pie)
    #expect(chartForm(.parts, series: 2) == .stacked)
    #expect(chartForm(.compare, series: 2) == .bar)
    #expect(Components.ChartV1.decode(["shows": .string("pie")])?.shows == .compare)
}

@Test func stepsMarkStateNumberAndSafePaths() throws {
    func step(_ label: String, _ state: String = "", _ path: String = "") -> JSONValue {
        var o: [String: JSONValue] = ["label": .string(label)]
        if !state.isEmpty { o["state"] = .string(state) }
        if !path.isEmpty { o["path"] = .string(path) }
        return .object(o)
    }
    let p = try #require(Components.StepsV1.decode(["numbered": .bool(true), "steps": .array([
        step("Account", "done", "/onboarding/account"), step("Team", "current", "/onboarding/team"), step("Invite"),
    ])]))
    let rows = stepRows(p)
    #expect(rows.map(\.mark) == ["✓", "2", "3"])
    #expect(rows.map(\.state) == [.done, .current, .todo])
    #expect(rows.map(\.path) == ["/onboarding/account", "/onboarding/team", nil])

    let dotted = try #require(Components.StepsV1.decode(["steps": .array([step("A", "next"), step("B", "done")])]))
    #expect(stepRows(dotted).map(\.mark) == ["", "✓"])

    let hostile = ["javascript:alert(1)", "//evil.example/x", "https://evil.example/", "/\\evil", "relative", "/a\u{0}b", "/a\nb"]
    let bad = try #require(Components.StepsV1.decode(["steps": .array(hostile.map { step("S", "todo", $0) })]))
    #expect(stepRows(bad).allSatisfy { $0.path == nil })

    let many = try #require(Components.StepsV1.decode(["steps": .array((0..<60).map { step("S\($0)") })]))
    #expect(stepRows(many).count == 50)
}

@Test func phasesNumberStepsWithinTheCurrentPhase() throws {
    func step(_ label: String, _ state: String = "", _ path: String = "") -> JSONValue {
        var o: [String: JSONValue] = ["label": .string(label)]
        if !state.isEmpty { o["state"] = .string(state) }
        if !path.isEmpty { o["path"] = .string(path) }
        return .object(o)
    }
    let steps: JSONValue = .array([step("Discuss", "done"), step("Decide", "current")])
    let p = try #require(Components.StepsV1.decode([
        "phases": .array([step("Plan", "done"), step("Meet", "current"), step("Act", "", "/act")]), "steps": steps,
    ]))
    #expect(stepRows(p).map(\.mark) == ["✓", "2.2"])
    #expect(currentPhase(p) == CurrentPhase(number: 2, label: "Meet", after: StepRow(label: "Act", state: .todo, mark: "", path: "/act")))

    let unsafe = try #require(Components.StepsV1.decode([
        "phases": .array([step("Meet", "current"), step("Act", "", "javascript:alert(1)")]), "steps": steps,
    ]))
    #expect(currentPhase(unsafe)?.after == nil)

    let none = try #require(Components.StepsV1.decode(["phases": .array([step("Plan"), step("Meet")]), "steps": steps]))
    #expect(currentPhase(none) == nil)
    #expect(stepRows(none).map(\.mark) == ["✓", "2"])
}

private func bar(_ props: [String: Any]) throws -> Components.RecordV1 {
    var all: [String: Any] = ["span": ["start": "2026-12-04", "end": "2026-12-10"]]
    all.merge(props) { _, b in b }
    let data = try JSONSerialization.data(withJSONObject: all)
    return try #require(Components.RecordV1.decode(try JSONDecoder().decode(Props.self, from: data)))
}

@Test func barPlanNeedsAValidSpanOfTheSameKind() throws {
    #expect(barPlan(try bar(["plan": ["start": "2026-12-04", "end": "2026-12-08", "progress": 9]])) != nil)
    #expect(barPlan(try bar([:])) == nil)
    #expect(barPlan(try bar(["plan": ["start": "2026-12-08", "end": "2026-12-04"]])) == nil)
    #expect(barPlan(try bar(["plan": ["start": "2026-02-30", "end": "2026-03-04"]])) == nil)
    #expect(barPlan(try bar(["plan": ["start": "2026-12-04T09:00:00Z", "end": "2026-12-04T17:00:00Z"]])) == nil)
}

@Test func barMarkersDropBadDatesAndKeepTwenty() throws {
    let cal = Calendar(identifier: .gregorian)
    let ms = barMarkers(try bar(["markers": [
        ["at": "2026-12-09", "label": "Commit", "tone": "danger"],
        ["at": "javascript:alert(1)", "label": "Bad"],
        ["at": "2026-13-01", "label": "Bad month"],
        ["at": "2026-12-09T15:30:00Z", "label": "Demo"],
    ]]), calendar: cal)
    #expect(ms.map(\.label) == ["Commit", "Demo"])
    #expect(ms[0].at == cal.date(from: DateComponents(year: 2026, month: 12, day: 10)))
    #expect(ms[0].text("Marker") == "Commit: 2026-12-09")
    let many = (0..<30).map { ["at": String(format: "2026-12-%02d", $0 % 28 + 1)] }
    #expect(barMarkers(try bar(["markers": many])).count == maxMarkers)
}

@Test func timelineBoundsCoverPlansAndMarkers() throws {
    let f = try #require(fixtures().first { $0.file == "timeline.json" })
    let rows = timelineRows(try tree(f.page))
    var wide = rows
    let b = try bar(["plan": ["start": "2026-12-04", "end": "2027-01-20"], "markers": [["at": "2027-02-10"]]])
    wide[2].plan = barPlan(b)
    wide[2].markers = barMarkers(b)
    let before = timelineBounds(rows)
    let after = timelineBounds(wide)
    #expect(after.days > before.days)
    let last = Calendar.current.date(byAdding: .day, value: after.days, to: after.start)!
    #expect(last > wide[2].markers[0].at)
}

@Test func partsFoldUnlessTheyHoldAnInput() throws {
    let f = try #require(fixtures().first { $0.file == "widgets/item-nested-tree.json" })
    func find(_ n: TreeNode, _ id: String) -> TreeNode? {
        if n.markup?.id == ID(id) { return n }
        for c in n.children { if let r = find(c, id) { return r } }
        return nil
    }
    func folds(_ page: Page, _ parent: String) throws -> [String] {
        partFolds(try #require(find(try tree(page), parent)).children).map { $0.foldable ? ($0.collapsed ? "closed" : "open") : "-" }
    }
    let root = try tree(f.page)
    #expect(try folds(f.page, "s:tree") == ["closed", "open", "closed"])
    let build = try #require(find(root, "n:build"))
    #expect(blockCount(build) == 5)
    #expect(Components.GroupV1.decode(build.markup?.props)?.count == 7)
    #expect(partFolds(root.children).allSatisfy { !$0.foldable })

    // A closed part that holds an input draws open with no twisty (core 6.5).
    var page = f.page
    page.blocks.append(Block(id: "in", type: "halyard.input@1", label: "Note", props: ["name": .string("note")]))
    var m = Markup(id: "p:in", kind: "halyard-components.group@1", label: "Note")
    m.start = "in"
    m.end = "in"
    m.props = ["collapsed": .bool(true)]
    var w = Markup(id: "p:wrap", kind: "halyard.section@1", label: "Wrap")
    w.start = "in"
    w.end = "in"
    m.parent = "p:wrap"
    let markup = page.markup ?? []
    page.markup = markup + [w, m]
    #expect(try folds(page, "p:wrap") == ["-"])
    // Without the input it folds; without a label it is layout.
    page.blocks[page.blocks.count - 1] = Block(id: "in", type: "halyard-components.record@1", label: "Note")
    #expect(try folds(page, "p:wrap") == ["closed"])
    m.label = nil
    page.markup = markup + [w, m]
    #expect(try folds(page, "p:wrap") == ["-"])
}

@Test func thumbPathsFollowTheVocabularyRules() {
    #expect(thumbPath("/files/DOC-8/floor.png") == "/files/DOC-8/floor.png")
    for bad in ["", "files/a.png", "//host/a.png", "/\\host", "https://x/a.png", "/a b.png", "/a\u{0}.png",
        "/a\u{200B}.png", "/a\u{FFFD}.png", "/a\u{2028}.png", "/" + String(repeating: "a", count: maxThumb)]
    {
        #expect(thumbPath(bad) == nil, "\(bad)")
    }
    #expect(thumbPath("/" + String(repeating: "a", count: maxThumb - 1)) != nil)
}

@Test func downloadsOfCardsShowOnTheCard() throws {
    let json = """
    {"halyard": "2.1", "path": "/x", "position": "p", "title": "T", "lens": "halyard-components.item@1",
     "blocks": [
       {"id": "e", "type": "halyard-components.record@1", "label": "Entity"},
       {"id": "export:pdf", "type": "halyard.entry@1", "label": "Export as pdf"},
       {"id": "loose", "type": "halyard.entry@1", "label": "Loose file"}
     ],
     "markup": [{"id": "tab:export", "kind": "halyard.section@1", "label": "Export", "start": "export:pdf", "end": "export:pdf"}],
     "links": [
       {"id": "dl:pdf", "kind": "halyard-components.download@1", "from": "e", "to": "export:pdf", "props": {"path": "/download/pdf"}},
       {"id": "dl:loose", "kind": "halyard-components.download@1", "from": "e", "to": "loose", "props": {"path": "/download/loose"}},
       {"id": "dep", "kind": "halyard-ui.depends@1", "from": "e", "to": "export:pdf"}
     ]}
    """
    let page = try JSONDecoder().decode(Page.self, from: Data(json.utf8))
    #expect(cardDownloads(try tree(page), links: page.links ?? []) == ["dl:pdf", "dl:loose"])
}
