import Foundation
import Observation

public actor SideCache {
    let folder: URL
    let protection: Data.WritingOptions

    public init(
        folder: URL = .applicationSupportDirectory.appending(path: SideCache.name),
        protection: Data.WritingOptions = .completeFileProtection
    ) {
        self.folder = folder
        self.protection = protection
    }

    public static let name = "side"

    private func file(_ key: String) -> URL {
        let safe = key.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? key
        return folder.appending(path: "\(safe).json")
    }

    func load(_ key: String) -> String? {
        try? String(contentsOf: file(key), encoding: .utf8)
    }

    func save(_ text: String, _ key: String) {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? Data(text.utf8).write(to: file(key), options: [.atomic, protection])
    }
}

@MainActor
@Observable
public final class SideData {
    public private(set) var stamp = 0
    public private(set) var nowMs = 0
    public private(set) var texts: [String: String] = [:]
    private var files: [String: String] = [:]
    private var owner: Owner?
    private let cache: SideCache

    private struct Owner: Equatable {
        let session: Int
        let credentials: Credentials?

        @MainActor init(_ store: AppStore) {
            session = store.session
            credentials = store.storedCredentials()
        }
    }

    public init(cache: SideCache = SideCache()) {
        self.cache = cache
    }

    public func texts(for store: AppStore) -> [String: String] {
        owner == Owner(store) ? texts : [:]
    }

    public func refresh(_ reads: [SideRead], from store: AppStore) async {
        guard store.hasData, !store.demo, !reads.isEmpty else { return }
        let opened = Owner(store)
        if owner != opened {
            owner = opened
            texts = [:]
            files = [:]
        }
        var found = false
        for read in reads where files[read.key] != read.file {
            let cached = await cache.load(read.file)
            guard opened == Owner(store) else { return }
            files[read.key] = read.file
            texts["\(read.key)Error"] = nil
            if let cached { texts[read.key] = cached }
            found = true
        }
        if found { publish() }
        let writer = store.writer
        let answers = await withTaskGroup(of: (SideRead, Result<String, Error>).self) { group in
            for read in reads {
                group.addTask {
                    do {
                        let data = try await writer.send(ApiRequest(method: .get, path: read.path, body: nil))
                        return (read, .success(String(decoding: data, as: UTF8.self)))
                    } catch {
                        return (read, .failure(error))
                    }
                }
            }
            var all: [(SideRead, Result<String, Error>)] = []
            for await answer in group { all.append(answer) }
            return all
        }
        guard !Task.isCancelled, opened == Owner(store) else { return }
        for (read, answer) in answers {
            switch answer {
            case .success(let text):
                guard opened == Owner(store) else { return }
                texts[read.key] = text
                texts["\(read.key)Error"] = nil
                await cache.save(text, read.file)
            case .failure:
                if await cache.load(read.file) == nil { texts["\(read.key)Error"] = "Can't load" }
            }
        }
        guard opened == Owner(store) else { return }
        publish()
    }

    private func publish() {
        nowMs = Int(Date().timeIntervalSince1970 * 1000)
        stamp += 1
    }
}

extension WealthParams {
    @MainActor
    public func filled(_ side: SideData, for store: AppStore) -> WealthParams {
        var params = self
        (params.data, params.nowMs, params.stamp) = (side.texts(for: store), side.nowMs, side.stamp)
        return params
    }
}

extension AccountParams {
    @MainActor
    public func filled(_ side: SideData, for store: AppStore) -> AccountParams {
        var params = self
        (params.data, params.nowMs, params.stamp) = (side.texts(for: store), side.nowMs, side.stamp)
        return params
    }
}
