import Foundation
import Testing
@testable import FinancesKit

struct ApiWriteTests {
    @Test(arguments: [
        (ApiRequest.patch("api/transactions/t1", ["reviewed": true]), "PATCH"),
        (ApiRequest.post("api/rules", ["name": "Trip"]), "POST"),
        (ApiRequest.put("api/budget/2030-01", ["plannedCents": 100]), "PUT"),
        (ApiRequest.delete("api/rules/u1"), "DELETE"),
    ])
    func sendsEachMethodSigned(request: ApiRequest, method: String) async throws {
        let transport = FakeTransport(body: Data("{}".utf8))
        let client = ApiClient(credentials: MemoryCredentialStore(sampleCredentials), transport: transport)
        _ = try await client.send(request)
        let sent = try #require(transport.requests.withLock { $0.first })
        #expect(sent.httpMethod == method)
        #expect(sent.url?.absoluteString == "https://finances.example.test/\(request.path)")
        #expect(sent.value(forHTTPHeaderField: "CF-Access-Client-Secret") == "sample-secret")
        #expect(sent.httpBody == request.body)
        #expect(sent.value(forHTTPHeaderField: "Content-Type") == (request.body == nil ? nil : "application/json"))
    }

    @Test func writesMapRefusalToExpired() async throws {
        let client = ApiClient(credentials: MemoryCredentialStore(sampleCredentials), transport: FakeTransport(status: 403))
        await #expect(throws: ApiError.expired) {
            _ = try await client.send(.delete("api/rules/u1"))
        }
    }
}
