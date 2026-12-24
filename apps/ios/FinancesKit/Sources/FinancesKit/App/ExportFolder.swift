import Foundation

public struct ExportFolder: Sendable {
    let root: URL

    public init(root: URL = URL.temporaryDirectory.appending(path: "export", directoryHint: .isDirectory)) {
        self.root = root
    }

    public func save(
        _ name: String, isolation: isolated (any Actor)? = #isolation, _ download: () async throws -> Data
    ) async throws -> URL? {
        clear()
        let data: Data
        do {
            data = try await download()
        } catch {
            if Task.isCancelled { return nil }
            throw error
        }
        guard !Task.isCancelled else { return nil }
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let url = root.appending(path: name)
        #if os(iOS)
        try data.write(to: url, options: [.atomic, .completeFileProtection])
        #else
        try data.write(to: url, options: .atomic)
        #endif
        return url
    }

    public func clear() {
        try? FileManager.default.removeItem(at: root)
    }
}
