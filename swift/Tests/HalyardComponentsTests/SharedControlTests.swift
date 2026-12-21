import Foundation
import Halyard
import HalyardUI
import Testing
@testable import HalyardComponents

@Test func recurrenceRoundTrip() {
    for s in ["", "FREQ=DAILY", "DTSTART:20261221T000000Z\nFREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE",
              "FREQ=MONTHLY;BYMONTHDAY=15", "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29"] {
        #expect(Recurrence(s)?.text == s)
    }
    for s in ["FREQ=DAILY;COUNT=4", "FREQ=WEEKLY;BYDAY=2MO", "DTSTART:20260230T000000Z\nFREQ=DAILY",
              "FREQ=WEEKLY;FREQ=MONTHLY"] {
        #expect(Recurrence(s) == nil)
    }
}

@Test func conditionDraft() throws {
    let source = #"""
    {"halyard-components.conditions":{"prefix":"p:","kinds":{"amount":"decimal","name":"string"},
    "rules":[{"name":"note","confirm":"clear",
    "visible":{"op":">","args":[{"op":"field","text":"amount"},{"op":"number","text":"2"}]},
    "required":{"op":"=~","args":[{"op":"field","text":"name"},{"op":"string","text":"(?i)^hi"}]}}]}}
    """#
    let props = try JSONDecoder().decode(Props.self, from: Data(source.utf8))
    func states(_ v: String) -> [String: InputPresentation]? {
        draftPresentation(props, ["p:amount": .string(v), "p:name": .string("Hi there")])
    }
    #expect(states("10") == ["note": .required, "clear": .hidden])
    #expect(states("0") == ["note": .hidden, "clear": .required])
    #expect(states("-") == [:])
}

@Test func messageForMark() throws {
    let block = try JSONDecoder().decode(Block.self, from: Data(#"{"id":"other","type":"halyard-components.message@1","label":"A","props":{"mark":"a","text":"Hi"}}"#.utf8))
    #expect(markedMessage("a", blocks: [block])?.text == "Hi")
    #expect(markedMessage("other", blocks: [block]) == nil)
}
