import Testing

@testable import HalyardComponents

@Test func surfaceInsetFollowsTheEnum() {
    #expect(Components.SurfaceV1.InsetValue.allCases.map(SurfaceDecoration.inset) == [0, 4, 8, 16])
    #expect(Components.SurfaceV1(["inset": .string("lg")]).inset == .lg)
}

@Test func surfaceHasAPillVariant() {
    #expect(Components.SurfaceV1(["variant": .string("pill"), "tone": .string("success")]).variant == .pill)
}
