import Foundation
import Halyard
import HalyardUI

#if canImport(UIKit)
import UIKit
#else
import AppKit
#endif

/// The most characters copy@1 copies (vocabulary 19).
let maxCopy = 4096

/// What a client copies for a copy@1 text: one line, without control, bidi
/// and invisible characters. Nil when nothing is left, or when s has more
/// than `maxCopy` characters (code points): a longer text is never cut, as a
/// part of it may mean something else.
func copyText(_ s: String) -> String? {
    guard s.unicodeScalars.prefix(maxCopy + 1).count <= maxCopy else { return nil }
    var out = String.UnicodeScalarView()
    var broke = false
    for c in s.unicodeScalars where !copyHidden(c) {
        let isBreak = copyBreak(c)
        if !isBreak { out.append(c) } else if !broke { out.append(" ") }
        broke = isBreak
    }
    let text = String(out).trimmingCharacters(in: CharacterSet(charactersIn: " "))
    return text.isEmpty ? nil : text
}

/// A tab or a line break.
private func copyBreak(_ c: Unicode.Scalar) -> Bool {
    switch c.value {
    case 0x09...0x0D, 0x85, 0x2028, 0x2029: true
    default: false
    }
}

/// A control character, a bidi control, or a character that draws nothing
/// and could hide data. The zero-width joiners stay: emoji and Persian need them.
private func copyHidden(_ c: Unicode.Scalar) -> Bool {
    switch c.value {
    case 0x00...0x08, 0x0E...0x1F, 0x7F...0x84, 0x86...0x9F, 0xAD, 0x61C, 0x180E, 0x200B, 0x200E, 0x200F,
        0x202A...0x202E, 0x2060...0x206F, 0xFEFF, 0xFFF9...0xFFFB, 0xE0000...0xE007F: true
    default: false
    }
}

/// Puts s on the device's clipboard. False when that failed.
@MainActor func writePasteboard(_ s: String) -> Bool {
    #if canImport(UIKit)
    UIPasteboard.general.string = s
    return true
    #else
    NSPasteboard.general.clearContents()
    return NSPasteboard.general.setString(s, forType: .string)
    #endif
}

extension Renderers {
    /// Registers the action kind copy@1 (vocabulary 19). A page of a native
    /// app has no web address, so only the text counts here.
    mutating func addCopy(write: @escaping @MainActor (String) -> Bool = writePasteboard) {
        action(Components.CopyV1.self, offers: { copyText($0.text) != nil }) { item in
            guard let s = copyText(item.props.text) else { return }
            item.notice(write(s) ? item.strings.copied(s) : item.strings(.copyFailed))
        }
    }
}
