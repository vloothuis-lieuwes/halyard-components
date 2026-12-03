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
    #expect(currentPrefix(nil, navigation: "/list?q=1") == "/list")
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
}

@Test func tabsOpenTheChosenThenTheMarkedTab() throws {
    let f = try #require(fixtures().first { $0.file == "item-tabs.json" })
    let root = try tree(f.page)
    func tabs(_ n: TreeNode) -> [TreeNode] {
        let here = n.children.filter { isKind($0.markup, "tab@1") }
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

@Test func theThreadComposerIsTheMainLongtextAction() throws {
    let f = try #require(fixtures().first { $0.file == "thread.json" })
    #expect(composerAction(f.page.actions ?? [])?.id == "comment")
}
