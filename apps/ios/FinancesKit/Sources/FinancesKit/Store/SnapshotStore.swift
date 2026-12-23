import Foundation

public protocol SnapshotLoading: Sendable {
    func cached() async -> String?
    func fetch(today: String) async throws -> String
    func save(_ text: String) async
    func clear() async
}

public actor SnapshotStore: SnapshotLoading {
    let source: SnapshotSource
    let file: URL
    let protection: Data.WritingOptions

    public init(
        source: SnapshotSource,
        file: URL = .applicationSupportDirectory.appending(path: "snapshot.json"),
        protection: Data.WritingOptions = .completeFileProtection
    ) {
        self.source = source
        self.file = file
        self.protection = protection
    }

    public func cached() -> String? {
        try? String(contentsOf: file, encoding: .utf8)
    }

    public func fetch(today: String) async throws -> String {
        try await source.snapshot(from: historyStart(today: today), to: today)
    }

    public func save(_ text: String) {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? Data(text.utf8).write(to: file, options: [.atomic, protection])
    }

    public func clear() {
        try? FileManager.default.removeItem(at: file)
        try? FileManager.default.removeItem(at: file.deletingLastPathComponent().appending(path: SideCache.name))
    }
}
