import Foundation
import Synchronization
@testable import FinancesKit

enum Shared {
    static func logic() throws -> SharedLogic {
        try SharedLogic(script: String(contentsOf: Golden.bundle, encoding: .utf8))
    }
}

let today = "2030-01-15"

func snapshotText(reviewed: [String] = [], asOf: String = "2030-01-15", extra: String = "") -> String {
    func row(_ id: String, _ date: String, _ cents: Int, _ merchant: String) -> String {
        """
        {"id":"\(id)","accountId":"a1","date":"\(date)","amountCents":\(cents),"merchant":"\(merchant)",
        "rawDescription":"\(merchant)","categoryId":"c1","notes":"","pending":false,"reviewed":\(reviewed.contains(id))}
        """
    }
    return """
    {"asOf":"\(asOf)",
    "accounts":[{"id":"a1","source":"manual","externalId":"x1","name":"Everyday Checking","institution":"Sample Bank",
    "type":"cash","subtype":"checking","balanceCents":250000,"updatedAt":"2030-01-15T00:00:00Z"}],
    "categories":[{"id":"c1","name":"Groceries","group":"Food","kind":"expense","variability":"flexible",
    "rollover":false,"emoji":"","disabled":false}],
    "transactions":[\(row("t1", "2030-01-10", -4500, "Market")),\(row("t2", "2030-01-12", -1250, "Cafe"))],
    "budget":[{"month":"2030-01","categoryId":"c1","plannedCents":30000,"rolloverCents":0}],
    "recurring":[],"rules":[],"holdings":[]\(extra)}
    """
}

func sameJSON(_ left: Data, _ right: Data) throws -> Bool {
    func rewritten(_ data: Data) throws -> AnyObject {
        let value = try JSONSerialization.jsonObject(with: data, options: .fragmentsAllowed)
        let text = try JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed)
        return try JSONSerialization.jsonObject(with: text, options: .fragmentsAllowed) as AnyObject
    }
    return try rewritten(left).isEqual(rewritten(right))
}

final class MemoryCredentialStore: CredentialStore {
    private let stored: Mutex<Credentials?>

    init(_ credentials: Credentials? = nil) {
        stored = Mutex(credentials)
    }

    func load() throws -> Credentials? { stored.withLock { $0 } }
    func save(_ credentials: Credentials) throws { stored.withLock { $0 = credentials } }
    func clear() throws { stored.withLock { $0 = nil } }
}

let sampleCredentials = Credentials(
    baseURL: URL(string: "https://finances.example.test")!,
    clientId: "sample-id.access",
    clientSecret: "sample-secret"
)
