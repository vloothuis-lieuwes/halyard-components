import Halyard
import HalyardUI
import SwiftUI

/// One timeline row: a group heading or a bar.
struct TimelineRow: Identifiable {
    let id: ID
    let label: String
    let key: String
    let tone: String
    let span: SpanRange?
    let progress: Double
    let depth: Int
    let block: Block?
    /// The plan of a bar, when valid and of the same kind as its span (vocabulary 2).
    var plan: SpanRange? = nil
    var markers: [TimelineMarker] = []
    /// The recognition colour of a bar.
    var color: Components.Swatch? = nil
}

/// A marker of a bar, read for drawing.
struct TimelineMarker: Equatable {
    /// Where it stands: the end of the day for a date, else the moment.
    let at: Date
    /// The marker's at as sent.
    let raw: String
    let label: String
    let tone: String

    /// The text for hover and assistive technology: the label and the date.
    func text(_ fallback: String) -> String { "\(label.isEmpty ? fallback : label): \(raw)" }
}

/// The number of markers a client draws per bar (vocabulary 13).
let maxMarkers = 20

/// parseInstant, refusing a date that does not exist, such as 2026-02-30.
func strictInstant(_ s: String, calendar cal: Calendar = .current) -> (date: Date, allDay: Bool)? {
    guard let i = parseInstant(s, calendar: cal) else { return nil }
    return i.allDay && isoDay(i.date, calendar: cal) != s ? nil : i
}

/// The plan of a record (vocabulary 2): nil without a valid span, when the
/// plan is not a valid span, or when one has dates and the other
/// date-times. The plan's progress is ignored.
func barPlan(_ p: Components.RecordV1, calendar cal: Calendar = .current) -> SpanRange? {
    guard let s = p.span, let span = SpanRange(s, calendar: cal), let plan = p.plan,
        strictInstant(plan.start, calendar: cal) != nil, strictInstant(plan.end, calendar: cal) != nil,
        let r = SpanRange(plan, calendar: cal), r.allDay == span.allDay
    else { return nil }
    return r
}

/// The markers a client draws: of the first 20, those whose at is a date or date-time.
func barMarkers(_ p: Components.RecordV1, calendar cal: Calendar = .current) -> [TimelineMarker] {
    p.markers.prefix(maxMarkers).compactMap { m in
        guard let i = strictInstant(m.at, calendar: cal) else { return nil }
        let at = i.allDay ? cal.date(byAdding: .day, value: 1, to: i.date) ?? i.date : i.date
        return TimelineMarker(at: at, raw: m.at, label: m.label, tone: m.tone.rawValue)
    }
}

/// The rows of a timeline page: groups with their summary span, then their bars.
func timelineRows(_ root: TreeNode) -> [TimelineRow] {
    var out: [TimelineRow] = []
    func walk(_ node: TreeNode, _ depth: Int) {
        for c in node.children {
            if let b = c.block {
                let p = b.type == recordType ? Components.RecordV1.decode(b.props) : nil
                let d = p == nil ? RecordDecor() : RecordDecor(b)
                out.append(TimelineRow(id: b.id, label: b.name ?? "", key: p?.key ?? "", tone: d.tone,
                    span: p?.span.flatMap { SpanRange($0) }, progress: p?.span?.progress ?? -1, depth: depth, block: b,
                    plan: p.flatMap { barPlan($0) }, markers: p.map { barMarkers($0) } ?? [], color: d.color))
            } else if let m = c.markup {
                let g = Components.GroupV1.decode(m.props)
                out.append(TimelineRow(id: m.id, label: m.name ?? "", key: "", tone: decorTone(m.decor),
                    span: g?.span.flatMap(SpanRange.init), progress: g?.span?.progress ?? -1, depth: depth, block: nil))
                walk(c, depth + 1)
            }
        }
    }
    walk(root, 0)
    return out
}

/// The days a timeline shows: from two days before the first span, plan
/// or marker to two days after the last.
func timelineBounds(_ rows: [TimelineRow], today: Date = ComponentsClock.now()) -> (start: Date, days: Int) {
    let cal = Calendar.current
    let spans = rows.compactMap(\.span) + rows.compactMap(\.plan)
    let marks = rows.flatMap { $0.markers.map(\.at) }
    let first = cal.startOfDay(for: (spans.map(\.start) + marks).min() ?? today)
    let last = (spans.map(\.end) + marks).max() ?? today
    let start = cal.date(byAdding: .day, value: -2, to: first) ?? first
    let days = (cal.dateComponents([.day], from: start, to: last).day ?? 0) + 4
    return (start, min(max(days, 14), 3660))
}

/// timeline@1: a gantt chart. Labels on the left, bars on a day axis with
/// group summary bars, depends arrows and a today line. Bars with a drag
/// action move by dragging the body, and resize by their ends.
struct TimelineLens: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.TimelineV1>
    @State private var dayWidth: CGFloat = 28
    private let rowHeight: CGFloat = 34
    private let labelWidth: CGFloat = 230

    var body: some View {
        let rows = timelineRows(item.root)
        let bounds = timelineBounds(rows)
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button { dayWidth = max(6, dayWidth / 1.5) } label: { Image(systemName: "minus.magnifyingglass") }
                    .accessibilityLabel(Text(verbatim: strings(.zoomOut)))
                Button { dayWidth = min(80, dayWidth * 1.5) } label: { Image(systemName: "plus.magnifyingglass") }
                    .accessibilityLabel(Text(verbatim: strings(.zoomIn)))
            }
            .buttonStyle(.borderless)
            .padding(.horizontal)
            .padding(.vertical, 4)
            // One scroll view for both axes: the labels scroll with the bars.
            ScrollViewReader { proxy in
                ScrollView([.vertical, .horizontal]) {
                    ZStack(alignment: .topLeading) {
                        // The axis is drawn in chunks: one canvas over years of days is too large to draw.
                        HStack(spacing: 0) {
                            ForEach(Array(stride(from: 0, to: bounds.days, by: 14)), id: \.self) { first in
                                Axis(start: Calendar.current.date(byAdding: .day, value: first, to: bounds.start) ?? bounds.start,
                                    days: min(14, bounds.days - first), dayWidth: dayWidth,
                                    height: 30 + CGFloat(rows.count) * rowHeight)
                                    .id("axis\(first)")
                            }
                        }
                        .padding(.leading, labelWidth)
                        LazyVStack(alignment: .leading, spacing: 0) {
                            Color.clear.frame(height: 30)
                            ForEach(rows) { row in
                                HStack(spacing: 0) {
                                    label(row).reviewTarget(row.id)
                                        .frame(width: labelWidth)
                                        .background(.background)
                                    BarTrack(item: item, row: row, origin: bounds.start, dayWidth: dayWidth).reviewTarget(row.id)
                                        .frame(width: CGFloat(bounds.days) * dayWidth, height: rowHeight, alignment: .leading)
                                }
                            }
                        }
                        if CGFloat(bounds.days) * dayWidth < 16_000 {
                            Arrows(links: dependsLinks, rows: rows, origin: bounds.start, dayWidth: dayWidth, rowHeight: rowHeight)
                                .padding(.leading, labelWidth)
                                .allowsHitTesting(false)
                        }
                    }
                }
                .onAppear {
                    // Start near today, or at the first bar when today is outside the range.
                    let cal = Calendar.current
                    let today = cal.dateComponents([.day], from: bounds.start, to: ComponentsClock.now()).day ?? 0
                    let first = rows.compactMap(\.span).map(\.start).min().map {
                        cal.dateComponents([.day], from: bounds.start, to: $0).day ?? 0
                    } ?? 0
                    let target = (0..<bounds.days).contains(today) ? today : first
                    if target > 40 { proxy.scrollTo("axis\(max(0, target - 10) / 14 * 14)", anchor: .topLeading) }
                }
            }
        }
        .safeAreaInset(edge: .top) { Notices(problems: item.problems, warnings: item.warnings) }
    }

    private var dependsLinks: [Halyard.Link] {
        (item.page.links ?? []).filter { $0.kind == "halyard-components.depends@1" }
    }

    @ViewBuilder
    private func label(_ row: TimelineRow) -> some View {
        let actions = row.block.map { item.blockActions($0.id) } ?? item.markupActions(row.id)
        HStack(spacing: 6) {
            if row.block == nil { Image(systemName: "chevron.down").font(.caption2).foregroundStyle(.secondary) }
            KeyText(key: row.key)
            Text(verbatim: row.label).font(row.block == nil ? .subheadline.weight(.semibold) : .subheadline).lineLimit(1)
            Spacer(minLength: 0)
            if !actions.isEmpty { ActionMenu(actions: actions, subject: row.id) }
        }
        .padding(.leading, 8 + CGFloat(row.depth) * 12)
        .padding(.trailing, 6)
        .frame(height: rowHeight)
        .contentShape(Rectangle())
        .onTapGesture { if let b = row.block, let a = item.primaryAction(b.id) { item.perform(a, subject: b.id) } }
        .contextMenu { ActionItems(actions: actions) { item.perform($0, subject: row.id) } }
    }
}

/// Day ticks, month labels and the today line.
struct Axis: View {
    let start: Date
    let days: Int
    let dayWidth: CGFloat
    let height: CGFloat

    var body: some View {
        Canvas { ctx, size in
            let cal = Calendar.current
            let step = dayWidth < 12 ? 7 : 1
            for i in stride(from: 0, to: days, by: step) {
                guard let d = cal.date(byAdding: .day, value: i, to: start) else { continue }
                let x = CGFloat(i) * dayWidth
                let weekend = cal.isDateInWeekend(d)
                if weekend, step == 1 {
                    ctx.fill(Path(CGRect(x: x, y: 30, width: dayWidth, height: size.height - 30)), with: .color(.secondary.opacity(0.06)))
                }
                ctx.stroke(Path { $0.move(to: CGPoint(x: x, y: 22)); $0.addLine(to: CGPoint(x: x, y: size.height)) },
                    with: .color(.secondary.opacity(0.12)))
                let dayNumber = cal.component(.day, from: d)
                if dayWidth >= 18 || dayNumber == 1 || step == 7 {
                    ctx.draw(Text(verbatim: "\(dayNumber)").font(.caption2).foregroundStyle(.secondary), at: CGPoint(x: x + dayWidth / 2, y: 22))
                }
                if dayNumber == 1 || i == 0 {
                    ctx.draw(Text(d, format: .dateTime.month(.abbreviated).year()).font(.caption.weight(.semibold)),
                        at: CGPoint(x: x + 2, y: 8), anchor: .leading)
                }
            }
            let today = cal.dateComponents([.day], from: start, to: cal.startOfDay(for: ComponentsClock.now())).day ?? -1
            if today >= 0, today < days {
                let x = CGFloat(today) * dayWidth + dayWidth / 2
                ctx.stroke(Path { $0.move(to: CGPoint(x: x, y: 28)); $0.addLine(to: CGPoint(x: x, y: size.height)) },
                    with: .color(.red.opacity(0.7)), lineWidth: 1.5)
            }
        }
        .frame(width: CGFloat(days) * dayWidth, height: height)
        .accessibilityHidden(true)
    }
}

/// x position of a moment on the axis.
func xPosition(_ d: Date, origin: Date, dayWidth: CGFloat) -> CGFloat {
    CGFloat(d.timeIntervalSince(origin) / 86400) * dayWidth
}

/// One bar on its row, draggable when the bar has drag actions.
struct BarTrack: View {
    @Environment(\.halyardAccent) private var accent
    let item: LensItem<Components.TimelineV1>
    let row: TimelineRow
    let origin: Date
    let dayWidth: CGFloat
    @Environment(\.halyardStrings) private var strings
    @Environment(\.halyardPalette) private var palette
    @State private var offset: CGFloat = 0
    @State private var mode = "move"

    var body: some View {
        ZStack(alignment: .leading) {
            if let plan = row.plan {
                // The plan sits faint behind the bar and stays put during a drag.
                let x = xPosition(plan.start, origin: origin, dayWidth: dayWidth)
                Rectangle().fill(accent.opacity(0.14))
                    .overlay(alignment: .leading) { Rectangle().fill(accent).frame(width: 2) }
                    .overlay(alignment: .trailing) { Rectangle().fill(accent).frame(width: 2) }
                    .frame(width: max(2, xPosition(plan.end, origin: origin, dayWidth: dayWidth) - x), height: 28)
                    .offset(x: x)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            bar
            ForEach(Array(row.markers.enumerated()), id: \.offset) { _, m in
                MarkerFlag(tone: m.tone)
                    .frame(width: 10, height: 30)
                    .offset(x: xPosition(m.at, origin: origin, dayWidth: dayWidth))
                    .help(Text(verbatim: m.text(strings(.marker))))
                    .accessibilityElement()
                    .accessibilityLabel(Text(verbatim: m.text(strings(.marker))))
            }
        }
    }

    /// The hover text of the bar: its label, the plan with the overrun in days, and the markers.
    private func tip(_ shownX: CGFloat, _ shownW: CGFloat) -> String {
        var lines = [strings.itemName(row.label)]
        if let plan = row.plan {
            let raw = (row.block.flatMap { Components.RecordV1.decode($0.props)?.plan }).map { ($0.start, $0.end) } ?? ("", "")
            lines.append(strings.planned(raw.0, raw.1))
            let before = Int(((xPosition(plan.start, origin: origin, dayWidth: dayWidth) - shownX) / dayWidth).rounded())
            let after = Int(((shownX + shownW - xPosition(plan.end, origin: origin, dayWidth: dayWidth)) / dayWidth).rounded())
            if before > 0 { lines.append(strings.startsBeforePlan(before)) }
            if after > 0 { lines.append(strings.endsAfterPlan(after)) }
        }
        lines += row.markers.map { $0.text(strings(.marker)) }
        return lines.joined(separator: "\n")
    }

    @ViewBuilder
    private var bar: some View {
        if let span = row.span {
            let x = xPosition(span.start, origin: origin, dayWidth: dayWidth)
            let w = max(6, xPosition(span.end, origin: origin, dayWidth: dayWidth) - x)
            let drags = row.block.map(dragActions) ?? [:]
            let group = row.block == nil
            let fill = barColor(tone: row.tone, color: row.color, palette, plain: group ? .neutral : .active)
            let shownX = x + (mode == "end" ? 0 : offset)
            let shownW = max(6, mode == "move" ? w : mode == "start" ? w - offset : w + offset)
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: group ? 2 : 5).fill(fill.opacity(group ? 0.35 : 0.3))
                if row.progress > 0 {
                    RoundedRectangle(cornerRadius: group ? 2 : 5).fill(fill.opacity(0.8))
                        .frame(width: shownW * min(1, row.progress))
                }
                if let plan = row.plan {
                    // Overrun: the part of the bar outside the plan, as dots.
                    let pl = min(max(xPosition(plan.start, origin: origin, dayWidth: dayWidth) - shownX, 0), shownW)
                    let pr = min(max(xPosition(plan.end, origin: origin, dayWidth: dayWidth) - shownX, 0), shownW)
                    if pl > 0 { OverrunDots().frame(width: pl).offset(x: 0) }
                    if pr < shownW { OverrunDots().frame(width: shownW - pr).offset(x: pr) }
                }
                if !group, shownW > 40 {
                    HStack(spacing: 2) {
                        ToneIcon(tone: row.tone)
                        Text(verbatim: row.label).lineLimit(1)
                    }
                    .font(.caption2).padding(.horizontal, 6)
                }
            }
            .frame(width: shownW, height: group ? 10 : 22)
            .clipShape(RoundedRectangle(cornerRadius: group ? 2 : 5))
            .overlay(alignment: .leading) { handle("start", drags) }
            .overlay(alignment: .trailing) { handle("end", drags) }
            .offset(x: shownX)
            .gesture(drags["move"] == nil ? nil : drag("move", drags))
            .help(Text(verbatim: tip(shownX, shownW)))
            .accessibilityLabel(Text(verbatim: strings.itemName(row.label)))
            .accessibilityHint(Text(verbatim: tip(shownX, shownW).split(separator: "\n").dropFirst().joined(separator: ", ")))
        }
    }

    @ViewBuilder
    private func handle(_ m: String, _ drags: [String: Action]) -> some View {
        if drags[m] != nil {
            Color.clear.frame(width: 8).contentShape(Rectangle())
                #if os(macOS)
                .onHover { inside in if inside { NSCursor.resizeLeftRight.push() } else { NSCursor.pop() } }
                #endif
                .gesture(drag(m, drags))
        }
    }

    private func drag(_ m: String, _ drags: [String: Action]) -> some Gesture {
        DragGesture(minimumDistance: 3)
            .onChanged { v in
                mode = m
                offset = (v.translation.width / dayWidth).rounded() * dayWidth
            }
            .onEnded { v in
                let days = (v.translation.width / dayWidth).rounded()
                offset = 0
                mode = "move"
                guard days != 0, let span = row.span, let a = drags[m], let b = row.block else { return }
                let moved = span.moved(by: Double(days) * 86400, mode: m)
                item.perform(a, subject: b.id, values: ["start": .string(moved.start), "end": .string(moved.end)])
            }
    }

    /// The block's drag actions by mode (vocabulary section 3). Unknown modes are not offered.
    private func dragActions(_ b: Block) -> [String: Action] {
        var out: [String: Action] = [:]
        for a in item.blockActions(b.id) where a.scope.level == "gesture" && a.scope.gesture == "drag" {
            let raw = a.props?["drag"]?.objectValue ?? [:]
            let mode = raw["mode"]?.stringValue ?? "move"
            guard ["move", "start", "end"].contains(mode), out[mode] == nil else { continue }
            out[mode] = a
        }
        return out
    }
}

/// Depends arrows from the end of one bar to the start of another.
struct Arrows: View {
    let links: [Halyard.Link]
    let rows: [TimelineRow]
    let origin: Date
    let dayWidth: CGFloat
    let rowHeight: CGFloat

    var body: some View {
        Canvas { ctx, _ in
            let index = Dictionary(rows.enumerated().map { ($1.id, $0) }, uniquingKeysWith: { a, _ in a })
            for l in links {
                guard let i = index[l.from], let j = index[l.to], let a = rows[i].span, let b = rows[j].span else { continue }
                let p0 = CGPoint(x: xPosition(a.end, origin: origin, dayWidth: dayWidth), y: 30 + (CGFloat(i) + 0.5) * rowHeight)
                let p1 = CGPoint(x: xPosition(b.start, origin: origin, dayWidth: dayWidth), y: 30 + (CGFloat(j) + 0.5) * rowHeight)
                var path = Path()
                path.move(to: p0)
                path.addCurve(to: p1, control1: CGPoint(x: p0.x + 16, y: p0.y), control2: CGPoint(x: p1.x - 16, y: p1.y))
                ctx.stroke(path, with: .color(.secondary), lineWidth: 1)
                var head = Path()
                head.move(to: p1)
                head.addLine(to: CGPoint(x: p1.x - 6, y: p1.y - 4))
                head.addLine(to: CGPoint(x: p1.x - 6, y: p1.y + 4))
                head.closeSubpath()
                ctx.fill(head, with: .color(.secondary))
            }
        }
    }
}

/// Overrun: amber dots, so it does not rely on colour alone (vocabulary 2).
struct OverrunDots: View {
    @Environment(\.halyardPalette) private var palette

    var body: some View {
        let c = palette.tone(.warning).mark
        Canvas { ctx, size in
            ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .color(c.opacity(0.14)))
            for x in stride(from: CGFloat(2.5), to: size.width, by: 5) {
                for y in stride(from: CGFloat(2.5), to: size.height, by: 5) {
                    ctx.fill(Path(ellipseIn: CGRect(x: x - 1.3, y: y - 1.3, width: 2.6, height: 2.6)),
                        with: .color(c.opacity(0.9)))
                }
            }
        }
        .allowsHitTesting(false)
    }
}

/// A marker: a small flag with its pole through the row.
struct MarkerFlag: View {
    @Environment(\.halyardPalette) private var palette
    let tone: String

    var body: some View {
        let c = palette.tone(tone).mark
        Canvas { ctx, size in
            ctx.fill(Path(CGRect(x: 0, y: 0, width: 1.5, height: size.height)), with: .color(c))
            var flag = Path()
            flag.move(to: .zero)
            flag.addLine(to: CGPoint(x: 9, y: 3.5))
            flag.addLine(to: CGPoint(x: 0, y: 7))
            flag.closeSubpath()
            ctx.fill(flag, with: .color(c))
        }
        .overlay(alignment: .bottomLeading) { ToneIcon(tone: tone).font(.system(size: 7)).offset(x: 2) }
    }
}
