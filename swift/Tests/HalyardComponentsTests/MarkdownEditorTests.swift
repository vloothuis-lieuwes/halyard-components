@preconcurrency import ButtermilkCore
@preconcurrency import ButtermilkMarkdown
@preconcurrency import ButtermilkView
import Foundation
import Testing

@testable import HalyardComponents

private func state(_ md: String) throws -> EditorState {
    let doc = try MarkdownDraft.converter.parse(md)
    let s = try EditorState.create(.init(doc: doc))
    // The caret at the end of the first text block.
    let end = 1 + doc.child(0).content.size
    return try s.apply(s.tr.setSelection(ButtermilkCore.TextSelection.create(doc, end)))
}

@Test func loadingAValueIsNoEdit() throws {
    let text = "+ a\n+ b\n\nOld\n\nPara __two__\n"
    let d = MarkdownDraft(text)
    #expect(!d.differs(text))
    #expect(d.differs("Other"))
    // The document as loaded, unchanged: nothing to write.
    #expect(d.edited(d.doc) == nil)
}

@Test func anEditKeepsTheTextOfOtherBlocks() throws {
    let d = MarkdownDraft("+ a\n+ b\n\nOld\n\nPara __two__\n")
    let doc = d.doc
    let edited = doc.copy(Fragment.from([doc.child(0), try MarkdownDraft.converter.parse("New").child(0), doc.child(2)]))
    #expect(d.edited(edited) == "+ a\n+ b\n\nNew\n\nPara __two__\n")
    // Written once: the same document again is nothing new.
    #expect(d.edited(edited) == nil)
    #expect(!d.differs("+ a\n+ b\n\nNew\n\nPara __two__\n"))
}

@Test func theCaretTextCountsLikeTheCore() throws {
    let s = try state("Hi 😀 @T")
    #expect(MarkdownCaret.before(s) == "Hi 😀 @T")
    // `start` counts Unicode scalars: the trigger is the sixth.
    let tr = try #require(MarkdownCaret.replace(s, start: 5, insert: "[TKT-9](/t/9)", converter: MarkdownDraft.converter))
    let doc = try s.apply(tr).doc
    #expect(MarkdownDraft.converter.serialize(doc).hasPrefix("Hi 😀 [TKT-9](/t/9)"))
    #expect(doc.childCount == 1)
}

@Test func aBlockInsertGoesInAsText() throws {
    let s = try state("@x")
    let tr = try #require(MarkdownCaret.replace(s, start: 0, insert: "# Not a heading", converter: MarkdownDraft.converter))
    let doc = try s.apply(tr).doc
    #expect(doc.child(0).type.name == "paragraph")
    #expect(doc.child(0).textContent == "# Not a heading")
}

@Test func noCaretTextInCodeOrWithASelection() throws {
    #expect(MarkdownCaret.before(try state("```\n@x\n```")) == nil)
    let s = try state("Hi")
    let sel = try s.apply(s.tr.setSelection(ButtermilkCore.TextSelection.create(s.doc, 1, 3)))
    #expect(MarkdownCaret.before(sel) == nil)
}

@Test func rawHTMLIsCodeAndOnlyWebLinksAreLinks() throws {
    let doc = try MarkdownDraft.converter.parse("<div onclick=x>hi</div>\n\nA <b>b</b> [j](javascript:alert(1)) [m](mailto:a@b.c) [w](https://e.x) ![i](https://e.x/i.png)\n")
    #expect(doc.child(0).type.name == "html_block")
    #expect(doc.child(0).type.spec.code)
    var r = DocumentRenderer()
    r.linkSchemes = MarkdownEditorModel.linkSchemes
    let text = r.render(doc).text
    var links: [String] = []
    text.enumerateAttributes(in: NSRange(location: 0, length: text.length)) { attrs, _, _ in
        if let url = attrs[.link] as? URL { links.append(url.absoluteString) }
    }
    #expect(links == ["https://e.x"])
}

@Test func aLargeDocumentWritesBackInTime() throws {
    let text = (0..<5000).map { "Paragraph \($0) with *emphasis*." }.joined(separator: "\n\n") + "\n"
    let start = Date()
    let d = MarkdownDraft(text)
    let doc = d.doc
    var blocks = (0..<doc.childCount).map { doc.child($0) }
    blocks[2500] = try MarkdownDraft.converter.parse("Changed").child(0)
    let out = try #require(d.edited(doc.copy(Fragment.from(blocks))))
    #expect(Date().timeIntervalSince(start) < 10)
    #expect(out.utf8.count < text.utf8.count + 100)
    #expect(out.hasPrefix("Paragraph 0 with *emphasis*."))
}
