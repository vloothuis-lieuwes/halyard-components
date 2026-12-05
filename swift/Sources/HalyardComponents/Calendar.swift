import Halyard
import HalyardUI
import SwiftUI

/// One calendar event: a bar with a valid span.
struct CalendarEvent: Identifiable {
    let block: Block
    let props: Components.BarV1
    let range: SpanRange
    var id: ID { block.id }
}

/// The events of a calendar page. Blocks without a valid span are left out.
func calendarEvents(_ root: TreeNode) -> [CalendarEvent] {
    allBlocks(root).compactMap { b in
        guard let p = Components.BarV1.decode(b.props), let r = SpanRange(p.span) else { return nil }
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

    var body: some View {
        let anchor = parseInstant(item.props.anchor)?.date ?? ComponentsClock.now()
        let days = periodDays(view: item.props.view.rawValue, anchor: anchor)
        let events = calendarEvents(item.root)
        VStack(spacing: 0) {
            header(anchor)
            switch item.props.view {
            case .month: MonthGrid(item: item, days: days, anchor: anchor, events: events)
            case .week, .day: DayColumns(item: item, days: days, events: events)
            }
        }
        .safeAreaInset(edge: .top) { Notices(problems: item.problems, warnings: item.warnings) }
    }

    private func header(_ anchor: Date) -> some View {
        let nav = item.pageActions.filter { $0.kind != "submit" && ($0.form ?? []).isEmpty && !($0.to ?? "").isEmpty }
        return HStack {
            Text(anchor, format: item.props.view == .month ? .dateTime.month(.wide).year() : .dateTime.day().month(.wide).year())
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

    var body: some View {
        let cal = Calendar.current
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
                                events: events.filter { touches($0, d) })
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
    let item: LensItem<Components.CalendarV1>
    let day: Date
    let inMonth: Bool
    let events: [CalendarEvent]
    @State private var targeted = false

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            number
            ForEach(Array(events.prefix(4))) { e in EventChip(item: item, event: e, compact: true) }
            if events.count > 4 { Text(verbatim: "+\(events.count - 4)").font(.caption2).foregroundStyle(.secondary) }
            Spacer(minLength: 0)
        }
        .padding(3)
        .frame(maxWidth: .infinity, minHeight: 84, maxHeight: .infinity, alignment: .topLeading)
        .background(fill)
        .dropDestination(for: String.self) { ids, _ in
            guard let id = (ids.first.map { ID($0) }) else { return false }
            return reschedule(item, id, to: day)
        } isTargeted: { targeted = $0 }
    }

    private var fill: Color {
        if targeted { return Color.accentColor.opacity(0.12) }
        #if os(macOS)
        let base = Color(nsColor: .textBackgroundColor)
        #else
        let base = Color(uiColor: .systemBackground)
        #endif
        return inMonth ? base : Color.secondary.opacity(0.08)
    }

    private var number: some View {
        let today = ComponentsClock.isToday(day)
        let color: Color = today ? .white : inMonth ? .primary : .secondary
        return Text(verbatim: "\(Calendar.current.component(.day, from: day))")
            .font(today ? Font.caption.bold() : Font.caption)
            .foregroundStyle(color)
            .padding(3)
            .background(Circle().fill(today ? Color.red : Color.clear))
    }
}

/// Moves event id so that it starts on day, keeping its length, through its drag action.
@MainActor @discardableResult
func reschedule<P>(_ item: LensItem<P>, _ id: ID, to day: Date) -> Bool {
    guard let a = item.dragAction(id), let e = calendarEvents(item.root).first(where: { $0.id == id }) else { return false }
    let cal = Calendar.current
    let days = cal.dateComponents([.day], from: cal.startOfDay(for: e.range.start), to: day).day ?? 0
    guard days != 0 else { return false }
    let moved = e.range.moved(by: Double(days) * 86400, mode: "move")
    item.perform(a, subject: id, values: ["start": .string(moved.start), "end": .string(moved.end)])
    return true
}

/// An event: tone bar, time for timed events, label. Tap opens it, drag moves it.
struct EventChip<P>: View {
    let item: LensItem<P>
    let event: CalendarEvent
    var compact = false

    var body: some View {
        let actions = item.blockActions(event.id)
        HStack(spacing: 4) {
            if !event.range.allDay {
                Text(event.range.start, format: .dateTime.hour().minute()).font(.caption2).foregroundStyle(.secondary)
            }
            Text(verbatim: event.block.name).font(.caption2).lineLimit(1)
        }
        .padding(.horizontal, 4)
        .padding(.vertical, 1)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(toneColor(event.props.tone.rawValue).opacity(event.range.allDay ? 0.22 : 0.08),
            in: RoundedRectangle(cornerRadius: 3))
        .overlay(alignment: .leading) { Rectangle().fill(toneColor(event.props.tone.rawValue)).frame(width: 2) }
        .contentShape(Rectangle())
        .onTapGesture { if let a = item.primaryAction(event.id) { item.perform(a, subject: event.id) } }
        .contextMenu { ActionItems(actions: actions) { item.perform($0, subject: event.id) } }
        .help(Text(verbatim: ([event.block.name] + event.props.fields.map { "\($0.label): \($0.value)" }).joined(separator: "\n")))
        .modifier(DraggableIf(on: item.dragAction(event.id) != nil, id: event.id.string))
    }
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
    private let hour: CGFloat = 44

    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 1) {
                Color.clear.frame(width: 44, height: 1)
                ForEach(days, id: \.self) { d in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(d, format: .dateTime.weekday(.abbreviated).day()).font(.caption.weight(.semibold))
                            .foregroundStyle(ComponentsClock.isToday(d) ? Color.red : .primary)
                        ForEach(events.filter { $0.range.allDay && touches($0, d) }) { e in EventChip(item: item, event: e) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .dropDestination(for: String.self) { ids, _ in
                        ids.first.map { reschedule(item, ID($0), to: d) } ?? false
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
                            ForEach(events.filter { !$0.range.allDay && touches($0, d) }) { e in
                                let (y, h) = place(e, on: d)
                                EventChip(item: item, event: e).frame(height: max(18, h), alignment: .top).offset(y: y)
                            }
                        }
                        .frame(maxWidth: .infinity)
                        .dropDestination(for: String.self) { ids, _ in
                            ids.first.map { reschedule(item, ID($0), to: d) } ?? false
                        }
                    }
                }
            }
        }
    }

    /// The top and height of a timed event on day, cut at the day's edges.
    private func place(_ e: CalendarEvent, on d: Date) -> (CGFloat, CGFloat) {
        let dayEnd = d.addingTimeInterval(86400)
        let s = max(e.range.start, d)
        let en = min(e.range.end, dayEnd)
        return (CGFloat(s.timeIntervalSince(d) / 3600) * hour, CGFloat(en.timeIntervalSince(s) / 3600) * hour)
    }
}
