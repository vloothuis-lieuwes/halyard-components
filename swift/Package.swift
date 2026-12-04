// swift-tools-version: 6.0
import PackageDescription

// The Halyard core package is the halyard repository. During the rela port it
// is used from a local checkout; a release depends on a tagged version.
let package = Package(
    name: "HalyardComponents",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "HalyardComponents", targets: ["HalyardComponents"]),
    ],
    dependencies: [
        .package(name: "Halyard", path: "../../../halyard/halyard-rela-port-1af3a0"),
    ],
    targets: [
        .target(name: "HalyardComponents", dependencies: [
            .product(name: "Halyard", package: "Halyard"),
            .product(name: "HalyardUI", package: "Halyard"),
        ]),
        .testTarget(name: "HalyardComponentsTests", dependencies: ["HalyardComponents"]),
    ]
)
