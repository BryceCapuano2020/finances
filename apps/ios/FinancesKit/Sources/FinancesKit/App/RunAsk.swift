import Foundation
import Observation

public struct RunUndoView: Codable, Sendable, Equatable {
    public struct Confirm: Codable, Sendable, Equatable {
        public var path: String
        public var body: String?
    }

    public struct Blocker: Codable, Sendable, Equatable {
        public var type: String
        public var id: String?
        public var text: String
    }

    public var ok: Bool
    public var toast: String?
    public var skipped: Int
    public var asking: String?
    public var confirm: Confirm?
    public var blockers: [Blocker]
    public var more: String?
}

private struct RunReplyParams: Encodable, Sendable {
    let status: Int
    let body: String
    let message: String
    let done: String
    let path: String
}

@MainActor
@Observable
public final class RunAsk {
    public struct Asked: Equatable, Sendable {
        public let run: String
        public let view: RunUndoView
        let action: ActivityAction
    }

    public private(set) var asked: Asked?
    private var sending = false

    public init() {}

    public func asks(_ action: ActivityAction) -> Bool {
        guard !sending, let question = action.ask else { return false }
        let view = RunUndoView(
            ok: false, skipped: 0, asking: question,
            confirm: RunUndoView.Confirm(path: action.path, body: action.body), blockers: []
        )
        asked = Asked(run: action.op.id, view: view, action: action)
        return true
    }

    public func undo(_ action: ActivityAction, in store: AppStore) async throws -> RunUndoView? {
        guard !sending else { return nil }
        asked = nil
        let request = ApiRequest(method: .post, path: action.path, body: action.body)
        return try await send(request, for: action, in: store)
    }

    public func confirmRunUndo(in store: AppStore) async throws -> RunUndoView? {
        guard !sending, let asked, let confirm = asked.view.confirm else { return nil }
        self.asked = nil
        let request = ApiRequest(method: .post, path: confirm.path, body: confirm.body)
        return try await send(request, for: asked.action, in: store)
    }

    public func cancel() {
        asked = nil
    }

    private func send(
        _ request: ApiRequest, for action: ActivityAction, in store: AppStore
    ) async throws -> RunUndoView? {
        sending = true
        defer { sending = false }
        guard let reply = try await store.perform(request) else { return nil }
        let params = RunReplyParams(
            status: reply.status, body: reply.body, message: reply.message,
            done: action.op.done, path: action.path
        )
        let view: RunUndoView? = await store.view("runUndo", params)
        if let view, view.asking != nil || !view.blockers.isEmpty {
            asked = Asked(run: action.op.id, view: view, action: action)
        }
        return view
    }
}
