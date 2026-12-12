import Halyard
import HalyardUI
import SwiftUI

// Inline edits (vocabulary section 5.2): a field action of kind submit with
// `props.edit` draws its table cell as an input. A keep sends the action
// with `values.value`.

/// The most choices an inline edit keeps (vocabulary section 13).
let maxEditChoices = 200

/// The inline edit of field action a, or nil when the client draws the
/// plain field action: a is not a field action of kind submit, `props.edit`
/// is not an object, the input is unknown, a choice has no choices, or a has
/// a confirm question. A missing input reads as text.
func actionEdit(_ a: Action) -> Components.Edit? {
    guard a.kind == "submit", a.scope.level == "field", (a.confirm ?? "").isEmpty,
        let raw = a.props?["edit"]?.objectValue
    else { return nil }
    if let input = raw["input"] {
        guard let s = input.stringValue, Components.Edit.InputValue(rawValue: s) != nil else { return nil }
    }
    var e = Components.Edit(raw)
    if e.choices.count > maxEditChoices { e.choices = Array(e.choices.prefix(maxEditChoices)) }
    if e.input == .choice, e.choices.isEmpty { return nil }
    return e
}

/// The value an inline edit starts from for field f: its raw value (with
/// its kind), else its display value. For a choice or boolean, the value of
/// the first choice whose value equals raw, else whose label equals the
/// field value, else whose value equals it.
func editStart(_ e: Components.Edit, _ f: Baseline.Field?) -> String {
    let raw = f.map { $0.kind == .x ? "" : $0.raw } ?? ""
    let value = f?.value ?? ""
    let v = raw.isEmpty ? value : raw
    guard e.input == .choice || e.input == .boolean else { return v }
    let c = (raw.isEmpty ? nil : e.choices.first { $0.value == raw })
        ?? e.choices.first { $0.label == value } ?? e.choices.first { $0.value == value }
    return c?.value ?? v
}

/// The problem with number v under the hints of e (core 6.5.3), or nil. An
/// empty value and a hint that is not a number pass.
func numberProblem(_ e: Components.Edit, _ v: String, _ strings: UIStrings) -> String? {
    guard e.input == .number, !v.isEmpty else { return nil }
    guard let n = Double(v), n.isFinite else { return strings(.enterNumber) }
    let min = Double(e.min), max = Double(e.max), step = Double(e.step)
    if let min, n < min { return strings.atLeast(e.min) }
    if let max, n > max { return strings.atMost(e.max) }
    if let step, step > 0 {
        let k = (n - (min ?? 0)) / step
        if abs(k - k.rounded()) > 1e-9 { return strings.steps(e.step) }
    }
    return nil
}

/// Where a kept inline edit stands: saving until the outcome, then saved
/// or failed.
enum EditState: Equatable {
    case idle, saving, saved, failed

    /// The state after an outcome: stored is saved; refused, or nothing
    /// sent or answered, is failed; anything else (such as needs_input,
    /// which the app asks for) is idle.
    init(_ out: Outcome?) {
        switch out?.outcome {
        case "stored": self = .saved
        case nil, "refused": self = .failed
        default: self = .idle
        }
    }
}

/// A table cell drawn as an inline edit. Text, number and date keep on
/// Return or on leaving the field, a choice on a pick, a boolean on each
/// toggle (core 6.5.4); typing alone never sends. Escape drops the draft.
/// While the submit waits the cell says it is saving, then saved, or not
/// saved with the refusal's problems under the cell, keeping the value sent.
struct InlineEditCell: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<Components.TableV1>
    let row: TableRowModel
    let column: Components.Column
    let action: Action
    let edit: Components.Edit
    @State private var draft: String?
    @State private var hint: String?
    /// The last value this cell sent, so a refusal at /values/value shows here.
    @State private var sent: String?
    @State private var state = EditState.idle
    @FocusState private var focused: Bool

    private var start: String { editStart(edit, row.cell(column.field)) }
    private var label: String { "\(strings.itemName(row.block.name)) \(column.label.isEmpty ? column.field : column.label)" }

    /// The refused problems about this cell (vocabulary section 5.2).
    private var problems: [Problem] {
        item.problems.filter {
            $0.subject == row.id && ($0.path == "/fields/\(column.field)" || (sent != nil && $0.path == "/values/value"))
        }
    }

    private var failed: Bool { sent != nil && (state == .failed || !problems.isEmpty) }
    /// The draft, else the value sent while it saves or when it failed, else the confirmed value.
    private var shown: String { draft ?? ((failed || state == .saving) ? sent ?? start : start) }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                control
                if failed {
                    Image(systemName: "exclamationmark.triangle")
                        .foregroundStyle(.red)
                        .accessibilityLabel(Text(verbatim: strings(.notSaved)))
                } else if state == .saving {
                    ProgressView().controlSize(.mini)
                        .accessibilityLabel(Text(verbatim: strings(.saving)))
                } else if state == .saved {
                    Image(systemName: "checkmark")
                        .foregroundStyle(.secondary)
                        .accessibilityLabel(Text(verbatim: strings(.saved)))
                }
            }
            ForEach(Array(((hint.map { [$0] } ?? []) + problems.map { $0.detail ?? $0.code }).enumerated()), id: \.offset) { _, p in
                Text(verbatim: p).font(.caption).foregroundStyle(.red)
            }
        }
    }

    @ViewBuilder private var control: some View {
        switch edit.input {
        case .boolean:
            Toggle(isOn: Binding(get: { shown == "true" }, set: { set($0 ? "true" : "false") })) { Text(verbatim: label) }
                .labelsHidden()
                .accessibilityLabel(Text(verbatim: label))
        case .choice:
            Picker(selection: Binding(get: { shown }, set: { set($0) })) {
                if !edit.choices.contains(where: { $0.value == shown }) { Text(verbatim: shown).tag(shown) }
                ForEach(Array(edit.choices.enumerated()), id: \.offset) { _, c in
                    Text(verbatim: c.label.isEmpty ? c.value : c.label).tag(c.value)
                }
            } label: {
                Text(verbatim: label)
            }
            .labelsHidden()
            .accessibilityLabel(Text(verbatim: label))
        default:
            TextField(text: Binding(get: { shown }, set: { draft = $0; hint = nil })) { Text(verbatim: label) }
                .textFieldStyle(.plain)
                .multilineTextAlignment(column.align == .end ? .trailing : .leading)
                .focused($focused)
                .onSubmit { keep() }
                .onChange(of: focused) { _, on in if !on { keep() } }
                .onKeyPress(.escape) {
                    guard draft != nil else { return .ignored }
                    draft = nil
                    hint = nil
                    return .handled
                }
                .accessibilityLabel(Text(verbatim: label))
        }
    }

    /// A pick or a toggle: kept at once.
    private func set(_ v: String) {
        draft = v
        keep()
    }

    /// Keeps the draft: sends it when it differs from the confirmed value
    /// and passes the hints. Core 6.7 `set` shows it until the outcome.
    private func keep() {
        guard var v = draft else { return }
        if edit.input == .number { v = v.trimmingCharacters(in: .whitespaces) }
        if v == start, !failed {
            draft = nil
            hint = nil
            return
        }
        if let p = numberProblem(edit, v, strings) {
            hint = p
            return
        }
        hint = nil
        draft = nil
        sent = v
        state = .saving
        let item = item, action = action, subject = row.id, field = ID(column.field)
        Task { @MainActor in
            let out = await item.submit(action, subject: subject, field: field, values: ["value": .string(v)])
            // A newer keep of this cell owns the state.
            if sent == v, state == .saving { state = EditState(out) }
        }
    }
}
