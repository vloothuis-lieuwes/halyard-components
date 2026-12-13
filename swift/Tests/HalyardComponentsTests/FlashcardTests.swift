import Foundation
import SwiftUI
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

private func block(_ id: ID = "card:1", front: String = "het hart", back: String = "the heart", image: String = "",
    alt: String = "", flipped: Bool = false) -> Block
{
    var b = Block(id: id, type: Components.FlashcardV1.typeName, label: "Card", props: [
        "front": .string(front), "back": .string(back), "image": .string(image), "alt": .string(alt), "flipped": .bool(flipped),
        "hint": .string("Think first"),
    ])
    b.class = "card"
    return b
}

/// The fixture's page with blocks, and a primary action beside its grading actions.
private func page(_ blocks: [Block]) throws -> Page {
    var p = try #require(fixtures().first { $0.file == "widgets/flashcard.json" }).page
    p.blocks = blocks
    p.actions?.append(Action(id: "see", kind: "open", label: "See", scope: Scope(level: "block"), to: "/see"))
    return p
}

@MainActor @Test func flashcardIsClaimed() {
    #expect(Renderers.components().caps.contains("halyard-components.flashcard@1"))
}

@MainActor @Test func aSideCountsOnlyForTheCardItWasFlippedOn() async throws {
    let (c, _) = try await stageContext(try page([]))
    func key(_ b: Block) throws -> CardKey {
        CardKey(BlockItem(block: b, props: try #require(Components.FlashcardV1.decode(b.props)), context: c))
    }
    let card = try key(block())
    var side = CardSide()
    #expect(!side.showsBack(card))
    side.flip(card)
    #expect(side.showsBack(card))
    // Another id with the same content, other content and another `flipped` start on their own side.
    for other in [block("card:2"), block(front: "x"), block(back: "x"), block(image: "/x.png")] {
        #expect(!side.showsBack(try key(other)))
    }
    #expect(side.showsBack(try key(block(flipped: true))))
    side.flip(card)
    #expect(!side.showsBack(card))
    // The first card starts anew when it comes back after another.
    side.flip(card)
    side.drawn(try key(block("card:2")))
    #expect(!side.showsBack(card))
}

#if os(macOS)
@MainActor @Test func aCardOffersItsActionsOnItsBackOnly() async throws {
    var entry = Block(id: "e", type: "halyard.entry@1", label: "Entry")
    entry.class = "card"
    let blocks = [block(), entry]
    let (c, client) = try await stageContext(try page(blocks))
    let s = Stage(rows(c, blocks))
    defer { s.close() }
    #expect(try await s.until { s.find("Flip the card") != nil && s.find("Actions") != nil })
    // The front: no action and no word of the back. The only menu is the entry's.
    #expect(s.find("Flip the card")?.value == "Front")
    #expect(s.elements.filter { $0.label == "Actions" }.count == 1)
    for hidden in ["Knew it", "Not yet", "See", "the heart"] { #expect(!s.text.contains(hidden), "\(hidden)") }
    #expect(s.text.contains("Think first") && s.text.contains("het hart"))

    s.find("Flip the card")?.press()
    #expect(try await s.until { s.find("Knew it") != nil })
    #expect(s.find("Flip the card")?.value == "Back")
    #expect(s.find("Not yet") != nil && s.find("See") != nil)
    #expect(s.text.contains("the heart") && !s.text.contains("het hart") && !s.text.contains("Think first"))
    #expect(s.elements.filter { $0.label == "Actions" }.count == 1)
    #expect(await client.submits.isEmpty)

    s.find("Knew it")?.press()
    try await settle(client, count: 1)
    #expect(await client.submits.map(\.action) == ["knew"])
    #expect(await client.submits.map(\.subject) == ["card:1"])
}

@MainActor @Test func anotherCardStartsOnItsFront() async throws {
    let all = [block(), block("card:2")]
    let (c, _) = try await stageContext(try page(all))
    let s = Stage(rows(c, [all[0]]))
    defer { s.close() }
    // The same content under another id, then other content under the same id.
    for next in [all[1], block("card:2", front: "de long", back: "the lung")] {
        #expect(try await s.until { s.find("Flip the card")?.value == "Front" })
        s.find("Flip the card")?.press()
        #expect(try await s.until { s.find("Knew it") != nil })
        s.show(rows(c, [next]))
        #expect(try await s.until { s.find("Flip the card")?.value == "Front" && s.find("Knew it") == nil })
        #expect(!s.text.contains("the heart") && !s.text.contains("the lung"))
    }
    #expect(s.text.contains("de long"))
}

@MainActor @Test func aClickOnTheCardFlipsItAndOneOnALinkDoesNot() async throws {
    let cards = [block(front: "[the whole text is a link](/heart)"), block("card:2")]
    let (c, _) = try await stageContext(try page(cards))
    var opened: [String] = []
    let s = Stage(rows(c, cards).environment(\.openURL, OpenURLAction { opened.append($0.absoluteString); return .handled }))
    defer { s.close() }
    func click(_ text: String) throws {
        let f = try #require(s.elements.first { $0.value.contains(text) }).frame
        s.click(NSPoint(x: f.midX, y: f.midY))
    }
    var sides: [String] { s.elements.filter { $0.label == "Flip the card" }.map(\.value) }
    #expect(try await s.until { s.text.contains("the whole") && s.text.contains("het hart") })
    try click("the whole")
    #expect(try await s.until { !opened.isEmpty })
    #expect(opened == ["/heart"] && sides == ["Front", "Front"])
    try click("het hart")
    #expect(try await s.until { sides == ["Front", "Back"] })
    #expect(opened.count == 1)
}

@MainActor @Test func aCardShowsAltWithoutItsImage() async throws {
    let card = block(image: "/figuren/hart.svg", alt: "A heart", flipped: true)
    let (c, _) = try await stageContext(try page([card]))
    let s = Stage(rows(c, [card]))
    defer { s.close() }
    #expect(try await s.until { s.text.contains("A heart") })
}
#endif

@Test func textWithLinksOrCodeKeepsItsTaps() {
    for s in ["[a](/b)", "<https://a.example>", "![a](/b.svg)", "```\ncode\n```"] { #expect(takesTaps(s), "\(s)") }
    for s in ["het **hart**", "a [b] c", ""] { #expect(!takesTaps(s), "\(s)") }
}

/// This client cannot draw SVG: ImageIO does not read it, so `alt` shows.
@Test func svgDoesNotDecode() {
    let svg = "<svg xmlns='http://www.w3.org/2000/svg' width='4' height='4'><rect width='4' height='4'/></svg>"
    #expect(decodeThumbnail(Data(svg.utf8), maxPixelSize: 64) == nil)
}
