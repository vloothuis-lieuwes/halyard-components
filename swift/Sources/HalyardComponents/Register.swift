import Halyard
import HalyardUI
import SwiftUI

extension Renderers {
    /// The baseline and the halyard-components vocabulary with every lens,
    /// block, markup kind, link kind and decoration drawn natively.
    ///
    ///     HalyardApp(server: url, renderers: .components())
    ///
    /// colorVision is the app's colour vision option for the choice colour
    /// hook, which cannot read the environment; set the same value as
    /// `\.halyardColorVision` for the views.
    public static func components(colorVision: HalyardColorVision = .standard) -> Renderers {
        var r = Renderers(vocabularies: [Components.self])
        r.addComponents(colorVision: colorVision)
        return r
    }

    /// Registers the halyard-components views. Pages with a lens whose shape
    /// check fails fall back to the outline, as the vocabulary requires.
    public mutating func addComponents(colorVision: HalyardColorVision = .standard) {
        formPresentation = draftPresentation
        fullPage = { $0.id == "open-page" }
        input("longtext", format: "x-rrule") { RecurrenceControl(control: $0) }
        lens(Components.BoardV1.self) { item in
            checked(item, "halyard-components.board@1", keep: listKeep(item).union(item.laneFormList().ids)) { item in
                let forms = item.laneFormList()
                ListToolbarFrame(item: item) { item in
                    ViewText(footer: item.props.footer) { Tabbed(item: item) { BoardLens(item: $0, forms: forms) } }
                }
            }
        }
        lens(Components.TableV1.self) { item in
            checked(item, "halyard-components.table@1", keep: listKeep(item)) { item in
                ListToolbarFrame(item: item, sortFields: tableSortFields(item)) { item in
                    ViewText(footer: item.props.footer) { Tabbed(item: item) { TableLens(item: $0) } }
                }
            }
        }
        lens(Components.TimelineV1.self, claims: { claimedActions("halyard-components.timeline@1", $0) }) { item in
            checked(item, "halyard-components.timeline@1", keep: listKeep(item, period: true)) { item in
                ListToolbarFrame(item: item, period: true) { item in
                    ViewText(footer: item.props.footer) { Tabbed(item: item) { TimelineLens(item: $0) } }
                }
            }
        }
        lens(Components.ItemV1.self) { item in checked(item, "halyard-components.item@1") { item in ItemLens(item: item) } }
        // The nav lens draws its lead itself: places@1 in its head (vocabulary 11.1).
        // At the head of the sidebar the switcher takes the place of the app's name.
        lens(Components.NavV1.self, head: menuHead) { item in checked(item, "halyard-components.nav@1", lead: false) { item in Tabbed(item: item) { MenuLens(item: $0) } } }
        lens(Components.CalendarV1.self, claims: { claimedActions("halyard-components.calendar@1", $0) }) { item in
            checked(item, "halyard-components.calendar@1") { item in
                ViewText(footer: item.props.footer) { Tabbed(item: item) { CalendarLens(item: $0) } }
            }
        }
        lens(Components.DashboardV1.self) { item in
            checked(item, "halyard-components.dashboard@1") { item in
                ViewText(footer: item.props.footer) { Tabbed(item: item) { DashboardLens(item: $0) } }
            }
        }
        lens(Components.ThreadV1.self) { item in checked(item, "halyard-components.thread@1", keep: composerKeep(item), lead: false) { item in Tabbed(item: item) { ThreadLens(item: $0) } } }

        block(Components.RecordV1.self) { RecordView(item: $0) }
        block(Components.TextV1.self) { TextBlockView(item: $0) }
        block(Components.MetricV1.self) { MetricView(item: $0) }
        block(Components.ChartV1.self) { ChartView(item: $0) }
        block(Components.MessageV1.self) { MessageView(item: $0) }
        block(Components.DiffV1.self) { DiffView(item: $0) }
        block(Components.LogV1.self) { LogView(item: $0) }
        block(Components.ClustersV1.self, ownControls: true) { item in
            WorkshopBoard(item: item, board: WorkshopModel(item.props)).id(item.id)
        }
        block(Components.MatrixV1.self, ownControls: true) { item in
            WorkshopBoard(item: item, board: WorkshopModel(item.props)).id(item.id)
        }
        block(Components.QrV1.self) { QRCode(item: $0) }
        block(Components.DiagramV1.self) { WorkshopDiagram(item: $0) }
        block(Components.FlowV1.self) { FlowView(item: $0) }
        block(Components.PresenceV1.self) { PresenceView(item: $0) }
        block(Components.StepsV1.self) { StepsView(item: $0) }
        // The card shows its actions on its back only, so nothing around it offers them (vocabulary 11.10).
        block(Components.FlashcardV1.self, ownControls: true) { FlashcardView(item: $0) }
        block(Components.PlacesV1.self) { item in PlacesView(item: item, reset: item.reset) }

        markup(Components.GroupV1.self) { m in
            LabeledHeading(label: m.name ?? "", count: m.props.count, tone: decorTone(m.markup.decor), summary: m.props.summary)
        }
        markup(Components.TabV1.self) { m in LabeledHeading(label: m.name ?? "", count: m.props.count, tone: "neutral") }
        // An aside outside the item lens is drawn in place as a heading (vocabulary 11.9).
        markup(Components.AsideV1.self) { m in LabeledHeading(label: m.name ?? "", count: -1, tone: "neutral") }

        // Layout kinds (vocabulary 16): the library draws every child in
        // block order; MarkupLayout places them for the width it is offered.
        // It reads the raw props, so a plain value works as well as the
        // object per class.
        place(Components.StackV1.self) { MarkupLayout(.stack, $0) }
        place(Components.GridV1.self) { MarkupLayout(.grid, $0) }

        link(Components.DownloadV1.self) { DownloadView(item: $0) }

        region("halyard-components.flyout@1", placement: .overlay, rule: regionReset, pages: 2, transient: true)
        region("halyard-components.inspector@1", placement: .trailing, rule: regionPush)

        addInputs()
        addCopy()
        decoration(Components.SurfaceV1.self) { content, p in SurfaceDecoration(content: content, props: p) }
        // looks@1 colours the chosen value of a choice input (core 20.5); it draws no box.
        // On a record, a flow and a chart the views read it in place.
        choiceColor(Components.LooksV1.self) { p, value in
            choiceSwatch(p.looks, value).map { Palette.choiceMark($0, vision: colorVision) }
        }
        // These draw nothing themselves: the views and lenses read them in
        // place (vocabulary 8). colspan@1 and grow@1 are read by the layout
        // kinds and the dashboard.
        decoration(Components.ToneV1.self) { content, _ in content }
        decoration(Components.ColorV1.self) { content, _ in content }
        decoration(Components.ThumbV1.self) { content, _ in content }
        // On a page, thumb@1 draws its image before the title (vocabulary 8).
        pageDecoration(Components.ThumbV1.self) { title, p in TitleThumb(path: p.path, title: title) }
        // icon@1: the record, tab and text views draw it before the label (vocabulary 10).
        decoration(Components.IconV1.self) { content, _ in content }
        decoration(Components.ColspanV1.self) { content, _ in content }
        decoration(Components.GrowV1.self) { content, _ in content }
        decoration(Components.ShadeV1.self) { content, p in ShadeDecoration(content: content, props: p) }
        // implied@1 draws no box: the item lens leaves the label out (vocabulary 8.4).
        decoration(Components.ImpliedV1.self) { content, _ in content }
        // verdict@1 draws no box: the radio control reads it from its decor (vocabulary 8.3).
        decoration(Components.VerdictV1.self) { content, _ in content }
    }
}

/// Draws the lens when the page has its shape, else the outline (section
/// 6). The lens gets the page without its page forms, except those in
/// keep, which it draws itself; the others are drawn above it (section 1).
/// With lead, the page's lead blocks are drawn above it too, and the lens
/// gets the page without them (section 15); else the lens draws them.
@MainActor @ViewBuilder
func checked<P, V: View>(_ item: LensItem<P>, _ lens: String, keep: Set<ID> = [], lead: Bool = true,
    @ViewBuilder _ view: (LensItem<P>) -> V) -> some View
{
    if let problem = checkLens(item.page, item.root, lens) {
        let _ = log(problem)
        OutlineFallback(item: item)
    } else if lead, case let nodes = leadOf(item.root), !nodes.isEmpty {
        VStack(spacing: 0) {
            LeadBlocks(item: item, blocks: nodes.compactMap(\.block))
            withPageForms(item.withoutLead(), keep: keep, view)
        }
    } else {
        withPageForms(item, keep: keep, view)
    }
}

/// The lead of a page, above the lens body (section 15).
struct LeadBlocks<P>: View {
    let item: LensItem<P>
    let blocks: [Block]

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(blocks) { b in item.view(for: b) }
        }
        .environment(\.viewText, true)
        .padding(.horizontal)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension LensItem {
    /// The page without its lead blocks (section 15).
    func withoutLead() -> LensItem<P> {
        let lead = Set(leadOf(root).compactMap { $0.block?.id })
        guard !lead.isEmpty else { return self }
        return with(root: TreeNode(children: root.children.filter { n in n.block.map { !lead.contains($0.id) } ?? true }))
    }
}

private func log(_ code: String) {
    #if DEBUG
    print("halyard-components: \(code), drawing the outline")
    #endif
}

/// The outline of a page whose lens shape fails: sections of blocks.
struct OutlineFallback<P>: View {
    let item: LensItem<P>

    var body: some View {
        List {
            OutlineNodes(item: item, nodes: item.root.children)
        }
    }
}

struct OutlineNodes<P>: View {
    let item: LensItem<P>
    let nodes: [TreeNode]

    var body: some View {
        ForEach(Array(nodes.enumerated()), id: \.offset) { _, n in
            if let b = n.block {
                item.view(for: b)
            } else if let m = n.markup {
                Section {
                    OutlineNodes(item: item, nodes: n.children)
                    // A form's actions follow its last block (spec 6.5).
                    if m.kind == formType { FormButtons(item: item, form: m.id) }
                } header: {
                    item.header(for: m)
                }
            }
        }
    }
}

/// A heading with tone, count and summary, for markup outside its lens.
struct LabeledHeading: View {
    let label: String
    let count: Int
    let tone: String
    var summary = ""

    var body: some View {
        HStack(spacing: 6) {
            ToneIcon(tone: tone)
            Text(verbatim: label)
            if count >= 0 { Text(verbatim: "\(count)").foregroundStyle(.secondary) }
            if !summary.isEmpty { Text(verbatim: summary).foregroundStyle(.secondary) }
        }
    }
}

/// surface@1: a plain, card or well panel with an inset and a tone, or a
/// pill: a small rounded badge for a short text such as a status.
/// surface@1 and shade@1 colour a background and draw no tone icon.
struct SurfaceDecoration: View {
    @Environment(\.halyardPalette) private var palette
    let content: AnyView
    let props: Components.SurfaceV1

    var body: some View {
        let inset = Self.inset(props.inset)
        let tone = palette.tone(props.tone.rawValue)
        let tint = props.tone == .neutral ? Color.secondary : tone.mark
        switch props.variant {
        case .plain:
            content.padding(inset)
        case .card:
            content.padding(inset)
                .background(.background, in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(tint.opacity(0.35)))
                .shadow(color: .black.opacity(0.06), radius: 2, y: 1)
        case .well:
            content.padding(inset)
                .background(props.tone == .neutral ? Color.secondary.opacity(0.08) : tone.background, in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(tint.opacity(0.25)))
        case .pill:
            PillView(content: content, tone: Tone(props.tone.rawValue))
        }
    }

    /// The space between the edge and the content for each inset value.
    nonisolated static func inset(_ v: Components.SurfaceV1.InsetValue) -> CGFloat {
        switch v {
        case .none: 0
        case .sm: 4
        case .md: 8
        case .lg: 16
        }
    }
}

/// The pill variant of surface@1: a small capsule around a short text, with
/// a dot in its tone before the text, as the web's .hy-surface--pill. A
/// neutral pill has a grey dot and muted text on a sunken background; a
/// toned one has a tinted background, and its dot and text take the tone's
/// strong colour. The capsule takes its own width and ignores inset.
struct PillView: View {
    @Environment(\.halyardPalette) private var palette
    @ScaledMetric(relativeTo: .callout) private var dot: CGFloat = 6
    @ScaledMetric(relativeTo: .callout) private var padX: CGFloat = 10
    @ScaledMetric(relativeTo: .callout) private var padY: CGFloat = 2
    let content: AnyView
    let tone: Tone

    var body: some View {
        let entry = palette.tone(tone)
        HStack(spacing: dot) {
            Circle().fill(entry.mark).frame(width: dot, height: dot).accessibilityHidden(true)
            content.lineLimit(1).truncationMode(.tail).environment(\.inPill, true)
        }
        .font(.callout.weight(.medium))
        .foregroundStyle(tone == .neutral ? Color.secondary : entry.mark)
        .padding(.vertical, padY)
        .padding(.horizontal, padX)
        .background(tone == .neutral ? Color.secondary.opacity(0.12) : entry.background, in: Capsule())
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// shade@1: the tone's background behind the item, with no icon.
struct ShadeDecoration: View {
    @Environment(\.halyardPalette) private var palette
    let content: AnyView
    let props: Components.ShadeV1

    var body: some View {
        content.padding(4).background(palette.tone(props.tone.rawValue).background, in: RoundedRectangle(cornerRadius: 6))
    }
}
