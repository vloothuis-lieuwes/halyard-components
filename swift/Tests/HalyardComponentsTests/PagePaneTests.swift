import Halyard
import Testing
@testable import HalyardComponents

@Test func paneResolvesOnlyItsOwnSnapshot() async throws {
    let source = PagePane.Snapshot(load: { path in
        Page(path: path, title: "Other", position: "2")
    }, save: { submit in
        var outcome = Outcome(outcome: "stored")
        outcome.to = submit.path
        return outcome
    })
    let original = Page(path: "/one", title: "One", position: "1")
    let client = source.withPage(original)
    #expect(try await client.page("/one") == original)
    #expect(try await client.page("/two").path == "/two")
    let result = try await client.submit(Submit(path: "/one", position: "1", action: "save"))
    #expect(result.to == "/one")
}
