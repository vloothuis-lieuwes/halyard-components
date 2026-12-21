import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private struct CopyCases: Decodable {
    struct Case: Decodable {
        let name: String
        let text: String
        let `repeat`: Int?
        let copied: String?
    }
    let cases: [Case]
}

@Test func copiedTextIsCleaned() throws {
    let all = try JSONDecoder().decode(CopyCases.self, from: Data(contentsOf: fixtureDir.appending(path: "copy/text.json"))).cases
    #expect(!all.isEmpty)
    for c in all {
        let n = c.repeat ?? 1
        let got = copyText(String(repeating: c.text, count: n))
        let want = c.copied.map { String(repeating: $0, count: n) }
        // By code points: String's == takes some different texts as equal.
        #expect(got.map { Array($0.unicodeScalars) } == want.map { Array($0.unicodeScalars) }, "\(c.name)")
    }
}

@MainActor @Test func copyWritesTheTextAndSaysWhat() throws {
    @MainActor final class Clipboard {
        var wrote: [String] = []
        var works = true
    }
    let clipboard = Clipboard()
    var r = Renderers(vocabularies: [Components.self])
    r.addCopy { clipboard.wrote.append($0); return clipboard.works }
    #expect(Renderers.components().caps.contains("halyard-components.copy@1"))

    let kind = try #require(r.actions["halyard-components.copy@1"])
    #expect(kind.offers(["text": .string("TKT-12")]))
    #expect(kind.offers(["text": .string("TKT-12"), "path": .string("/item/TKT-12")]))
    #expect(!kind.offers(["path": .string("/item/TKT-12")]))
    #expect(!kind.offers([:]))

    var notes: [String] = []
    let run = { (text: String, lang: String) in
        let env = KindEnv(strings: UIStrings(lang: lang, timeZone: nil), show: { notes.append($0) },
            fetch: { _ in throw URLError(.unsupportedURL) })
        kind.run(["text": .string(text)], "", nil, env)
    }
    run("TKT-12 ", "en")
    run(String(repeating: "a", count: 300) + " end", "nl")
    clipboard.works = false
    run("TKT-12", "en")
    #expect(clipboard.wrote.first == "TKT-12")
    #expect(notes.count == 3)
    #expect(notes[0] == "Copied: “TKT-12”")
    #expect(notes[1].hasPrefix("304 tekens gekopieerd") && notes[1].hasSuffix("end”") && notes[1].count < 160)
    #expect(notes[2] == "Copying did not work. Nothing was copied.")
}
