import Foundation
import Testing
@testable import HalyardComponents

@Test func sharedInstants() throws {
    struct Instant: Decodable {
        let value: String
        let millis: Int64?
    }
    let raw = try Data(contentsOf: fixtureDir.appending(path: "dates/instants.json"))
    let cases = try JSONDecoder().decode([Instant].self, from: raw)
    #expect(!cases.isEmpty)
    for c in cases {
        let actual = strictInstant(c.value).map { Int64(($0.timeIntervalSince1970 * 1000).rounded()) }
        #expect(actual == c.millis, "\(c.value)")
    }
}
