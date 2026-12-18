import Foundation
import HalyardUI
import SwiftUI

struct Recurrence: Equatable {
    static let frequencies = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]
    static let days = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]
    var frequency = ""
    var interval = 1
    var month = 0
    var day = 0
    var days = Set<String>()
    var start: Date?

    static var formatter: DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(secondsFromGMT: 0)
        f.dateFormat = "yyyyMMdd"
        return f
    }

    init?(_ raw: String) {
        if raw.isEmpty { return }
        var rule = raw.replacingOccurrences(of: "\r\n", with: "\n")
        if rule.hasPrefix("DTSTART:") {
            guard let match = rule.prefixMatch(of: /^DTSTART:([0-9]{8})T000000Z\n/),
                  let date = Self.formatter.date(from: String(match.1)),
                  Self.formatter.string(from: date) == match.1 else { return nil }
            start = date
            rule.removeFirst(match.0.count)
        }
        if rule.hasPrefix("RRULE:") { rule.removeFirst(6) }
        var seen = Set<String>()
        for pair in rule.split(separator: ";", omittingEmptySubsequences: false) {
            let kv = pair.split(separator: "=", omittingEmptySubsequences: false)
            guard kv.count == 2, seen.insert(String(kv[0])).inserted else { return nil }
            let value = String(kv[1])
            switch kv[0] {
            case "FREQ": frequency = value
            case "BYDAY":
                let names = value.components(separatedBy: ",")
                guard names.allSatisfy(Self.days.contains) else { return nil }
                days = Set(names)
            case "BYMONTH", "BYMONTHDAY", "INTERVAL":
                guard value.wholeMatch(of: /^[1-9][0-9]{0,8}$/) != nil, let n = Int(value) else { return nil }
                if kv[0] == "INTERVAL" { interval = n }
                else if kv[0] == "BYMONTH" { month = n }
                else { day = n }
            default: return nil
            }
        }
        guard Self.frequencies.contains(frequency), month <= 12, day <= 31,
              days.isEmpty || frequency == "WEEKLY", month == 0 || frequency == "YEARLY",
              day == 0 || ["MONTHLY", "YEARLY"].contains(frequency) else { return nil }
    }

    var text: String {
        if frequency.isEmpty { return "" }
        var s = start.map { "DTSTART:" + Self.formatter.string(from: $0) + "T000000Z\n" } ?? ""
        s += "FREQ=" + frequency
        if interval > 1 { s += ";INTERVAL=\(interval)" }
        if frequency == "WEEKLY", !days.isEmpty { s += ";BYDAY=" + Self.days.filter(days.contains).joined(separator: ",") }
        if frequency == "YEARLY", month > 0 { s += ";BYMONTH=\(month)" }
        if ["MONTHLY", "YEARLY"].contains(frequency), day > 0 { s += ";BYMONTHDAY=\(day)" }
        return s
    }
}

struct RecurrenceControl: View {
    let control: InputControl
    @Environment(\.locale) private var locale
    private var nl: Bool { locale.language.languageCode?.identifier == "nl" }

    private func binding<T>(_ rule: Recurrence, _ key: WritableKeyPath<Recurrence, T>) -> Binding<T> {
        Binding(get: { rule[keyPath: key] }, set: { value in
            guard var next = Recurrence(control.value.wrappedValue) else { return }
            next[keyPath: key] = value
            control.value.wrappedValue = next.text
            control.keep()
        })
    }

    var body: some View {
        VStack(alignment: .leading) {
            if !control.labelHidden { Text(verbatim: control.label + (control.required ? " *" : "")) }
            if let rule = Recurrence(control.value.wrappedValue) {
                let names = nl ? ["Dagelijks", "Wekelijks", "Maandelijks", "Jaarlijks"] : ["Daily", "Weekly", "Monthly", "Yearly"]
                Picker(nl ? "Herhaling" : "Repeat", selection: binding(rule, \.frequency)) {
                    Text(nl ? "Geen herhaling" : "Does not repeat").tag("")
                    ForEach(Recurrence.frequencies.indices, id: \.self) { i in
                        Text(verbatim: names[i]).tag(Recurrence.frequencies[i])
                    }
                }
                if !rule.frequency.isEmpty { options(rule) }
                DisclosureGroup(nl ? "Herhalingsregel" : "Recurrence rule") { raw }
            } else { raw }
        }
    }

    private var raw: some View {
        TextField(nl ? "Herhalingsregel" : "Recurrence rule", text: control.value, axis: .vertical)
            .onSubmit { control.keep() }
            .onDisappear { control.keep() }
    }

    @ViewBuilder private func options(_ rule: Recurrence) -> some View {
        Stepper("Interval \(rule.interval)", value: binding(rule, \.interval), in: 1...999999999)
        let date = binding(rule, \.start)
        Toggle(nl ? "Begindatum" : "Start date", isOn: Binding(get: { rule.start != nil }, set: { date.wrappedValue = $0 ? Date() : nil }))
        if let start = rule.start {
            DatePicker(nl ? "Vanaf" : "Starts", selection: Binding(get: { start }, set: { date.wrappedValue = $0 }), displayedComponents: .date)
                .environment(\.timeZone, TimeZone(secondsFromGMT: 0)!)
        } else if rule.interval > 1 {
            Text(nl ? "Kies een begindatum." : "Choose a start date.").font(.caption)
        }
        if rule.frequency == "WEEKLY" {
            let selection = binding(rule, \.days)
            ForEach(Recurrence.days.indices, id: \.self) { i in
                let day = Recurrence.days[i]
                Toggle(locale.calendar.weekdaySymbols[(i+1) % 7], isOn: Binding(get: { rule.days.contains(day) }, set: { on in
                    var days = rule.days
                    if on { days.insert(day) } else { days.remove(day) }
                    selection.wrappedValue = days
                }))
            }
        }
        if rule.frequency == "YEARLY" {
            Picker(nl ? "Maand" : "Month", selection: binding(rule, \.month)) {
                Text("—").tag(0)
                ForEach(1...12, id: \.self) { i in Text(locale.calendar.monthSymbols[i-1]).tag(i) }
            }
        }
        if ["YEARLY","MONTHLY"].contains(rule.frequency) {
            Picker(nl ? "Dag" : "Day", selection: binding(rule, \.day)) {
                Text("—").tag(0)
                ForEach(1...31, id: \.self) { i in Text(String(i)).tag(i) }
            }
        }
    }
}
