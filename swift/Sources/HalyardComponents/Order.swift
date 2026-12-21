import Foundation
import Halyard
import HalyardUI
import SwiftUI

/// Reads an order value (vocabulary 18): choice values joined by ",", spaces
/// around each ignored. A value that is not a choice, or that comes again,
/// is left out, so the control only shows choices, each once.
func parseOrder(_ value: String, choices: [String]) -> [String] {
    let known = Set(choices)
    var seen = Set<String>()
    return value.components(separatedBy: ",")
        .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        .filter { !$0.isEmpty && known.contains($0) && seen.insert($0).inserted }
}

/// A button of an order input: a choice to place or a placed one, by value.
enum OrderSlot: Hashable {
    case pool(String), placed(String)

    /// The button that gets focus when this one leaves its list: the next in
    /// the same list, else the one before it, else the last of the other
    /// list. pool and placed are the lists after the change.
    func next(at: Int, pool: [String], placed: [String]) -> OrderSlot? {
        let first: [OrderSlot], other: [OrderSlot]
        switch self {
        case .pool: (first, other) = (pool.map(OrderSlot.pool), placed.map(OrderSlot.placed))
        case .placed: (first, other) = (placed.map(OrderSlot.placed), pool.map(OrderSlot.pool))
        }
        return first.isEmpty ? other.last : first[min(at, first.count - 1)]
    }
}

/// The control of an order input: the placed choices as a numbered list, and
/// the choices still to place as buttons under it. A tap on a choice to
/// place adds it at the end; a tap on a placed one takes it back. Every
/// change sets the value and keeps the input (core 6.5.4). Focus stays in
/// the same list where it can. A read-only order shows the placed choices,
/// numbered, with no buttons.
struct OrderControl: View {
    let c: InputControl
    @Environment(\.halyardStrings) private var strings
    /// The button with VoiceOver focus, and the one with keyboard focus.
    @AccessibilityFocusState private var spoken: OrderSlot?
    @FocusState private var focused: OrderSlot?

    /// The placed choice values, read from the input's value each time, so
    /// two quick taps both count.
    var placed: [String] { parseOrder(c.value.wrappedValue, choices: c.props.choices.map(\.value)) }

    /// The choices still to place, in the server's order, each value once.
    func pool(_ placed: [String]) -> [Baseline.Choice] {
        var out = Set(placed)
        return c.props.choices.filter { !$0.value.isEmpty && out.insert($0.value).inserted }
    }

    /// Places the choice at slot at the end, or takes it back.
    func tap(_ slot: OrderSlot) {
        guard !c.readonly else { return }
        var now = placed
        let at: Int
        switch slot {
        case .pool(let v):
            guard let i = pool(now).firstIndex(where: { $0.value == v }) else { return }
            at = i
            now.append(v)
        case .placed(let v):
            guard let i = now.firstIndex(of: v) else { return }
            at = i
            now.remove(at: i)
        }
        c.value.wrappedValue = now.joined(separator: ",")
        c.keep()
        let next = slot.next(at: at, pool: pool(now).map(\.value), placed: now)
        if spoken != nil { spoken = next }
        if focused != nil { focused = next }
    }

    var body: some View {
        let placed = placed
        let pool = pool(placed)
        let labels = Dictionary(c.props.choices.map { ($0.value, $0.label) }, uniquingKeysWith: { a, _ in a })
        VStack(alignment: .leading, spacing: 6) {
            if !c.labelHidden {
                Text(verbatim: c.label + (c.required && !c.readonly ? " *" : "")).accessibilityHidden(true)
            }
            head(.orderPlaced)
            if placed.isEmpty { note(.orderNone) }
            ForEach(Array(placed.enumerated()), id: \.element) { i, v in
                let label = labels[v] ?? v
                if c.readonly {
                    OrderRow(label: label, number: i + 1)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(Text(verbatim: "\(i + 1). \(label)"))
                } else {
                    button(.placed(v), strings.orderRemove(label, i + 1)) { OrderRow(label: label, number: i + 1) }
                }
            }
            if !c.readonly {
                head(.orderPool).padding(.top, 6)
                if pool.isEmpty { note(.orderAll) }
                ForEach(pool, id: \.value) { x in
                    button(.pool(x.value), strings.orderAdd(x.label)) { OrderRow(label: x.label, number: nil) }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: c.label))
    }

    private func button(_ slot: OrderSlot, _ name: String, @ViewBuilder label: () -> OrderRow) -> some View {
        Button { tap(slot) } label: { label() }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(verbatim: name))
            .accessibilityFocused($spoken, equals: slot)
            .focused($focused, equals: slot)
    }

    private func head(_ m: CMsg) -> some View {
        Text(verbatim: strings(m)).font(.caption).foregroundStyle(.secondary).accessibilityAddTraits(.isHeader)
    }

    private func note(_ m: CMsg) -> some View {
        Text(verbatim: strings(m)).font(.subheadline).foregroundStyle(.secondary)
    }
}

/// One choice of an order input in a bordered row: a placed one with its
/// number, one still to place with a dashed border.
struct OrderRow: View {
    @Environment(\.halyardAccent) private var accent
    let label: String
    /// The place in the order, or nil for a choice still to place.
    let number: Int?
    @ScaledMetric(relativeTo: .body) private var badge: CGFloat = 24

    var body: some View {
        HStack(spacing: 10) {
            if let number {
                Text(verbatim: "\(number)")
                    .font(.footnote.weight(.semibold).monospacedDigit())
                    .foregroundStyle(.white)
                    .padding(.horizontal, 4)
                    .frame(minWidth: badge, minHeight: badge)
                    .background(accent, in: Capsule())
            }
            Text(verbatim: label).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
        .overlay {
            RoundedRectangle(cornerRadius: 8)
                .strokeBorder(Color.secondary.opacity(number == nil ? 0.6 : 0.35),
                              style: StrokeStyle(lineWidth: 1, dash: number == nil ? [4, 3] : []))
        }
    }
}
