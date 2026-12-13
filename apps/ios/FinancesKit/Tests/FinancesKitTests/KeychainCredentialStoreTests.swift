import Foundation
import Testing
@testable import FinancesKit

struct KeychainCredentialStoreTests {
    static let hasKeychain: Bool = {
        #if os(macOS)
        true
        #else
        false
        #endif
    }()

    @Test(.enabled(if: hasKeychain, "a test bundle without a host app has no keychain entitlement on iOS"))
    func savesLoadsAndClears() throws {
        let store = KeychainCredentialStore(service: "dev.finances.tests.\(UUID().uuidString)")
        defer { try? store.clear() }
        #expect(try store.load() == nil)
        try store.save(sampleCredentials)
        #expect(try store.load() == sampleCredentials)
        try store.save(Credentials(baseURL: sampleCredentials.baseURL, clientId: "next", clientSecret: "next"))
        #expect(try store.load()?.clientId == "next")
        try store.clear()
        #expect(try store.load() == nil)
    }
}
