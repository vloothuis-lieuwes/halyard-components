import Halyard
import HalyardUI
import SwiftUI

/// The thumbnail of a record (thumb@1, vocabulary 8): the image
/// at a server path, 32 by 32 before the label, fetched with the user's
/// credentials by HalyardUI's `ServerImage`, which loads only paths that
/// pass the core path rules. Nothing shows while it loads or when it fails.
struct Thumb: View {
    let path: String

    var body: some View {
        if let path = thumbPath(path) {
            ServerImage(path, maxPixelSize: 64) { image in
                if let image {
                    image.resizable().scaledToFit()
                        .frame(width: 32, height: 32)
                        .clipShape(RoundedRectangle(cornerRadius: 4))
                        .accessibilityHidden(true)
                }
            }
        }
    }
}

/// thumb@1 on a page (vocabulary 8): the image before the page title, as
/// high as a line of the title and at most 3 times as wide, scaled to fit.
/// It has no text of its own: the title names the page. Only a path that
/// thumbPath and ServerImage allow loads.
struct TitleThumb: View {
    let path: String
    let title: AnyView
    @ScaledMetric(relativeTo: .headline) private var height: CGFloat = 22

    var body: some View {
        HStack(spacing: 8) {
            if let path = thumbPath(path) {
                ServerImage(path, maxPixelSize: 192) { image in
                    if let image {
                        image.resizable().scaledToFit()
                            .frame(maxWidth: height * 3, maxHeight: height)
                            .accessibilityHidden(true)
                    }
                }
            }
            title
        }
    }
}

/// The longest thumb@1 path a client loads, in UTF-8 bytes (vocabulary 13).
let maxThumb = 2048

/// thumb when it is a path a client may load (vocabulary 2), else nil: it
/// starts with one `/` (not `//` or `/\`), is at most maxThumb bytes, and
/// has no white space, control or format characters and no U+FFFD.
/// ServerImage checks the core path rules again.
func thumbPath(_ thumb: String) -> String? {
    guard thumb.hasPrefix("/"), !thumb.hasPrefix("//"), !thumb.hasPrefix("/\\"), thumb.utf8.count <= maxThumb else { return nil }
    for u in thumb.unicodeScalars {
        let c = u.properties.generalCategory
        if u.properties.isWhitespace || c == .control || c == .format || u == "\u{FFFD}" { return nil }
    }
    return thumb
}

/// How a lens draws a record@1 (vocabulary 2): a card on a board, a row in
/// a list, every field on an item page, a bar outside a timeline or
/// calendar. auto draws a record with a valid span as a bar, else as a row.
enum RecordRole: Sendable {
    case auto, card, row, detail, bar
}

extension EnvironmentValues {
    /// How a record@1 below draws; set by the lens that places it.
    @Entry var recordRole: RecordRole = .auto
    /// Set inside a surface@1 pill, whose dot is the only tone mark there.
    @Entry var inPill = false
    /// Set in a lens lead, where a text@1 is view text without a visible
    /// label (vocabulary 15).
    @Entry var viewText = false
}

/// The decorations a record@1 reads in place (vocabulary 8): tone@1,
/// color@1, thumb@1 and looks@1.
struct RecordDecor {
    var tone = "neutral"
    var color: Components.Swatch?
    var thumb = ""
    var looks: [Components.Look] = []

    init(_ block: Block) {
        tone = decorTone(block.decor)
        color = decorColor(block.decor)
        thumb = decorThumb(block.decor)
        looks = decorLooks(block.decor)
    }

    init() {}
}

/// A record@1, drawn in the role its lens gives it.
struct RecordView: View {
    @Environment(\.recordRole) private var role
    let item: BlockItem<Components.RecordV1>

    var body: some View {
        let d = RecordDecor(item.block)
        switch role {
        case .card: RecordCard(item: item, decor: d)
        case .row: RecordRow(item: item, decor: d)
        case .detail: RecordDetail(item: item, decor: d)
        case .bar: RecordBar(item: item, decor: d)
        case .auto:
            if let span = item.props.span, validSpan(span) {
                RecordBar(item: item, decor: d)
            } else {
                RecordRow(item: item, decor: d)
            }
        }
    }
}

/// A board card: thumbnail, key, label, text, and fields as `label: value`.
struct RecordCard: View {
    let item: BlockItem<Components.RecordV1>
    let decor: RecordDecor

    var body: some View {
        let p = item.props
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                ToneIcon(tone: decor.tone)
                KeyText(key: p.key)
            }
            HStack(alignment: .top, spacing: 8) {
                Thumb(path: decor.thumb)
                NameText(item.name).font(.subheadline.weight(.medium)).fixedSize(horizontal: false, vertical: true)
            }
            if !p.text.isEmpty {
                Text(verbatim: p.text).font(.caption).foregroundStyle(.secondary).lineLimit(3)
            }
            FieldLines(item: item, fields: p.fields, looks: decor.looks, links: p.fieldLinks, tags: p.fieldTags)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// A record in a list, such as a related item: tone, thumbnail, key, label and fields.
struct RecordRow: View {
    let item: BlockItem<Components.RecordV1>
    let decor: RecordDecor

    var body: some View {
        // One line when it fits, else the fields under the label (narrow tiles, phones).
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                title
                Spacer(minLength: 8)
                fields
            }
            VStack(alignment: .leading, spacing: 4) {
                title
                ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 6) { fields } }
            }
        }
    }

    private var title: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            ToneDot(tone: decor.tone)
            Thumb(path: decor.thumb)
            KeyText(key: item.props.key)
            VStack(alignment: .leading, spacing: 2) {
                NameText(item.name).lineLimit(2)
                if !item.props.text.isEmpty { Text(verbatim: item.props.text).font(.caption).foregroundStyle(.secondary) }
            }
        }
    }

    @ViewBuilder private var fields: some View {
        let p = item.props
        ForEach(Array(p.fields.prefix(4).enumerated()), id: \.offset) { _, f in
            FieldValue(item: item, field: f, look: fieldLook(looks: decor.looks, links: p.fieldLinks, tags: p.fieldTags, field: f.field))
        }
    }
}

/// A record on an item page: tone, key, label, text and every field, with
/// inline edits.
struct RecordDetail: View {
    let item: BlockItem<Components.RecordV1>
    let decor: RecordDecor

    var body: some View {
        let p = item.props
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                ToneDot(tone: decor.tone)
                Thumb(path: decor.thumb)
                KeyText(key: p.key)
                NameText(item.name).font(.headline).fixedSize(horizontal: false, vertical: true)
            }
            if !p.text.isEmpty { Text(verbatim: p.text).foregroundStyle(.secondary) }
            if !p.fields.isEmpty {
                let symbols = labelSymbols(decor.looks, p.fields)
                Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 8) {
                    ForEach(Array(p.fields.enumerated()), id: \.offset) { _, f in
                        GridRow {
                            FieldLabel(text: f.label, symbol: symbols[f.field]).foregroundStyle(.secondary)
                            EditableField(item: item, field: f, look: fieldLook(looks: decor.looks, links: p.fieldLinks, tags: p.fieldTags, field: f.field))
                        }
                    }
                }
                .font(.callout)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// A field with inline editing: a field's only action, of kind submit,
/// edits in place and sends the text as `value` on Return; other field
/// actions are drawn by FieldValue.
struct EditableField<P>: View {
    let item: BlockItem<P>
    let field: Baseline.Field
    var look = FieldLook()
    @State private var editing = false
    @State private var text = ""
    @FocusState private var focused: Bool

    var body: some View {
        let actions = field.field.isEmpty ? [] : item.fieldActions(field.field)
        let plain = actions.count == 1 && actions[0].kind == "submit" ? actions.first : nil
        if let plain, editing {
            TextField(text: $text, prompt: Text(verbatim: field.label)) { Text(verbatim: field.label) }
                .textFieldStyle(.roundedBorder)
                .focused($focused)
                .onSubmit {
                    editing = false
                    item.setDirty(false)
                    if text != field.value { item.edit(plain, field: field.field, value: .string(text)) }
                }
                .onChange(of: text) { item.setDirty(text != field.value) }
                .onChange(of: focused) { if !focused, editing { editing = false; item.setDirty(false) } }
                .onExitCommand { editing = false; item.setDirty(false) }
                .frame(maxWidth: 320)
        } else if plain != nil {
            Button {
                text = field.value
                editing = true
                focused = true
            } label: {
                HStack(spacing: 4) {
                    Text(verbatim: field.value.isEmpty ? "–" : field.value)
                    Image(systemName: "pencil").font(.caption2).foregroundStyle(.tertiary)
                }
            }
            .buttonStyle(.plain)
        } else {
            FieldValue(item: item, field: field, chip: false, look: look)
        }
    }
}

#if os(iOS)
extension View {
    /// Escape is a macOS key command; iOS has none.
    func onExitCommand(perform action: @escaping () -> Void) -> some View { self }
}
#endif

/// A piece of text, in Markdown when the server sends it, with its marks
/// (core 3.1, vocabulary 12.2). Its label is a heading above the text, as
/// on the web. The core draws a label only for blocks without a view of
/// their own, so this view draws it. In a lens lead the text is view text:
/// the label is only its accessible name (vocabulary 15).
struct TextBlockView: View {
    @Environment(\.viewText) private var viewText
    let item: BlockItem<Components.TextV1>

    var body: some View {
        if viewText {
            content.accessibilityElement(children: .contain).accessibilityName(item.name)
        } else {
            VStack(alignment: .leading, spacing: 4) {
                if let name = item.name, !name.isEmpty {
                    Text(verbatim: name).font(.headline).accessibilityAddTraits(.isHeader)
                }
                content
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var content: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            // icon@1 goes before the text (vocabulary 10).
            if let s = symbol(decorIcon(item.block.decor)) { Image(systemName: s).accessibilityHidden(true) }
            text
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private var text: some View {
        Group {
            if !markdownMarks(item).isEmpty {
                MarkedMarkdownView(item: item, marks: markdownMarks(item))
            } else if !item.props.markdown.isEmpty, let tick = tickAction(item.actions) {
                // Task boxes are buttons wherever text@1 is drawn (vocabulary 5.3).
                TickText(source: item.props.markdown) { index, done, label in
                    await item.submit(tick, values: tickValues(index, done, label))
                }
            } else if item.props.markdown.isEmpty, !item.marks.isEmpty {
                MarkedText(text: item.props.text, marks: item.marks)
            } else {
                RichText(text: item.props.text, markdown: item.props.markdown)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// A record with a span outside a timeline or calendar: its colour, tone,
/// key, label and fields.
struct RecordBar: View {
    @Environment(\.halyardPalette) private var palette
    let item: BlockItem<Components.RecordV1>
    let decor: RecordDecor

    var body: some View {
        let p = item.props
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            RoundedRectangle(cornerRadius: 2).fill(barColor(tone: decor.tone, color: decor.color, palette)).frame(width: 4, height: 16)
            ToneIcon(tone: decor.tone)
            KeyText(key: p.key)
            NameText(item.name)
            Spacer()
            ForEach(Array(p.fields.enumerated()), id: \.offset) { _, f in
                let look = fieldLook(looks: decor.looks, links: p.fieldLinks, tags: p.fieldTags, field: f.field)
                if look.look != nil || look.link != nil || !look.tags.isEmpty {
                    FieldValue(item: item, field: f, chip: false, look: look).font(.caption)
                } else {
                    Text(verbatim: f.value).font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }
}

/// A single value: large value, unit, smaller delta, coloured by tone.
struct MetricView: View {
    @Environment(\.halyardPalette) private var palette
    let item: BlockItem<Components.MetricV1>

    var body: some View {
        let p = item.props
        let tone = Tone(decorTone(item.block.decor))
        VStack(alignment: .leading, spacing: 4) {
            NameText(item.name).font(.caption).foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                ToneIcon(tone: tone.rawValue).font(.title3)
                Text(verbatim: p.value).font(.system(size: 30, weight: .semibold, design: .rounded))
                    .foregroundStyle(tone == .neutral ? Color.primary : palette.tone(tone).text)
                if !p.unit.isEmpty { Text(verbatim: p.unit).foregroundStyle(.secondary) }
                if !p.delta.isEmpty {
                    Text(verbatim: p.delta).font(.caption.weight(.medium))
                        .foregroundStyle(tone == .neutral ? Color.secondary : palette.tone(tone).text)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// A message: author, time, Markdown or text, edited mark and reactions.
struct MessageView: View {
    @Environment(\.halyardAccent) private var accent
    @Environment(\.halyardStrings) private var strings
    @Environment(\.halyardPalette) private var palette
    let item: BlockItem<Components.MessageV1>

    var body: some View {
        let p = item.props
        let tone = Tone(decorTone(item.block.decor))
        let author = p.author.name.isEmpty ? (item.block.label ?? "") : p.author.name
        HStack(alignment: .top, spacing: 10) {
            Initials(name: author, agent: p.author.agent).frame(width: 30, height: 30)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    ToneIcon(tone: tone.rawValue)
                    Text(verbatim: author + (p.author.agent ? strings(.agent) : "")).font(.subheadline.weight(.semibold))
                    if let at = parseInstant(p.at)?.date {
                        TimelineView(.everyMinute) { _ in
                            Text(verbatim: relativeTime(at, locale: strings.locale)).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    if p.edited { Text(verbatim: strings(.edited)).font(.caption).foregroundStyle(.tertiary) }
                }
                RichText(text: p.text, markdown: p.markdown)
                    .foregroundStyle(tone == .neutral ? Color.primary : palette.tone(tone).text)
                if !p.reactions.isEmpty {
                    HStack(spacing: 4) {
                        ForEach(Array(p.reactions.enumerated()), id: \.offset) { _, r in
                            Text(verbatim: "\(r.label) \(r.count)")
                                .font(.caption)
                                .padding(.horizontal, 6).padding(.vertical, 2)
                                .background(r.mine ? accent.opacity(0.18) : Color.secondary.opacity(0.12),
                                    in: Capsule())
                                .overlay(Capsule().stroke(r.mine ? accent : .clear))
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// A server-computed diff. Inserts are underlined, deletes struck through,
/// so the marks do not rely on colour alone (section 11.6).
struct DiffView: View {
    @Environment(\.halyardPalette) private var palette
    let item: BlockItem<Components.DiffV1>

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            NameText(item.name).font(.caption).foregroundStyle(.secondary)
            Text(diffText(item.props.hunks, palette: palette))
                .font(item.props.format == .markdown ? .system(.callout, design: .monospaced) : .callout)
                .textSelection(.enabled)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The hunks as one attributed string, in order, never merged. Inserts
/// take the success tone, deletes the danger tone.
func diffText(_ hunks: [Components.Hunk], palette: Palette = Palette()) -> AttributedString {
    let (ins, del) = (palette.tone(.success), palette.tone(.danger))
    var out = AttributedString()
    for h in hunks.prefix(2000) {
        var part = AttributedString(h.text)
        switch h.op {
        case .insert:
            part.underlineStyle = .single
            part.backgroundColor = ins.background
            part.foregroundColor = ins.text
        case .delete:
            part.strikethroughStyle = .single
            part.backgroundColor = del.background
            part.foregroundColor = del.text
        case .equal: break
        }
        out += part
    }
    return out
}

/// Job output in a fixed-width face, kept at the end while the user is there.
struct LogView: View {
    @Environment(\.halyardStrings) private var strings
    @Environment(\.halyardPalette) private var palette
    let item: BlockItem<Components.LogV1>

    var body: some View {
        let p = item.props
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                ToneIcon(tone: logTone(p.state).rawValue)
                NameText(item.name).font(.subheadline.weight(.medium))
                Spacer()
                switch p.state {
                case .succeeded:
                    Label(strings(.finished), systemImage: "checkmark.circle").font(.caption).foregroundStyle(palette.tone(.success).text)
                case .failed:
                    Label(strings(.failed), systemImage: "xmark.octagon").font(.caption).foregroundStyle(palette.tone(.danger).text)
                case .running:
                    ProgressView().controlSize(.small)
                    Text(verbatim: strings(.running)).font(.caption).foregroundStyle(.secondary)
                }
            }
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 1) {
                        if p.dropped > 0 {
                            Text(verbatim: strings.earlierLines(p.dropped)).foregroundStyle(.secondary)
                        }
                        ForEach(Array(p.lines.suffix(1000).enumerated()), id: \.offset) { i, line in
                            Text(verbatim: plainLine(line)).id(i)
                        }
                        Color.clear.frame(height: 1).id("end")
                    }
                    .font(.system(.caption, design: .monospaced))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .textSelection(.enabled)
                    .padding(8)
                }
                .frame(maxHeight: 260)
                .background(.quaternary.opacity(0.4), in: RoundedRectangle(cornerRadius: 6))
                .onAppear { proxy.scrollTo("end", anchor: .bottom) }
                .onChange(of: p.lines) { proxy.scrollTo("end", anchor: .bottom) }
            }
        }
    }
}

/// The tone of a log's state: active while running, success or danger when ended.
func logTone(_ state: Components.LogV1.StateValue) -> Tone {
    switch state {
    case .running: .active
    case .succeeded: .success
    case .failed: .danger
    }
}

/// A log line without control characters, so no terminal colours show.
func plainLine(_ s: String) -> String {
    String(String.UnicodeScalarView(s.unicodeScalars.filter { $0 == "\t" || !($0.value < 0x20 || (0x7f...0x9f).contains($0.value)) }))
}

/// presence@1: people present, as initials; the rest as a count.
struct PresenceView: View {
    @Environment(\.halyardStrings) private var strings
    let item: BlockItem<Components.PresenceV1>
    var limit = 6

    var body: some View {
        let people = Array(item.props.people.prefix(50))
        HStack(spacing: -6) {
            ForEach(Array(people.prefix(limit).enumerated()), id: \.offset) { _, person in
                Initials(name: person.name, agent: person.agent)
                    .frame(width: 26, height: 26)
                    .help(Text(verbatim: person.detail.isEmpty ? person.name : "\(person.name), \(person.detail)"))
                    .accessibilityLabel(Text(verbatim: person.name + (person.agent ? strings(.agent) : "")))
            }
            if people.count > limit {
                Text(verbatim: "+\(people.count - limit)").font(.caption).padding(.leading, 10)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityName(item.name)
    }
}

/// A round badge with initials; agents get a square.
struct Initials: View {
    let name: String
    let agent: Bool

    var body: some View {
        let letters = name.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined()
        let shape = agent ? AnyShape(RoundedRectangle(cornerRadius: 5)) : AnyShape(Circle())
        Text(verbatim: letters.uppercased())
            .font(.system(size: 10, weight: .semibold))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(color, in: shape)
            .overlay(shape.stroke(.background, lineWidth: 2))
    }

    private var color: Color {
        let palette: [Color] = [.blue, .purple, .pink, .orange, .teal, .indigo, .green]
        let h = name.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) & 0xffff }
        return agent ? .gray : palette[h % palette.count]
    }
}

/// places@1: a choice between places, a menu that opens the chosen path as a new stack bottom.
struct PlacesView: View {
    @Environment(\.halyardStrings) private var strings
    let item: BlockItem<Components.PlacesV1>
    let reset: (String) -> Void

    var body: some View {
        let p = item.props
        let options = p.options.prefix(50).filter { validPath($0.path) }
        let current = p.options.indices.contains(p.selected) ? p.options[p.selected].label : strings.itemName(item.name)
        Menu {
            ForEach(Array(options.enumerated()), id: \.offset) { _, o in
                Button { reset(o.path) } label: {
                    if o.label == current { Label { Text(verbatim: o.label) } icon: { Image(systemName: "checkmark") } }
                    else { Text(verbatim: o.label) }
                }
            }
        } label: {
            HStack {
                Image(systemName: "square.stack.3d.up")
                Text(verbatim: current).font(.headline)
                Image(systemName: "chevron.up.chevron.down").font(.caption)
            }
        }
        .menuStyle(.button)
        .buttonStyle(.plain)
    }
}

/// at relative to the components clock, such as "2 hours ago", in locale.
func relativeTime(_ at: Date, locale: Locale = .current) -> String {
    let f = RelativeDateTimeFormatter()
    f.locale = locale
    f.dateTimeStyle = .named
    return f.localizedString(for: at, relativeTo: ComponentsClock.now())
}

/// The colour of a bar's strip or fill: its tone when not neutral, else
/// its swatch, else the plain tone.
func barColor(tone: String, color: Components.Swatch?, _ palette: Palette, plain: Tone = .neutral) -> Color {
    let t = Tone(tone)
    if t != .neutral { return palette.tone(t).mark }
    if let e = palette.swatch(color) { return e.mark }
    return palette.tone(plain).mark
}
