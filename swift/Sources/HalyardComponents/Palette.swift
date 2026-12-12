import Foundation
import SwiftUI

// The palette module (palette-slots design 2.3): the only place in the
// Swift client that turns a slot, a tone or a scale into a colour. The
// tables are in Palette.gen.swift; Scale ports go/palette.

/// The palette that draws slots and scales: standard, or safe for colour
/// vision deficiencies. It is an app option: set it with
/// `.environment(\.halyardColorVision, .safe)` around the Halyard view and
/// pass the same value to `Renderers.components(colorVision:)`.
public enum HalyardColorVision: String, Sendable, CaseIterable {
    case standard
    case safe
}

private struct ColorVisionKey: EnvironmentKey { static let defaultValue = HalyardColorVision.standard }

extension EnvironmentValues {
    /// The colour vision palette the app picked; standard by default.
    public var halyardColorVision: HalyardColorVision {
        get { self[ColorVisionKey.self] }
        set { self[ColorVisionKey.self] = newValue }
    }

    /// The palette for the current colour vision option, colour scheme,
    /// contrast and Differentiate Without Color.
    var halyardPalette: Palette {
        Palette(vision: halyardColorVision, mode: PaletteMode(colorScheme, colorSchemeContrast),
            shapes: accessibilityDifferentiateWithoutColor)
    }
}

/// A display mode: light or dark, each normal or more contrast.
enum PaletteMode: Int, CaseIterable, Sendable {
    case light, dark, lightMore, darkMore

    init(_ scheme: ColorScheme, _ contrast: ColorSchemeContrast) {
        let more = contrast == .increased
        self = scheme == .dark ? (more ? .darkMore : .dark) : (more ? .lightMore : .light)
    }

    var name: String { PaletteData.modes[rawValue] }
}

/// A tone of the one tone list (design 3.1). An unknown tone is neutral.
enum Tone: String, CaseIterable, Sendable {
    case neutral, info, active, waiting, success, warning, danger

    init(_ raw: String) { self = Tone(rawValue: raw) ?? .neutral }

    /// The SF Symbol of the tone, or nil for neutral.
    var icon: String? {
        switch self {
        case .neutral: nil
        case .info: "info.circle"
        case .active: "circle.lefthalf.filled"
        case .waiting: "clock"
        case .success: "checkmark"
        case .warning: "exclamationmark.triangle"
        case .danger: "xmark.circle"
        }
    }
}

/// An sRGB colour as "#rrggbb".
struct Hex: Equatable, Hashable, Sendable, CustomStringConvertible {
    let r: UInt8, g: UInt8, b: UInt8

    init(r: UInt8, g: UInt8, b: UInt8) {
        (self.r, self.g, self.b) = (r, g, b)
    }

    /// Reads "#rrggbb"; anything else is black. Only generated tables and
    /// computed colours reach it.
    init(_ s: String) {
        let v = s.count == 7 && s.hasPrefix("#") ? UInt32(s.dropFirst(), radix: 16) ?? 0 : 0
        self.init(r: UInt8((v >> 16) & 0xFF), g: UInt8((v >> 8) & 0xFF), b: UInt8(v & 0xFF))
    }

    var description: String { String(format: "#%02x%02x%02x", r, g, b) }

    var color: Color { Color(.sRGB, red: Double(r) / 255, green: Double(g) / 255, blue: Double(b) / 255) }

    /// Linear sRGB channels.
    var linear: [Double] {
        [r, g, b].map {
            let c = Double($0) / 255
            return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
    }

    /// WCAG 2 relative luminance.
    var luminance: Double {
        let v = linear
        return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
    }

    /// WCAG 2 contrast ratio with o.
    func contrast(_ o: Hex) -> Double {
        let (a, b) = (luminance, o.luminance)
        return (max(a, b) + 0.05) / (min(a, b) + 0.05)
    }
}

/// One palette entry: a tag's background and text, the text also drawn
/// on the page, and the strong colour of dots, bars, lines and icons.
struct PaletteEntry: Equatable, Sendable {
    let bg: Hex, fg: Hex, strong: Hex

    init(_ t: (String, String, String)) {
        (bg, fg, strong) = (Hex(t.0), Hex(t.1), Hex(t.2))
    }

    init(bg: Hex, fg: Hex, strong: Hex) {
        (self.bg, self.fg, self.strong) = (bg, fg, strong)
    }

    var background: Color { bg.color }
    var text: Color { fg.color }
    var mark: Color { strong.color }
}

/// The palette for one colour vision option and mode.
struct Palette: Equatable, Sendable {
    var vision: HalyardColorVision = .standard
    var mode: PaletteMode = .light
    /// Slots get shapes (design 2.4), as Differentiate Without Color asks.
    var shapes = false

    /// The highest slot, and the steps a scale may have.
    static let maxSlots = 12, minSteps = 2, maxSteps = 9

    /// The page colour the palette is tested against.
    var page: Hex { Hex(PaletteData.page[mode.rawValue]) }

    /// The colour of slot s; a slot outside 1 to 12 is slot 0, the neutral grey.
    func slot(_ s: Int) -> PaletteEntry {
        let i = (0...Self.maxSlots).contains(s) ? s : 0
        return PaletteEntry(PaletteData.slots[vision == .safe ? 1 : 0][mode.rawValue][i])
    }

    /// The colour of a swatch, or nil without one (design 2.1).
    func swatch(_ s: Components.Swatch?) -> PaletteEntry? {
        s.map { slot(Self.slot(of: $0)) }
    }

    /// The colour of a tone; an unknown tone is neutral.
    func tone(_ t: String) -> PaletteEntry { tone(Tone(t)) }

    func tone(_ t: Tone) -> PaletteEntry {
        PaletteEntry(PaletteData.tones[mode.rawValue][t.rawValue] ?? PaletteData.tones[mode.rawValue]["neutral"]!)
    }

    /// The colour of a scale's step, or nil when the step draws no colour (design 3.2).
    func scale(_ s: Components.Scale) -> PaletteEntry? {
        Self.step(of: s) == 0 ? nil
            : Self.scale(vision, mode, step: s.step, of: s.of, from: s.from.rawValue, via: s.via.rawValue, to: s.to.rawValue)
    }

    /// The colour of chart series i: a neutral series takes slot i + 1, by
    /// its place in the list; another its tone (design 3.1).
    func series(_ i: Int, tone t: String) -> Color {
        let tn = Tone(t)
        return tn == .neutral ? slot(i % Self.maxSlots + 1).mark : tone(tn).mark
    }

    /// The slot a swatch draws: its slot when slot and of are 1 to 12, else 0.
    static func slot(of s: Components.Swatch) -> Int {
        (1...maxSlots).contains(s.of) && (1...maxSlots).contains(s.slot) ? s.slot : 0
    }

    /// The step a scale draws: its step when of is 2 to 9 and step 1 to of, else 0.
    static func step(of s: Components.Scale) -> Int {
        (minSteps...maxSteps).contains(s.of) && (1...s.of).contains(s.step) ? s.step : 0
    }

    /// The SF Symbol of slot s when slots get shapes (design 2.4), or nil
    /// for slot 0. None is a tone icon.
    static func shape(_ s: Int) -> String? {
        guard (1...maxSlots).contains(s) else { return nil }
        return ["circle.fill", "square.fill", "triangle.fill", "diamond.fill", "hexagon.fill", "pentagon.fill",
                "seal.fill", "star.fill", "circle", "square", "triangle", "diamond"][s - 1]
    }

    /// The strong colour of a swatch in every mode, for the core choice
    /// hook, which cannot read the environment. Strong colours do not
    /// change with the mode.
    static func choiceMark(_ s: Components.Swatch, vision: HalyardColorVision) -> Color {
        Palette(vision: vision).slot(slot(of: s)).mark
    }

    // MARK: Scale, ported from go/palette Scale.

    /// The colour of step of a scale of `of` steps from tone `from` to
    /// tone `to`, through `via` unless it is neutral, or nil when step or
    /// of is out of range. Lightness follows the step's position along the
    /// mode's L* segments; hue and chroma blend the tones' anchors in
    /// OKLab. The text is black or white, whichever contrasts more.
    static func scale(_ vision: HalyardColorVision, _ mode: PaletteMode, step: Int, of: Int,
                      from: String, via: String, to: String) -> PaletteEntry? {
        guard (minSteps...maxSteps).contains(of), (1...of).contains(step) else { return nil }
        let t = Double(step - 1) / Double(of - 1)
        let an = PaletteData.anchors[vision == .safe ? 1 : 0]
        func ab(_ tone: String) -> (Double, Double) {
            let a = an[tone] ?? an["neutral"]!
            let r = a.0 * .pi / 180
            return (a.1 * cos(r), a.1 * sin(r))
        }
        var (pa, pb) = ab(from)
        var (qa, qb) = ab(to)
        var u = t
        if via != "neutral", an[via] != nil {
            let (va, vb) = ab(via)
            if t <= 0.5 {
                (qa, qb, u) = (va, vb, t / 0.5)
            } else {
                (pa, pb, u) = (va, vb, (t - 0.5) / 0.5)
            }
        }
        let a = pa + (qa - pa) * u
        let b = pb + (qb - pb) * u
        let c = hypot(a, b)
        let h = atan2(b, a) * 180 / .pi
        let ls = lstarAt(t, PaletteData.lstar[mode.rawValue])
        let y = ls > 8 ? pow((ls + 16) / 116, 3) : ls / 903.3
        let bg = fit(cbrt(y), c, h)
        let black = Hex(r: 0, g: 0, b: 0), white = Hex(r: 255, g: 255, b: 255)
        let fg = bg.contrast(black) < bg.contrast(white) ? white : black
        return PaletteEntry(bg: bg, fg: fg, strong: bg)
    }

    private static func lstarAt(_ t: Double, _ segs: [(Double, Double)]) -> Double {
        let total = segs.reduce(0) { $0 + abs($1.1 - $1.0) }
        var d = t * total
        for s in segs {
            let l = abs(s.1 - s.0)
            if d <= l + 1e-9 { return s.0 + (s.1 - s.0) * (d / l) }
            d -= l
        }
        return segs.last?.1 ?? 0
    }

    /// The sRGB colour of OKLCH (l, c, h), with chroma lowered in steps of
    /// 0.002 until it fits the sRGB gamut.
    private static func fit(_ l: Double, _ c0: Double, _ h: Double) -> Hex {
        func inGamut(_ v: [Double]) -> Bool { v.allSatisfy { $0 >= -1e-4 && $0 <= 1 + 1e-4 } }
        var c = c0
        while c > 0 && !inGamut(oklchToLinear(l, c, h)) { c -= 0.002 }
        let v = oklchToLinear(l, max(c, 0), h)
        return Hex(r: channel(v[0]), g: channel(v[1]), b: channel(v[2]))
    }

    private static func channel(_ x0: Double) -> UInt8 {
        let x = min(1, max(0, x0))
        let s = x <= 0.0031308 ? 12.92 * x : 1.055 * pow(x, 1 / 2.4) - 0.055
        return UInt8((s * 255).rounded(.toNearestOrEven))
    }

    private static func oklchToLinear(_ l: Double, _ c: Double, _ h: Double) -> [Double] {
        let r = h * .pi / 180
        let (a, b) = (c * cos(r), c * sin(r))
        let l_ = l + 0.3963377774 * a + 0.2158037573 * b
        let m_ = l - 0.1055613458 * a - 0.0638541728 * b
        let s_ = l - 0.0894841775 * a - 1.2914855480 * b
        let (L, M, S) = (l_ * l_ * l_, m_ * m_ * m_, s_ * s_ * s_)
        return [
            4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
            -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
            -0.0041960863 * L - 0.7034186147 * M + 1.7076147010 * S,
        ]
    }
}

// MARK: Field looks

/// How a value looks from looks@1 (vocabulary 8): a tone, a place on a
/// scale or a recognition colour.
enum ValueLook: Equatable, Sendable {
    case tone(Tone)
    case scale(Components.Scale)
    case swatch(Components.Swatch)
}

/// The most looks@1 entries a client reads (vocabulary 13).
let maxLooks = 200

/// The look of key: the first entry for key among the first 200. A tone
/// other than neutral wins over a scale with a step, which wins over a
/// swatch. nil when the key has no entry or its entry draws nothing.
func valueLook(_ looks: [Components.Look], _ key: String) -> ValueLook? {
    guard !key.isEmpty, let e = looks.prefix(maxLooks).first(where: { $0.key == key }) else { return nil }
    if e.tone != .neutral { return .tone(Tone(e.tone.rawValue)) }
    if let s = e.scale, Palette.step(of: s) > 0 { return .scale(s) }
    if let c = e.color { return .swatch(c) }
    return nil
}

// MARK: Views

/// A tone's icon in its strong colour; nothing for neutral. The icon has
/// the tone's name for assistive technology.
struct ToneIcon: View {
    @Environment(\.halyardPalette) private var palette
    @Environment(\.inPill) private var inPill
    let tone: String

    var body: some View {
        let t = Tone(tone)
        if Self.draws(t, inPill: inPill), let icon = t.icon {
            Image(systemName: icon)
                .imageScale(.small)
                .foregroundStyle(palette.tone(t).mark)
                .accessibilityLabel(Text(verbatim: t.rawValue))
        }
    }

    /// Whether a tone mark draws: never in a pill, whose dot is the only
    /// tone mark there (vocabulary 8); never for neutral, which has no icon.
    nonisolated static func draws(_ t: Tone, inPill: Bool) -> Bool { !inPill && t.icon != nil }
}

/// The status mark of a block or markup kind: the tone icon, or a small
/// grey dot for neutral so rows keep their alignment.
struct ToneDot: View {
    @Environment(\.halyardPalette) private var palette
    @Environment(\.inPill) private var inPill
    let tone: String

    var body: some View {
        if inPill {
            EmptyView()
        } else if Tone(tone) == .neutral {
            Circle().fill(palette.tone(.neutral).mark).frame(width: 8, height: 8).accessibilityHidden(true)
        } else {
            ToneIcon(tone: tone)
        }
    }
}

/// A recognition tag: the slot's background and text, and the slot's
/// shape before the text when slots get shapes. Never a tone icon.
struct SlotTag: View {
    @Environment(\.halyardPalette) private var palette
    let text: String
    let swatch: Components.Swatch?

    var body: some View {
        let s = swatch.map(Palette.slot(of:)) ?? 0
        let e = palette.slot(s)
        HStack(spacing: 3) {
            if palette.shapes, let shape = Palette.shape(s) {
                Image(systemName: shape).font(.system(size: 7)).accessibilityHidden(true)
            }
            Text(verbatim: text).lineLimit(1)
        }
        .font(.caption)
        .padding(.horizontal, 8)
        .padding(.vertical, 2)
        .foregroundStyle(e.text)
        .background(e.background, in: Capsule())
        .overlay {
            if palette.mode == .lightMore || palette.mode == .darkMore {
                Capsule().stroke(e.text)
            }
        }
    }
}

/// A value with its look: a tone draws the text in the tone's colour
/// after its icon; a scale draws it on the step's background; a swatch as
/// a slot tag.
struct LookedValue: View {
    @Environment(\.halyardPalette) private var palette
    let text: String
    let look: ValueLook

    var body: some View {
        switch look {
        case .tone(let t):
            HStack(spacing: 3) {
                ToneIcon(tone: t.rawValue)
                Text(verbatim: text).lineLimit(1).foregroundStyle(palette.tone(t).text)
            }
        case .scale(let s):
            let e = palette.scale(s)
            Text(verbatim: text).lineLimit(1)
                .padding(.horizontal, 6).padding(.vertical, 1)
                .foregroundStyle(e?.text ?? Color.primary)
                .background(e?.background ?? Color.clear, in: RoundedRectangle(cornerRadius: 4))
        case .swatch(let c):
            SlotTag(text: text, swatch: c)
        }
    }
}
