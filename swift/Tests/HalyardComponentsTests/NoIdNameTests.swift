import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

@Test func anUnlabelledItemIsNamedByTheNeutralWordNeverItsId() {
    let en = UIStrings(lang: "en", timeZone: nil)
    let nl = UIStrings(lang: "nl", timeZone: nil)
    let bare = Block(id: "zz-secret", type: "halyard-components.record@1", label: nil, props: [:])
    #expect(bare.name == nil)
    #expect(en.itemName(bare.name) == "Item")
    #expect(nl.itemName("") == nl(.item))
    #expect(en.itemName("Fix login") == "Fix login")
}

@Test func aTileTableKeepsAFieldThatOnlyMatchesAnEmptyLabel() {
    let fs: [JSONValue] = [.object(["field": .string("title"), "label": .string("Title"), "value": .string("")])]
    let bare = Block(id: "zz-secret", type: "halyard-components.record@1", label: nil, props: ["fields": .array(fs)])
    #expect(tileColumns([bare]) == [TileColumn(field: "title", label: "Title")])
}
