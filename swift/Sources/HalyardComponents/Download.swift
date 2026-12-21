import Foundation
import Halyard
import HalyardUI
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// Whether the client offers download@1 for path: it passes the path rules
/// of core 10.1 and has no fragment (vocabulary 19.2).
func downloadPath(_ path: String) -> Bool {
    validPath(path) && !path.contains("#")
}

/// The paths being fetched, so a second activation does not fetch again.
@MainActor private var fetching: Set<String> = []

extension Renderers {
    /// Registers the action kind download@1 (vocabulary 19.2): it fetches
    /// `props.path` with the user's credentials and saves it, through a save
    /// panel on macOS and a share sheet on iOS. Never a navigation, never a
    /// web view.
    mutating func addDownload() {
        action(Components.DownloadV1.self, offers: { downloadPath($0.path) }) { item in
            let path = item.props.path
            guard downloadPath(path), !fetching.contains(path) else { return }
            fetching.insert(path)
            Task { @MainActor in
                defer { fetching.remove(path) }
                do {
                    let (data, serverName) = try await item.download(path)
                    let name = safeFileName(item.props.name.isEmpty ? (serverName ?? "") : item.props.name)
                    try save(data, name: name)
                } catch {
                    item.notice(item.strings(.downloadFailed))
                }
            }
        }
    }
}

/// Saves data as a file named name: a save panel on macOS; on iOS a share
/// sheet over the key window, for a protected file in a temporary folder.
@MainActor private func save(_ data: Data, name: String) throws {
    #if os(macOS)
    let panel = NSSavePanel()
    panel.nameFieldStringValue = name
    if panel.runModal() == .OK, let url = panel.url { try data.write(to: url) }
    #else
    guard let top = topViewController() else { throw CocoaError(.featureUnsupported) }
    let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let url = dir.appending(path: name)
    try data.write(to: url, options: .completeFileProtection)
    let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
    if let pop = sheet.popoverPresentationController {
        pop.sourceView = top.view
        pop.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.midY, width: 0, height: 0)
        pop.permittedArrowDirections = []
    }
    top.present(sheet, animated: true)
    #endif
}

#if os(iOS)
/// The view controller on top of the key window, to present from.
@MainActor private func topViewController() -> UIViewController? {
    let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
    var top = (windows.first(where: \.isKeyWindow) ?? windows.first)?.rootViewController
    while let next = top?.presentedViewController, !next.isBeingDismissed { top = next }
    return top
}
#endif

/// A file name without directory parts, control characters, line or
/// paragraph separators or bidirectional overrides, at most 255 UTF-8 bytes.
func safeFileName(_ name: String) -> String {
    let last = name.split(whereSeparator: { $0 == "/" || $0 == "\\" || $0 == ":" }).last.map(String.init) ?? ""
    var clean = String.UnicodeScalarView()
    var bytes = 0
    for c in last.unicodeScalars where !unsafeInFileName(c) {
        bytes += String(c).utf8.count
        if bytes > 255 { break }
        clean.append(c)
    }
    let out = String(clean)
    return out.isEmpty || out == "." || out == ".." ? "download" : out
}

private func unsafeInFileName(_ c: Unicode.Scalar) -> Bool {
    switch c.value {
    case 0...0x1f, 0x7f...0x9f, 0x2028, 0x2029, 0x200e, 0x200f, 0x202a...0x202e, 0x2066...0x2069: true
    default: false
    }
}
