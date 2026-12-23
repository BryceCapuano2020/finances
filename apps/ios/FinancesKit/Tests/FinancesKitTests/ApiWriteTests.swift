import Foundation
import Testing
@testable import FinancesKit

struct ApiWriteTests {
    func send(_ request: ApiRequest, to base: String = "https://finances.example.test") async throws -> URLRequest {
        let transport = FakeTransport(body: Data("{}".utf8))
        var credentials = sampleCredentials
        credentials.baseURL = try #require(URL(string: base))
        _ = try await ApiClient(credentials: MemoryCredentialStore(credentials), transport: transport).send(request)
        return try #require(transport.requests.withLock { $0.first })
    }

    @Test(arguments: [ApiRequest.Method.patch, .post, .put, .delete])
    func sendsEachWriteSigned(method: ApiRequest.Method) async throws {
        let body = method == .delete ? nil : #"{"reviewed":true}"#
        let sent = try await send(ApiRequest(method: method, path: "api/rules/u1", body: body))
        #expect(sent.httpMethod == method.rawValue)
        #expect(sent.url?.absoluteString == "https://finances.example.test/api/rules/u1")
        #expect(sent.value(forHTTPHeaderField: "CF-Access-Client-Secret") == "sample-secret")
        #expect(sent.httpBody == body.map { Data($0.utf8) })
        #expect(sent.value(forHTTPHeaderField: "Content-Type") == (body == nil ? nil : "application/json"))
        #expect(sent.value(forHTTPHeaderField: "Origin") == "https://finances.example.test")
    }

    @Test(arguments: [
        ("https://finances.example.test/", "https://finances.example.test"),
        ("https://Finances.Example.test:443/app/", "https://finances.example.test"),
        ("https://finances.example.test:8787", "https://finances.example.test:8787"),
    ])
    func originIsTheSchemeAndHostOfTheServer(base: String, origin: String) async throws {
        let sent = try await send(patch("t1", true), to: base)
        #expect(sent.value(forHTTPHeaderField: "Origin") == origin)
    }

    @Test func writesMapRefusalToExpired() async throws {
        let client = ApiClient(credentials: MemoryCredentialStore(sampleCredentials), transport: FakeTransport(status: 403))
        await #expect(throws: ApiError.expired) {
            _ = try await client.send(ApiRequest(method: .delete, path: "api/rules/u1", body: nil))
        }
    }
}
