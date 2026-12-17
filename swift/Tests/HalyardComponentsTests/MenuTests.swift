import Foundation
import Testing
@testable import Halyard
@testable import HalyardComponents

@Test func sharedMenuTabs() throws {
    struct Scenario: Decodable {
        struct Step: Decodable { let tab, visible, hidden, to: String }
        let page: Page
        let steps: [Step]
    }
    let raw = try Data(contentsOf: fixtureDir.appending(path: "behavior/menu-tabs.json"))
    let scenario = try JSONDecoder().decode(Scenario.self, from: raw)
    let root = try tree(scenario.page)
    #expect(checkLens(scenario.page, root, "halyard-components.nav@1") == nil)
    let parts = LensParts(root)
    #expect(parts.lead.first?.block?.id == "intro")
    #expect(parts.forms.first?.markup?.id == "query")
    for (i, step) in scenario.steps.enumerated() {
        let tab = try #require(openTab(parts.tabs, chosen: i == 0 ? nil : ID(stringLiteral: step.tab)))
        #expect(tab.markup?.id.string == step.tab)
        let rows = tab.children.flatMap(navRows).compactMap { $0.node.block }
        #expect(rows.map(\.label) == [step.visible])
        #expect(!rows.contains { $0.label == step.hidden })
        let row = try #require(rows.first)
        let action = scenario.page.actions?.first { $0.scope.target?.stringValue == row.id.string }
        #expect(action?.to == step.to)
    }
}
