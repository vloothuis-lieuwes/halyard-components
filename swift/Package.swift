// swift-tools-version: 6.0
import PackageDescription

// The Halyard core package is the halyard repository. During the rela port it
// is pinned to a pushed commit; a release depends on a tagged version.
let package = Package(
    name: "HalyardComponents",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "HalyardComponents", targets: ["HalyardComponents"]),
        .library(name: "RelaSettings", targets: ["RelaSettings"]),
    ],
    dependencies: [
        .package(url: "https://github.com/vloothuis-lieuwes/halyard", revision: "27a87019a6973596a5c39a7aba7a8d76bf6d6eb7"),
    ],
    targets: [
        .target(name: "HalyardComponents", dependencies: [
            .product(name: "Halyard", package: "Halyard"),
            .product(name: "HalyardUI", package: "Halyard"),
        ]),
        .target(name: "RelaSettings"),
        .testTarget(name: "HalyardComponentsTests", dependencies: ["HalyardComponents"]),
        .testTarget(name: "RelaSettingsTests", dependencies: ["RelaSettings"]),
    ]
)
