import Foundation
import Synchronization
@testable import FinancesKit

enum Stub {
    static func logic() throws -> SharedLogic {
        try SharedLogic(script: stubScript)
    }
}

func sameJSON(_ left: Data, _ right: Data) throws -> Bool {
    let a = try JSONSerialization.jsonObject(with: left, options: .fragmentsAllowed) as AnyObject
    let b = try JSONSerialization.jsonObject(with: right, options: .fragmentsAllowed) as AnyObject
    return a.isEqual(b)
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
