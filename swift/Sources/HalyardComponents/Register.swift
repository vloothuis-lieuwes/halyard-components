import Halyard
import HalyardUI
import SwiftUI

extension Renderers {
    /// The baseline and the halyard-components vocabulary with every lens,
    /// block, markup kind, link kind and decoration drawn natively.
    ///
    ///     HalyardApp(server: url, renderers: .components())
    public static func components() -> Renderers {
        var r = Renderers(vocabularies: [Components.self])
        r.addComponents()
        return r
    }

    /// Registers the halyard-components views. Pages with a lens whose shape
    /// check fails fall back to the outline, as the vocabulary requires.
    public mutating func addComponents() {
        lens(Components.BoardV1.self) { item in
            checked(item, "halyard-components.board@1", keep: listKeep(item).union(item.laneFormList().ids)) { item in
                let forms = item.laneFormList()
                ListToolbarFrame(item: item) { item in
                    ViewText(header: item.props.header, footer: item.props.footer) { Tabbed(item: item) { BoardLens(item: $0, forms: forms) } }
                }
            }
        }
        lens(Components.TableV1.self) { item in
            checked(item, "halyard-components.table@1", keep: listKeep(item)) { item in
                ListToolbarFrame(item: item, sortFields: tableSortFields(item)) { item in
                    ViewText(header: item.props.header, footer: item.props.footer) { Tabbed(item: item) { TableLens(item: $0) } }
                }
            }
        }
        lens(Components.TimelineV1.self, claims: { claimedActions("halyard-components.timeline@1", $0) }) { item in
            checked(item, "halyard-components.timeline@1", keep: listKeep(item, period: true)) { item in
                ListToolbarFrame(item: item, period: true) { item in
                    ViewText(header: item.props.header, footer: item.props.footer) { Tabbed(item: item) { TimelineLens(item: $0) } }
                }
            }
        }
        lens(Components.ItemV1.self) { item in checked(item, "halyard-components.item@1") { item in ItemLens(item: item) } }
        lens(Components.MenuV1.self) { item in checked(item, "halyard-components.menu@1") { item in MenuLens(item: item) } }
        lens(Components.CalendarV1.self, claims: { claimedActions("halyard-components.calendar@1", $0) }) { item in
            checked(item, "halyard-components.calendar@1") { item in
                ViewText(header: item.props.header, footer: item.props.footer) { Tabbed(item: item) { CalendarLens(item: $0) } }
            }
        }
        lens(Components.DashboardV1.self) { item in
            checked(item, "halyard-components.dashboard@1") { item in
                ViewText(header: item.props.header, footer: item.props.footer) { Tabbed(item: item) { DashboardLens(item: $0) } }
            }
        }
        lens(Components.ThreadV1.self) { item in checked(item, "halyard-components.thread@1", keep: composerKeep(item)) { item in Tabbed(item: item) { ThreadLens(item: $0) } } }

        block(Components.CardV1.self) { CardView(item: $0) }
        block(Components.RowV1.self) { RowView(item: $0) }
        block(Components.HeaderV1.self) { HeaderView(item: $0) }
        block(Components.TextV1.self) { TextBlockView(item: $0) }
        block(Components.BarV1.self) { BarView(item: $0) }
        block(Components.MetricV1.self) { MetricView(item: $0) }
        block(Components.ChartV1.self) { ChartView(item: $0) }
        block(Components.MessageV1.self) { MessageView(item: $0) }
        block(Components.DiffV1.self) { DiffView(item: $0) }
        block(Components.LogV1.self) { LogView(item: $0) }
        block(Components.FlowV1.self) { FlowView(item: $0) }
        block(Components.AvatarsV1.self) { AvatarsView(item: $0) }
        block(Components.StepsV1.self) { StepsView(item: $0) }
        block(Components.SwitchV1.self) { item in SwitchView(item: item, reset: item.reset) }
        block(Components.MenuitemV1.self) { item in
            HStack {
                if let s = symbol(item.props.icon) { Image(systemName: s).foregroundStyle(.secondary) }
                Text(verbatim: item.label)
                Spacer()
                if item.props.badge >= 0 { Text(verbatim: "\(item.props.badge)").foregroundStyle(.secondary) }
            }
        }

        markup(Components.LaneV1.self) { m in LabeledHeading(label: m.label, count: m.props.count, tone: m.props.tone.rawValue) }
        markup(Components.GroupV1.self) { m in LabeledHeading(label: m.label, count: m.props.count, tone: m.props.tone.rawValue) }
        markup(Components.TabV1.self) { m in LabeledHeading(label: m.label, count: m.props.count, tone: "neutral") }
        markup(Components.TileV1.self) { m in LabeledHeading(label: m.label, count: -1, tone: m.props.tone.rawValue) }

        // Layout kinds (vocabulary 16): the library draws every child in
        // block order; MarkupLayout places them for the width it is offered.
        // It reads the raw props, so a plain value works as well as the
        // object per class.
        place(Components.StackV1.self) { MarkupLayout(.stack, $0) }
        place(Components.GridV1.self) { MarkupLayout(.grid, $0) }
        place(Components.SplitV1.self) { MarkupLayout(.split, $0) }

        link(Components.DownloadV1.self) { DownloadView(item: $0) }

        region("halyard-components.sidebar@1", placement: .leading, rule: regionReset, tabs: true)
        region("halyard-components.flyout@1", placement: .overlay, rule: regionReset, pages: 2, transient: true)
        region("halyard-components.inspector@1", placement: .trailing, rule: regionPush)

        addInputs()
        decoration(Components.SurfaceV1.self) { content, p in SurfaceDecoration(content: content, props: p) }
        // choice-colors@1 colours the chosen value of a choice input (core 20.5); it draws no box.
        choiceColor(Components.ChoiceColorsV1.self) { p, value in choiceColorName(p.colors, value).flatMap(namedColor) }
        decoration(Components.ShadeV1.self) { content, p in
            content.padding(4).background(toneColor(p.tone.rawValue).opacity(0.1), in: RoundedRectangle(cornerRadius: 6))
        }
    }
}

/// Draws the lens when the page has its shape, else the outline (section
/// 6). The lens gets the page without its page forms, except those in
/// keep, which it draws itself; the others are drawn above it (section 1).
@MainActor @ViewBuilder
func checked<P, V: View>(_ item: LensItem<P>, _ lens: String, keep: Set<ID> = [], @ViewBuilder _ view: (LensItem<P>) -> V) -> some View {
    if let problem = checkLens(item.page, item.root, lens) {
        let _ = log(problem)
        OutlineFallback(item: item)
    } else {
        withPageForms(item, keep: keep, view)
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

/// A heading with tone and count, for markup outside its lens.
struct LabeledHeading: View {
    let label: String
    let count: Int
    let tone: String

    var body: some View {
        HStack(spacing: 6) {
            if tone != "neutral" { ToneDot(tone: tone) }
            Text(verbatim: label)
            if count >= 0 { Text(verbatim: "\(count)").foregroundStyle(.secondary) }
        }
    }
}

/// surface@1: a plain, card or well panel with an inset and a tone.
struct SurfaceDecoration: View {
    let content: AnyView
    let props: Components.SurfaceV1

    var body: some View {
        let inset: CGFloat = switch props.inset.rawValue { case "none": 0; case "small": 4; case "large": 16; default: 8 }
        let tint: Color = switch props.tone.rawValue {
        case "info": .blue
        case "success": .green
        case "warning": .orange
        case "danger": .red
        default: .secondary
        }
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
                .background(tint.opacity(0.08), in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(tint.opacity(0.25)))
        }
    }
}
