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

    public init(source: SnapshotSource, file: URL = .applicationSupportDirectory.appending(path: "snapshot.json")) {
        self.source = source
        self.file = file
    }

    public func cached() -> Snapshot? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }

    public func refresh(today: String) async throws -> Snapshot {
        let snapshot = try await source.snapshot(from: historyStart(today: today), to: today)
        try write(snapshot)
        return snapshot
    }

    public func save(_ snapshot: Snapshot) {
        try? write(snapshot)
    }

    private func write(_ snapshot: Snapshot) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(snapshot).write(to: file, options: [.atomic, .completeFileProtection])
    }

    public func clear() {
        try? FileManager.default.removeItem(at: file)
    }
}
