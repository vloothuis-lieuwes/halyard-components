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

/// The rows of a steps@1: the first 50 steps, in order (vocabulary 11.7).
func stepRows(_ p: Components.StepsV1) -> [StepRow] {
    p.steps.prefix(maxSteps).enumerated().map { i, s in
        StepRow(
            label: s.label, state: s.state,
            mark: s.state == .done ? "✓" : p.numbered ? "\(i + 1)" : "",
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
        let numbered = item.props.numbered
        if !item.props.phases.isEmpty {
            ScrollView(.horizontal) {
                HStack {
                    ForEach(Array(item.props.phases.prefix(maxSteps).enumerated()), id: \.offset) { i, phase in
                        step(StepRow(label: phase.label, state: phase.state, mark: phase.state == .done ? "✓" : String(i + 1),
                                     path: validPath(phase.path) ? phase.path : nil), numbered: true)
                    }
                }
            }
        }
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 6) {
                label
                ForEach(Array(rows.enumerated()), id: \.offset) { i, r in
                    if i > 0 { Rectangle().fill(.tertiary).frame(width: 16, height: 1) }
                    step(r, numbered: numbered)
                }
            }
            VStack(alignment: .leading, spacing: 6) {
                label
                ForEach(Array(rows.enumerated()), id: \.offset) { _, r in step(r, numbered: numbered) }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityName(item.name)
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
                Circle().fill(palette.tone(.success).background)
                    .overlay(Circle().strokeBorder(palette.tone(.success).mark))
            case .current:
                Circle().fill(Color.accentColor)
            case .next:
                Circle().strokeBorder(Color.accentColor, style: StrokeStyle(lineWidth: 1.5, dash: [3, 2]))
            case .todo:
                Circle().strokeBorder(.tertiary, lineWidth: 1.5)
            }
            if big {
                Text(verbatim: row.mark)
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(row.state == .done ? palette.tone(.success).text
                        : row.state == .current ? Color.white : Color.secondary)
            }
        }
        .frame(width: size, height: size)
    }
}
