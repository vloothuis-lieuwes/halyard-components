#if os(macOS) && DEBUG
import AppKit
import Foundation
import SwiftUI
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

/// The ids a review capture finds when it probes a grid of points over
/// the window.
@MainActor
private func probedIDs(_ file: String, width: CGFloat = 1200, height: CGFloat = 800) async throws -> Set<String> {
    let page = try #require(fixtures().first { $0.file == file }).page
    let view = PageView(path: page.path, client: StubClient(page), renderers: .components(), navigate: { _, _ in })
    let host = NSHostingView(rootView: view.frame(width: width, height: height))
    let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height), styleMask: [.borderless],
        backing: .buffered, defer: false)
    w.isReleasedWhenClosed = false
    w.contentView = host
    host.frame = NSRect(x: 0, y: 0, width: width, height: height)
    w.orderFrontRegardless()
    for _ in 0..<10 {
        host.layoutSubtreeIfNeeded()
        w.displayIfNeeded()
        try await Task.sleep(for: .milliseconds(100))
    }
    var ids = Set<String>()
    for x in stride(from: 4, to: width, by: 12) {
        for y in stride(from: 4, to: height, by: 6) {
            if let id = ReviewInspector.shared.probe(at: CGPoint(x: x, y: y), in: w)?.0?.id { ids.insert(id.string) }
        }
    }
    w.close()
    return ids
}

/// Lens views that draw a block or markup themselves tag it, so a review
/// capture names the card, the lane or the event under the point.
@MainActor @Test func reviewTargetsNameCardsLanesAndEvents() async throws {
    guard Review.enabled else { return }  // needs HALYARD_REVIEW_DIR
    let board = try await probedIDs("widgets/board-columns.json")
    #expect(board.isSuperset(of: ["l:ready", "l:doing", "l:done"]), "\(board)")
    #expect(board.contains("TKT-12"), "\(board)")
    let cal = try await probedIDs("widgets/calendar-month.json")
    let page = try #require(fixtures().first { $0.file == "widgets/calendar-month.json" }).page
    let events = Set(page.blocks.map(\.id.string))
    #expect(!cal.isDisjoint(with: events), "\(cal)")
}
#endif
