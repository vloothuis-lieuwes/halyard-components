import CoreGraphics
import Foundation
import Halyard
import HalyardUI
import SwiftUI

/// The app input types of this vocabulary (vocabulary 18).
public let inputColor = "halyard-components.color"
public let inputDatetime = "halyard-components.datetime"
public let inputOrder = "halyard-components.order"
public let inputRadio = "halyard-components.radio"

extension Renderers {
    /// Registers the controls of the app input types (vocabulary 18).
    mutating func addInputs() {
        input(inputColor) { ColorControl(c: $0) }
        input(inputDatetime) { DatetimeControl(c: $0) }
        input(inputOrder) { OrderControl(c: $0) }
        input(inputRadio) { RadioControl(c: $0) }
        addMarkdownEditor()
    }
}

/// Reads `#rrggbb` as sRGB components, or nil.
func parseHex(_ s: String) -> (r: Double, g: Double, b: Double)? {
    let u = Array(s.utf8)
    let hexDigit = { (c: UInt8) in (48...57).contains(c) || (65...70).contains(c) || (97...102).contains(c) }
    guard u.count == 7, u[0] == UInt8(ascii: "#"), u.dropFirst().allSatisfy(hexDigit),
          let v = UInt32(String(decoding: u.dropFirst(), as: UTF8.self), radix: 16) else { return nil }
    return (Double(v >> 16 & 0xff) / 255, Double(v >> 8 & 0xff) / 255, Double(v & 0xff) / 255)
}

/// Writes sRGB components as lower-case `#rrggbb`.
func hex(_ r: Double, _ g: Double, _ b: Double) -> String {
    func byte(_ x: Double) -> String {
        let v = Int((min(max(x, 0), 1) * 255).rounded())
        let h = String(v, radix: 16)
        return h.count == 1 ? "0" + h : h
    }
    return "#" + byte(r) + byte(g) + byte(b)
}

/// The hex text of a colour input with a colour picker beside it. The text
/// is the value; a pick writes lower-case hex and keeps the input.
struct ColorControl: View {
    let c: InputControl

    var body: some View {
        LabeledContent {
            HStack {
                c.textField(TextField(text: c.value, prompt: Text(verbatim: "#rrggbb")) { Text(verbatim: c.label) })
                    .font(.system(.body, design: .monospaced))
                ColorPicker(selection: Binding(
                    get: {
                        let p = parseHex(c.value.wrappedValue) ?? (0.5, 0.5, 0.5)
                        return CGColor(srgbRed: p.r, green: p.g, blue: p.b, alpha: 1)
                    },
                    set: { cg in
                        guard let s = CGColorSpace(name: CGColorSpace.sRGB),
                              let rgb = cg.converted(to: s, intent: .defaultIntent, options: nil)?.components,
                              rgb.count >= 3 else { return }
                        c.value.wrappedValue = hex(rgb[0], rgb[1], rgb[2])
                        c.keep()
                    }), supportsOpacity: false) { Text(verbatim: c.label) }
                    .labelsHidden()
            }
        } label: {
            Text(verbatim: c.label + (c.required ? " *" : ""))
        }
    }
}

/// A date and time picker for a wall-clock value `YYYY-MM-DDTHH:MM`. It
/// reads the value as a time in UTC and shows it in UTC, so it never
/// shifts it; the server converts it in the user's zone. A value in
/// another form stays a text field, so it is not lost.
struct DatetimeControl: View {
    let c: InputControl
    @Environment(\.halyardStrings) private var strings

    private nonisolated static let utc = TimeZone(identifier: "UTC")!

    nonisolated static func parse(_ s: String) -> Date? {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = utc
        f.dateFormat = "yyyy-MM-dd'T'HH:mm"
        guard s.utf8.count == 16, let d = f.date(from: s), f.string(from: d) == s else { return nil }
        return d
    }

    nonisolated static func format(_ d: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = utc
        f.dateFormat = "yyyy-MM-dd'T'HH:mm"
        return f.string(from: d)
    }

    var body: some View {
        let label = Text(verbatim: c.label + (c.required ? " *" : ""))
        let text = c.value.wrappedValue
        if c.props.value.isEmpty || Self.parse(c.props.value) != nil {
            if let date = Self.parse(text) {
                HStack {
                    DatePicker(selection: Binding(get: { date }, set: { c.value.wrappedValue = Self.format($0); c.keep() }),
                               displayedComponents: [.date, .hourAndMinute]) { label }
                        .environment(\.timeZone, Self.utc)
                    if !c.required {
                        Button {
                            c.value.wrappedValue = ""
                            c.keep()
                        } label: {
                            Image(systemName: "xmark.circle.fill").accessibilityLabel(strings(.clear))
                        }
                        .buttonStyle(.borderless).foregroundStyle(.secondary)
                    }
                }
            } else {
                LabeledContent {
                    Button(strings(.add)) {
                        // The current time on the clock of the user's zone, to the minute.
                        var cal = Calendar(identifier: .gregorian)
                        cal.timeZone = strings.timeZone
                        let p = cal.dateComponents([.year, .month, .day, .hour, .minute], from: Date())
                        var utcCal = Calendar(identifier: .gregorian)
                        utcCal.timeZone = Self.utc
                        if let d = utcCal.date(from: p) {
                            c.value.wrappedValue = Self.format(d)
                            c.keep()
                        }
                    }
                } label: {
                    label
                }
            }
        } else {
            c.textField(TextField(text: c.value, prompt: Text(verbatim: "YYYY-MM-DDTHH:MM")) { label })
        }
    }
}

/// Reads a radio value (vocabulary 18): a choice value, or "" when the
/// value is not one. Spaces around the value are ignored.
func parseRadio(_ value: String, choices: [String]) -> String {
    let v = value.trimmingCharacters(in: .whitespacesAndNewlines)
    return choices.contains(v) ? v : ""
}

/// The most entries of a verdict@1 a client reads (vocabulary 13).
let maxVerdictMarks = 200

/// Whether a choice is right or wrong (verdict@1, vocabulary 8.3).
enum Verdict: String, Sendable {
    case correct, incorrect
}

/// The marks of the first verdict@1 in decor (vocabulary 8.3), by choice
/// value: of its first 200 entries, the first per key whose key is one of
/// choices. An entry with an unknown mark is ignored.
func verdictMarks(_ decor: [Decorated], choices: [String]) -> [String: Verdict] {
    guard let d = decor.first(where: { $0.name == Components.VerdictV1.typeName }) else { return [:] }
    var out: [String: Verdict] = [:]
    for m in d.props["marks"].list.prefix(maxVerdictMarks) {
        let o = Optional(m).object
        let key = o["key"].string
        guard out[key] == nil, choices.contains(key), let v = Verdict(rawValue: o["mark"].string) else { continue }
        out[key] = v
    }
    return out
}

/// Every choice of a radio input in a row of its own, so all are in view.
/// A tap chooses the row, sets the value and keeps the input (core 6.5.4).
/// A read-only radio shows the same rows with the chosen one marked, and
/// none can be tapped. verdict@1 on the input marks choices as right or
/// wrong (vocabulary 8.3).
struct RadioControl: View {
    let c: InputControl
    @Environment(\.halyardStrings) private var strings

    var body: some View {
        let choices = c.props.choices
        let current = parseRadio(c.value.wrappedValue, choices: choices.map(\.value))
        let marks = verdictMarks(c.decor, choices: choices.map(\.value))
        VStack(alignment: .leading, spacing: 6) {
            if !c.labelHidden {
                Text(verbatim: c.label + (c.required && !c.readonly ? " *" : "")).accessibilityHidden(true)
            }
            ForEach(Array(choices.enumerated()), id: \.offset) { _, x in
                let chosen = x.value == current
                let verdict = marks[x.value]
                if c.readonly {
                    RadioRow(label: x.label, chosen: chosen, verdict: verdict)
                        .accessibilityElement(children: .combine)
                        .accessibilityValue(Text(verbatim: verdict.map(verdictText) ?? ""))
                        .accessibilityAddTraits(chosen ? .isSelected : [])
                } else {
                    Button {
                        c.value.wrappedValue = x.value
                        c.keep()
                    } label: {
                        RadioRow(label: x.label, chosen: chosen, verdict: verdict)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(verbatim: x.label))
                    .accessibilityValue(Text(verbatim: verdict.map(verdictText) ?? ""))
                    .accessibilityAddTraits(chosen ? .isSelected : [])
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: c.label))
    }

    private func verdictText(_ v: Verdict) -> String {
        strings(v == .correct ? .radioCorrect : .radioIncorrect)
    }
}

/// One choice of a radio: the indicator and the label in a bordered row.
/// A choice marked by verdict@1 is tinted and ends in a symbol that shows
/// without colour too.
private struct RadioRow: View {
    @Environment(\.halyardAccent) private var accent
    let label: String
    let chosen: Bool
    var verdict: Verdict?
    @Environment(\.halyardPalette) private var palette

    var body: some View {
        let tone = verdict.map { palette.tone($0 == .correct ? .success : .danger) }
        let edge = tone?.mark ?? (chosen ? accent : Color.secondary.opacity(0.35))
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Image(systemName: chosen ? "largecircle.fill.circle" : "circle")
                .foregroundStyle(chosen ? accent : Color.secondary)
                .accessibilityHidden(true)
            Text(verbatim: label).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if let verdict, let tone {
                Image(systemName: verdict == .correct ? "checkmark.circle.fill" : "xmark.circle.fill")
                    .foregroundStyle(tone.mark)
                    .accessibilityHidden(true)
            }
        }
        .padding(.vertical, 10)
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(tone?.background ?? Color.clear, in: RoundedRectangle(cornerRadius: 8))
        .contentShape(Rectangle())
        .overlay(RoundedRectangle(cornerRadius: 8).stroke(edge, lineWidth: chosen && verdict != nil ? 2 : 1))
    }
}
