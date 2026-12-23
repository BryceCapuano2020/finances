import Foundation

public struct Change: Sendable {
    public let apply: @Sendable (Snapshot) -> Snapshot
    public let request: ApiRequest?

    public init(request: ApiRequest?, apply: @escaping @Sendable (Snapshot) -> Snapshot) {
        self.apply = apply
        self.request = request
    }
}

public struct Edit: Sendable {
    public let id = UUID()
    public let title: String
    public let forward: Change
    public let backward: Change?

    public init(title: String, forward: Change, backward: Change?) {
        self.title = title
        self.forward = forward
        self.backward = backward
    }
}
