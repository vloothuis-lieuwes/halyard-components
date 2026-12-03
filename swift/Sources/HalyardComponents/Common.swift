import Halyard
import HalyardUI
import SwiftUI

/// The colour of a vocabulary tone (section 2). An unknown tone is neutral.
/// Colours follow the SPA palette: neutral grey, attention red, active
/// blue, waiting amber, done green.
public func toneColor(_ tone: String) -> Color {
    switch tone {
    case "attention": Color(red: 0.86, green: 0.21, blue: 0.27)
    case "active": Color(red: 0.31, green: 0.38, blue: 0.85)
    case "waiting": Color(red: 0.85, green: 0.6, blue: 0.1)
    case "done": Color(red: 0.13, green: 0.6, blue: 0.33)
    default: Color.secondary
    }
}

/// The SF Symbol for a vocabulary icon name (section 10), or nil for an unknown name.
public func symbol(_ icon: String) -> String? {
    [
        "archive": "archivebox", "bell": "bell", "board": "rectangle.split.3x1", "bug": "ladybug",
        "calendar": "calendar", "chart": "chart.bar", "clock": "clock", "dashboard": "square.grid.2x2",
        "document": "doc.text", "flow": "arrow.triangle.branch", "folder": "folder", "home": "house",
        "inbox": "tray", "link": "link", "list": "list.bullet", "lock": "lock", "plus": "plus",
        "search": "magnifyingglass", "settings": "gearshape", "star": "star", "table": "tablecells",
        "tag": "tag", "timeline": "chart.bar.xaxis", "trash": "trash", "user": "person", "users": "person.2",
    ][icon]
}

/// A small rounded label, as the SPA draws badges and field values.
struct Chip: View {
    let text: String
    var tone: String = "neutral"

    var body: some View {
        Text(verbatim: text)
            .font(.caption)
            .lineLimit(1)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .foregroundStyle(tone == "neutral" ? Color.primary : toneColor(tone))
            .background(toneColor(tone).opacity(0.12), in: RoundedRectangle(cornerRadius: 4))
    }
}

/// A short identifier such as TKT-12.
struct KeyText: View {
    let key: String

    var body: some View {
        if !key.isEmpty {
            Text(verbatim: key).font(.system(.caption2, design: .monospaced)).foregroundStyle(.secondary)
        }
    }
}

/// A tone dot.
struct ToneDot: View {
    let tone: String

    var body: some View {
        Circle().fill(toneColor(tone)).frame(width: 8, height: 8).accessibilityHidden(true)
    }
}

/// The value of a field with its field actions: a choice action becomes an
/// inline menu of its choices, other actions open their form.
struct FieldValue<P>: View {
    let item: BlockItem<P>
    let field: Baseline.Field
    var chip = true

    var body: some View {
        let actions = field.field.isEmpty ? [] : item.fieldActions(field.field)
        if actions.isEmpty {
            label
        } else {
            Menu {
                ForEach(actions) { a in
                    if let input = choiceInput(a) {
                        Section(a.label) {
                            ForEach(Array((input.choices ?? []).enumerated()), id: \.offset) { _, c in
                                Button {
                                    item.edit(a, field: field.field, value: .string(c.value))
                                } label: {
                                    if c.value == field.value || c.label == field.value {
                                        Label { Text(verbatim: c.label) } icon: { Image(systemName: "checkmark") }
                                    } else {
                                        Text(verbatim: c.label)
                                    }
                                }
                            }
                        }
                    } else {
                        Button { item.perform(a, field: ID(field.field)) } label: { Text(verbatim: a.label) }
                    }
                }
            } label: {
                label
            }
            .menuStyle(.button)
            .buttonStyle(.plain)
            .fixedSize()
            .accessibilityLabel(Text(verbatim: "\(field.label): \(field.value)"))
        }
    }

    @ViewBuilder private var label: some View {
        if chip {
            Chip(text: field.value.isEmpty ? "–" : field.value)
        } else {
            Text(verbatim: field.value.isEmpty ? "–" : field.value)
        }
    }
}

/// The input of a field action that sets `value` from a choice list, if that is its only input.
func choiceInput(_ a: Action) -> Input? {
    guard let form = a.form, form.count == 1, let input = form.first, input.name == "value", input.type == "choice" else {
        return nil
    }
    return input
}

/// Fields as `label: value` lines, as the SPA's cards show them.
struct FieldLines<P>: View {
    let item: BlockItem<P>
    let fields: [Baseline.Field]

    var body: some View {
        if !fields.isEmpty {
            VStack(alignment: .leading, spacing: 3) {
                ForEach(Array(fields.enumerated()), id: \.offset) { _, f in
                    HStack(spacing: 4) {
                        Text(verbatim: "\(f.label):").font(.caption).foregroundStyle(.secondary)
                        FieldValue(item: item, field: f)
                    }
                }
            }
        }
    }
}

/// Badges as chips.
struct Badges: View {
    let badges: [String]

    var body: some View {
        if !badges.isEmpty {
            HStack(spacing: 4) {
                ForEach(Array(badges.prefix(8).enumerated()), id: \.offset) { _, b in Chip(text: b) }
            }
        }
    }
}

/// The context menu entries for a block's actions.
struct ActionItems: View {
    let actions: [Action]
    let run: (Action) -> Void

    var body: some View {
        ForEach(actions) { a in
            Button(role: a.weight == "decline" ? .destructive : nil) { run(a) } label: { Text(verbatim: a.label) }
        }
    }
}

/// The blocks directly in a tree node, in order.
func blocks(_ node: TreeNode) -> [Block] { node.children.compactMap(\.block) }

/// Every block under a tree node, in order.
func allBlocks(_ node: TreeNode) -> [Block] {
    node.children.flatMap { c in c.block.map { [$0] } ?? allBlocks(c) }
}

/// A Markdown prop when set, else plain text.
struct RichText: View {
    let text: String
    let markdown: String

    var body: some View {
        if !markdown.isEmpty {
            MarkdownView(markdown)
        } else if !text.isEmpty {
            Text(verbatim: text)
        }
    }
}

/// Parses an ISO 8601 date (`YYYY-MM-DD`) or date-time.
func parseInstant(_ s: String) -> (date: Date, allDay: Bool)? {
    if s.count == 10 {
        let parts = s.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3,
            let d = Calendar.current.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
        else { return nil }
        return (d, true)
    }
    let f = ISO8601DateFormatter()
    if let d = f.date(from: s) { return (d, false) }
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f.date(from: s).map { ($0, false) }
}

/// A day as `YYYY-MM-DD` in the user's calendar.
func isoDay(_ d: Date) -> String {
    let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
    return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
}

/// A date-time as ISO 8601 with the user's offset.
func isoDateTime(_ d: Date) -> String {
    let f = ISO8601DateFormatter()
    f.timeZone = .current
    f.formatOptions = [.withInternetDateTime]
    return f.string(from: d)
}

/// A span as dates: the first moment and the end (the end of the last day for dates).
struct SpanRange: Equatable {
    let start: Date
    let end: Date
    let allDay: Bool

    init?(_ span: Components.Span) {
        guard let s = parseInstant(span.start), let e = parseInstant(span.end), s.allDay == e.allDay else { return nil }
        start = s.date
        allDay = s.allDay
        end = s.allDay ? Calendar.current.date(byAdding: .day, value: 1, to: e.date) ?? e.date : e.date
        if end < start { return nil }
    }

    /// The span moved by delta seconds, or with one end moved, as ISO strings.
    func moved(by delta: TimeInterval, mode: String) -> (start: String, end: String) {
        let cal = Calendar.current
        if allDay {
            let days = Int((delta / 86400).rounded())
            let lastDay = cal.date(byAdding: .day, value: -1, to: end) ?? end
            var s = start, e = lastDay
            if mode != "end" { s = cal.date(byAdding: .day, value: days, to: start) ?? start }
            if mode != "start" { e = cal.date(byAdding: .day, value: days, to: lastDay) ?? lastDay }
            if e < s { (s, e) = mode == "start" ? (e, e) : (s, s) }
            return (isoDay(s), isoDay(e))
        }
        let step = (delta / 900).rounded() * 900  // Quarter hours.
        var s = start, e = end
        if mode != "end" { s = start.addingTimeInterval(step) }
        if mode != "start" { e = end.addingTimeInterval(step) }
        if e < s { e = s }
        return (isoDateTime(s), isoDateTime(e))
    }
}
