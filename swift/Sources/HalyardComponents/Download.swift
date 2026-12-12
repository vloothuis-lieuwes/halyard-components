import Halyard
import HalyardUI
import SwiftUI
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// download@1: a control that fetches `props.path` with the user's
/// credentials and saves it: a save panel on macOS, a share sheet on iOS.
/// Never a navigation, never a web view (section 4).
struct DownloadView: View {
    @Environment(\.halyardStrings) private var strings
    let item: LinkItem<Components.DownloadV1>
    @State private var busy = false
    @State private var failed = false
    #if os(iOS)
    @State private var shared: SharedFile?
    #endif

    var body: some View {
        let ok = validPath(item.props.path) && !item.props.path.contains("#")
        HStack(spacing: 8) {
            Button {
                Task { await fetch() }
            } label: {
                Label {
                    Text(verbatim: strings.itemName(item.blockName(item.link.to)))
                } icon: {
                    if busy { ProgressView().controlSize(.small) } else { Image(systemName: "arrow.down.circle") }
                }
            }
            .buttonStyle(.borderless)
            .disabled(!ok || busy)
            if failed { Text(verbatim: strings(.downloadFailed)).font(.caption).foregroundStyle(.red) }
        }
        #if os(iOS)
        .sheet(item: $shared) { ShareSheet(url: $0.url) }
        #endif
    }

    private func fetch() async {
        busy = true
        failed = false
        defer { busy = false }
        do {
            let (data, serverName) = try await item.download(item.props.path)
            let name = safeFileName(item.props.name.isEmpty ? (serverName ?? "download") : item.props.name)
            #if os(macOS)
            let panel = NSSavePanel()
            panel.nameFieldStringValue = name
            if panel.runModal() == .OK, let url = panel.url { try data.write(to: url) }
            #else
            let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let url = dir.appending(path: name)
            try data.write(to: url, options: .completeFileProtection)
            shared = SharedFile(url: url)
            #endif
        } catch {
            failed = true
        }
    }
}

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

#if os(iOS)
struct SharedFile: Identifiable {
    let url: URL
    var id: URL { url }
}

struct ShareSheet: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [url], applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
#endif
