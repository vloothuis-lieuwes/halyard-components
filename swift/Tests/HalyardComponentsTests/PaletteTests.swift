import Foundation
import SwiftUI
import Testing

@testable import Halyard
@testable import HalyardComponents

private let visions = HalyardColorVision.allCases
private let modes = PaletteMode.allCases
private let tones = HalyardComponents.Tone.allCases.map(\.rawValue)

private func need(_ m: PaletteMode) -> Double { m == .lightMore || m == .darkMore ? 7 : 4.5 }

private func swatch(_ slot: Int, _ of: Int) -> Components.Swatch {
    Components.Swatch(["slot": .number(Double(slot)), "of": .number(Double(of))])
}

private func scale(_ step: Int, _ of: Int, _ from: String = "success", _ via: String = "neutral", _ to: String = "danger") -> Components.Scale {
    Components.Scale(["step": .number(Double(step)), "of": .number(Double(of)),
                      "from": .string(from), "via": .string(via), "to": .string(to)])
}

/// CIE L* of a colour.
private func lstar(_ h: Hex) -> Double {
    let y = h.luminance
    return y > 216.0 / 24389 ? 116 * cbrt(y) - 16 : y * 24389 / 27
}

/// The Swift scale matches the reference vectors within one unit per channel.
@Test func scaleMatchesTheReferenceVectors() throws {
    for v in PaletteData.vectors {
        let vision = try #require(HalyardColorVision(rawValue: v.0))
        let mode = try #require(PaletteMode.allCases.first { $0.name == v.1 })
        let p = try #require(Palette.scale(vision, mode, step: v.6, of: v.5, from: v.2, via: v.3, to: v.4))
        let want = Hex(v.7)
        let off = max(abs(Int(p.bg.r) - Int(want.r)), abs(Int(p.bg.g) - Int(want.g)), abs(Int(p.bg.b) - Int(want.b)))
        #expect(off <= 1, "\(v): got \(p.bg)")
        #expect(p.fg == Hex(v.8), "\(v): text \(p.fg)")
    }
}

/// Text on its background and on the page meets 4.5:1, or 7:1 in more
/// contrast mode; tone icons and the tag edge meet 3:1 on the page.
@Test func slotsAndTonesMeetContrast() {
    for vision in visions {
        for m in modes {
            let pal = Palette(vision: vision, mode: m)
            for s in 0...Palette.maxSlots {
                let e = pal.slot(s)
                #expect(e.bg.contrast(e.fg) >= need(m), "\(vision) \(m) slot \(s): text on tag")
                #expect(e.fg.contrast(pal.page) >= need(m), "\(vision) \(m) slot \(s): text on page")
            }
        }
    }
    for m in modes {
        let pal = Palette(mode: m)
        for t in tones {
            let e = pal.tone(t)
            #expect(e.bg.contrast(e.fg) >= need(m), "\(m) \(t): text on tag")
            #expect(e.fg.contrast(pal.page) >= need(m), "\(m) \(t): text on page")
            #expect(e.strong.contrast(pal.page) >= 3, "\(m) \(t): icon on page")
        }
    }
}

/// Every step of every scale has readable text, and L* moves one way by at
/// least 5 between steps.
@Test func scalesMeetContrastAndMoveOneWay() throws {
    for vision in visions {
        for m in modes {
            let sign: Double = m == .dark || m == .darkMore ? 1 : -1
            for from in tones {
                for via in tones {
                    for to in tones {
                        for of in 2...9 {
                            var prev: Double?
                            for st in 1...of {
                                let p = try #require(Palette.scale(vision, m, step: st, of: of, from: from, via: via, to: to))
                                #expect(p.bg.contrast(p.fg) >= need(m), "\(vision) \(m) \(from)-\(via)-\(to) \(st)/\(of)")
                                let l = lstar(p.bg)
                                if let prev { #expect((l - prev) * sign >= 5, "\(vision) \(m) \(from)-\(via)-\(to) \(st)/\(of)") }
                                prev = l
                            }
                        }
                    }
                }
            }
        }
    }
}

@Test func outOfRangeReadsAsSlotZeroOrNoColour() {
    let pal = Palette()
    #expect(pal.slot(13) == pal.slot(0) && pal.slot(-2) == pal.slot(0))
    #expect(pal.tone("attention") == pal.tone("neutral"))
    #expect(Palette.slot(of: swatch(3, 5)) == 3)
    for (s, of) in [(3, 0), (13, 12), (0, 5), (-1, 4), (2, 13)] {
        #expect(Palette.slot(of: swatch(s, of)) == 0, "slot \(s) of \(of)")
    }
    // The colour depends on the slot only, never on of.
    #expect(pal.swatch(swatch(3, 4)) == pal.swatch(swatch(3, 10)))
    #expect(pal.swatch(nil) == nil)
    for (st, of) in [(0, 3), (4, 3), (1, 1), (1, 10), (-1, 5)] {
        #expect(pal.scale(scale(st, of)) == nil, "step \(st) of \(of)")
        #expect(Palette.scale(.standard, .light, step: st, of: of, from: "success", via: "neutral", to: "danger") == nil)
    }
    #expect(pal.scale(scale(2, 3)) != nil)
}

@Test func slotsDifferPerVisionAndMode() {
    #expect(Palette(vision: .standard).slot(2) != Palette(vision: .safe).slot(2))
    #expect(Palette(mode: .light).slot(1) != Palette(mode: .dark).slot(1))
    #expect(Palette(mode: .light).tone(.danger) != Palette(mode: .lightMore).tone(.danger))
    // active is blue-violet and waiting amber, from the shared table.
    #expect(Palette().tone(.active).strong == Hex("#7e74e1"))
    #expect(Palette().tone(.waiting).strong == Hex("#b37903"))
}

@Test func modeFollowsSchemeAndContrast() {
    #expect(PaletteMode(.light, .standard) == .light)
    #expect(PaletteMode(.dark, .standard) == .dark)
    #expect(PaletteMode(.light, .increased) == .lightMore)
    #expect(PaletteMode(.dark, .increased) == .darkMore)
}

@Test func chartSeriesTakeSlotsOrTones() {
    let pal = Palette()
    #expect(pal.series(0, tone: "neutral") == pal.slot(1).mark)
    #expect(pal.series(4, tone: "neutral") == pal.slot(5).mark)
    #expect(pal.series(0, tone: "danger") == pal.tone(.danger).mark)
}

@Test func toneIconsAndSlotShapesStayApart() {
    #expect(HalyardComponents.Tone.neutral.icon == nil)
    #expect(HalyardComponents.Tone.allCases.compactMap(\.icon) == ["info.circle", "circle.lefthalf.filled", "clock", "checkmark",
                                                 "exclamationmark.triangle", "xmark.circle"])
    let shapes = (1...12).compactMap(Palette.shape)
    #expect(shapes.count == 12 && Set(shapes).count == 12)
    #expect(Set(shapes).isDisjoint(with: HalyardComponents.Tone.allCases.compactMap(\.icon)))
    #expect(Palette.shape(0) == nil && Palette.shape(13) == nil)
}

@Test func looksPrecedence() {
    func look(_ f: String, tone: String = "neutral", color: Components.Swatch? = nil, scale sc: JSONValue? = nil) -> Components.Look {
        var o: [String: JSONValue] = ["key": .string(f), "tone": .string(tone)]
        if let color { o["color"] = .object(["slot": .number(Double(color.slot)), "of": .number(Double(color.of))]) }
        if let sc { o["scale"] = sc }
        return Components.Look(o)
    }
    let good: JSONValue = .object(["step": .number(2), "of": .number(5), "from": .string("success"), "to": .string("danger")])
    let bad: JSONValue = .object(["step": .number(7), "of": .number(5)])
    let looks = [
        look("a", tone: "warning", color: swatch(1, 3), scale: good),
        look("b", color: swatch(1, 3), scale: good),
        look("c", color: swatch(2, 3), scale: bad),
        look("d", tone: "attention"),
        look("c", tone: "danger"),
    ]
    #expect(valueLook(looks, "a") == .tone(.warning))
    if case .scale(let s) = valueLook(looks, "b") { #expect(s.step == 2) } else { Issue.record("b is not a scale") }
    #expect(valueLook(looks, "c") == .swatch(swatch(2, 3)))
    // An unknown tone is neutral, so the entry draws nothing; the first entry counts.
    #expect(valueLook(looks, "d") == nil)
    #expect(valueLook(looks, "x") == nil && valueLook(looks, "") == nil)
    let many = (0..<200).map { look("f\($0)") } + [look("late", tone: "danger")]
    #expect(valueLook(many, "late") == nil)
    #expect(valueLook(Array(many.dropFirst()), "late") == .tone(.danger))
}

@Test func diffUsesSuccessAndDangerTones() {
    let pal = Palette(mode: .dark)
    let hunks = [("insert", "a"), ("delete", "b")].map { Components.Hunk(["op": .string($0.0), "text": .string($0.1)]) }
    let runs = Array(diffText(hunks, palette: pal).runs)
    #expect(runs.count == 2)
    #expect(runs[0].foregroundColor == pal.tone(.success).text)
    #expect(runs[1].foregroundColor == pal.tone(.danger).text)
}
