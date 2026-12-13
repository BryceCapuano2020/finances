import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class FakeTransport: HTTPTransport {
    let requests = Mutex<[URLRequest]>([])
    let status: Int
    let contentType: String
    let body: Data

    init(status: Int = 200, contentType: String = "application/json", body: Data = Data()) {
        self.status = status
        self.contentType = contentType
        self.body = body
    }

    func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        requests.withLock { $0.append(request) }
        let response = HTTPURLResponse(
            url: request.url!, statusCode: status, httpVersion: nil,
            headerFields: ["Content-Type": contentType]
        )!
        return (body, response)
    }
}

struct ApiClientTests {
    func demoBody() async throws -> Data {
        try JSONEncoder().encode(try await Stub.logic().demo().snapshot)
    }

    @Test func sendsTheServiceTokenAndRange() async throws {
        let transport = FakeTransport(body: try await demoBody())
        let client = ApiClient(credentials: MemoryCredentialStore(sampleCredentials), transport: transport)
        let snapshot = try await client.snapshot(from: "2029-01-01", to: "2030-01-15")
        let request = try #require(transport.requests.withLock { $0.first })
        #expect(request.url?.absoluteString == "https://finances.example.test/api/snapshot?from=2029-01-01&to=2030-01-15")
        #expect(request.value(forHTTPHeaderField: "CF-Access-Client-Id") == "sample-id.access")
        #expect(request.value(forHTTPHeaderField: "CF-Access-Client-Secret") == "sample-secret")
        #expect(snapshot.asOf == "2030-01-15")
    }

    @Test(arguments: [401, 403])
    func mapsRefusalToExpired(status: Int) async throws {
        let client = ApiClient(
            credentials: MemoryCredentialStore(sampleCredentials),
            transport: FakeTransport(status: status)
        )
        await #expect(throws: ApiError.expired) {
            _ = try await client.snapshot(from: "2029-01-01", to: "2030-01-15")
        }
    }

    @Test func mapsAnHtmlLoginPageToExpired() async throws {
        let client = ApiClient(
            credentials: MemoryCredentialStore(sampleCredentials),
            transport: FakeTransport(contentType: "text/html; charset=utf-8", body: Data("<html>".utf8))
        )
        await #expect(throws: ApiError.expired) {
            _ = try await client.snapshot(from: "2029-01-01", to: "2030-01-15")
        }
    }

    @Test func reportsOtherFailuresByStatus() async throws {
        let client = ApiClient(
            credentials: MemoryCredentialStore(sampleCredentials),
            transport: FakeTransport(status: 500)
        )
        await #expect(throws: ApiError.status(500)) {
            _ = try await client.snapshot(from: "2029-01-01", to: "2030-01-15")
        }
    }

    @Test func needsCredentials() async throws {
        let client = ApiClient(credentials: MemoryCredentialStore(), transport: FakeTransport())
        await #expect(throws: ApiError.missingCredentials) {
            _ = try await client.snapshot(from: "2029-01-01", to: "2030-01-15")
        }
    }
}
