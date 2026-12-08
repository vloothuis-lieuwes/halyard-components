import Foundation
import Testing

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

/// The relative luminance of 0xRRGGBB (WCAG 2).
private func luminance(_ v: UInt32) -> Double {
    func channel(_ c: UInt32) -> Double {
        let x = Double(c & 0xFF) / 255
        return x <= 0.03928 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * channel(v >> 16) + 0.7152 * channel(v >> 8) + 0.0722 * channel(v)
}

private func contrast(_ a: UInt32, _ b: UInt32) -> Double {
    let (x, y) = (luminance(a), luminance(b))
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)
}

/// Text in each palette colour meets 4.5:1 on the backgrounds a picker sits
/// on: white and grouped grey in light, black and raised grey in dark.
@Test func paletteTextContrast() {
    #expect(Set(palette.keys) == Set(Components.Choicecolor.ColorValue.allCases.map(\.rawValue)))
    for (name, c) in palette {
        for bg: UInt32 in [0xFFFFFF, 0xF2F2F7] {
            #expect(contrast(c.light, bg) >= 4.5, "\(name) light on \(String(bg, radix: 16))")
        }
        for bg: UInt32 in [0x000000, 0x1C1C1E, 0x2C2C2E] {
            #expect(contrast(c.dark, bg) >= 4.5, "\(name) dark on \(String(bg, radix: 16))")
        }
    }
}

@Test func choiceColorNameTakesTheFirstEntry() {
    let colors = [("open", "blue"), ("open", "red"), ("odd", "chartreuse")].map {
        Components.Choicecolor(["value": .string($0.0), "color": .string($0.1)])
    }
    #expect(choiceColorName(colors, "open") == "blue")
    #expect(choiceColorName(colors, "odd") == "gray")
    #expect(choiceColorName(colors, "done") == nil)
    let many = (0..<201).map { Components.Choicecolor(["value": .string("v\($0)"), "color": .string("green")]) }
    #expect(choiceColorName(many, "v199") == "green")
    #expect(choiceColorName(many, "v200") == nil)
}

@MainActor @Test func choiceColorsIsClaimedAndColoursTheChosenValue() throws {
    let r = Renderers.components()
    #expect(r.caps.contains("halyard-components.choice-colors@1"))
    let f = try #require(fixtures().first { $0.file == "widgets/input-choice-colors.json" })
    let status = try #require(f.page.blocks.first { $0.id == "in:status" })
    let choices = ["open", "progress", "blocked", "done"].map { Baseline.Choice(["value": .string($0), "label": .string($0)]) }
    #expect(r.choiceColor(status, choices, "progress") != nil)
    // An entry for a value the choices do not have is ignored.
    var extra = status
    extra.decor = [Halyard.Decoration(name: "halyard-components.choice-colors@1",
                              props: ["colors": .array([.object(["value": .string("gone"), "color": .string("red")])])])]
    #expect(r.choiceColor(extra, choices, "gone") == nil)
    var plain = status
    plain.decor = []
    #expect(r.choiceColor(plain, choices, "progress") == nil)
}
