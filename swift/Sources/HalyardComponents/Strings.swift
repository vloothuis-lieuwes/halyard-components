import HalyardUI

/// A text the renderers write themselves. Server text is never translated.
/// Texts the core client also writes, such as "None", come from its table.
enum CMsg: CaseIterable, Sendable {
    case edited, agent, finished, failed, running, files, name, zoomIn, zoomOut, downloadFailed, otherKind
    case sort, filter, previous, next, today, scale, mailPrompt, mailOpen
    case stepDone, stepCurrent, stepNext, marker
    case enterNumber, title
    case contents, details, changes, previousChange, nextChange, noChanges, incomplete, listIncomplete, changed
    case radioCorrect, radioIncorrect
    case copyFailed
}

let componentTables: [String: [CMsg: String]] = [
    "en": [
        .edited: "edited", .agent: " (agent)", .finished: "Done", .failed: "Failed", .running: "Running", .files: "Files", .name: "Name",
        .zoomIn: "Zoom in", .zoomOut: "Zoom out", .downloadFailed: "The download failed.",
        .otherKind: "Not available with the current selection: it holds another kind of item.",
        .sort: "Sort", .filter: "Filter", .previous: "Previous", .next: "Next", .today: "Today", .scale: "Scale",
        .mailPrompt: "Open this address in the mail app?", .mailOpen: "Open",
        .stepDone: "done", .stepCurrent: "current step", .stepNext: "next", .marker: "Marker",
        .enterNumber: "Enter a number.", .title: "Title",
        .contents: "Contents", .details: "Details", .changes: "Changes", .previousChange: "Previous change", .nextChange: "Next change",
        .noChanges: "No changes", .incomplete: "(incomplete)", .listIncomplete: "The list is incomplete.", .changed: "changed",
        .radioCorrect: "correct", .radioIncorrect: "incorrect",
        .copyFailed: "Copying did not work. Nothing was copied.",
    ],
    "nl": [
        .edited: "bewerkt", .agent: " (agent)", .finished: "Klaar", .failed: "Mislukt", .running: "Bezig", .files: "Bestanden", .name: "Naam",
        .zoomIn: "Inzoomen", .zoomOut: "Uitzoomen", .downloadFailed: "Downloaden mislukt.",
        .otherKind: "Niet beschikbaar met deze keuze: daarin zit een ander soort item.",
        .sort: "Sorteren", .filter: "Filter", .previous: "Vorige", .next: "Volgende", .today: "Vandaag", .scale: "Schaal",
        .mailPrompt: "Dit adres in de mail-app openen?", .mailOpen: "Openen",
        .stepDone: "klaar", .stepCurrent: "huidige stap", .stepNext: "volgende", .marker: "Markering",
        .enterNumber: "Vul een getal in.", .title: "Titel",
        .contents: "Inhoud", .details: "Details", .changes: "Wijzigingen", .previousChange: "Vorige wijziging", .nextChange: "Volgende wijziging",
        .noChanges: "Geen wijzigingen", .incomplete: "(onvolledig)", .listIncomplete: "De lijst is onvolledig.", .changed: "gewijzigd",
        .radioCorrect: "goed", .radioIncorrect: "fout",
        .copyFailed: "Kopiëren is niet gelukt. Er is niets gekopieerd.",
    ],
]

/// The renderers' own texts, in the language core picked for the shell's
/// `lang` (spec 10): the exact tag, then its first subtag, then English.
extension UIStrings {
    private var nl: Bool { lang == "nl" }

    func callAsFunction(_ m: CMsg) -> String {
        componentTables[lang]?[m] ?? componentTables["en"]![m]!
    }

    /// What was copied (vocabulary 19): all of a short text; the length, the
    /// start and the end of a longer one.
    func copied(_ s: String) -> String {
        let all = s.unicodeScalars
        if all.count <= 120 { return nl ? "Gekopieerd: “\(s)”" : "Copied: “\(s)”" }
        let part = "\(String(all.prefix(80))) … \(String(all.suffix(30)))"
        return nl ? "\(all.count) tekens gekopieerd: “\(part)”" : "Copied \(all.count) characters: “\(part)”"
    }

    /// "12 earlier lines".
    func earlierLines(_ n: Int) -> String { nl ? "\(n) eerdere regels" : "\(n) earlier lines" }

    /// "+3 more".
    func more(_ n: Int) -> String { nl ? "+\(n) meer" : "+\(n) more" }

    /// "3 cards".
    func cards(_ n: Int) -> String { nl ? "\(n) kaarten" : "\(n) cards" }

    /// "22 changes".
    func changeCount(_ n: Int) -> String { nl ? "\(n) wijzigingen" : "\(n) changes" }

    /// "Change 3 of 22", announced after a move.
    func changeNofM(_ n: Int, _ m: Int) -> String { nl ? "Wijziging \(n) van \(m)" : "Change \(n) of \(m)" }

    /// "2 of 3".
    func nOfM(_ n: Int, _ m: Int) -> String { nl ? "\(n) van \(m)" : "\(n) of \(m)" }

    /// "Open Backlog".
    func open(_ name: String) -> String { nl ? "\(name) openen" : "Open \(name)" }

    /// "Planned: 2026-12-04 to 2026-12-08".
    func planned(_ a: String, _ b: String) -> String { nl ? "Gepland: \(a) tot \(b)" : "Planned: \(a) to \(b)" }

    /// "Starts 2 days before the plan".
    func startsBeforePlan(_ n: Int) -> String { nl ? "Begint \(n) dagen voor het plan" : "Starts \(n) days before the plan" }

    /// "Ends 2 days after the plan".
    func endsAfterPlan(_ n: Int) -> String { nl ? "Eindigt \(n) dagen na het plan" : "Ends \(n) days after the plan" }

    /// "Collapse Backlog".
    func collapse(_ name: String) -> String { nl ? "\(name) inklappen" : "Collapse \(name)" }

    /// "At least 0." (core 6.5.3).
    func atLeast(_ v: String) -> String { nl ? "Minstens \(v)." : "At least \(v)." }

    /// "At most 24." (core 6.5.3).
    func atMost(_ v: String) -> String { nl ? "Hoogstens \(v)." : "At most \(v)." }

    /// "Use steps of 0.25." (core 6.5.3).
    func steps(_ v: String) -> String { nl ? "Gebruik stappen van \(v)." : "Use steps of \(v)." }

    /// "2 of 5 tasks done" (vocabulary 5.3).
    func tasksDone(_ n: Int, _ m: Int) -> String { nl ? "\(n) van \(m) taken klaar" : "\(n) of \(m) tasks done" }
}
