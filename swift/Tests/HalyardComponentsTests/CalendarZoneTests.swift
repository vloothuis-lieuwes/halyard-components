import Foundation
import Halyard
import Testing

@testable import HalyardComponents

private func zone(_ id: String) -> Calendar {
    var cal = Calendar(identifier: .gregorian)
    cal.firstWeekday = 2
    cal.timeZone = TimeZone(identifier: id)!
    return cal
}

private func day(_ s: String, _ cal: Calendar) -> Date { parseInstant(s, calendar: cal)!.date }

private func span(_ start: String, _ end: String, _ cal: Calendar) -> SpanRange {
    SpanRange(Components.Span(["start": .string(start), "end": .string(end)]), calendar: cal)!
}

private func event(_ id: ID, _ r: SpanRange) -> CalendarEvent {
    CalendarEvent(block: try! decodeJSON(Block.self, from: Data(#"{"id":"\#(id.string)","type":"x"}"#.utf8)),
        props: Components.BarV1.decode(["span": .object(["start": .string("2026-01-01"), "end": .string("2026-01-01")])])!, range: r)
}

private let ams = zone("Europe/Amsterdam")

@Test func anEventCrossingMidnightTouchesTheDaysOfTheZone() {
    let tokyo = zone("Asia/Tokyo"), utc = zone("UTC")
    let late = { (cal: Calendar) in event("E", span("2026-12-05T22:30:00Z", "2026-12-05T23:45:00Z", cal)) }
    let on = { (cal: Calendar) in ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"].filter { touches(late(cal), day($0, cal), calendar: cal) } }
    #expect(on(ams) == ["2026-12-05", "2026-12-06"])
    #expect(on(utc) == ["2026-12-05"])
    #expect(on(tokyo) == ["2026-12-06"])
    // An all-day span covers its days in the zone.
    let allDay = event("A", span("2026-12-10", "2026-12-10", tokyo))
    #expect(touches(allDay, day("2026-12-10", tokyo), calendar: tokyo))
    #expect(!touches(allDay, day("2026-12-11", tokyo), calendar: tokyo))
    #expect(!touches(allDay, day("2026-12-09", tokyo), calendar: tokyo))
}

@Test func timedEventsArePlacedByTheZonesWallClock() {
    let place = { (s: String, e: String, d: String) in
        let p = timedPlace(span(s, e, ams), on: day(d, ams), calendar: ams)
        return [p.top, p.minutes]
    }
    #expect(place("2026-12-05T22:30:00Z", "2026-12-05T23:45:00Z", "2026-12-05") == [23 * 60 + 30, 30])
    #expect(place("2026-12-05T22:30:00Z", "2026-12-05T23:45:00Z", "2026-12-06") == [0, 45])
    // Last Sunday of October: 03:00 CEST becomes 02:00 CET; the day has 25 hours.
    #expect(place("2026-10-25T01:00:00Z", "2026-10-25T03:00:00Z", "2026-10-25") == [120, 120])
    #expect(place("2026-10-25T00:30:00Z", "2026-10-25T01:15:00Z", "2026-10-25") == [150, 45])
    #expect(place("2026-10-25T22:00:00Z", "2026-10-25T23:30:00Z", "2026-10-25") == [23 * 60, 60])
    // Last Sunday of March: 02:00 CET becomes 03:00 CEST; the day has 23 hours.
    #expect(place("2027-03-28T00:30:00Z", "2027-03-28T02:00:00Z", "2027-03-28") == [90, 150])
    #expect(place("2027-03-27T23:30:00Z", "2027-03-28T23:00:00Z", "2027-03-28") == [30, 1410])
}

@Test func periodDaysAndTodayFollowTheZone() {
    let ny = zone("America/New_York")
    let now = ISO8601DateFormatter().date(from: "2026-12-05T23:30:00Z")!
    let week = { (cal: Calendar) in periodDays(view: "week", anchor: day("2026-12-03", cal), calendar: cal) }
    #expect(week(ams).first { ams.isDate($0, inSameDayAs: now) }.map { isoDay($0, calendar: ams) } == "2026-12-06")
    #expect(week(ny).first { ny.isDate($0, inSameDayAs: now) }.map { isoDay($0, calendar: ny) } == "2026-12-05")
    // Days of a week with a DST change start at the zone's midnight.
    let oct = periodDays(view: "week", anchor: day("2026-10-25", ams), calendar: ams)
    #expect(oct.map { ams.component(.hour, from: $0) } == Array(repeating: 0, count: 7))
    #expect(isoDay(oct[6], calendar: ams) == "2026-10-25")
}

@MainActor @Test func aDragAcrossDSTKeepsTheWallClockTime() async throws {
    let (item, client) = try await lensItem("calendar.json", Components.CalendarV1.self) { page in
        guard let i = page.blocks.firstIndex(where: { $0.id == "MTG-31" }) else { return }
        page.blocks[i].props?["span"] = .object(["start": .string("2026-10-24T09:00:00+02:00"), "end": .string("2026-10-24T10:00:00+02:00")])
    }
    #expect(reschedule(item, "MTG-31", to: day("2026-10-25", ams), calendar: ams))
    try await settle(client, count: 1)
    let sent = try #require(await client.submits.first)
    // 09:00 CET on Sunday is 08:00 UTC.
    #expect(sent.values?["start"] == .string("2026-10-25T09:00:00+01:00"))
    #expect(sent.values?["end"] == .string("2026-10-25T10:00:00+01:00"))
}
