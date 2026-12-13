public struct TransferPair: Codable, Sendable, Equatable {
    public var id: String
    public var outId: String
    public var inId: String
    public var confirmed: Bool
}

public struct PaybackLink: Codable, Sendable, Equatable {
    public var id: String
    public var chargeId: String
    public var paybackId: String
    public var confirmed: Bool
}
