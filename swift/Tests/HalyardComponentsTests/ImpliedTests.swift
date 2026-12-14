import Foundation
import SwiftUI
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

// implied@1 (vocabulary 8.4) and the icon of looks@1 for a field label (vocabulary 8).

private let implied = [Decoration(name: "halyard-components.implied@1")]
private let file = "widgets/item-implied-labels.json"

private func form(_ label: String, input: String, decor: [Decoration]?) -> TreeNode {
    var m = Markup(id: "f", kind: "halyard.form@1", label: label)
    m.decor = decor
    return TreeNode(markup: m, children: [TreeNode(block: Block(id: "in", type: "halyard.input@1", label: input))])
}

@Test func anImpliedFormLabelIsDrawnWhenAnInputRepeatsIt() {
    #expect(impliedForm(form("Request a review", input: "Reviewer", decor: implied)))
    #expect(!impliedForm(form("Request a review", input: " Request a review ", decor: implied)))
    #expect(!impliedForm(form("Request a review", input: "Reviewer", decor: nil)))
}

private func look(_ key: String, _ icon: String) -> Components.Look {
    Components.Look(["key": .string(key), "icon": .string(icon)])
}

@Test func labelSymbolsSkipUnknownAndSharedIcons() {
    let fields = ["a", "b", "c", "d", ""].map { Baseline.Field(["field": .string($0), "label": .string("L"), "value": .string("v")]) }
    let looks = [look("a", "user"), look("a", "tag"), look("b", "user"), look("c", "version"), look("d", "nope"), look("", "bell")]
    #expect(labelSymbols(looks, fields) == ["c": "square.3.layers.3d"])
}

#if os(macOS)
@MainActor private func stage(_ edit: (inout Page) -> Void = { _ in }) async throws -> Stage {
    let (item, _) = try await lensItem(file, Components.ItemV1.self, edit: edit)
    return Stage(ItemLens(item: item).environment(item.context).frame(width: 600, height: 900), width: 600, height: 900)
}

/// The labels that are left out stay in the accessibility tree, and take no room.
@MainActor @Test func impliedLabelsStayForAssistiveTechnology() async throws {
    let s = try await stage()
    defer { s.close() }
    #expect(try await s.until { s.find("Reviewer and date") != nil })
    let group = try #require(s.find("Reviewer and date"))
    #expect(group.frame.height <= 1)
    #expect(s.elements.contains { $0.label == "Request a review" && $0.frame.height <= 1 && $0.frame.height > 0 })
    // The label of the section is drawn.
    #expect((s.elements.first { $0.label == "Review" || $0.value == "Review" }?.frame.height ?? 0) > 5)
    #expect(s.find("Version") != nil)
}

@MainActor @Test func labelsAreDrawnWithoutTheDecoration() async throws {
    let s = try await stage { p in
        for i in p.markup!.indices { p.markup![i].decor = nil }
    }
    defer { s.close() }
    let drawn = { s.elements.first { $0.label == "Reviewer and date" || $0.value == "Reviewer and date" } }
    #expect(try await s.until { drawn() != nil })
    #expect((drawn()?.frame.height ?? 0) > 5)
}
#endif
