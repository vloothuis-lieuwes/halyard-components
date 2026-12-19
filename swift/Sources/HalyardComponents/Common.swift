import Halyard
import HalyardUI
import SwiftUI

/// A block's or markup's name as text, or nothing without one: an id is
/// never shown (core 3).
struct NameText: View {
    let name: String?

    init(_ name: String?) { self.name = name }

    var body: some View {
        if let name, !name.isEmpty { Text(verbatim: name) }
    }
}

extension UIStrings {
    /// The name of a control, bar or message that stands for an item: its
    /// label, or the neutral word "Item" without one. Never the id (core 3).
    func itemName(_ name: String?) -> String {
        if let name, !name.isEmpty { return name }
        return self(.item)
    }
}

extension View {
    /// Names a group or a drawing for assistive technology when it has a
    /// name; without one it gets none, never its id (core 3).
    @ViewBuilder func accessibilityName(_ name: String?) -> some View {
        if let name, !name.isEmpty { accessibilityLabel(Text(verbatim: name)) } else { self }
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
        "version": "square.3.layers.3d",
    ][icon]
}

/// The swatch that looks@1 gives the choice value of an input (core
/// 20.5): of the first entry for value among the first 200 (vocabulary
/// 13), or nil when it has none or the entry has no swatch. A tone or a
/// scale does not apply to an input (vocabulary 8.1).
func choiceSwatch(_ looks: [Components.Look], _ value: String) -> Components.Swatch? {
    looks.prefix(maxLooks).first(where: { $0.key == value })?.color
}

// MARK: Decorations read in place

/// The props of the first decoration named name in decor, or nil (vocabulary 8).
func decorProps(_ decor: [Decoration]?, _ name: String) -> Props? {
    (decor ?? []).first { $0.name == name }.map { $0.props ?? [:] }
}

/// The tone of the first tone@1 in decor, or neutral.
func decorTone(_ decor: [Decoration]?) -> String {
    decorProps(decor, Components.ToneV1.typeName).map { Components.ToneV1($0).tone.rawValue } ?? "neutral"
}

/// The swatch of the first color@1 in decor, or nil.
func decorColor(_ decor: [Decoration]?) -> Components.Swatch? {
    decorProps(decor, Components.ColorV1.typeName).flatMap { Components.ColorV1($0).color }
}

/// The path of the first thumb@1 in decor, or "".
func decorThumb(_ decor: [Decoration]?) -> String {
    decorProps(decor, Components.ThumbV1.typeName).map { Components.ThumbV1($0).path } ?? ""
}

/// The name of the first icon@1 in decor, or "".
func decorIcon(_ decor: [Decoration]?) -> String {
    decorProps(decor, Components.IconV1.typeName).map { Components.IconV1($0).name } ?? ""
}

/// The looks of the first looks@1 in decor.
func decorLooks(_ decor: [Decoration]?) -> [Components.Look] {
    decorProps(decor, Components.LooksV1.typeName).map { Components.LooksV1($0).looks } ?? []
}

/// Whether decor has implied@1: the label is clear without being drawn (vocabulary 8.4).
func isImplied(_ decor: [Decoration]?) -> Bool { decorProps(decor, Components.ImpliedV1.typeName) != nil }

/// Whether form n draws no label because implied@1 says it is clear
/// (vocabulary 8.4). An input with the form's label shows none of its own
/// (core 6.5), so then the form draws it.
func impliedForm(_ n: TreeNode) -> Bool {
    let trim = { (s: String?) in (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
    let label = trim(n.markup?.label)
    return isImplied(n.markup?.decor) && !allBlocks(n).contains { $0.type == "halyard.input@1" && trim($0.label) == label }
}

/// A heading whose label implied@1 leaves out (vocabulary 8.4): nothing to
/// see, and an element with the label for assistive technology.
struct ImpliedLabel: View {
    let label: String

    var body: some View {
        // VoiceOver skips an element without a size.
        Color.clear.frame(width: 1, height: 1)
            .accessibilityElement()
            .accessibilityLabel(Text(verbatim: label))
            .accessibilityAddTraits(.isHeader)
    }
}

extension View {
    /// Takes no room in a stack with this spacing, for an ImpliedLabel that stands alone.
    func noRoom(_ alone: Bool = true, spacing: CGFloat) -> some View { padding(.bottom, alone ? -(spacing + 1) : 0) }
}

/// The symbol that stands for each field's label, by field key (vocabulary
/// 8): from the first entry for the key, when there is a symbol of that
/// name. Fields that share an icon get none, as it would not tell them apart.
func labelSymbols(_ looks: [Components.Look], _ fields: [Baseline.Field]) -> [String: String] {
    var names: [String: String] = [:]
    var uses: [String: Int] = [:]
    for f in fields where !f.field.isEmpty {
        guard let name = looks.prefix(maxLooks).first(where: { $0.key == f.field })?.icon, symbol(name) != nil else { continue }
        names[f.field] = name
        uses[name, default: 0] += 1
    }
    return names.compactMapValues { uses[$0] == 1 ? symbol($0) : nil }
}

/// The label of a field: text, or the symbol that stands for it, with the
/// label as its name and its tooltip.
struct FieldLabel: View {
    let text: String
    /// What follows the label when it is drawn, such as a colon.
    var suffix = ""
    let symbol: String?

    var body: some View {
        if let symbol, !text.isEmpty {
            Image(systemName: symbol)
                .help(Text(verbatim: text))
                // help also sets a hint; a new element drops it, so the label is read once.
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: text))
        } else {
            Text(verbatim: text + suffix)
        }
    }
}

/// A small rounded label, as the SPA draws badges.
struct Chip: View {
    let text: String

    var body: some View {
        Text(verbatim: text)
            .font(.caption)
            .lineLimit(1)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 4))
    }
}

private struct RecordKeysVisible: EnvironmentKey {
    static let defaultValue = true
}

public extension EnvironmentValues {
    /// Hide technical keys while retaining the values for action templates.
    var recordKeysVisible: Bool {
        get { self[RecordKeysVisible.self] }
        set { self[RecordKeysVisible.self] = newValue }
    }
}

/// A short identifier such as TKT-12.
struct KeyText: View {
    @Environment(\.recordKeysVisible) private var visible
    let key: String

    var body: some View {
        if visible && !key.isEmpty {
            Text(verbatim: key).font(.system(.caption2, design: .monospaced)).foregroundStyle(.secondary)
        }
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

/// How one field value is drawn: its tags, or its look and link.
struct FieldLook {
    var look: ValueLook? = nil
    var link: FieldLink? = nil
    var tags: [Components.Fieldtag] = []
}

/// The look of field key from a block's looks@1, fieldLinks and fieldTags
/// (vocabulary 2, 8). fieldTags win over looks; a link keeps the look. The first link of a field counts; a field with more than five
/// tags is drawn as its value text.
func fieldLook(looks: [Components.Look], links: [Components.Fieldlink], tags: [Components.Fieldtag], field: String) -> FieldLook {
    guard !field.isEmpty else { return FieldLook() }
    let ts = tags.prefix(maxFieldTags).filter { $0.field == field && !$0.label.isEmpty }
    if !ts.isEmpty, ts.count <= maxShownTags { return FieldLook(tags: Array(ts)) }
    let link = links.prefix(maxFieldLinks).first { $0.field == field }.flatMap { fieldLink($0.href) }
    return FieldLook(look: valueLook(looks, field), link: link)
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
                    // A field link keeps the look, and the tone icon, of its field.
                    if let l = look.look {
                        LookedValue(text: field.value, look: l).underline()
                    } else {
                        Text(verbatim: field.value).foregroundStyle(Color.accentColor).lineLimit(1).truncationMode(.tail)
                            .frame(maxWidth: 320, alignment: .leading).fixedSize(horizontal: true, vertical: false)
                    }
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
                ForEach(Array(look.tags.enumerated()), id: \.offset) { _, t in SlotTag(text: t.label, swatch: t.color) }
            }
        } else if let l = look.look {
            LookedValue(text: field.value.isEmpty ? "–" : field.value, look: l)
        } else if chip {
            Chip(text: field.value.isEmpty ? "–" : field.value)
        } else {
            Text(verbatim: field.value.isEmpty ? "–" : field.value)
        }
    }
}

/// Fields as `label: value` lines, as the SPA's cards show them.
struct FieldLines<P>: View {
    let item: BlockItem<P>
    let fields: [Baseline.Field]
    var looks: [Components.Look] = []
    var links: [Components.Fieldlink] = []
    var tags: [Components.Fieldtag] = []

    var body: some View {
        if !fields.isEmpty {
            let symbols = labelSymbols(looks, fields)
            VStack(alignment: .leading, spacing: 3) {
                ForEach(Array(fields.enumerated()), id: \.offset) { _, f in
                    HStack(spacing: 4) {
                        FieldLabel(text: f.label, suffix: ":", symbol: symbols[f.field]).font(.caption).foregroundStyle(.secondary)
                        FieldValue(item: item, field: f, look: fieldLook(looks: looks, links: links, tags: tags, field: f.field))
                    }
                }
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

/// Markdown below a lens: the `footer` page prop (section 15).
struct ViewText<Content: View>: View {
    let footer: String
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(spacing: 0) {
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
