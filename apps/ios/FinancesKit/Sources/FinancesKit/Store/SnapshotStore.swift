import Foundation

public protocol SnapshotLoading: Sendable {
    func cached() async -> Snapshot?
    func refresh(today: String) async throws -> Snapshot
    func save(_ snapshot: Snapshot) async
    func clear() async
}

public actor SnapshotStore: SnapshotLoading {
    let source: SnapshotSource
    let file: URL
    let protection: Data.WritingOptions
    private var clears = 0

    public init(
        source: SnapshotSource,
        file: URL = .applicationSupportDirectory.appending(path: "snapshot.json"),
        protection: Data.WritingOptions = .completeFileProtection
    ) {
        self.source = source
        self.file = file
        self.protection = protection
    }

    public func cached() -> Snapshot? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }

    public func refresh(today: String) async throws -> Snapshot {
        let before = clears
        let snapshot = try await source.snapshot(from: historyStart(today: today), to: today)
        if before == clears { try write(snapshot) }
        return snapshot
    }

    public func save(_ snapshot: Snapshot) {
        try? write(snapshot)
    }

    private func write(_ snapshot: Snapshot) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(snapshot).write(to: file, options: [.atomic, protection])
    }

    public func clear() {
        clears += 1
        try? FileManager.default.removeItem(at: file)
    }
}
