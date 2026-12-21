@preconcurrency import ButtermilkCore
@preconcurrency import ButtermilkMarkdown
@preconcurrency import ButtermilkView
import Halyard
import HalyardUI
import SwiftUI

/*
 * The control of `longtext` inputs with `format: markdown`: Buttermilk, the
 * native port of the Milkdown editor of the web client, registered through
 * the core input hook (core 6.5).
 *
 * Safety: raw HTML shows as code text, images as placeholders (no image
 * loader, so nothing is fetched), and only http and https links are
 * links. A click on one goes to the core's openLink, which asks first.
 *
 * Writes: the control sets the input's value only for the user's edits,
 * never when it loads a value, and top-level blocks the user did not change
 * keep their original text.
 */

extension Renderers {
    /// Registers the Markdown editor for `longtext` inputs with `format: markdown`.
    mutating func addMarkdownEditor() {
        input("longtext", format: "markdown") { MarkdownEditorControl(c: $0) }
    }
}

/// The text of a Markdown input in the editor: the text it loaded or last wrote, and its document.
final class MarkdownDraft {
    static let converter = MarkdownConverter()

    let converter: MarkdownConverter
    /// The text last loaded or written.
    private(set) var text = ""
    private(set) var source: MarkdownSource?
    /// The document of text.
    private(set) var doc: ButtermilkCore.Node

    init(_ text: String = "", converter: MarkdownConverter = MarkdownDraft.converter) {
        self.converter = converter
        doc = (try? converter.parse("")) ?? converter.schema.topNodeType.createAndFill()!
        load(text)
    }

    /// Whether value is other text than the editor shows, so it must load it.
    func differs(_ value: String) -> Bool { value != text }

    /// Takes value as the text the editor shows. This is not an edit.
    func load(_ value: String) {
        text = value
        source = try? converter.parseSource(value)
        if let source { doc = source.doc } else if let d = try? converter.parse(value) { doc = d }
    }

    /// The Markdown of doc after an edit of the user, or nil when it is the text already written.
    func edited(_ doc: ButtermilkCore.Node) -> String? {
        let md = converter.serialize(doc, original: source)
        self.doc = doc
        guard md != text else { return nil }
        text = md
        return md
    }
}

/// The caret's text for suggestions (core 6.5.2), and the insertion of a pick.
enum MarkdownCaret {
    /// The text of the caret's text block up to the caret, or nil with a selection or in code.
    static func before(_ state: EditorState) -> String? {
        guard let sel = state.selection as? ButtermilkCore.TextSelection, sel.isEmpty else { return nil }
        let h = sel.resolvedHead
        guard h.parent.isTextblock, !h.parent.type.spec.code else { return nil }
        return h.parent.textBetween(0, h.parentOffset, leafText: { _ in "\u{FFFC}" })
    }

    /// Replaces from Unicode scalar start of `before` to the caret with insert. An insert that
    /// is one paragraph goes in as its inline content, anything else as plain text.
    static func replace(_ state: EditorState, start: Int, insert: String, converter: MarkdownConverter) -> ButtermilkCore.Transaction? {
        guard let before = before(state), start <= before.unicodeScalars.count else { return nil }
        let h = state.selection.resolvedHead
        var prefix = String.UnicodeScalarView()
        prefix.append(contentsOf: before.unicodeScalars.prefix(start))
        let from = h.start() + String(prefix).utf16.count
        var content = Fragment.empty
        if let p = try? converter.parse(insert), p.childCount == 1, p.child(0).type.name == "paragraph" {
            content = p.child(0).content
        } else if !insert.isEmpty {
            content = Fragment.from(state.schema.text(insert))
        }
        let tr = state.tr
        do { try tr.replaceWith(from, h.pos, content) } catch { return nil }
        _ = tr.setSelection(ButtermilkCore.TextSelection.create(tr.doc, from + content.size)).scrollIntoView()
        return History.closeHistory(tr)
    }
}

/// The editor of one Markdown input: the Buttermilk view, the draft, and the open suggestion list.
@MainActor @Observable
final class MarkdownEditorModel {
    @ObservationIgnored var control: InputControl?
    @ObservationIgnored let draft = MarkdownDraft()
    @ObservationIgnored weak var view: MarkdownTextView?
    @ObservationIgnored private var loading = false
    /// Set by a transaction that changed the document, until the change is written.
    @ObservationIgnored private var userEdit = false
    @ObservationIgnored private var typed = false
    @ObservationIgnored private(set) var plugins: [Plugin] = []

    /// The link schemes the editor makes links: those the core's openLink opens.
    nonisolated static let linkSchemes: Set<String> = ["http", "https"]

    /// The open suggestion query, its choices once fetched, and the highlighted one.
    var query: SuggestQuery?
    var choices: [SuggestChoice]?
    var at = 0

    init() {
        plugins = Self.plugins(MarkdownDraft.converter.schema, keys: Plugin(props: {
            var p = EditorProps()
            p.handleKeyDown = { [weak self] _, key in MainActor.assumeIsolated { self?.key(key) ?? false } }
            return p
        }()))
    }

    /// The editor state for the draft's document.
    func state() -> EditorState {
        // The draft's document is in the converter's schema, so this does not fail.
        try! EditorState.create(.init(doc: draft.doc, plugins: plugins))
    }

    func attach(_ v: MarkdownTextView) {
        view = v
        let core = v.core
        core.renderer.linkSchemes = Self.linkSchemes
        core.dispatchTransaction = { [weak self, weak core] tr in
            MainActor.assumeIsolated { self?.dispatching(tr) }
            core?.apply(tr)
        }
        core.onChangeObservers.append { [weak self] next, prev in
            MainActor.assumeIsolated { self?.changed(next, prev) }
        }
        core.openLink = { [weak self] url in
            MainActor.assumeIsolated { self?.control?.openLink(url.absoluteString) }
        }
        v.onFocus = { [weak self] now in
            MainActor.assumeIsolated {
                if !now { self?.close() }
                self?.control?.focusChanged(now)
            }
        }
    }

    /// Shows value when it is other text than the editor shows: the draft was dropped, cleared after a save, or the page changed.
    func show(_ value: String) {
        guard draft.differs(value) else { return }
        draft.load(value)
        close()
        guard let core = view?.core else { return }
        loading = true
        core.update(state())
        loading = false
    }

    private func dispatching(_ tr: ButtermilkCore.Transaction) {
        guard tr.docChanged else { return }
        userEdit = true
        // Only a typed character opens the suggestion list: not a paste, a drop or a pick (core 6.5.2).
        typed = tr.actionName == "Typing"
    }

    private func changed(_ next: EditorState, _ prev: EditorState) {
        guard !loading else { return }
        guard next.doc !== prev.doc, userEdit else {
            follow(next)
            return
        }
        userEdit = false
        if let md = draft.edited(next.doc) { control?.value.wrappedValue = md }
        if query != nil {
            follow(next)
        } else if typed, let s = control?.suggest, let before = MarkdownCaret.before(next), let q = s.query(before) {
            query = q
            choices = nil
            at = 0
        }
        typed = false
    }

    /// Follows the caret while the list is open: a new query fetches again; no query of the entry closes it.
    private func follow(_ state: EditorState) {
        guard let open = query else { return }
        guard let s = control?.suggest, let before = MarkdownCaret.before(state), let q = s.query(before),
              q.trigger == open.trigger, q.start == open.start else { return close() }
        if q != open { query = q }
    }

    func close() {
        query = nil
        choices = nil
    }

    func pick(_ c: SuggestChoice) {
        guard let q = query, let v = view else { return }
        close()
        if let tr = MarkdownCaret.replace(v.core.state, start: q.start, insert: c.insert, converter: draft.converter) {
            v.core.dispatch(tr)
        }
        v.focusEditor()
    }

    /// The keys the control handles before the editor's own: the list, Command-Return, Escape and Tab.
    private func key(_ k: ButtermilkCore.KeyPress) -> Bool {
        if query != nil, k.modifiers.isEmpty {
            let n = choices?.count ?? 0
            switch k.key {
            case "ArrowDown", "ArrowUp":
                at = max(0, min(n - 1, at + (k.key == "ArrowDown" ? 1 : -1)))
                return true
            case "Enter", "Tab":
                guard n > 0, let c = choices?[at] else { break }
                pick(c)
                return true
            case "Escape":
                // Closes the list and does nothing else, such as dropping the draft (core 6.5.4).
                close()
                return true
            default:
                break
            }
        }
        switch (k.key, k.modifiers) {
        case ("Enter", [.command]):
            control?.enter()
            return true
        case ("Escape", []):
            return control?.dropDraft() ?? false
        case ("Tab", []), ("Tab", [.shift]):
            return tab(back: k.modifiers.contains(.shift))
        default:
            return false
        }
    }

    /// Tab moves a list item in or out, else moves the focus on macOS, so the editor is no keyboard trap.
    private func tab(back: Bool) -> Bool {
        guard let v = view, let item = draft.converter.schema.nodes["list_item"] else { return false }
        let command = back ? ListCommands.liftListItem(item) : ListCommands.sinkListItem(item)
        if v.core.run(command) { return true }
        #if os(macOS)
        if back { v.window?.selectPreviousKeyView(v) } else { v.window?.selectNextKeyView(v) }
        return true
        #else
        return false
        #endif
    }

    /// The editor's plugins: the control's keys first, then history, Markdown keys and input rules.
    static func plugins(_ s: Schema, keys: Plugin) -> [Plugin] {
        let n = s.nodes, m = s.marks
        var rules: [InputRule] = []
        if let h = n["heading"] {
            rules.append(InputRules.textblockTypeRule("^(#{1,6})\\s$", h, attrs: { ["level": .number(Double($0[1]!.count))] }))
        }
        if let q = n["blockquote"] { rules.append(InputRules.wrappingRule("^\\s*>\\s$", q)) }
        if let b = n["bullet_list"] { rules.append(InputRules.wrappingRule("^\\s*([-+*])\\s$", b)) }
        if let o = n["ordered_list"] {
            rules.append(InputRules.wrappingRule("^(\\d+)\\.\\s$", o, attrs: { ["order": .number(Double($0[1]!) ?? 1)] }))
        }
        if let c = n["code_block"] { rules.append(InputRules.textblockTypeRule("^```$", c)) }
        var bindings: [String: Command] = [
            "Mod-z": History.undo, "Shift-Mod-z": History.redo, "Mod-y": History.redo,
            "Backspace": InputRules.undoInputRule,
        ]
        if let x = m["strong"] { bindings["Mod-b"] = Commands.toggleMark(x) }
        if let x = m["em"] { bindings["Mod-i"] = Commands.toggleMark(x) }
        if let x = m["code"] { bindings["Mod-e"] = Commands.toggleMark(x) }
        if let item = n["list_item"] { bindings["Enter"] = ListCommands.splitListItem(item) }
        return [keys, InputRules.plugin(rules), History.plugin(), Keymap.plugin(bindings), Tables.editing(), GapCursor.plugin()]
    }
}

/// The Buttermilk text view, reporting focus to the control.
final class MarkdownTextView: ButtermilkTextView {
    var onFocus: ((Bool) -> Void)?

    override func becomeFirstResponder() -> Bool {
        let ok = super.becomeFirstResponder()
        if ok { onFocus?(true) }
        return ok
    }

    override func resignFirstResponder() -> Bool {
        let ok = super.resignFirstResponder()
        if ok { onFocus?(false) }
        return ok
    }

    func focusEditor() {
        #if os(macOS)
        window?.makeFirstResponder(self)
        #else
        _ = becomeFirstResponder()
        #endif
    }
}

#if os(macOS)
private struct MarkdownTextEditor: NSViewRepresentable {
    let model: MarkdownEditorModel
    let c: InputControl

    func makeNSView(context: Context) -> NSScrollView {
        model.control = c
        model.draft.load(c.value.wrappedValue)
        let v = MarkdownTextView(state: model.state())
        v.setAccessibilityLabel(c.label)
        model.attach(v)
        let scroll = NSScrollView()
        scroll.hasVerticalScroller = true
        scroll.drawsBackground = false
        v.drawsBackground = false
        v.minSize = .zero
        v.maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: .greatestFiniteMagnitude)
        v.isHorizontallyResizable = false
        scroll.documentView = v
        return scroll
    }

    func updateNSView(_ view: NSScrollView, context: Context) {
        model.control = c
        model.show(c.value.wrappedValue)
    }
}
#else
private struct MarkdownTextEditor: UIViewRepresentable {
    let model: MarkdownEditorModel
    let c: InputControl

    func makeUIView(context: Context) -> MarkdownTextView {
        model.control = c
        model.draft.load(c.value.wrappedValue)
        let v = MarkdownTextView(state: model.state())
        v.backgroundColor = .clear
        v.accessibilityLabel = c.label
        model.attach(v)
        return v
    }

    func updateUIView(_ view: MarkdownTextView, context: Context) {
        model.control = c
        model.show(c.value.wrappedValue)
    }
}
#endif

/// A Markdown input: its label, the Preview toggle, and the editor with its suggestion list.
struct MarkdownEditorControl: View {
    let c: InputControl
    @Environment(\.halyardStrings) private var strings
    @State private var model = MarkdownEditorModel()

    var body: some View {
        VStack(alignment: .leading) {
            HStack {
                if !c.labelHidden { Text(verbatim: c.label + (c.required ? " *" : "")) }
                Spacer()
                if let preview = c.preview {
                    Toggle(strings(.preview), isOn: preview).toggleStyle(.button).controlSize(.small)
                }
            }
            if c.preview?.wrappedValue == true {
                MarkdownView(c.value.wrappedValue)
            } else {
                MarkdownTextEditor(model: model, c: c)
                    .frame(minHeight: 120, maxHeight: 320)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(.separator))
                if let q = model.query, let s = c.suggest {
                    SuggestionList(model: model)
                        .task(id: q) {
                            guard let got = await s.choices(q), model.query == q else { return }
                            model.choices = got
                            model.at = 0
                        }
                }
            }
        }
    }
}

/// The suggestions for the open query. A tap picks one; the editor keeps the focus.
private struct SuggestionList: View {
    @Environment(\.halyardAccent) private var accent
    let model: MarkdownEditorModel
    @Environment(\.halyardStrings) private var strings

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let choices = model.choices {
                if choices.isEmpty {
                    Text(verbatim: strings(.nothingFound)).font(.caption).foregroundStyle(.secondary).padding(6)
                }
                ForEach(Array(choices.enumerated()), id: \.offset) { i, choice in
                    Button { model.pick(choice) } label: {
                        Text(verbatim: choice.label).frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 4).padding(.horizontal, 6)
                            .background(i == model.at ? accent.opacity(0.15) : .clear)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .focusable(false)
                }
            } else {
                ProgressView().controlSize(.small).padding(6)
            }
        }
        .background(RoundedRectangle(cornerRadius: 6).stroke(.separator))
    }
}
