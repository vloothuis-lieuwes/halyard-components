import SwiftUI

/// A brand theme (spec/design/brand-theme.md): the colour of every role in
/// light, dark and increased-contrast modes. `go/cmd/themegen` writes one
/// as a static member from a theme file. Set it with `.halyardTheme(_:)`
/// around the Halyard view: the views draw their accent from it, and the
/// app's own views can read every role from `\.halyardTheme`.
public struct HalyardTheme: Sendable, Equatable {
    /// The colours of one mode, one per role.
    public struct Colors: Sendable, Equatable {
        public let bg, bgRaised, bgSunken, pageBG, bgHover, bgActive: Color
        public let sidebarBG, sidebarHover, sidebarActive: Color
        public let border, borderRaised, borderStrong, bgSelected: Color
        public let text, textMuted, textSubtle, textInverse: Color
        public let accent, accentHover, accentText, focus: Color

        /// Takes "#rrggbb" colours, as themegen writes them. Anything else is black.
        public init(
            bg: String, bgRaised: String, bgSunken: String, pageBG: String, bgHover: String, bgActive: String,
            sidebarBG: String, sidebarHover: String, sidebarActive: String,
            border: String, borderRaised: String, borderStrong: String, bgSelected: String,
            text: String, textMuted: String, textSubtle: String, textInverse: String,
            accent: String, accentHover: String, accentText: String, focus: String
        ) {
            func c(_ s: String) -> Color { Hex(s).color }
            (self.bg, self.bgRaised, self.bgSunken, self.pageBG) = (c(bg), c(bgRaised), c(bgSunken), c(pageBG))
            (self.bgHover, self.bgActive) = (c(bgHover), c(bgActive))
            (self.sidebarBG, self.sidebarHover, self.sidebarActive) = (c(sidebarBG), c(sidebarHover), c(sidebarActive))
            (self.border, self.borderRaised, self.borderStrong, self.bgSelected) = (c(border), c(borderRaised), c(borderStrong), c(bgSelected))
            (self.text, self.textMuted, self.textSubtle, self.textInverse) = (c(text), c(textMuted), c(textSubtle), c(textInverse))
            (self.accent, self.accentHover, self.accentText, self.focus) = (c(accent), c(accentHover), c(accentText), c(focus))
        }
    }

    /// The theme's name, as in its theme file.
    public let name: String
    private let modes: [Colors]

    public init(name: String, light: Colors, dark: Colors, lightMore: Colors, darkMore: Colors) {
        self.name = name
        modes = [light, dark, lightMore, darkMore]
    }

    /// The colours for a colour scheme and contrast.
    public func colors(_ scheme: ColorScheme, _ contrast: ColorSchemeContrast) -> Colors {
        modes[PaletteMode(scheme, contrast).rawValue]
    }
}

private struct ThemeKey: EnvironmentKey { static let defaultValue: HalyardTheme? = nil }
private struct AccentKey: EnvironmentKey { static let defaultValue = Color.accentColor }

extension EnvironmentValues {
    /// The brand theme set with `.halyardTheme(_:)`, or nil.
    public var halyardTheme: HalyardTheme? {
        get { self[ThemeKey.self] }
        set { self[ThemeKey.self] = newValue }
    }

    /// The accent the views draw with: the theme's accent for the current
    /// mode, or the app's accent colour without a theme.
    public var halyardAccent: Color {
        get { self[AccentKey.self] }
        set { self[AccentKey.self] = newValue }
    }
}

extension View {
    /// Draws the Halyard views inside with a brand theme: its accent, in the
    /// current colour scheme and contrast, becomes the tint and the views'
    /// accent. nil leaves the app's accent colour.
    public func halyardTheme(_ theme: HalyardTheme?) -> some View {
        modifier(ThemeModifier(theme: theme))
    }
}

private struct ThemeModifier: ViewModifier {
    let theme: HalyardTheme?
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast

    func body(content: Content) -> some View {
        if let theme {
            let accent = theme.colors(scheme, contrast).accent
            content.tint(accent).environment(\.halyardAccent, accent).environment(\.halyardTheme, theme)
        } else {
            content
        }
    }
}
