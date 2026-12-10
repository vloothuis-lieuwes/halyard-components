// swift-tools-version: 6.0
import PackageDescription

// The Halyard core package is the halyard repository. During the rela port it
// is pinned to a pushed commit; a release depends on a tagged version.
// Buttermilk, the native Markdown editor, is pinned to a commit too, and so
// is the version of swift-markdown it parses with, as no lockfile is kept.
let package = Package(
    name: "HalyardComponents",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "HalyardComponents", targets: ["HalyardComponents"]),
        .library(name: "RelaSettings", targets: ["RelaSettings"]),
    ],
    dependencies: [
        .package(url: "https://github.com/vloothuis-lieuwes/halyard", revision: "f220772eb0fab26d5c8c700943d6b4e25bf30cc2"),
        .package(url: "https://github.com/vloothuis/buttermilk", revision: "25d7ff19a9af9272d4e720a7a4a9dfd630238434"),
        .package(url: "https://github.com/swiftlang/swift-markdown.git", exact: "0.9.0"),
        .package(url: "https://github.com/swiftlang/swift-cmark.git", exact: "0.9.0"),
    ],
    targets: [
        .target(name: "HalyardComponents", dependencies: [
            .product(name: "Halyard", package: "Halyard"),
            .product(name: "HalyardUI", package: "Halyard"),
            .product(name: "ButtermilkCore", package: "buttermilk"),
            .product(name: "ButtermilkView", package: "buttermilk"),
            .product(name: "ButtermilkMarkdown", package: "buttermilk"),
            .product(name: "Markdown", package: "swift-markdown"),
            .product(name: "cmark-gfm", package: "swift-cmark"),
        ]),
        .target(name: "RelaSettings"),
        .testTarget(name: "HalyardComponentsTests", dependencies: ["HalyardComponents"]),
        .testTarget(name: "RelaSettingsTests", dependencies: ["RelaSettings"]),
    ]
)
