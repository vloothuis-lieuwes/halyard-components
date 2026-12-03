import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

let fixtureDir = URL(filePath: #filePath).appending(path: "../../../../fixtures").standardized

struct Fixture: Sendable, CustomTestStringConvertible {
    let file: String
    let check: String
    let page: Page
    var testDescription: String { file }
}

func fixtures() -> [Fixture] {
    let files = (try? FileManager.default.contentsOfDirectory(atPath: fixtureDir.path)) ?? []
    return files.filter { $0.hasSuffix(".json") }.sorted().map { f in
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
        #expect(r.lenses[TypeName.canonical(lens)] != nil, "\(f.file): lens \(lens) is registered")
    }
}

@MainActor @Test func capsHoldEveryType() {
    let caps = Set(Renderers.components().caps)
    for name in ["board@1", "table@1", "timeline@1", "item@1", "menu@1", "calendar@1", "dashboard@1", "thread@1",
        "card@1", "row@1", "header@1", "text@1", "bar@1", "metric@1", "chart@1", "message@1", "diff@1", "log@1",
        "flow@1", "avatars@1", "switch@1", "menuitem@1", "lane@1", "group@1", "part@1", "tab@1", "tile@1",
        "depends@1", "download@1", "surface@1", "shade@1"]
    {
        #expect(caps.contains(name), "caps lack \(name)")
    }
}
