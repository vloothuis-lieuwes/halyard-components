import Halyard
import HalyardUI
import SwiftUI

// The page forms a list lens (table, board, timeline) draws itself
// (vocabulary section 5.1): toolbar forms as a native toolbar, and the
// timeline's period controls.

/// A page form that offers form actions (vocabulary section 1).
struct PageForm {
    let id: ID
    let label: String
    let inputs: [FormInput]
    /// Its first `open` form action: a query form (core 6.5.1).
    let query: Action?
    /// Its first `submit` form action.
    let submit: Action?
}

/// The input type as the vocabulary reads it: an empty type is `text`, an
/// unknown type stays unknown, so the form is not a toolbar form.
func inputKind(_ i: FormInput) -> String { i.props.input.isEmpty ? "text" : i.props.input }

/// The page forms of root that offer form actions, in page order. actions
/// gives the offered markup actions of a form.
func pageForms(_ page: Page, _ root: TreeNode, actions: (ID) -> [Action]) -> [PageForm] {
    guard let r = try? Resolver(page) else { return [] }
    return root.children.compactMap { n in
        guard isPageForm(n), let m = n.markup, let inputs = r.form(m.id) else { return nil }
        let acts = actions(m.id).filter { r.isFormAction($0, m.id) }
        return PageForm(id: m.id, label: m.label ?? "", inputs: inputs,
            query: acts.first { $0.kind == "open" }, submit: acts.first { $0.kind == "submit" })
    }
}

/// The input types a toolbar draws.
private let toolbarInputs: Set<String> = ["text", "choice", "multichoice", "date", "number", "boolean"]

/// Whether f is the period controls of a calendar or timeline: a query form with `view` and `anchor` inputs.
func isPeriodForm(_ f: PageForm) -> Bool {
    let names = Set(f.inputs.map(\.name))
    return f.query != nil && names.contains("view") && names.contains("anchor")
}

/// Whether f is a toolbar form: a query form, not the period controls, with only inputs a toolbar draws.
func isToolbarForm(_ f: PageForm) -> Bool {
    f.query != nil && !isPeriodForm(f) && f.inputs.allSatisfy { toolbarInputs.contains(inputKind($0)) }
}

/// The page forms a list lens draws itself: every toolbar form, and with
/// period the period controls (timeline). Other page forms, such as a
/// table's quick add, are drawn above the lens.
func claimedForms(_ forms: [PageForm], period: Bool) -> Set<ID> {
    Set(forms.filter { isToolbarForm($0) || (period && isPeriodForm($0)) }.map(\.id))
}

/// One input of a toolbar form with the form's query action.
struct ToolbarInput: Identifiable {
    let form: ID
    let action: Action
    let input: FormInput
    var id: String { "\(form.string)\n\(input.name)" }
    var kind: String { inputKind(input) }
    var label: String { input.label.isEmpty ? input.name : input.label }
    var choices: [Baseline.Choice] { input.props.choices }

    /// The current value as a string, for text, choice, date and number inputs.
    var text: String { input.initial.stringValue ?? "" }
    /// The current values of a multichoice input.
    var values: [String] { input.props.values }
    /// The current value of a boolean input.
    var isOn: Bool { input.initial == .bool(true) }

    /// Whether the input has a value: a filter that shows as a chip.
    var isSet: Bool {
        switch kind {
        case "multichoice": !values.isEmpty
        case "boolean": isOn
        default: !text.isEmpty
        }
    }

    /// The labels of the value, for its chip.
    var valueText: String {
        func label(_ v: String) -> String { choices.first { $0.value == v }?.label ?? v }
        switch kind {
        case "multichoice": return values.map(label).joined(separator: ", ")
        case "boolean": return ""
        default: return label(text)
        }
    }

    /// Opens the form's query with value v for this input; the others keep theirs.
    func send(_ v: JSONValue) -> QueryRequest { QueryRequest(action: action, form: form, values: [input.name: v]) }

    /// A multichoice change: choice value turned on or off, the rest as they are, in choice order.
    func toggled(_ value: String, on: Bool) -> QueryRequest {
        let now = Set(values)
        return send(.array(choices.map(\.value).filter { $0 == value ? on : now.contains($0) }.map(JSONValue.string)))
    }

    /// A date input set to day.
    func day(_ d: Date) -> QueryRequest { send(.string(isoDay(d))) }

    /// The input without a value.
    func cleared() -> QueryRequest {
        switch kind {
        case "multichoice": send(.array([]))
        case "boolean": send(.bool(false))
        default: send(.string(""))
        }
    }
}

/// A query to open: a form's open action with values by input name (core 6.5.1).
struct QueryRequest {
    let action: Action
    let form: ID
    let values: [String: JSONValue]
}

/// The sort input of the toolbar forms: the first `choice` input whose
/// choice values name fields (`field` ascending, `-field` descending). With
/// fields, the table's columns, a value names a field when it is one of
/// them. Without fields, every value but the empty one must come with its
/// other direction.
func sortInput(_ forms: [PageForm], fields: [String]? = nil) -> (form: PageForm, input: FormInput)? {
    let want = fields.map(Set.init)
    for f in forms where isToolbarForm(f) {
        for i in f.inputs where inputKind(i) == "choice" {
            let values = i.props.choices.map(\.value).filter { !$0.isEmpty }
            let bare = values.map { $0.hasPrefix("-") ? String($0.dropFirst()) : $0 }
            let named = Set(bare.filter { want?.contains($0) ?? true })
            if want == nil, !values.allSatisfy({ v in values.contains(v.hasPrefix("-") ? String(v.dropFirst()) : "-" + v) }) {
                continue
            }
            if !named.isEmpty { return (f, i) }
        }
    }
    return nil
}

/// The path without its query and fragment.
func pathOnly(_ path: String) -> String {
    String(path.prefix { $0 != "?" && $0 != "#" })
}

/// The values of query param name in path, in order.
private func queryParam(_ path: String, _ name: String) -> [String] {
    parseQuery(String(path.prefix { $0 != "#" })).filter { $0.name == name }.map(\.value)
}

/// The `anchor` query param of path, or "".
func anchorOf(_ path: String) -> String { queryParam(path, "anchor").first ?? "" }

/// Whether a only reopens the page's own path with another query, such as previous and next period.
func isSamePageNav(_ a: Action, _ page: Page) -> Bool {
    guard a.kind != "submit", let to = a.to, !to.isEmpty, !to.contains("{") else { return false }
    return pathOnly(to) == pathOnly(page.path) && to != page.path
}

/// Whether a is a period step of a timeline: a same-page link whose target
/// carries an `anchor` query param, or, when the page has a period form, one
/// that changes only `anchor` and `view`.
func isPeriodStep(_ a: Action, _ page: Page, _ forms: [PageForm]) -> Bool {
    guard isSamePageNav(a, page), let to = a.to else { return false }
    if !queryParam(to, "anchor").isEmpty { return true }
    guard forms.contains(where: isPeriodForm) else { return false }
    let names = Set(parseQuery(to).map(\.name) + parseQuery(page.path).map(\.name))
    let changed = names.filter { queryParam(to, $0) != queryParam(page.path, $0) }
    return !changed.isEmpty && changed.allSatisfy { $0 == "anchor" || $0 == "view" }
}

/// The period controls of a timeline: the previous and next period page
/// actions, and the period form's today and view picker.
struct PeriodControls {
    let form: PageForm?
    let previous: Action?
    let next: Action?
    /// The view shown: the page query's `view`, else the view input's value.
    let mode: String
    let modes: [Baseline.Choice]
    /// The page query's anchor, "" for today.
    let here: String

    init?(page: Page, forms: [PageForm], pageActions: [Action]) {
        form = forms.first(where: isPeriodForm)
        let steps = pageActions.filter { $0.scope.level == "page" && isPeriodStep($0, page, forms) }
        let here = anchorOf(page.path)
        self.here = here
        let prev = steps.first { a in let x = anchorOf(a.to ?? ""); return !x.isEmpty && x < here }
            ?? (here.isEmpty ? steps.first : nil)
        previous = prev
        next = steps.first { a in a.id != prev?.id && anchorOf(a.to ?? "") > here }
            ?? (here.isEmpty ? steps.first { $0.id != prev?.id } : nil)
        let modeInput = form?.inputs.first { $0.name == "view" }
        mode = queryParam(page.path, "view").first ?? modeInput?.initial.stringValue ?? ""
        modes = modeInput?.props.choices ?? []
        if form == nil, previous == nil, next == nil { return nil }
    }

    /// Opens today in the shown view.
    func today(_ now: Date) -> QueryRequest? { go(mode, isoDay(now)) }

    /// Opens view m at the shown anchor, or today.
    func view(_ m: String, now: Date) -> QueryRequest? { go(m, here.isEmpty ? isoDay(now) : here) }

    private func go(_ m: String, _ anchor: String) -> QueryRequest? {
        guard let form, let a = form.query else { return nil }
        return QueryRequest(action: a, form: form.id, values: ["view": .string(m), "anchor": .string(anchor)])
    }
}

/// What a list lens draws in its toolbar.
struct ListToolbar {
    let searches: [ToolbarInput]
    let sort: ToolbarInput?
    let filters: [ToolbarInput]
    let period: PeriodControls?

    /// The toolbar of a page. sortFields are the fields the lens can sort
    /// by, if it knows them; period draws the period controls (timeline).
    init(page: Page, forms: [PageForm], pageActions: [Action], sortFields: [String]? = nil, period: Bool = false) {
        let sorter = sortInput(forms, fields: sortFields)
        var searches: [ToolbarInput] = []
        var sort: ToolbarInput?
        var filters: [ToolbarInput] = []
        for f in forms where isToolbarForm(f) {
            guard let a = f.query else { continue }
            for i in f.inputs {
                let t = ToolbarInput(form: f.id, action: a, input: i)
                if sorter?.form.id == f.id, sorter?.input.name == i.name {
                    sort = t
                } else if t.kind == "text" {
                    searches.append(t)
                } else {
                    filters.append(t)
                }
            }
        }
        self.searches = searches
        self.sort = sort
        self.filters = filters
        self.period = period ? PeriodControls(page: page, forms: forms, pageActions: pageActions) : nil
    }

    var isEmpty: Bool { searches.isEmpty && sort == nil && filters.isEmpty && period == nil }
}

extension LensItem {
    /// The page forms of the page that offer form actions.
    func pageFormList() -> [PageForm] { HalyardComponents.pageForms(page, root) { markupActions($0) } }

    /// Opens a toolbar query through the core client.
    func run(_ r: QueryRequest?) {
        if let r { query(r.action, form: r.form, values: r.values) }
    }
}

/// The page forms a list lens keeps in its root to draw them itself.
@MainActor func listKeep<P>(_ item: LensItem<P>, period: Bool = false) -> Set<ID> {
    claimedForms(item.pageFormList(), period: period)
}

/// Draws a list lens with its toolbar. item still holds the claimed page
/// forms; content gets the page without them.
struct ListToolbarFrame<P, Content: View>: View {
    let item: LensItem<P>
    var sortFields: [String]? = nil
    var period = false
    @ViewBuilder let content: (LensItem<P>) -> Content

    var body: some View {
        let toolbar = ListToolbar(page: item.page, forms: item.pageFormList(), pageActions: item.pageActions,
            sortFields: sortFields, period: period)
        let inner = content(item.withoutPageForms())
        if toolbar.isEmpty {
            inner
        } else {
            inner.modifier(ListToolbarModifier(item: item, toolbar: toolbar))
        }
    }
}

/// The toolbar: a search field per text input (the first as `.searchable`
/// in the window), a sort menu, a filter menu, set filters as chips, and the
/// period controls. In a region, where the page has no toolbar of its own,
/// the controls are a bar above the lens.
struct ListToolbarModifier<P>: ViewModifier {
    let item: LensItem<P>
    let toolbar: ListToolbar
    @State private var editing: ToolbarInput.ID?

    func body(content: Content) -> some View {
        let inline = item.region != nil
        let searchable = inline ? nil : toolbar.searches.first
        let fields = toolbar.searches.filter { $0.id != searchable?.id }
        let chips = toolbar.filters.filter(\.isSet)
        content
            .modifier(SearchableIf(item: item, input: searchable, drawer: toolbar.period != nil))
            #if os(iOS)
            // A search field would turn the title large; the page keeps the inline title it has without one.
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                if !inline {
                    ToolbarItemGroup(placement: .automatic) { menus }
                    if let p = toolbar.period {
                        #if os(iOS)
                        ToolbarItemGroup(placement: .bottomBar) { PeriodButtons(item: item, period: p) }
                        #else
                        ToolbarItemGroup(placement: .navigation) { PeriodButtons(item: item, period: p) }
                        #endif
                    }
                }
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                if inline || !fields.isEmpty || !chips.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(fields) { f in SearchField(item: item, input: f) }
                            if inline {
                                menus
                                if let p = toolbar.period { PeriodButtons(item: item, period: p) }
                            }
                            ForEach(chips) { f in FilterChip(item: item, filter: f) { editing = f.id } }
                        }
                        .padding(.horizontal)
                        .padding(.vertical, 6)
                    }
                    .background(.bar)
                }
            }
            .sheet(item: Binding(get: { editing.flatMap { id in toolbar.filters.first { $0.id == id } } },
                set: { editing = $0?.id })) { f in
                FilterEditor(filter: f) { item.run($0) }
            }
    }

    @ViewBuilder private var menus: some View {
        if let s = toolbar.sort { SortMenu(item: item, sort: s) }
        if !toolbar.filters.isEmpty { FilterMenu(item: item, filters: toolbar.filters) { editing = $0 } }
    }
}

/// `.searchable` for a text input, when there is one. Typing opens the
/// query once the user pauses; Return opens it at once.
struct SearchableIf<P>: ViewModifier {
    let item: LensItem<P>
    let input: ToolbarInput?
    /// On iOS the period controls hold the bottom bar, so the field goes under the title.
    var drawer = false
    @State private var text = ""
    @State private var wait: Task<Void, Never>?
    @State private var echo = SearchEcho()

    func body(content: Content) -> some View {
        if let input {
            content
                .searchable(text: $text, placement: placement, prompt: Text(verbatim: input.label))
                .onSubmit(of: .search) { send(input, now: true) }
                .onChange(of: text) { send(input, now: false) }
                .onChange(of: input.text, initial: true) {
                    if let t = echo.page(input.text, waiting: wait != nil) { text = t }
                }
                .onDisappear { wait?.cancel() }
        } else {
            content
        }
    }

    private var placement: SearchFieldPlacement {
        #if os(iOS)
        drawer ? .navigationBarDrawer(displayMode: .always) : .automatic
        #else
        .automatic
        #endif
    }

    private func send(_ input: ToolbarInput, now: Bool) {
        wait?.cancel()
        wait = nil
        guard echo.needs(text, page: input.text) else { return }
        let t = text
        let r = input.send(.string(t))
        if now {
            echo.open(t)
            item.run(r)
            return
        }
        wait = Task {
            try? await Task.sleep(for: searchPause)
            guard !Task.isCancelled else { return }
            wait = nil
            echo.open(t)
            item.run(r)
        }
    }
}

/// How long a search field waits after the last key before it opens the query.
let searchPause = Duration.milliseconds(300)

/// What a search field opened, so that the page's value does not overwrite
/// what the user typed (core 10.1). Opening the query does not end the
/// typing: while the pause runs, and for the first change of the page's
/// value after a query was opened (its reply, perhaps normalized or late),
/// the field keeps the user's text. Any later change, such as a cleared
/// filter, shows.
struct SearchEcho {
    /// The value last opened, or nil when the field shows the page's value.
    private(set) var opened: String?
    private var awaiting = false

    /// Whether text needs a query, given the page's value: it differs from
    /// what was last opened, or from the page when nothing was.
    func needs(_ text: String, page: String) -> Bool { text != (opened ?? page) }

    mutating func open(_ text: String) {
        opened = text
        awaiting = true
    }

    /// The text the field takes when the page's value changes to page, or
    /// nil to keep what the user typed.
    mutating func page(_ page: String, waiting: Bool) -> String? {
        if waiting { return nil }
        if awaiting {
            awaiting = false
            return nil
        }
        opened = nil
        return page
    }
}

/// A search field in the bar, for a text input that is not the window's search.
struct SearchField<P>: View {
    let item: LensItem<P>
    let input: ToolbarInput
    @State private var text = ""
    @State private var wait: Task<Void, Never>?
    @State private var echo = SearchEcho()

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField(text: $text) { Text(verbatim: input.label) }
                .textFieldStyle(.plain)
                .onSubmit { send(now: true) }
        }
        .frame(minWidth: 140)
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 6))
        .onChange(of: text) { send(now: false) }
        .onChange(of: input.text, initial: true) {
            if let t = echo.page(input.text, waiting: wait != nil) { text = t }
        }
        .onDisappear { wait?.cancel() }
    }

    private func send(now: Bool) {
        wait?.cancel()
        wait = nil
        guard echo.needs(text, page: input.text) else { return }
        let t = text
        let r = input.send(.string(t))
        if now {
            echo.open(t)
            item.run(r)
            return
        }
        wait = Task {
            try? await Task.sleep(for: searchPause)
            guard !Task.isCancelled else { return }
            wait = nil
            echo.open(t)
            item.run(r)
        }
    }
}

/// The sort menu: the sort input's choices, the current one checked.
struct SortMenu<P>: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<P>
    let sort: ToolbarInput

    var body: some View {
        Menu {
            Picker(selection: Binding(get: { sort.text }, set: { item.run(sort.send(.string($0))) })) {
                ForEach(Array(sort.choices.enumerated()), id: \.offset) { _, c in Text(verbatim: c.label).tag(c.value) }
            } label: {
                Text(verbatim: sort.label)
            }
            .pickerStyle(.inline)
        } label: {
            Label(strings(.sort), systemImage: "arrow.up.arrow.down")
        }
        .accessibilityLabel(Text(verbatim: sort.label))
    }
}

/// The filter menu: a submenu per choice and multichoice input, a toggle
/// per boolean input, and an entry that opens an editor for the others.
struct FilterMenu<P>: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<P>
    let filters: [ToolbarInput]
    let edit: (ToolbarInput.ID) -> Void

    var body: some View {
        let set = filters.contains(where: \.isSet)
        Menu {
            ForEach(filters) { f in control(f) }
        } label: {
            Label(strings(.filter), systemImage: set ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
        }
    }

    @ViewBuilder private func control(_ f: ToolbarInput) -> some View {
        switch f.kind {
        case "choice":
            Picker(selection: Binding(get: { f.text }, set: { item.run(f.send(.string($0))) })) {
                ForEach(Array(f.choices.enumerated()), id: \.offset) { _, c in Text(verbatim: c.label).tag(c.value) }
            } label: {
                Text(verbatim: f.label)
            }
            .pickerStyle(.menu)
        case "multichoice":
            Menu {
                ForEach(Array(f.choices.enumerated()), id: \.offset) { _, c in
                    Toggle(isOn: Binding(get: { f.values.contains(c.value) }, set: { item.run(f.toggled(c.value, on: $0)) })) {
                        Text(verbatim: c.label)
                    }
                }
            } label: {
                Text(verbatim: f.label)
            }
        case "boolean":
            Toggle(isOn: Binding(get: { f.isOn }, set: { item.run(f.send(.bool($0))) })) { Text(verbatim: f.label) }
        default:
            Button { edit(f.id) } label: { Text(verbatim: "\(f.label)…") }
        }
    }
}

/// A set filter: its label and value, which open its editor for date and
/// number inputs, and a button that clears it.
struct FilterChip<P>: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<P>
    let filter: ToolbarInput
    let edit: () -> Void

    var body: some View {
        let value = filter.valueText
        HStack(spacing: 4) {
            let text = Text(verbatim: value.isEmpty ? filter.label : "\(filter.label): \(value)").lineLimit(1)
            if ["date", "number"].contains(filter.kind) {
                Button(action: edit) { text }.buttonStyle(.plain)
            } else {
                text
            }
            Button { item.run(filter.cleared()) } label: { Image(systemName: "xmark.circle.fill") }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .accessibilityLabel(Text(verbatim: "\(strings(.clear)) \(filter.label)"))
        }
        .font(.callout)
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .background(Color.accentColor.opacity(0.12), in: Capsule())
    }
}

/// The editor of a date or number filter.
struct FilterEditor: View {
    @Environment(\.halyardStrings) private var strings
    @Environment(\.dismiss) private var dismiss
    let filter: ToolbarInput
    let run: (QueryRequest) -> Void
    @State private var date: Date
    @State private var text: String

    init(filter: ToolbarInput, run: @escaping (QueryRequest) -> Void) {
        self.filter = filter
        self.run = run
        _date = State(initialValue: parseInstant(filter.text)?.date ?? ComponentsClock.now())
        _text = State(initialValue: filter.text)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(verbatim: filter.label).font(.headline)
            if filter.kind == "date" {
                DatePicker(selection: $date, displayedComponents: .date) { Text(verbatim: filter.label) }
                    .datePickerStyle(.graphical)
                    .labelsHidden()
            } else {
                TextField(text: $text) { Text(verbatim: filter.label) }
                    #if os(iOS)
                    .keyboardType(filter.kind == "number" ? .decimalPad : .default)
                    #endif
                    .textFieldStyle(.roundedBorder)
                    .onSubmit(apply)
            }
            HStack {
                if filter.isSet {
                    Button(strings(.clear)) {
                        run(filter.cleared())
                        dismiss()
                    }
                }
                Spacer()
                Button(strings(.cancel), role: .cancel) { dismiss() }
                Button(strings(.done), action: apply).keyboardShortcut(.defaultAction)
            }
        }
        .padding()
        .frame(minWidth: 300)
        .presentationDetents([.medium])
    }

    private func apply() {
        run(filter.kind == "date" ? filter.day(date) : filter.send(.string(text)))
        dismiss()
    }
}

/// The period controls: previous, today, next, and the view picker.
struct PeriodButtons<P>: View {
    @Environment(\.halyardStrings) private var strings
    let item: LensItem<P>
    let period: PeriodControls

    var body: some View {
        Button { if let a = period.previous { item.perform(a) } } label: {
            Label(strings(.previous), systemImage: "chevron.left")
        }
        .disabled(period.previous == nil)
        if period.form != nil {
            Button(strings(.today)) { item.run(period.today(ComponentsClock.now())) }
        }
        Button { if let a = period.next { item.perform(a) } } label: {
            Label(strings(.next), systemImage: "chevron.right")
        }
        .disabled(period.next == nil)
        if !period.modes.isEmpty {
            Picker(selection: Binding(get: { period.mode }, set: { m in
                if m != period.mode { item.run(period.view(m, now: ComponentsClock.now())) }
            })) {
                ForEach(Array(period.modes.enumerated()), id: \.offset) { _, c in Text(verbatim: c.label).tag(c.value) }
            } label: {
                Text(strings(.scale))
            }
            .pickerStyle(.menu)
            .fixedSize()
        }
    }
}
