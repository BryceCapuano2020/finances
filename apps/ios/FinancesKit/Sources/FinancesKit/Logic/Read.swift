public enum HistoryState: String, Decodable, Sendable {
    case loading, failed, stale, ready
}

public struct Read<Value: Decodable & Sendable>: Decodable, Sendable {
    public var history: HistoryState?
    public var value: Value?

    private enum Key: String, CodingKey {
        case historyRead
    }

    public init(from decoder: Decoder) throws {
        let answer = try decoder.container(keyedBy: Key.self)
        history = try answer.decodeIfPresent(HistoryState.self, forKey: .historyRead)
        value = history == .loading || history == .failed ? nil : try Value(from: decoder)
    }
}
