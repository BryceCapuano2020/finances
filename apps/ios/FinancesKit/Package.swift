// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "FinancesKit",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "FinancesKit", targets: ["FinancesKit"])],
    targets: [
        .target(name: "FinancesKit"),
        .testTarget(name: "FinancesKitTests", dependencies: ["FinancesKit"]),
    ]
)
