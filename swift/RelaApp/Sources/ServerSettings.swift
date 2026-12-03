import Foundation
import Security
import SwiftUI

/// The scheme, host and port of a URL: the unit a token belongs to.
struct Origin: Hashable, Sendable {
    let scheme: String
    let host: String
    let port: Int

    init(_ url: URL) {
        scheme = url.scheme?.lowercased() ?? ""
        host = url.host?.lowercased() ?? ""
        port = url.port ?? (scheme == "https" ? 443 : 80)
    }

    var key: String { "\(scheme)://\(host):\(port)" }
}

/// Whether the app may talk to url: `https`, or `http` to a loopback host
/// for development. Other plain-http hosts are refused in every build.
func allowedServer(_ url: URL) -> Bool {
    let o = Origin(url)
    guard !o.host.isEmpty, url.user == nil, url.password == nil else { return false }
    if o.scheme == "https" { return true }
    return o.scheme == "http" && ["localhost", "127.0.0.1", "::1"].contains(o.host)
}

/// The server URL in user defaults. In debug builds `HALYARD_URL` and
/// `HALYARD_PATH` from the environment preset the server and first screen,
/// for development and screenshots.
@MainActor @Observable
final class ServerSettings {
    private(set) var server: URL?
    private(set) var startPath: String?
    private static let key = "server"

    init() {
        #if DEBUG
        let env = ProcessInfo.processInfo.environment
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

/// Bearer tokens in the Keychain, one per server origin, readable only
/// while the device is unlocked and never synced.
enum Keychain {
    private static let service = "dev.halyard.rela.token"

    static func token(for origin: Origin) -> String? {
        var query = base(origin)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    @discardableResult
    static func set(_ token: String?, for origin: Origin) -> Bool {
        SecItemDelete(base(origin) as CFDictionary)
        guard let token, !token.isEmpty else { return true }
        var item = base(origin)
        item[kSecValueData as String] = Data(token.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    private static func base(_ origin: Origin) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: origin.key,
            kSecAttrSynchronizable as String: false,
        ]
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
                        if let s = settings.server { Keychain.set(nil, for: Origin(s)) }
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
        token = origin.flatMap { Keychain.token(for: $0) } ?? ""
    }

    private func save() {
        let text = address.trimmingCharacters(in: .whitespaces)
        guard let url = URL(string: text), allowedServer(url) else {
            problem = "Use an https address, or http://localhost for development."
            return
        }
        problem = nil
        let origin = Origin(url)
        if !Keychain.set(token.isEmpty ? nil : token, for: origin) {
            problem = "The token could not be saved."
            return
        }
        settings.set(url)
    }
}
