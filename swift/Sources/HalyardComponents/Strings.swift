import HalyardUI

/// A text the renderers write themselves. Server text is never translated.
/// Texts the core client also writes, such as "None", come from its table.
enum CMsg: CaseIterable, Sendable {
    case edited, agent, finished, running, files, name, zoomIn, zoomOut, downloadFailed, otherKind
    case sort, filter, previous, next, today, scale, mailPrompt, mailOpen
    case stepDone, stepCurrent, stepNext
}

let componentTables: [String: [CMsg: String]] = [
    "en": [
        .edited: "edited", .agent: " (agent)", .finished: "Done", .running: "Running", .files: "Files", .name: "Name",
        .zoomIn: "Zoom in", .zoomOut: "Zoom out", .downloadFailed: "The download failed.",
        .otherKind: "Not available with the current selection: it holds another kind of item.",
        .sort: "Sort", .filter: "Filter", .previous: "Previous", .next: "Next", .today: "Today", .scale: "Scale",
        .mailPrompt: "Open this address in the mail app?", .mailOpen: "Open",
        .stepDone: "done", .stepCurrent: "current step", .stepNext: "next",
    ],
    "nl": [
        .edited: "bewerkt", .agent: " (agent)", .finished: "Klaar", .running: "Bezig", .files: "Bestanden", .name: "Naam",
        .zoomIn: "Inzoomen", .zoomOut: "Uitzoomen", .downloadFailed: "Downloaden mislukt.",
        .otherKind: "Niet beschikbaar met deze keuze: daarin zit een ander soort item.",
        .sort: "Sorteren", .filter: "Filter", .previous: "Vorige", .next: "Volgende", .today: "Vandaag", .scale: "Schaal",
        .mailPrompt: "Dit adres in de mail-app openen?", .mailOpen: "Openen",
        .stepDone: "klaar", .stepCurrent: "huidige stap", .stepNext: "volgende",
    ],
]

/// The renderers' own texts, in the language core picked for the shell's
/// `lang` (spec 10): the exact tag, then its first subtag, then English.
extension UIStrings {
    private var nl: Bool { lang == "nl" }

    func callAsFunction(_ m: CMsg) -> String {
        componentTables[lang]?[m] ?? componentTables["en"]![m]!
    }

    /// "12 earlier lines".
    func earlierLines(_ n: Int) -> String { nl ? "\(n) eerdere regels" : "\(n) earlier lines" }

    /// "+3 more".
    func more(_ n: Int) -> String { nl ? "+\(n) meer" : "+\(n) more" }

    /// "3 cards".
    func cards(_ n: Int) -> String { nl ? "\(n) kaarten" : "\(n) cards" }

    /// "2 of 3".
    func nOfM(_ n: Int, _ m: Int) -> String { nl ? "\(n) van \(m)" : "\(n) of \(m)" }

    /// "Open Backlog".
    func open(_ name: String) -> String { nl ? "\(name) openen" : "Open \(name)" }

    /// "Collapse Backlog".
    func collapse(_ name: String) -> String { nl ? "\(name) inklappen" : "Collapse \(name)" }
}
