import Testing
@testable import HalyardComponents

/// A search field keeps what the user typed after it opens the query (core 10.1).
@Test func searchEchoKeepsTypingUntilTheReply() {
    var e = SearchEcho()
    #expect(e.page("", waiting: false) == "")
    #expect(e.needs("a", page: ""))
    e.open("a")
    // The user deletes back to the page's value: the query for "a" is undone.
    #expect(e.needs("", page: ""))
    e.open("patch ")
    // The reply, normalized by the server, does not overwrite the text.
    #expect(e.page("patch", waiting: false) == nil)
    #expect(!e.needs("patch ", page: "patch"))
    // A later change, such as a cleared filter, shows.
    #expect(e.page("", waiting: false) == "")
    // While the pause runs, nothing from the page shows.
    #expect(e.page("x", waiting: true) == nil)
}
