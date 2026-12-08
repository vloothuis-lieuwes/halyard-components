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

/// A palette colour as 0xRRGGBB, one for light and one for dark appearance.
struct PaletteColor: Equatable, Sendable {
    let light: UInt32
    let dark: UInt32
}

/// The named palette colours of fieldColors and choice-colors@1. Each
/// keeps the hue of the web palette, darker in light and lighter in dark,
/// so text in the colour meets 4.5:1 on the system background in both.
/// This is the one place the Swift client maps a palette name to colours.
let palette: [String: PaletteColor] = [
    "gray": PaletteColor(light: 0x4B5563, dark: 0x9CA3AF),
    "red": PaletteColor(light: 0xB91C1C, dark: 0xF87171),
    "orange": PaletteColor(light: 0xC2410C, dark: 0xFB923C),
    "amber": PaletteColor(light: 0x92400E, dark: 0xFBBF24),
    "yellow": PaletteColor(light: 0x854D0E, dark: 0xFACC15),
    "green": PaletteColor(light: 0x166534, dark: 0x4ADE80),
    "teal": PaletteColor(light: 0x0F766E, dark: 0x2DD4BF),
    "blue": PaletteColor(light: 0x1D4ED8, dark: 0x60A5FA),
    "indigo": PaletteColor(light: 0x4338CA, dark: 0x818CF8),
    "violet": PaletteColor(light: 0x6D28D9, dark: 0xA78BFA),
    "purple": PaletteColor(light: 0x7E22CE, dark: 0xC084FC),
    "pink": PaletteColor(light: 0xBE185D, dark: 0xF472B6),
]

/// The colour of a vocabulary colour name (fieldColors), or nil for an
/// unknown name. It follows the light or dark appearance.
public func namedColor(_ name: String) -> Color? {
    palette[name].map(adaptiveColor)
}

/// The palette name that choice-colors@1 gives value (core 20.5): of the
/// first entry for value among the first 200 (vocabulary 13), or nil when
/// it has none. An unknown name has decoded as gray.
func choiceColorName(_ colors: [Components.Choicecolor], _ value: String) -> String? {
    colors.prefix(maxChoiceColors).first(where: { $0.value == value })?.color.rawValue
}

/// The most entries of a choice-colors@1 a client reads (vocabulary 13).
let maxChoiceColors = 200

/// A colour that is p.light in light appearance and p.dark in dark.
private func adaptiveColor(_ p: PaletteColor) -> Color {
    func rgb(_ v: UInt32) -> (CGFloat, CGFloat, CGFloat) {
        (CGFloat((v >> 16) & 0xFF) / 255, CGFloat((v >> 8) & 0xFF) / 255, CGFloat(v & 0xFF) / 255)
    }
    let (lr, lg, lb) = rgb(p.light), (dr, dg, db) = rgb(p.dark)
    #if os(macOS)
    return Color(NSColor(name: nil) { appearance in
        appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            ? NSColor(srgbRed: dr, green: dg, blue: db, alpha: 1) : NSColor(srgbRed: lr, green: lg, blue: lb, alpha: 1)
    })
    #else
    return Color(UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: dr, green: dg, blue: db, alpha: 1) : UIColor(red: lr, green: lg, blue: lb, alpha: 1)
    })
    #endif
}

/// The colour name for a field key from a fieldColors list.
func fieldColor(_ colors: [Components.Fieldcolor], _ field: String) -> String? {
    field.isEmpty ? nil : colors.first { $0.field == field }?.color.rawValue
}

/// A small rounded label, as the SPA draws badges and field values. A colour
/// name tints it as a capsule tag.
struct Chip: View {
    let text: String
    var tone: String = "neutral"
    var color: String? = nil

    var body: some View {
        let tint = color.flatMap(namedColor)
        Text(verbatim: text)
            .font(.caption)
            .lineLimit(1)
            .padding(.horizontal, tint == nil ? 6 : 8)
            .padding(.vertical, 2)
            .foregroundStyle(tint ?? (tone == "neutral" ? Color.primary : toneColor(tone)))
            .background((tint ?? toneColor(tone)).opacity(tint == nil ? 0.12 : 0.15),
                in: RoundedRectangle(cornerRadius: tint == nil ? 4 : 9))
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

/// An allowed field link (vocabulary 2): an http(s) URL with a host, or a
/// mailto URL.
struct FieldLink: Equatable {
    let href: String
    let url: URL
    let mail: Bool
}

/// The limits of field links and tags (vocabulary 2 and 13).
let maxFieldLinks = 50, maxFieldTags = 200, maxHref = 2048, maxShownTags = 5

/// The field link href may be, or nil (vocabulary 2). White space,
/// control and format characters refuse it, so the address the user sees
/// is the one that opens.
func fieldLink(_ href: String) -> FieldLink? {
    guard !href.isEmpty, href.utf8.count <= maxHref else { return nil }
    for u in href.unicodeScalars {
        if u.properties.isWhitespace || u.properties.generalCategory == .control
            || u.properties.generalCategory == .format || u.properties.generalCategory == .lineSeparator
            || u.properties.generalCategory == .paragraphSeparator || u.value == 0xFFFD {
            return nil
        }
    }
    let lower = href.lowercased()
    if lower.hasPrefix("http://") || lower.hasPrefix("https://") {
        guard let url = URL(string: href), let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https",
            url.host?.isEmpty == false
        else { return nil }
        let rest = href.dropFirst(scheme.count + 3)
        guard let first = rest.first, !"/?#".contains(first) else { return nil }
        return FieldLink(href: href, url: url, mail: false)
    }
    if lower.hasPrefix("mailto:"), href.count > 7, let url = URL(string: href) {
        return FieldLink(href: href, url: url, mail: true)
    }
    return nil
}

/// How one field value is drawn: its tags, or its colour and link.
struct FieldLook {
    var color: String? = nil
    var link: FieldLink? = nil
    var tags: [Components.Fieldtag] = []
}

/// The look of field key from a block's fieldColors, fieldLinks and
/// fieldTags (vocabulary 2). The first link of a field counts; a field
/// with more than five tags is drawn as its value text.
func fieldLook(colors: [Components.Fieldcolor], links: [Components.Fieldlink], tags: [Components.Fieldtag], field: String) -> FieldLook {
    guard !field.isEmpty else { return FieldLook() }
    let ts = tags.prefix(maxFieldTags).filter { $0.field == field && !$0.label.isEmpty }
    if !ts.isEmpty, ts.count <= maxShownTags { return FieldLook(tags: Array(ts)) }
    let link = links.prefix(maxFieldLinks).first { $0.field == field }.flatMap { fieldLink($0.href) }
    return FieldLook(color: fieldColor(colors, field), link: link)
}

/// Opens a field link after the user has seen the address and agreed
/// (vocabulary 2): http(s) through the core client, which asks; mailto
/// after its own question, in the mail app.
struct FieldLinkOpener: ViewModifier {
    @Environment(\.halyardStrings) private var strings
    @Environment(\.openURL) private var openURL
    @Binding var mail: FieldLink?

    func body(content: Content) -> some View {
        content.confirmationDialog(Text(verbatim: strings(.mailPrompt)),
            isPresented: Binding(get: { mail != nil }, set: { if !$0 { mail = nil } }),
            presenting: mail) { link in
            Button { openURL(link.url) } label: { Text(verbatim: strings(.mailOpen)) }
        } message: { link in
            Text(verbatim: link.href)
        }
    }
}

/// The value of a field with its field actions: the first field action is
/// the value itself, and tapping the value runs it (vocabulary section 5).
/// Other field actions are in a menu that a long press opens. A field link
/// makes the value a link; with field actions it is a separate button.
struct FieldValue<P>: View {
    let item: BlockItem<P>
    let field: Baseline.Field
    var chip = true
    var look = FieldLook()
    var name = ""
    @State private var mail: FieldLink?

    init(item: BlockItem<P>, field: Baseline.Field, chip: Bool = true, color: String? = nil) {
        self.item = item
        self.field = field
        self.chip = chip
        self.look = FieldLook(color: color)
    }

    /// name is the accessible name of the value's control, such as the row
    /// and column of a tile table cell; empty: the field label and value.
    init(item: BlockItem<P>, field: Baseline.Field, chip: Bool = true, look: FieldLook, name: String = "") {
        self.item = item
        self.field = field
        self.chip = chip
        self.look = look
        self.name = name
    }

    var body: some View {
        let actions = field.field.isEmpty ? [] : item.fieldActions(field.field)
        let link = field.value.isEmpty || !look.tags.isEmpty ? nil : look.link
        Group {
            if let first = actions.first {
                HStack(spacing: 4) {
                    Group {
                        if actions.count == 1 {
                            Button { item.perform(first, field: ID(field.field)) } label: { label }
                        } else {
                            Menu {
                                ForEach(actions) { a in
                                    Button { item.perform(a, field: ID(field.field)) } label: { Text(verbatim: a.label) }
                                }
                            } label: {
                                label
                            } primaryAction: {
                                item.perform(first, field: ID(field.field))
                            }
                            .menuStyle(.button)
                        }
                    }
                    .buttonStyle(.plain)
                    .fixedSize()
                    .accessibilityLabel(Text(verbatim: name.isEmpty ? "\(field.label): \(field.value)" : name))
                    .accessibilityHint(Text(verbatim: first.label))
                    if let link {
                        Button { open(link) } label: {
                            Image(systemName: "arrow.up.right.square").font(.caption).foregroundStyle(.secondary)
                        }
                        .buttonStyle(.plain)
                        .help(Text(verbatim: link.href))
                        .accessibilityLabel(Text(verbatim: link.href))
                    }
                }
            } else if let link {
                Button { open(link) } label: {
                    Text(verbatim: field.value).foregroundStyle(Color.accentColor).lineLimit(1).truncationMode(.tail)
                        .frame(maxWidth: 320, alignment: .leading).fixedSize(horizontal: true, vertical: false)
                }
                .buttonStyle(.plain)
                .help(Text(verbatim: link.href))
                .accessibilityAddTraits(.isLink)
                .accessibilityHint(Text(verbatim: link.href))
            } else {
                label
            }
        }
        .modifier(FieldLinkOpener(mail: $mail))
    }

    private func open(_ link: FieldLink) {
        if link.mail { mail = link } else { item.openExternal(link.href) }
    }

    @ViewBuilder private var label: some View {
        if !look.tags.isEmpty {
            HStack(spacing: 4) {
                ForEach(Array(look.tags.enumerated()), id: \.offset) { _, t in Chip(text: t.label, color: t.color.rawValue) }
            }
        } else if chip || look.color != nil {
            Chip(text: field.value.isEmpty ? "–" : field.value, color: look.color)
        } else {
            Text(verbatim: field.value.isEmpty ? "–" : field.value)
        }
    }
}

/// Fields as `label: value` lines, as the SPA's cards show them.
struct FieldLines<P>: View {
    let item: BlockItem<P>
    let fields: [Baseline.Field]
    var colors: [Components.Fieldcolor] = []
    var links: [Components.Fieldlink] = []
    var tags: [Components.Fieldtag] = []

    var body: some View {
        if !fields.isEmpty {
            VStack(alignment: .leading, spacing: 3) {
                ForEach(Array(fields.enumerated()), id: \.offset) { _, f in
                    HStack(spacing: 4) {
                        Text(verbatim: "\(f.label):").font(.caption).foregroundStyle(.secondary)
                        FieldValue(item: item, field: f, look: fieldLook(colors: colors, links: links, tags: tags, field: f.field))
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

/// The context menu entries for a block's actions; actions that share
/// `props.menu` form one submenu (section 15).
struct ActionItems: View {
    let actions: [Action]
    let run: (Action) -> Void

    var body: some View {
        ForEach(actionGroups(actions)) { g in
            if let menu = g.menu {
                Menu {
                    ForEach(g.actions) { a in button(a) }
                } label: {
                    Text(verbatim: menu)
                }
            } else if let a = g.actions.first {
                button(a)
            }
        }
    }

    private func button(_ a: Action) -> some View {
        Button(role: a.weight == "decline" ? .destructive : nil) { run(a) } label: { Text(verbatim: a.label) }
    }
}

/// Markdown above and below a lens: the `header` and `footer` page props (section 15).
struct ViewText<Content: View>: View {
    let header: String
    let footer: String
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(spacing: 0) {
            if !header.isEmpty {
                MarkdownView(withoutComments(header)).padding(.horizontal).padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            content()
            if !footer.isEmpty {
                MarkdownView(withoutComments(footer)).padding(.horizontal).padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

/// The blocks directly in a tree node, in order.
func blocks(_ node: TreeNode) -> [Block] { node.children.compactMap(\.block) }

/// Every block under a tree node, in order.
func allBlocks(_ node: TreeNode) -> [Block] {
    node.children.flatMap { c in c.block.map { [$0] } ?? allBlocks(c) }
}

/// Markdown without its closed HTML comments outside fenced code, as the
/// web display draws it: templates use comments as writing hints, not text.
/// An unclosed `<!--` stays. Linear: each comment is scanned once. With
/// keepLines, a comment leaves its line ends, so the lines stay those of
/// the source (vocabulary 12.1).
func withoutComments(_ source: String, keepLines: Bool = false) -> String {
    guard source.contains("<!--") else { return source }
    var out: [Substring] = []
    var run: [Substring] = []
    var fenced = false
    func flush() {
        guard !run.isEmpty else { return }
        out.append(contentsOf: stripComments(run.joined(separator: "\n"), keepLines: keepLines).split(separator: "\n", omittingEmptySubsequences: false))
        run = []
    }
    for line in source.split(separator: "\n", omittingEmptySubsequences: false) {
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        if trimmed.hasPrefix("```") || trimmed.hasPrefix("~~~") {
            flush()
            fenced.toggle()
            out.append(line)
        } else if fenced {
            out.append(line)
        } else {
            run.append(line)
        }
    }
    flush()
    return out.joined(separator: "\n")
}

private func stripComments(_ text: String, keepLines: Bool) -> String {
    var out = ""
    var rest = text[...]
    while let open = rest.range(of: "<!--"), let close = rest[open.upperBound...].range(of: "-->") {
        out += rest[..<open.lowerBound]
        if keepLines { out += String(repeating: "\n", count: rest[open.lowerBound..<close.lowerBound].count { $0 == "\n" }) }
        rest = rest[close.upperBound...]
    }
    return out + rest
}

/// A Markdown prop when set, else plain text.
struct RichText: View {
    let text: String
    let markdown: String

    var body: some View {
        if !markdown.isEmpty {
            MarkdownView(withoutComments(markdown))
        } else if !text.isEmpty {
            Text(verbatim: text)
        }
    }
}

/// Parses an ISO 8601 date (`YYYY-MM-DD`) or date-time.
func parseInstant(_ s: String, calendar cal: Calendar = .current) -> (date: Date, allDay: Bool)? {
    if s.count == 10 {
        let parts = s.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3,
            let d = cal.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
        else { return nil }
        return (d, true)
    }
    let f = ISO8601DateFormatter()
    if let d = f.date(from: s) { return (d, false) }
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f.date(from: s).map { ($0, false) }
}

/// A day as `YYYY-MM-DD` in the user's calendar.
func isoDay(_ d: Date, calendar cal: Calendar = .current) -> String {
    let c = cal.dateComponents([.year, .month, .day], from: d)
    return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
}

/// A date-time as ISO 8601 with the offset of zone, the user's by default.
func isoDateTime(_ d: Date, timeZone: TimeZone = .current) -> String {
    let f = ISO8601DateFormatter()
    f.timeZone = timeZone
    f.formatOptions = [.withInternetDateTime]
    return f.string(from: d)
}

/// A span as dates: the first moment and the end (the end of the last day for dates).
struct SpanRange: Equatable {
    let start: Date
    let end: Date
    let allDay: Bool

    init?(_ span: Components.Span) {
        self.init(span, calendar: .current)
    }

    /// The span with dates as days of cal, whose time zone puts an all-day
    /// span's days on the timeline.
    init?(_ span: Components.Span, calendar cal: Calendar) {
        guard let s = parseInstant(span.start, calendar: cal), let e = parseInstant(span.end, calendar: cal), s.allDay == e.allDay
        else { return nil }
        start = s.date
        allDay = s.allDay
        end = s.allDay ? cal.date(byAdding: .day, value: 1, to: e.date) ?? e.date : e.date
        if end < start { return nil }
    }

    /// The span moved by delta seconds, or with one end moved, as ISO
    /// strings: days of cal, or instants with the offset of its zone.
    func moved(by delta: TimeInterval, mode: String, calendar cal: Calendar = .current) -> (start: String, end: String) {
        if allDay {
            let days = Int((delta / 86400).rounded())
            let lastDay = cal.date(byAdding: .day, value: -1, to: end) ?? end
            var s = start, e = lastDay
            if mode != "end" { s = cal.date(byAdding: .day, value: days, to: start) ?? start }
            if mode != "start" { e = cal.date(byAdding: .day, value: days, to: lastDay) ?? lastDay }
            if e < s { (s, e) = mode == "start" ? (e, e) : (s, s) }
            return (isoDay(s, calendar: cal), isoDay(e, calendar: cal))
        }
        let step = (delta / 900).rounded() * 900  // Quarter hours.
        var s = start, e = end
        if mode != "end" { s = start.addingTimeInterval(step) }
        if mode != "start" { e = end.addingTimeInterval(step) }
        if e < s { e = s }
        return (isoDateTime(s, timeZone: cal.timeZone), isoDateTime(e, timeZone: cal.timeZone))
    }
}

extension LensItem {
    /// Drops block on markup target (spec 6.4). before, the block that now
    /// follows it or "" for the end, is sent only when the drop orders by
    /// hand: a drop action of the block with `props.order` `manual`
    /// (vocabulary section 3).
    @discardableResult
    func orderedDrop(_ block: ID, on target: ID, before: ID) -> Bool {
        let manual = blockActions(block).contains { a in
            a.scope.level == "gesture" && a.scope.gesture == "drop" && a.props?["order"]?.stringValue == "manual"
        }
        return drop(block, on: target, before: manual ? before : nil)
    }
}
