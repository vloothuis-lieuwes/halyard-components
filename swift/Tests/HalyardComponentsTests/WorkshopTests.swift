import Testing

@testable import HalyardComponents

@MainActor
@Test func qrCodeKeepsTheQuietZoneAndBoundsUTF8Input() throws {
    let code = try #require(QRCode.image("Hi"))
    #expect(code.width == code.height)
    #expect(code.width >= 21 + 8)
    #expect(QRCode.image("") == nil)
    #expect(QRCode.image(String(repeating: "é", count: 256)) != nil)
    #expect(QRCode.image(String(repeating: "é", count: 257)) == nil)
}
