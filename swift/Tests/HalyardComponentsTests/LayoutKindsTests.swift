import Foundation
import SwiftUI
import Testing

@testable import Halyard
@testable import HalyardComponents

private func weight(_ g: Double) -> [Decoration] { [Decoration(name: "halyard-components.grow@1", props: ["grow": .number(g)])] }
private func span(_ cols: JSONValue) -> [Decoration] { [Decoration(name: "halyard-components.colspan@1", props: ["cols": cols])] }
private func perClass(_ v: [String: Double]) -> JSONValue { .object(v.mapValues { .number($0) }) }

@Test func sizeClassComesFromWidth() {
    #expect([359, 360, 599, 600, 839, 840, 1199, 1200].map { SizeClass(width: CGFloat($0)) } ==
        [.slim, .compact, .compact, .medium, .medium, .expanded, .expanded, .wide])
}

@Test func classesFallBackMobileFirst() {
    let cols = perClass(["compact": 1, "expanded": 3])
    #expect(SizeClass.allCases.map { countFor(cols, $0) } == [1, 1, 1, 3, 3])
    #expect(countFor(.number(4), .slim) == 4)
    #expect(countFor(.object(["huge": .number(9), "compact": .number(1_000_000), "slim": .number(2)]), .wide) == 2)
    #expect(countFor(.number(2.5), .wide) == 1)
    #expect(countFor(.string("3"), .wide) == 1)
}

@Test func stackGoesSideBySideOnlyWhereTheAxisIsRow() {
    let props: Props = ["axis": .object(["slim": .string("column"), "medium": .string("row")])]
    let kids: [[Decoration]?] = [nil, weight(3), nil]
    #expect(planLayout(.stack, props: props, width: 500, children: kids) == .column(3))
    let row = planLayout(.stack, props: props, width: 700, children: kids)
    #expect(row.tracks == [1, 3, 1])
    #expect(row.cells.map(\.column) == [0, 1, 2])
    #expect(planLayout(.stack, props: nil, width: 1400, children: kids) == .column(3))
}

@Test func gridFillsRowByRowWithClampedSpans() {
    let props: Props = ["cols": perClass(["compact": 1, "expanded": 4])]
    let kids: [[Decoration]?] = [span(perClass(["medium": 3])), nil, nil, span(.number(12)), weight(4)]
    let p = planLayout(.grid, props: props, width: 1000, children: kids)
    #expect(p.tracks.count == 4)
    #expect(p.cells == [
        LayoutCell(column: 0, row: 0, span: 3), LayoutCell(column: 3, row: 0),
        LayoutCell(column: 0, row: 1), LayoutCell(column: 0, row: 2, span: 4), LayoutCell(column: 0, row: 3),
    ])
    #expect(planLayout(.grid, props: props, width: 500, children: kids) == .column(5))
}

@Test func proportionalGridKeepsSharesAtWideAndCompactWidths() {
    let props: Props = ["cols": perClass(["slim": 12]), "proportional": .bool(true)]
    let kids = [4.0, 5.0, 3.0].map { span(perClass(["slim": 12, "expanded": $0])) }
    let p = planLayout(.grid, props: props, width: 1200, children: kids)
    #expect(p.tracks.count == 12)
    #expect(p.cells.map(\.column) == [0, 4, 9])
    #expect(planLayout(.grid, props: props, width: 450, children: kids).cells.map(\.row) == [0, 1, 2])
}

@Test func gridDropsColumnsNarrowerThanTheMinimumCell() {
    let props: Props = ["cols": .number(12)]
    #expect(planLayout(.grid, props: props, width: 1000, children: [nil]).tracks.count == 5)
    #expect(planLayout(.grid, props: props, width: 1000, minCell: 320, children: [nil]).tracks.count == 3)
    #expect(planLayout(.grid, props: ["cols": .number(1_000_000)], width: 1400, children: [nil]).tracks.count == 1)
}

@Test func cellFramesFollowThePlan() {
    let grid = planLayout(.grid, props: ["cols": .number(2)], width: 416, children: [span(.number(2)), nil, nil])
    let f = cellFrames(grid, width: 416, spacing: 16) { i, _ in [40, 30, 50][i] }
    #expect(f.rects == [CGRect(x: 0, y: 0, width: 416, height: 40), CGRect(x: 0, y: 56, width: 200, height: 30), CGRect(x: 216, y: 56, width: 200, height: 50)])
    #expect(f.size == CGSize(width: 416, height: 106))
    let stack = planLayout(.stack, props: ["axis": .string("row")], width: 916, children: [weight(2), nil])
    let s = cellFrames(stack, width: 916, spacing: 16) { i, _ in [300, 100][i] }
    #expect(s.rects.map(\.minX) == [0, 616])
    #expect(s.rects[0].width == 600)
    #expect(s.size.height == 300)
}

@Test func anAreaWithoutAFiniteWidthStacks() {
    let props: Props = ["cols": .number(4)]
    #expect(planLayout(.grid, props: props, width: .infinity, children: [nil, nil]) == .column(2))
    #expect(planLayout(.grid, props: props, width: .nan, children: [nil]) == .column(1))
    #expect(planLayout(.stack, props: ["axis": .string("row")], width: .infinity, children: [nil, nil]) == .column(2))
    #expect(planLayout(.grid, props: props, width: 1e300, children: [nil]).tracks.count == 4)
    #expect(planLayout(.grid, props: ["cols": .number(12)], width: 1e300, children: [nil]).tracks.count == 12)
}

@Test func manyChildrenStayFast() {
    let kids = [[Decoration]?](repeating: [Decoration(name: "halyard-components.colspan@1", props: ["cols": .number(2)])], count: 100_000)
    let start = Date()
    let p = planLayout(.grid, props: ["cols": .number(3)], width: 1000, children: kids)
    #expect(p.cells.count == 100_000)
    #expect(cellFrames(p, width: 1000, spacing: 16) { _, _ in 20 }.rects.count == 100_000)
    #expect(Date().timeIntervalSince(start) < 2)
}

@Test func aBlockWithGrowZeroIsContentSized() {
    let props: Props = ["axis": .string("row")]
    let kids: [[Decoration]?] = [weight(0), weight(0), weight(0)]
    // Only blocks: on markup 0 reads as 1.
    let p = planLayout(.stack, props: props, width: 1000, children: kids, blocks: [true, false, true])
    #expect(p.tracks == [0, 1, 0])
    // Content widths, each at most the share of weight 1 (300 of 900 free).
    let f = cellFrames(p, width: 940, spacing: 20, ideal: { [120, 0, 500][$0] }) { _, _ in 20 }
    #expect(f.rects.map(\.width) == [120, 480, 300])
    #expect(f.rects.map(\.minX) == [0, 140, 640])
}

@Test func aRowOfContentSizedBlocksPacksAtTheStart() {
    let p = planLayout(.stack, props: ["axis": .string("row")], width: 1000, children: [weight(0), weight(0)], blocks: [true, true])
    let f = cellFrames(p, width: 1000, spacing: 10, ideal: { [100, 50][$0] }) { _, _ in 20 }
    #expect(f.rects.map(\.width) == [100, 50])
    #expect(f.rects.map(\.minX) == [0, 110])
}

@Test func aSingleContentSizedBlockInARowKeepsItsContentWidth() {
    let p = planLayout(.stack, props: ["axis": .string("row")], width: 800, children: [weight(0)], blocks: [true])
    #expect(cellFrames(p, width: 800, spacing: 16, ideal: { _ in 90 }) { _, _ in 20 }.rects.map(\.width) == [90])
    let one = planLayout(.stack, props: ["axis": .string("row")], width: 800, children: [nil])
    #expect(cellFrames(one, width: 800, spacing: 16) { _, _ in 20 }.rects.map(\.width) == [800])
}
