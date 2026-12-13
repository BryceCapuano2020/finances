import Foundation
import Testing
@testable import FinancesKit

struct KeychainCredentialStoreTests {
    @Test func savesLoadsAndClears() throws {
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
