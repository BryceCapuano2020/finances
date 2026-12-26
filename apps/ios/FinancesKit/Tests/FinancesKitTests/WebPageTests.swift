import Foundation
import Testing
@testable import FinancesKit

@MainActor
struct WebPageTests {
    @Test(.enabled(if: Golden.ready))
    func opensAWebPageOnTheSignedInServer() async throws {
        for base in ["https://finances.example.test", "https://finances.example.test/"] {
            let store = try makeStore(credentials: Credentials(
                baseURL: URL(string: base)!, clientId: "sample-id.access", clientSecret: "sample-secret"
            ))
            await store.load(demo: false)
            #expect(store.webPage("settings/data")?.absoluteString == "https://finances.example.test/#/settings/data")
        }
    }

    @Test(.enabled(if: Golden.ready))
    func hasNoWebPageInDemoOrSignedOut() async throws {
        let demo = try makeStore()
        await demo.load(demo: true)
        #expect(demo.webPage("settings/data") == nil)
        #expect(try makeStore(credentials: nil).webPage("settings/data") == nil)
    }
}
