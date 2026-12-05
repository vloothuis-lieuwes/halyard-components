import Foundation

/// The current time for timelines, calendars and message times.
///
/// The gallery fixes it so its pictures do not change from day to day.
/// Set `fixed` once at launch, before the first view draws.
public enum ComponentsClock {
    nonisolated(unsafe) public static var fixed: Date?

    /// The fixed time, or now.
    public static func now() -> Date { fixed ?? Date() }

    /// Whether day is the same day as now.
    static func isToday(_ day: Date, calendar: Calendar = .current) -> Bool {
        calendar.isDate(day, inSameDayAs: now())
    }
}
