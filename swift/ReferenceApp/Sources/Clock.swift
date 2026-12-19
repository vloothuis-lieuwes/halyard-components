#if DEBUG
import Foundation
import HalyardComponents

@MainActor func setGalleryClock() {
    let env = ProcessInfo.processInfo.environment
    if let s = env["HALYARD_NOW"] {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .current
        let parts = s.split(separator: "-").compactMap { Int($0) }
        if parts.count == 3 {
            ComponentsClock.fixed = cal.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
        }
    }
}
#endif
