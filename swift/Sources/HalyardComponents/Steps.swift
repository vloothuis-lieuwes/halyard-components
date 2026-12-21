import Halyard
import HalyardUI
import SwiftUI

/// One step of a steps@1 as drawn: its state, the text in its marker and
/// the path it opens, if any.
struct StepRow: Equatable {
    let label: String
    let state: Components.Step.StateValue
    /// A tick for a done step, the number when the block is numbered, else empty.
    let mark: String
    /// The path the step opens, or nil when it is empty or breaks the core 10.1 path rules.
    let path: String?
}

/// The most steps a block draws (vocabulary 13).
let maxSteps = 50

/// The current phase of a steps@1: the first phase with state current, its
/// number from 1, and the phase after it when that has a valid path
/// (vocabulary 11.11).
struct CurrentPhase: Equatable {
    let number: Int
    let label: String
    let after: StepRow?
}

/// The current phase of p, or nil when no phase among the first 50 is current.
func currentPhase(_ p: Components.StepsV1) -> CurrentPhase? {
    let phases = Array(p.phases.prefix(maxSteps))
    guard let i = phases.firstIndex(where: { $0.state == .current }) else { return nil }
    var after: StepRow?
    if i + 1 < phases.count, !phases[i + 1].path.isEmpty, validPath(phases[i + 1].path) {
        let a = phases[i + 1]
        after = StepRow(label: a.label, state: a.state, mark: "", path: a.path)
    }
    return CurrentPhase(number: i + 1, label: phases[i].label, after: after)
}

/// The rows of a steps@1: the first 50 steps, in order (vocabulary 11.7).
/// With phases the steps are numbered within the current phase, such as 2.3.
func stepRows(_ p: Components.StepsV1) -> [StepRow] {
    let phased = !p.phases.isEmpty
    let prefix = currentPhase(p).map { "\($0.number)." } ?? ""
    return p.steps.prefix(maxSteps).enumerated().map { i, s in
        StepRow(
            label: s.label, state: s.state,
            mark: s.state == .done ? "✓" : p.numbered || phased ? "\(prefix)\(i + 1)" : "",
            path: !s.path.isEmpty && validPath(s.path) ? s.path : nil)
    }
}

/// steps@1: the steps in a row, or in a column when the row does not fit.
/// A done step has a tick, the current one is emphasised, a next step has a
/// dashed marker. A step with a path is a button that opens it.
struct StepsView: View {
    @Environment(\.halyardStrings) private var strings
    let item: BlockItem<Components.StepsV1>

    var body: some View {
        let rows = stepRows(item.props)
        let phased = !item.props.phases.isEmpty
        let numbered = item.props.numbered || phased
        let phase = currentPhase(item.props)
        if phased {
            ScrollView(.horizontal) {
                HStack {
                    ForEach(Array(item.props.phases.prefix(maxSteps).enumerated()), id: \.offset) { i, phase in
                        step(StepRow(label: phase.label, state: phase.state, mark: phase.state == .done ? "✓" : String(i + 1),
                                     path: validPath(phase.path) ? phase.path : nil), numbered: true)
                    }
                }
            }
            .accessibilityElement(children: .contain)
            .accessibilityLabel(Text(verbatim: strings.phases))
        }
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 6) {
                label
                lead(phase)
                ForEach(Array(rows.enumerated()), id: \.offset) { i, r in
                    if i > 0 { Rectangle().fill(.tertiary).frame(width: 16, height: 1) }
                    step(r, numbered: numbered)
                }
                after(phase)
            }
            VStack(alignment: .leading, spacing: 6) {
                label
                lead(phase)
                ForEach(Array(rows.enumerated()), id: \.offset) { _, r in step(r, numbered: numbered) }
                after(phase)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityName(phase.map { strings.phaseSteps($0.number, $0.label) } ?? item.name)
    }

    /// "Phase 2 · Meet" before the steps of the current phase. The row's
    /// accessibility name says the same, so it is hidden there.
    @ViewBuilder private func lead(_ phase: CurrentPhase?) -> some View {
        if let phase {
            Text(verbatim: strings.phaseLead(phase.number, phase.label))
                .font(.caption.weight(.semibold)).foregroundStyle(.secondary).accessibilityHidden(true)
        }
    }

    /// "Next: Act →", a button that opens the phase after the current one.
    @ViewBuilder private func after(_ phase: CurrentPhase?) -> some View {
        if let next = phase?.after, let path = next.path {
            Button { item.open(path) } label: {
                Text(verbatim: strings.phaseAfter(next.label) + " →")
            }
            .buttonStyle(.plain).font(.caption).foregroundStyle(.secondary)
            .accessibilityLabel(Text(verbatim: strings.phaseAfter(next.label)))
        }
    }

    @ViewBuilder private var label: some View {
        if let l = item.block.label, !l.isEmpty {
            Text(verbatim: l).font(.caption).foregroundStyle(.secondary).accessibilityHidden(true)
        }
    }

    @ViewBuilder private func step(_ r: StepRow, numbered: Bool) -> some View {
        let chip = StepChip(row: r, numbered: numbered)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: r.label))
            .accessibilityValue(Text(verbatim: value(r.state)))
            .accessibilityAddTraits(r.state == .current ? .isSelected : [])
        if let path = r.path {
            Button { item.open(path) } label: { chip }.buttonStyle(.plain)
        } else {
            chip
        }
    }

    private func value(_ s: Components.Step.StateValue) -> String {
        switch s {
        case .done: strings(.stepDone)
        case .current: strings(.stepCurrent)
        case .next: strings(.stepNext)
        case .todo: ""
        }
    }
}

/// The marker and label of one step.
private struct StepChip: View {
    @Environment(\.halyardAccent) private var accent
    @Environment(\.halyardPalette) private var palette
    let row: StepRow
    let numbered: Bool

    var body: some View {
        HStack(spacing: 6) {
            marker
            Text(verbatim: row.label)
                .font(.callout.weight(row.state == .current ? .semibold : .regular))
                .foregroundStyle(row.state == .todo ? .secondary : .primary)
        }
        .contentShape(Rectangle())
    }

    private var marker: some View {
        let big = numbered || row.state == .done
        let size: CGFloat = big ? 18 : 10
        return ZStack {
            switch row.state {
            case .done:
                Capsule().fill(palette.tone(.success).background)
                    .overlay(Capsule().strokeBorder(palette.tone(.success).mark))
            case .current:
                Capsule().fill(accent)
            case .next:
                Capsule().strokeBorder(accent, style: StrokeStyle(lineWidth: 1.5, dash: [3, 2]))
            case .todo:
                Capsule().strokeBorder(.tertiary, lineWidth: 1.5)
            }
            if big {
                Text(verbatim: row.mark)
                    .font(.system(size: 10, weight: .semibold))
                    .padding(.horizontal, row.mark.count > 2 ? 4 : 0)
                    .foregroundStyle(row.state == .done ? palette.tone(.success).text
                        : row.state == .current ? Color.white : Color.secondary)
            }
        }
        .frame(minWidth: size, minHeight: size, maxHeight: size)
    }
}
