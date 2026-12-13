#if os(macOS)
import AppKit
import SwiftUI

@testable import Halyard
@testable import HalyardComponents
@testable import HalyardUI

/// One element as assistive technology finds it.
@MainActor struct Spoken {
    private let node: AnyObject

    init(_ node: Any) { self.node = node as AnyObject }

    /// The name: the label, or the title, which a menu has instead.
    var label: String {
        let l = (node.accessibilityLabel?() ?? nil) ?? ""
        return l.isEmpty ? (node.accessibilityTitle?() ?? nil) ?? "" : l
    }
    var value: String {
        // Called by name: NSObject has more than one accessibilityValue.
        let get = Selector(("accessibilityValue"))
        guard let o = node as? NSObject, o.responds(to: get) else { return "" }
        return o.perform(get)?.takeUnretainedValue() as? String ?? ""
    }
    var actions: [String] { ((node.accessibilityCustomActions?() ?? nil) ?? []).map(\.name) }
    var frame: NSRect { node.accessibilityFrame?() ?? .zero }
    func press() { _ = node.accessibilityPerformPress?() }

    /// The element and all below it, in order.
    func all(_ depth: Int = 0) -> [Spoken] {
        guard depth < 60 else { return [] }
        return [self] + ((node.accessibilityChildren?() ?? nil) ?? []).flatMap { Spoken($0).all(depth + 1) }
    }
}

/// A view in a transparent window, with its accessibility tree on, so a test
/// can read what the user gets and press or click it.
@MainActor final class Stage {
    let window: NSWindow
    let host: NSHostingView<AnyView>

    init(_ view: some View, width: CGFloat = 500, height: CGFloat = 700) {
        // SwiftUI builds its accessibility tree only once assistive technology asks for it.
        NSApplication.shared.perform(Selector(("accessibilitySetValue:forAttribute:")), with: true, with: "AXEnhancedUserInterface")
        let frame = NSRect(x: 0, y: 0, width: width, height: height)
        host = NSHostingView(rootView: AnyView(view))
        window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.alphaValue = 0
        window.contentView = host
        host.frame = frame
        window.orderFrontRegardless()
    }

    func show(_ view: some View) { host.rootView = AnyView(view) }

    var elements: [Spoken] { Spoken(host).all() }
    /// Every label, value and custom action, as one text.
    var text: String { elements.flatMap { [$0.label, $0.value] + $0.actions }.filter { !$0.isEmpty }.joined(separator: "\n") }
    func find(_ label: String) -> Spoken? { elements.first { $0.label == label } }

    /// Waits until ok holds, for at most 5 seconds.
    func until(_ ok: () -> Bool) async throws -> Bool {
        for _ in 0..<100 {
            host.layoutSubtreeIfNeeded()
            window.displayIfNeeded()
            if ok() { return true }
            try await Task.sleep(for: .milliseconds(50))
        }
        return ok()
    }

    /// Clicks the window at a point in screen coordinates.
    func click(_ at: NSPoint) {
        let p = window.convertPoint(fromScreen: at)
        func event(_ type: NSEvent.EventType) -> NSEvent? {
            NSEvent.mouseEvent(with: type, location: p, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseDown ? 1 : 0)
        }
        guard let down = event(.leftMouseDown), let up = event(.leftMouseUp) else { return }
        // Selectable text on macOS 15 waits for the release before the press
        // returns, so one is in the queue first. Other views get theirs after
        // the press. A posted event stops the current run loop, and the test
        // run ends with its own, so this has a loop of its own.
        CFRunLoopPerformBlock(CFRunLoopGetMain(), CFRunLoopMode.defaultMode.rawValue) { [window] in
            MainActor.assumeIsolated {
                window.postEvent(up, atStart: false)
                window.sendEvent(down)
                window.discardEvents(matching: .leftMouseUp, before: nil)
                window.sendEvent(up)
            }
        }
        CFRunLoopRunInMode(.defaultMode, 1, true)
    }

    func close() { window.close() }
}

/// The session context of page, for drawing its blocks one by one.
@MainActor func stageContext(_ page: Page) async throws -> (PageContext, StubClient) {
    let client = StubClient(page)
    return (try await stageContext(page, client), client)
}

@MainActor func stageContext(_ page: Page, _ client: any SessionClient) async throws -> PageContext {
    let r = Renderers.components()
    let session = PageSession(client: client, path: page.path, options: r.optimisticOptions)
    try await session.load()
    return PageContext(session: session, renderers: r, client: client, hooks: ScreenHooks(navigate: { _, _ in }))
}

/// The rows of blocks, as a page draws them.
@MainActor func rows(_ c: PageContext, _ blocks: [Block]) -> some View {
    VStack { ForEach(blocks) { b in BlockRow(block: b) } }.environment(c).frame(width: 500, height: 700)
}
#endif
