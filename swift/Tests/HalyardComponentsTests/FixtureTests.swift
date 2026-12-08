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

@MainActor @Test func capsHoldEveryType() {
    let caps = Set(Renderers.components().caps)
    for name in ["halyard-components.board@1", "halyard-components.table@1", "halyard-components.timeline@1", "halyard-components.item@1", "halyard-components.nav@1", "halyard-components.calendar@1", "halyard-components.dashboard@1", "halyard-components.thread@1",
        "halyard-components.record@1", "halyard-components.text@1", "halyard-components.metric@1", "halyard-components.chart@1", "halyard-components.message@1", "halyard-components.diff@1", "halyard-components.log@1",
        "halyard-components.flow@1", "halyard-components.presence@1", "halyard-components.steps@1", "halyard-components.places@1", "halyard-components.group@1", "halyard-components.tab@1",
        "halyard-components.stack@1", "halyard-components.grid@1",
        "halyard-components.depends@1", "halyard-components.download@1", "halyard-components.surface@1", "halyard-components.shade@1",
        "halyard-components.tone@1", "halyard-components.color@1", "halyard-components.thumb@1", "halyard-components.looks@1", "halyard-components.icon@1",
        "halyard-components.pin@1", "halyard-components.colspan@1", "halyard-components.grow@1"]
    {
        #expect(caps.contains(name), "caps lack \(name)")
    }
}
