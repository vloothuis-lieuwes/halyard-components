import Halyard
import HalyardUI
import SwiftUI

/// The page form a thread draws as its composer (vocabulary section 5.1):
/// one longtext input and a submit form action of weight main.
struct Composer {
    let form: ID
    let input: Block
    let action: Action
}

/// The composer of a thread page, if it has one.
@MainActor
func composer<P>(_ item: LensItem<P>) -> Composer? {
    for n in item.root.children where isPageForm(n) {
        guard let m = n.markup else { continue }
        let inputs = formInputs(n)
        guard inputs.count == 1, inputs[0].type == "longtext",
            let input = allBlocks(n).first(where: { $0.id == inputs[0].id }),
            let a = item.formActions(m.id).first(where: { $0.kind == "submit" && $0.weight == "main" })
        else { continue }
        return Composer(form: m.id, input: input, action: a)
    }
    return nil
}

/// The page form the thread lens draws itself, so it stays in the lens's root.
@MainActor
func composerKeep<P>(_ item: LensItem<P>) -> Set<ID> {
    composer(item).map { [$0.form] } ?? []
}

/// thread@1: messages oldest first, in day groups, with a composer at the
/// bottom. It shows the end first and follows new messages while the user
/// is at the end.
struct ThreadLens: View {
    let item: LensItem<Components.ThreadV1>
    @State private var atEnd = true

    var body: some View {
        let all = allBlocks(item.root)
        // The lead, such as the session's steps, stays above the conversation (vocabulary 15).
        let lead = leadOf(item.root)
        let leadIDs = Set(lead.compactMap { $0.block?.id })
        let rest = item.root.children.filter { n in n.block.map { !leadIDs.contains($0.id) } ?? true }
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 14) {
                    ForEach(Array(rest.enumerated()), id: \.offset) { _, n in
                        if isPageForm(n) {
                            EmptyView()
                        } else if let b = n.block {
                            item.view(for: b)
                        } else if let m = n.markup {
                            HStack {
                                VStack { Divider() }
                                Text(verbatim: m.name ?? "").font(.caption).foregroundStyle(.secondary).fixedSize()
                                VStack { Divider() }
                                let actions = item.markupActions(m.id)
                                if !actions.isEmpty { ActionMenu(actions: actions, subject: m.id) }
                            }
                            .reviewTarget(m.id)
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
            if let c = composer(item) {
                // The input block keeps what the user typed; the form action sends it (spec 6.5).
                HStack(alignment: .bottom) {
                    item.content(for: c.input)
                    Button {
                        item.perform(c.action, subject: c.form)
                    } label: {
                        Image(systemName: "arrow.up.circle.fill").font(.title2)
                    }
                    .buttonStyle(.borderless)
                    .keyboardShortcut(.return, modifiers: .command)
                    .accessibilityLabel(Text(verbatim: c.action.label))
                }
                .padding(10)
                .background(.bar)
            }
        }
        .safeAreaInset(edge: .top) {
            VStack(alignment: .leading, spacing: 0) {
                Notices(problems: item.problems, warnings: item.warnings)
                if !lead.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(lead.compactMap(\.block)) { b in item.view(for: b) }
                    }
                    .environment(\.viewText, true)
                    .padding(.horizontal)
                    .padding(.vertical, 10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(.bar)
                    Divider()
                }
            }
        }
    }
}
