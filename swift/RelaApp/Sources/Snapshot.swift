#if DEBUG && os(macOS)
import AppKit

/// Debug builds only: with `HALYARD_SNAPSHOT=/path.png` in the environment,
/// writes a picture of the main window after `HALYARD_SNAPSHOT_DELAY`
/// seconds (default 8) and quits. Used for review screenshots without the
/// screen recording permission.
enum Snapshot {
    @MainActor static func scheduleIfAsked() {
        let env = ProcessInfo.processInfo.environment
        guard let path = env["HALYARD_SNAPSHOT"] else { return }
        let delay = Double(env["HALYARD_SNAPSHOT_DELAY"] ?? "") ?? 8
        // Light, as the SPA screenshots are.
        DispatchQueue.main.async { NSApp?.appearance = NSAppearance(named: .aqua) }
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
            guard let window = NSApp.windows.first(where: { $0.isVisible && $0.contentView != nil }),
                let view = window.contentView?.superview ?? window.contentView,
                let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds)
            else { exit(1) }
            view.cacheDisplay(in: view.bounds, to: rep)
            try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: path))
            exit(0)
        }
    }
}
#endif
