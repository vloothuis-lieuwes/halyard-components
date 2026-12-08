import Halyard
import HalyardUI
import SwiftUI

/// One table row: the block and its cells by column field.
struct TableRowModel: Identifiable {
    let block: Block
    let props: Components.RecordV1?
    var id: ID { block.id }
    /// The record's decorations read in place (vocabulary 8).
    var decor: RecordDecor { props == nil ? RecordDecor() : RecordDecor(block) }

    func cell(_ field: String) -> Baseline.Field? {
        if let f = props?.fields.first(where: { $0.field == field }) { return f }
        // An entry@1 fallback row has fields too.
        return Baseline.EntryV1.decode(block.props)?.fields.first { $0.field == field }
    }
}

/// A group of rows; the loose rows form a group without markup.
struct TableGroup: Identifiable {
    let markup: Markup?
    let rows: [TableRowModel]
    var id: String { markup?.id.string ?? "" }
}

/// The groups of a table page, in page order.
func tableGroups(_ root: TreeNode) -> [TableGroup] {
    var out: [TableGroup] = []
    let loose = blocks(root)
    if !loose.isEmpty { out.append(TableGroup(markup: nil, rows: loose.map(rowModel))) }
    for c in root.children {
        if let m = c.markup { out.append(TableGroup(markup: m, rows: allBlocks(c).map(rowModel))) }
    }
    return out
}

/// The fields a table sorts by: the title and its columns (vocabulary section 5.1).
@MainActor func tableSortFields(_ item: LensItem<Components.TableV1>) -> [String] {
    ["title"] + item.props.columns.map(\.field)
}

private func rowModel(_ b: Block) -> TableRowModel { TableRowModel(block: b, props: Components.RecordV1.decode(b.props)) }

/// table@1: a macOS `Table` with a column per page column; on a narrow
/// screen a list whose rows condense the columns under the label.
struct TableLens: View {
    let item: LensItem<Components.TableV1>
    @Environment(\.horizontalSizeClass) private var size

    var body: some View {
        let groups = tableGroups(item.root)
        let columns = item.props.columns
        Group {
            #if os(macOS)
            if #available(macOS 14.4, *) {
                WideTable(item: item, groups: groups, columns: columns)
            } else {
                CondensedTable(item: item, groups: groups, columns: columns)
            }
            #else
            CondensedTable(item: item, groups: groups, columns: columns)
            #endif
        }
        .safeAreaInset(edge: .top) { Notices(problems: item.problems, warnings: item.warnings) }
    }
}

#if os(macOS)
@available(macOS 14.4, *)
struct WideTable: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.TableV1>
    let groups: [TableGroup]
    let columns: [Components.Column]
    @State private var picked: Set<ID> = []

    var body: some View {
        let selection = item.isSelecting ? item.selection : $picked
        Table(of: TableRowModel.self, selection: selection) {
            TableColumn(strings(.name)) { (row: TableRowModel) in
                HStack(spacing: 6) {
                    ToneDot(tone: row.decor.tone)
                    KeyText(key: row.props?.key ?? "")
                    Thumb(path: row.decor.thumb)
                    Text(verbatim: row.block.name).lineLimit(1)
                    Badges(badges: row.props?.badges ?? [])
                }
                .reviewTarget(row.id)
            }
            .width(min: 220, ideal: 360)
            TableColumnForEach(Array(columns.enumerated()), id: \.offset) { _, col in
                TableColumn(Text(verbatim: col.label.isEmpty ? col.field : col.label)) { (row: TableRowModel) in
                    Cell(item: item, row: row, column: col).reviewTarget(row.id)
                }
                .alignment(col.align == .end ? .trailing : col.align == .center ? .center : .leading)
            }
        } rows: {
            ForEach(groups) { g in
                if let m = g.markup {
                    Section {
                        ForEach(g.rows) { row in rowContent(row, group: m.id) }
                    } header: {
                        GroupHeading(item: item, markup: m, shown: g.rows.count).reviewTarget(m.id)
                    }
                } else {
                    ForEach(g.rows) { row in rowContent(row, group: nil) }
                }
            }
        }
        .contextMenu(forSelectionType: ID.self) { ids in
            if ids.count == 1, let id = ids.first {
                ActionItems(actions: item.blockActions(id)) { item.perform($0, subject: id) }
            }
        } primaryAction: { ids in
            if ids.count == 1, let id = ids.first, let a = item.primaryAction(id) { item.perform(a, subject: id) }
        }
    }

    private func rowContent(_ row: TableRowModel, group: ID?) -> some TableRowContent<TableRowModel> {
        TableRow(row)
            .selectionDisabled(selectionOff(item, row.id))
            .draggable(row.block.id.string)
            .dropDestination(for: String.self) { ids in
                guard let group, let id = (ids.first.map { ID($0) }), id != row.id else { return }
                item.orderedDrop(id, on: group, before: row.id)
            }
    }
}
#endif

/// Whether row id may not be selected now: it is not selectable, or has
/// another group key than the selection (spec 6.8). A chosen row stays
/// selectable so it can be unchosen.
@MainActor func selectionOff<L>(_ item: LensItem<L>, _ id: ID) -> Bool {
    item.isSelecting && !item.canSelect(id) && !item.selection.wrappedValue.contains(id)
}

/// One cell: an inline edit (vocabulary section 5.2), or the row's field
/// for the column with its field actions.
struct Cell: View {
    let item: LensItem<Components.TableV1>
    let row: TableRowModel
    let column: Components.Column

    var body: some View {
        if let a = item.fieldActions(row.id, column.field).first, let e = actionEdit(a) {
            InlineEditCell(item: item, row: row, column: column, action: a, edit: e)
        } else if let f = row.cell(column.field) {
            if let b = item.blockItem(row.block, as: Components.RecordV1.self) {
                FieldValue(item: b, field: f, chip: false, look: fieldLook(looks: row.decor.looks, links: row.props?.fieldLinks ?? [], tags: row.props?.fieldTags ?? [], field: f.field))
            } else {
                Text(verbatim: f.value)
            }
        }
    }
}

/// A group heading with its count and actions.
struct GroupHeading<P>: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<P>
    let markup: Markup
    let shown: Int

    var body: some View {
        let p = Components.GroupV1.decode(markup.props)
        HStack(spacing: 6) {
            ToneDot(tone: decorTone(markup.decor))
            Text(verbatim: markup.name)
            if let c = p?.count, c >= 0 { Text(verbatim: "\(c)").foregroundStyle(.secondary) }
            if let s = p?.summary, !s.isEmpty { Text(verbatim: s).font(.caption).foregroundStyle(.secondary) }
            if let c = p?.count, c > shown { Text(verbatim: strings.more(c - shown)).font(.caption).foregroundStyle(.secondary) }
            Spacer()
            let actions = item.markupActions(markup.id)
            if !actions.isEmpty { ActionMenu(actions: actions, subject: markup.id) }
        }
    }
}

/// The narrow table: a list whose rows show the label, then the columns
/// condensed as `label value` pairs.
struct CondensedTable: View {
    let item: LensItem<Components.TableV1>
    let groups: [TableGroup]
    let columns: [Components.Column]

    var body: some View {
        SelectableList {
            ForEach(groups) { g in
                if let m = g.markup {
                    Section {
                        rows(g, m.id)
                    } header: {
                        GroupHeading(item: item, markup: m, shown: g.rows.count).reviewTarget(m.id)
                    }
                } else {
                    rows(g, nil)
                }
            }
        }
        #if os(iOS)
        .listStyle(.plain)
        #endif
    }

    private func rows(_ g: TableGroup, _ group: ID?) -> some View {
        ForEach(g.rows) { row in
            CondensedRow(item: item, row: row, columns: columns).reviewTarget(row.id)
                .draggable(row.block.id.string)
                .dropDestination(for: String.self) { ids, _ in
                    guard let group, let id = (ids.first.map { ID($0) }), id != row.id else { return false }
                    return item.orderedDrop(id, on: group, before: row.id)
                }
        }
    }
}

struct CondensedRow: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.TableV1>
    let row: TableRowModel
    let columns: [Components.Column]

    var body: some View {
        let actions = item.blockActions(row.id)
        let primary = item.primaryAction(row.id)
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                ToneDot(tone: row.decor.tone)
                KeyText(key: row.props?.key ?? "")
                Thumb(path: row.decor.thumb)
                Text(verbatim: row.block.name).lineLimit(2)
                Spacer(minLength: 4)
                if primary != nil, !item.isSelecting {
                    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                }
            }
            let cells = columns.compactMap { c in row.cell(c.field).map { (c, $0) } }
            if !cells.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                        ForEach(Array(cells.enumerated()), id: \.offset) { _, pair in
                            HStack(spacing: 3) {
                                Text(verbatim: pair.0.label.isEmpty ? pair.0.field : pair.0.label)
                                    .font(.caption).foregroundStyle(.secondary)
                                Cell(item: item, row: row, column: pair.0).font(.caption)
                            }
                        }
                    }
                }
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { if !item.isSelecting, let primary { item.perform(primary, subject: row.id) } }
        .contextMenu { ActionItems(actions: actions) { item.perform($0, subject: row.id) } }
        .selectionDisabled(selectionOff(item, row.id))
        .accessibilityHint(selectionOff(item, row.id) && item.blockActions(row.id).contains(where: isBulk) ? Text(verbatim: strings(.otherKind)) : Text(verbatim: ""))
        .listRowBackground(item.highlighted == row.id ? Color.accentColor.opacity(0.15) : nil)
    }
}
