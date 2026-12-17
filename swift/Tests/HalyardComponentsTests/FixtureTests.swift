import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

let fixtureDir = URL(filePath: #filePath).appending(path: "../../../../fixtures").standardized

struct Fixture: Sendable, CustomTestStringConvertible {
    let file: String
    let check: String
    var page: Page
    var testDescription: String { file }
}

/// Every fixture in `fixtures/` and the gallery app fixtures in `fixtures/widgets/`, named `widgets/<file>`.
func fixtures() -> [Fixture] {
    func files(_ sub: String) -> [String] {
        let dir = sub.isEmpty ? fixtureDir : fixtureDir.appending(path: sub)
        let names = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
        return names.filter { $0.hasSuffix(".json") }.sorted().map { sub.isEmpty ? $0 : "\(sub)/\($0)" }
    }
    return (files("") + files("widgets")).map { f in
        let data = try! Data(contentsOf: fixtureDir.appending(path: f))
        let doc = try! JSONDecoder().decode(JSONValue.self, from: data)
        let page = try! JSONDecoder().decode(Page.self, from: JSONEncoder().encode(doc.objectValue?["page"] ?? .null))
        return Fixture(file: f, check: doc.objectValue?["check"]?.stringValue ?? "ok", page: page)
    }
}

@Test func fixturesAreFound() { #expect(fixtures().count >= 22) }

/// The Swift shape check agrees with every fixture's expected result.
@Test(arguments: fixtures())
func shapeCheck(_ f: Fixture) throws {
    let root = try tree(f.page)
    let got = f.page.lens.map { checkLens(f.page, root, $0) ?? "ok" } ?? "ok"
    #expect(got == f.check)
}

/// Every block, markup entry, link and lens on the fixtures decodes with the
/// generated types, so a registered view draws it instead of the fallback.
@MainActor @Test(arguments: fixtures())
func everyTypeDecodes(_ f: Fixture) throws {
    let r = Renderers.components()
    for b in f.page.blocks {
        let decoded = r.catalog.decode(.block, b.type, b.props.map(JSONValue.object))
        #expect(decoded?.ok == true, "\(f.file): block \(b.id) of \(b.type)")
    }
    for m in f.page.markup ?? [] {
        #expect(r.catalog.decode(.markup, m.kind, m.props.map(JSONValue.object))?.ok == true, "\(f.file): markup \(m.id)")
    }
    if let lens = f.page.lens {
        #expect(r.lenses[lens] != nil, "\(f.file): lens \(lens) is registered")
    }
}

@MainActor @Test func advertisedCapabilities() throws {
    let caps = Set(Renderers.components().caps)
    let names = Components.manifest.typeRefs.map(\.name)
    let supported = names.filter { caps.contains($0) }
    if let path = ProcessInfo.processInfo.environment["HALYARD_SWIFT_CAPS"] {
        try JSONEncoder().encode(supported).write(to: URL(filePath: path))
        return
    }
    let file = fixtureDir.deletingLastPathComponent().appending(path: "CAPABILITIES.md")
    let table = try String(contentsOf: file, encoding: .utf8)
    for name in names {
        let row = try #require(table.split(separator: "\n").first { $0.contains("| `\(name)` |") })
        let cells = row.split(separator: "|").map { $0.trimmingCharacters(in: .whitespaces) }
        try #require(cells.count == 6)
        #expect(cells[3] == (caps.contains(name) ? "Yes" : "—"), "Run make capabilities for \(name)")
    }
}
