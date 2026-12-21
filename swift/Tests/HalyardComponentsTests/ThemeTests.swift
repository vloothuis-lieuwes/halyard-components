import SwiftUI
import Testing

@testable import HalyardComponents

// The generated OpenVWR theme (OpenVWRTheme.gen.swift, from
// spec/themes/openvwr.json) resolves each mode to its own colours.
@Test func themeModes() {
    let t = HalyardTheme.openvwr
    #expect(t.name == "openvwr")
    #expect(t.colors(.light, .standard).accent == Hex("#de3420").color)
    #expect(t.colors(.dark, .standard).accent == Hex("#f84f39").color)
    #expect(t.colors(.light, .increased).accent == Hex("#b21300").color)
    #expect(t.colors(.dark, .increased).accent == Hex("#fe6e58").color)
    #expect(t.colors(.light, .standard).pageBG == Hex("#f4f5f7").color)
}

// Without a theme the views keep the app's accent colour.
@Test func themeDefaults() {
    let env = EnvironmentValues()
    #expect(env.halyardTheme == nil)
    #expect(env.halyardAccent == Color.accentColor)
}
