import Halyard
import HalyardUI
import SwiftUI

/// One calendar event: a record@1 with a valid span.
struct CalendarEvent: Identifiable {
    let block: Block
    let props: Components.RecordV1
    let range: SpanRange
    var id: ID { block.id }
    /// The record's decorations read in place (vocabulary 8).
    var decor: RecordDecor { RecordDecor(block) }
}

/// The user's calendar in the app's time zone: the shell's `timeZone`, or
/// the device's (HalyardUI sets `\.timeZone`). Days, hours and today are
/// taken in it.
func zoneCalendar(_ timeZone: TimeZone) -> Calendar {
    var cal = Calendar.current
    cal.timeZone = timeZone
    return cal
}

/// A date format in the calendar's zone.
func inZone(_ f: Date.FormatStyle, _ cal: Calendar) -> Date.FormatStyle {
    var f = f
    f.calendar = cal
    f.timeZone = cal.timeZone
    return f
}

/// The events of a calendar page. Blocks without a valid span are left out.
func calendarEvents(_ root: TreeNode, calendar cal: Calendar = .current) -> [CalendarEvent] {
    allBlocks(root).compactMap { b in
        guard b.type == recordType, let p = Components.RecordV1.decode(b.props), let s = p.span, let r = SpanRange(s, calendar: cal)
        else { return nil }
        return CalendarEvent(block: b, props: p, range: r)
    }
}

/// The days of the period the page shows: the month grid (whole weeks), the week or the day.
func periodDays(view: String, anchor: Date, calendar cal: Calendar = .current) -> [Date] {
    let day = cal.startOfDay(for: anchor)
    switch view {
    case "day": return [day]
    case "week":
        let start = cal.dateInterval(of: .weekOfYear, for: day)?.start ?? day
        return (0..<7).compactMap { cal.date(byAdding: .day, value: $0, to: start) }
    default:
        let month = cal.dateInterval(of: .month, for: day)?.start ?? day
        let gridStart = cal.dateInterval(of: .weekOfYear, for: month)?.start ?? month
        let monthEnd = cal.date(byAdding: .month, value: 1, to: month) ?? month
        var out: [Date] = []
        var d = gridStart
        while d < monthEnd || out.count % 7 != 0 {
            out.append(d)
            d = cal.date(byAdding: .day, value: 1, to: d) ?? monthEnd
            if out.count > 42 { break }
        }
        return out
    }
}

/// Whether event touches the day.
func touches(_ e: CalendarEvent, _ day: Date, calendar cal: Calendar = .current) -> Bool {
    let next = cal.date(byAdding: .day, value: 1, to: day) ?? day
    return e.range.start < next && e.range.end > day
}

/// calendar@1: a month, week or day grid of events. The server sends the
/// period in the page props and the period controls as page actions; events
/// with a drag action move to another day by dragging.
struct CalendarLens: View {
    let item: LensItem<Components.CalendarV1>
    @Environment(\.timeZone) private var timeZone

    var body: some View {
        let cal = zoneCalendar(timeZone)
        let anchor = parseInstant(item.props.anchor, calendar: cal)?.date ?? ComponentsClock.now()
        let days = periodDays(view: item.props.view.rawValue, anchor: anchor, calendar: cal)
        let events = calendarEvents(item.root, calendar: cal)
        VStack(spacing: 0) {
            header(anchor, cal)
            switch item.props.view {
            case .month: MonthGrid(item: item, days: days, anchor: anchor, events: events, cal: cal)
            case .week, .day: DayColumns(item: item, days: days, events: events, cal: cal)
            }
        }
        .safeAreaInset(edge: .top) { Notices(problems: item.problems, warnings: item.warnings) }
    }

    private func header(_ anchor: Date, _ cal: Calendar) -> some View {
        // The same links the lens claims, so the toolbar does not draw them too.
        let nav = calendarSteps(item.pageActions, item.page)
        return HStack {
            Text(anchor, format: inZone(item.props.view == .month ? .dateTime.month(.wide).year() : .dateTime.day().month(.wide).year(), cal))
                .font(.title3.weight(.semibold))
            Spacer()
            ForEach(nav) { a in
                Button { item.perform(a) } label: { Text(verbatim: a.label) }
            }
        }
        .buttonStyle(.bordered)
        .padding(.horizontal)
        .padding(.vertical, 8)
    }
}

/// A month as weeks of day cells. Timed events show as a line with their start time.
struct MonthGrid: View {
    let item: LensItem<Components.CalendarV1>
    let days: [Date]
    let anchor: Date
    let events: [CalendarEvent]
    let cal: Calendar

    var body: some View {
        let symbols = Array(cal.shortWeekdaySymbols[(cal.firstWeekday - 1)...] + cal.shortWeekdaySymbols[..<(cal.firstWeekday - 1)])
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                ForEach(symbols, id: \.self) { s in
                    Text(verbatim: s).font(.caption).foregroundStyle(.secondary).frame(maxWidth: .infinity)
                }
            }
            .padding(.vertical, 4)
            Grid(horizontalSpacing: 1, verticalSpacing: 1) {
                ForEach(0..<(days.count / 7), id: \.self) { w in
                    GridRow {
                        ForEach(days[(w * 7)..<(w * 7 + 7)], id: \.self) { d in
                            DayCell(item: item, day: d, inMonth: cal.isDate(d, equalTo: anchor, toGranularity: .month),
                                events: events.filter { touches($0, d, calendar: cal) }, cal: cal)
                        }
                    }
                }
            }
            .background(.quaternary.opacity(0.5))
        }
    }
}

/// One day of the month grid: its number and its events; a drop moves an event here.
struct DayCell: View {
    @Environment(\.halyardAccent) private var accent
    let item: LensItem<Components.CalendarV1>
    let day: Date
    let inMonth: Bool
    let events: [CalendarEvent]
    let cal: Calendar
    @State private var targeted = false

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            number
            ForEach(Array(events.prefix(4))) { e in EventChip(item: item, event: e, compact: true).reviewTarget(e.id) }
            if events.count > 4 { Text(verbatim: "+\(events.count - 4)").font(.caption2).foregroundStyle(.secondary) }
            Spacer(minLength: 0)
        }
        .padding(3)
        .frame(maxWidth: .infinity, minHeight: 84, maxHeight: .infinity, alignment: .topLeading)
        .background(fill)
        .dropDestination(for: String.self) { ids, _ in
            guard let id = (ids.first.map { ID($0) }) else { return false }
            return reschedule(item, id, to: day, calendar: cal)
        } isTargeted: { targeted = $0 }
    }

    private var fill: Color {
        if targeted { return accent.opacity(0.12) }
        #if os(macOS)
        let base = Color(nsColor: .textBackgroundColor)
        #else
        let base = Color(uiColor: .systemBackground)
        #endif
        return inMonth ? base : Color.secondary.opacity(0.08)
    }

    private var number: some View {
        let today = ComponentsClock.isToday(day, calendar: cal)
        let color: Color = today ? .white : inMonth ? .primary : .secondary
        return Text(verbatim: "\(cal.component(.day, from: day))")
            .font(today ? Font.caption.bold() : Font.caption)
            .foregroundStyle(color)
            .padding(3)
            .background(Circle().fill(today ? Color.red : Color.clear))
    }
}

/// Moves event id so that it starts on day, keeping its length, through
/// its drag action. Days are those of cal; a timed event keeps its wall
/// clock time in cal's zone, also across a DST change.
@MainActor @discardableResult
func reschedule<P>(_ item: LensItem<P>, _ id: ID, to day: Date, calendar cal: Calendar = .current) -> Bool {
    guard let a = item.dragAction(id), let e = calendarEvents(item.root, calendar: cal).first(where: { $0.id == id }) else { return false }
    let days = cal.dateComponents([.day], from: cal.startOfDay(for: e.range.start), to: cal.startOfDay(for: day)).day ?? 0
    guard days != 0 else { return false }
    let delta = e.range.allDay
        ? Double(days) * 86400
        : (cal.date(byAdding: .day, value: days, to: e.range.start) ?? e.range.start).timeIntervalSince(e.range.start)
    let moved = e.range.moved(by: delta, mode: "move", calendar: cal)
    item.perform(a, subject: id, values: ["start": .string(moved.start), "end": .string(moved.end)])
    return true
}

/// An event: tone bar, time for timed events, label. Tap opens it, drag moves it.
struct EventChip<P>: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<P>
    let event: CalendarEvent
    var compact = false
    @Environment(\.timeZone) private var timeZone
    @Environment(\.halyardPalette) private var palette

    var body: some View {
        let actions = item.blockActions(event.id)
        HStack(spacing: 4) {
            if !event.range.allDay {
                Text(event.range.start, format: inZone(.dateTime.hour().minute(), zoneCalendar(timeZone)))
                    .font(.caption2).foregroundStyle(.secondary)
            }
            ToneIcon(tone: event.decor.tone).font(.caption2)
            Text(verbatim: strings.itemName(event.block.name)).font(.caption2).lineLimit(1)
        }
        .padding(.horizontal, 4)
        .padding(.vertical, 1)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(color.opacity(event.range.allDay ? 0.22 : 0.08), in: RoundedRectangle(cornerRadius: 3))
        .overlay(alignment: .leading) { Rectangle().fill(color).frame(width: 2) }
        .contentShape(Rectangle())
        .onTapGesture { if let a = item.primaryAction(event.id) { item.perform(a, subject: event.id) } }
        .contextMenu { ActionItems(actions: actions) { item.perform($0, subject: event.id) } }
        .help(Text(verbatim: ([strings.itemName(event.block.name)] + event.props.fields.map { "\($0.label): \($0.value)" }).joined(separator: "\n")))
        .modifier(DraggableIf(on: item.dragAction(event.id) != nil, id: event.id.string))
    }

    private var color: Color { barColor(tone: event.decor.tone, color: event.decor.color, palette) }
}

struct DraggableIf: ViewModifier {
    let on: Bool
    let id: String

    func body(content: Content) -> some View {
        if on { content.draggable(id) } else { content }
    }
}

/// The week or day view: all-day events on top, timed events by hour below.
struct DayColumns: View {
    let item: LensItem<Components.CalendarV1>
    let days: [Date]
    let events: [CalendarEvent]
    let cal: Calendar
    private let hour: CGFloat = 44

    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 1) {
                Color.clear.frame(width: 44, height: 1)
                ForEach(days, id: \.self) { d in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(d, format: inZone(.dateTime.weekday(.abbreviated).day(), cal)).font(.caption.weight(.semibold))
                            .foregroundStyle(ComponentsClock.isToday(d, calendar: cal) ? Color.red : .primary)
                        ForEach(events.filter { $0.range.allDay && touches($0, d, calendar: cal) }) { e in EventChip(item: item, event: e).reviewTarget(e.id) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .dropDestination(for: String.self) { ids, _ in
                        ids.first.map { reschedule(item, ID($0), to: d, calendar: cal) } ?? false
                    }
                }
            }
            .padding(.vertical, 4)
            Divider()
            ScrollView {
                HStack(alignment: .top, spacing: 1) {
                    VStack(spacing: 0) {
                        ForEach(0..<24, id: \.self) { h in
                            Text(verbatim: String(format: "%02d:00", h)).font(.caption2).foregroundStyle(.secondary)
                                .frame(width: 44, height: hour, alignment: .topTrailing)
                        }
                    }
                    ForEach(days, id: \.self) { d in
                        ZStack(alignment: .topLeading) {
                            VStack(spacing: 0) {
                                ForEach(0..<24, id: \.self) { _ in
                                    Rectangle().fill(.quaternary.opacity(0.3)).frame(height: hour).overlay(alignment: .top) { Divider() }
                                }
                            }
                            ForEach(events.filter { !$0.range.allDay && touches($0, d, calendar: cal) }) { e in
                                let p = timedPlace(e.range, on: d, calendar: cal)
                                EventChip(item: item, event: e).reviewTarget(e.id).frame(height: max(18, CGFloat(p.minutes / 60) * hour), alignment: .top)
                                    .offset(y: CGFloat(p.top / 60) * hour)
                            }
                        }
                        .frame(maxWidth: .infinity)
                        .dropDestination(for: String.self) { ids, _ in
                            ids.first.map { reschedule(item, ID($0), to: d, calendar: cal) } ?? false
                        }
                    }
                }
            }
        }
    }
}

/// The top and length, in minutes on the wall clock of cal's zone, of a
/// timed span in the 24-hour grid of day d (the start of a day of cal), cut
/// at the day's edges. On a DST day an hour the zone repeats shares its row
/// and an hour it skips stays empty.
func timedPlace(_ r: SpanRange, on d: Date, calendar cal: Calendar) -> (top: Double, minutes: Double) {
    let dayEnd = cal.date(byAdding: .day, value: 1, to: d) ?? d.addingTimeInterval(86400)
    let s = max(r.start, d)
    let en = min(r.end, dayEnd)
    let wall = { (t: Date) -> Double in
        let c = cal.dateComponents([.hour, .minute, .second], from: t)
        return Double((c.hour ?? 0) * 60 + (c.minute ?? 0)) + Double(c.second ?? 0) / 60
    }
    let top = s == d ? 0 : wall(s)
    var bottom = en == dayEnd ? 1440 : wall(en)
    if bottom < top { bottom = min(1440, top + en.timeIntervalSince(s) / 60) }
    return (top, bottom - top)
}
