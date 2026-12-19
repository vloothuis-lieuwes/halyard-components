import Halyard
import HalyardComponents
import HalyardUI
import HalyardSettings
import SwiftUI

/// Reference client for servers using the shared vocabulary.
@main
struct ReferenceApp: App {
    @State private var settings = ServerSettings(keychain: KeychainStore(service: "dev.halyard.reference.token"))

    init() {
        #if DEBUG
        setGalleryClock()
        #endif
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
                    token: tokenProvider(settings.keychain, server: server),
                    settings: { editing = true },
                    start: settings.startPath)
                    .id(settings.revision)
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
