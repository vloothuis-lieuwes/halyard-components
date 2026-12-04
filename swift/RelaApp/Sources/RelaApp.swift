import Halyard
import HalyardComponents
import HalyardUI
import RelaSettings
import SwiftUI

/// A generic Halyard app pointed at a rela server. It knows Halyard and the
/// halyard-components vocabulary, never rela.
@main
struct RelaApp: App {
    @State private var settings = ServerSettings()

    init() {
        #if DEBUG && os(macOS)
        Snapshot.scheduleIfAsked()
        #endif
    }

    var body: some Scene {
        WindowGroup {
            RootView(settings: settings)
        }
        .defaultSize(width: 1440, height: 900)
        #if os(macOS)
        Settings {
            SettingsView(settings: settings)
                .frame(width: 460)
        }
        #endif
    }
}

struct RootView: View {
    let settings: ServerSettings
    @State private var editing = false

    var body: some View {
        Group {
            if let server = settings.server {
                HalyardApp(server: server, renderers: .components(),
                    token: tokenProvider(keychain, server: server),
                    settings: { editing = true },
                    start: settings.startPath)
                    .id(server)
            } else {
                NavigationStack { SettingsView(settings: settings) }
            }
        }
        .sheet(isPresented: $editing) {
            NavigationStack {
                SettingsView(settings: settings)
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { editing = false } } }
            }
            #if os(macOS)
            .frame(minWidth: 460, minHeight: 300)
            #endif
        }
    }
}
