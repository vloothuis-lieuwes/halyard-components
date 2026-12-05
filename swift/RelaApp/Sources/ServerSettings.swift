import Foundation
import HalyardComponents
import RelaSettings
import SwiftUI

/// Where the app keeps its tokens.
let keychain = KeychainStore()

/// The server URL in user defaults. In debug builds `HALYARD_URL` and
/// `HALYARD_PATH` from the environment preset the server and first screen,
/// and `HALYARD_NOW` (yyyy-MM-dd) fixes today, for development and
/// screenshots.
@MainActor @Observable
final class ServerSettings {
    private(set) var server: URL?
    private(set) var startPath: String?
    private static let key = "server"

    init() {
        #if DEBUG
        let env = ProcessInfo.processInfo.environment
        if let s = env["HALYARD_NOW"] {
            var cal = Calendar(identifier: .gregorian)
            cal.timeZone = .current
            let parts = s.split(separator: "-").compactMap { Int($0) }
            if parts.count == 3 {
                ComponentsClock.fixed = cal.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
            }
        }
        if let s = env["HALYARD_URL"], let u = URL(string: s), allowedServer(u) {
            server = u
            startPath = env["HALYARD_PATH"]
            return
        }
        #endif
        if let s = UserDefaults.standard.string(forKey: Self.key), let u = URL(string: s), allowedServer(u) {
            server = u
        }
    }

    /// Sets the server. A new origin starts without a token: the old one stays
    /// in the Keychain under the old origin and is never sent to the new one.
    func set(_ url: URL?) {
        server = url
        startPath = nil
        UserDefaults.standard.set(url?.absoluteString, forKey: Self.key)
    }
}

/// The server URL and the token for that server.
struct SettingsView: View {
    let settings: ServerSettings
    @State private var address = ""
    @State private var token = ""
    @State private var problem: String?
    @State private var loadedFor: Origin?

    var body: some View {
        Form {
            Section {
                TextField("Server URL", text: $address, prompt: Text(verbatim: "https://rela.example.com/api/halyard"))
                    .textContentType(.URL)
                    .autocorrectionDisabled()
                    #if os(iOS)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    #endif
                    .onChange(of: address) { tokenFollowsAddress() }
                SecureField("Token (optional)", text: $token)
                    .textContentType(.password)
            } header: {
                Text("Server")
            } footer: {
                Text("The address must use HTTPS. Plain HTTP works only for this device (localhost). The token is kept in the Keychain for this server only.")
            }
            if let problem {
                Text(verbatim: problem).foregroundStyle(.red)
            }
            Section {
                Button("Connect") { save() }
                    .disabled(address.trimmingCharacters(in: .whitespaces).isEmpty)
                if settings.server != nil {
                    Button("Forget this server", role: .destructive) {
                        if let s = settings.server { keychain.set(nil, for: Origin(s)) }
                        settings.set(nil)
                        address = ""
                        token = ""
                    }
                }
            }
        }
        .formStyle(.grouped)
        .navigationTitle("Server")
        .onAppear {
            address = settings.server?.absoluteString ?? ""
            tokenFollowsAddress()
        }
    }

    /// Shows the stored token of the typed address's origin, and nothing for
    /// another origin, so a token typed for one server is not kept for the next.
    private func tokenFollowsAddress() {
        let origin = URL(string: address.trimmingCharacters(in: .whitespaces)).map(Origin.init)
        guard origin != loadedFor else { return }
        loadedFor = origin
        token = origin.flatMap { keychain.token(for: $0) } ?? ""
    }

    private func save() {
        let text = address.trimmingCharacters(in: .whitespaces)
        guard let url = URL(string: text), allowedServer(url) else {
            problem = "Use an https address, or http://localhost for development."
            return
        }
        problem = nil
        let origin = Origin(url)
        if !keychain.set(token.isEmpty ? nil : token, for: origin) {
            problem = "The token could not be saved."
            return
        }
        settings.set(url)
    }
}
