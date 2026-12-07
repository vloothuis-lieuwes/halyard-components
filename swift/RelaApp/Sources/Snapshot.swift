#if DEBUG && os(macOS)
import AppKit

/// Debug builds only: with `HALYARD_SNAPSHOT=/path.png` in the environment,
/// writes a picture of the main window once it has stopped changing, then
/// quits. It waits at least `HALYARD_SNAPSHOT_DELAY` seconds (default 2)
/// and at most 30. Used for review screenshots and the gallery, without the
/// screen recording permission. The picture is at 2x, whatever the display.
/// `HALYARD_SNAPSHOT_CROP=detail` cuts off the sidebar column: the
/// translucent sidebar does not draw this way.
/// `HALYARD_SNAPSHOT_EXPECT=/earlier.png` writes the picture as soon as it
/// matches that file byte for byte, even before the delay: the gallery
/// passes the shot of the last run.
/// Exit status: 0 written, 2 no window or write failed, 3 never settled (the last
/// picture is written).
enum Snapshot {
    @MainActor static func scheduleIfAsked() {
        let env = ProcessInfo.processInfo.environment
        guard let path = env["HALYARD_SNAPSHOT"] else { return }
        let delay = Double(env["HALYARD_SNAPSHOT_DELAY"] ?? "") ?? 2
        let detailOnly = env["HALYARD_SNAPSHOT_CROP"] == "detail"
        // Light, as the SPA screenshots are.
        DispatchQueue.main.async { NSApp?.appearance = NSAppearance(named: .aqua) }
        let expected = env["HALYARD_SNAPSHOT_EXPECT"].flatMap { FileManager.default.contents(atPath: $0) }
        Task { @MainActor in
            let start = Date()
            let deadline = start.addingTimeInterval(delay + 30)
            var last: Data?
            var lastAt = Date.distantPast
            var latest: Data?
            while Date() < deadline {
                let now = Date()
                guard let png = capture(detailOnly: detailOnly) else {
                    // Before the delay the window may not be there yet.
                    if now.timeIntervalSince(start) < delay {
                        try? await Task.sleep(for: .milliseconds(200))
                        continue
                    }
                    FileHandle.standardError.write(Data("snapshot: no window\n".utf8))
                    exit(2)
                }
                latest = png
                // Settled: the same picture twice, 0.7 s apart, both after the delay.
                let settled = lastAt.timeIntervalSince(start) >= delay && now.timeIntervalSince(lastAt) >= 0.7 && png == last
                if png == expected || settled {
                    do {
                        try png.write(to: URL(fileURLWithPath: path))
                        exit(0)
                    } catch {
                        FileHandle.standardError.write(Data("snapshot: \(error)\n".utf8))
                        exit(2)
                    }
                }
                if now.timeIntervalSince(lastAt) >= 0.7 {
                    last = png
                    lastAt = now
                }
                try? await Task.sleep(for: .milliseconds(expected == nil ? 700 : 200))
            }
            FileHandle.standardError.write(Data("snapshot: the window did not settle\n".utf8))
            try? latest?.write(to: URL(fileURLWithPath: path))
            exit(3)
        }
    }

    /// Turns translucent sidebars and toolbars opaque: `cacheDisplay` cannot
    /// draw what blends with the desktop behind the window.
    @MainActor private static func flatten(_ view: NSView) {
        if let v = view as? NSVisualEffectView, v.blendingMode != .withinWindow || v.state != .inactive {
            v.blendingMode = .withinWindow
            v.state = .inactive
        }
        view.subviews.forEach(flatten)
    }

    /// The main window as PNG at 2x.
    @MainActor private static func capture(detailOnly: Bool) -> Data? {
        guard let window = NSApp.windows.first(where: { $0.isVisible && $0.contentView != nil }),
            let view = window.contentView?.superview ?? window.contentView,
            let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(view.bounds.width * 2),
                pixelsHigh: Int(view.bounds.height * 2), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)
        else { return nil }
        flatten(view)
        rep.size = view.bounds.size
        view.cacheDisplay(in: view.bounds, to: rep)
        guard detailOnly, let sidebar = sidebarColumn(view), let image = rep.cgImage else {
            return rep.representation(using: .png, properties: [:])
        }
        let x = Int(sidebar.convert(sidebar.bounds, to: view).maxX * 2)
        guard let cropped = image.cropping(to: CGRect(x: x, y: 0, width: image.width - x, height: image.height)) else {
            return nil
        }
        return NSBitmapImageRep(cgImage: cropped).representation(using: .png, properties: [:])
    }

    /// The narrowest pane of the first split view with more than one pane.
    /// With a floating sidebar the detail pane runs under it, full width.
    @MainActor private static func sidebarColumn(_ view: NSView) -> NSView? {
        if let split = view as? NSSplitView, split.arrangedSubviews.count > 1 {
            return split.arrangedSubviews.min { $0.frame.width < $1.frame.width }
        }
        for sub in view.subviews {
            if let found = sidebarColumn(sub) { return found }
        }
        return nil
    }
}
#endif
