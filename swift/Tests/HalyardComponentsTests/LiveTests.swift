import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

/// Decodes and checks pages of a running server when `HALYARD_LIVE_URL` is
/// set, such as `http://127.0.0.1:8107/api/halyard`; `HALYARD_LIVE_PATHS`
/// lists the paths, separated by spaces.
@MainActor @Test(.enabled(if: ProcessInfo.processInfo.environment["HALYARD_LIVE_URL"] != nil))
func livePagesDecode() async throws {
    let env = ProcessInfo.processInfo.environment
    let url = try #require(URL(string: env["HALYARD_LIVE_URL"] ?? ""))
    let client = try HalyardClient(base: url, caps: Renderers.components().caps + [editCap, navCap, sideCap, manyCap, uploadCap])
    for path in (env["HALYARD_LIVE_PATHS"] ?? "/").split(separator: " ").map(String.init) {
        do {
            let page = try await client.page(path)
            let root = try tree(page)
            let problem = page.lens.flatMap { checkLens(page, root, $0) }
            print("live \(path): \(page.lens ?? "-") \(page.blocks.count) blocks, check \(problem ?? "ok")")
            #expect(problem == nil, "\(path): \(problem ?? "")")
        } catch {
            Issue.record("\(path): \(error)")
        }
    }
}
