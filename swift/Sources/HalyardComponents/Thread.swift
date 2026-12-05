import Halyard
import HalyardUI
import SwiftUI

/// A page action the thread draws as a composer: `main`, a submit, one longtext input.
func composerAction(_ actions: [Action]) -> Action? {
    actions.first { a in
        a.weight == "main" && a.kind == "submit" && (a.form ?? []).count == 1 && a.form?.first?.type == "longtext"
    }
}

/// thread@1: messages oldest first, in day groups, with a composer at the
/// bottom. It shows the end first and follows new messages while the user
/// is at the end.
struct ThreadLens: View {
    let item: LensItem<Components.ThreadV1>
    @State private var draft = ""
    @State private var atEnd = true

    var body: some View {
        let all = allBlocks(item.root)
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 14) {
                    ForEach(Array(item.root.children.enumerated()), id: \.offset) { _, n in
                        if let b = n.block {
                            item.view(for: b)
                        } else if let m = n.markup {
                            HStack {
                                VStack { Divider() }
                                Text(verbatim: m.name).font(.caption).foregroundStyle(.secondary).fixedSize()
                                VStack { Divider() }
                                let actions = item.markupActions(m.id)
                                if !actions.isEmpty { ActionMenu(actions: actions, subject: m.id) }
                            }
                            ForEach(blocks(n)) { b in item.view(for: b) }
                        }
                    }
                    Color.clear.frame(height: 1).id("end")
                        .onAppear { atEnd = true }
                        .onDisappear { atEnd = false }
                }
                .padding()
            }
            .onAppear { proxy.scrollTo("end", anchor: .bottom) }
            .onChange(of: all.count) { if atEnd { withAnimation { proxy.scrollTo("end", anchor: .bottom) } } }
        }
        .safeAreaInset(edge: .bottom) {
            if let a = composerAction(item.pageActions), let input = a.form?.first {
                HStack(alignment: .bottom) {
                    TextField(text: $draft, prompt: Text(verbatim: input.label), axis: .vertical) { Text(verbatim: input.label) }
                        .lineLimit(1...6)
                        .textFieldStyle(.roundedBorder)
                        .onChange(of: draft) { item.setDirty(!draft.isEmpty) }
                    Button {
                        let text = draft
                        draft = ""
                        item.setDirty(false)
                        item.perform(a, values: [input.name: .string(text)])
                    } label: {
                        Image(systemName: "arrow.up.circle.fill").font(.title2)
                    }
                    .buttonStyle(.borderless)
                    .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    .keyboardShortcut(.return, modifiers: .command)
                    .accessibilityLabel(Text(verbatim: a.label))
                }
                .padding(10)
                .background(.bar)
            }
        }
        .safeAreaInset(edge: .top) { Notices(problems: item.problems, warnings: item.warnings) }
    }
}
