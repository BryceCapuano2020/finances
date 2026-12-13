import Foundation
import Testing
@testable import FinancesKit

struct SnapshotCodableTests {
    @Test func roundTripsTheDemoSnapshotExactly() async throws {
        let raw = try await Stub.logic().call("demo", input: "{}")
        let original = try JSONSerialization.data(
            withJSONObject: (JSONSerialization.jsonObject(with: Data(raw.utf8)) as! [String: Any])["snapshot"]!
        )
        let decoded = try JSONDecoder().decode(Snapshot.self, from: original)
        #expect(try sameJSON(JSONEncoder().encode(decoded), original))
    }

    @Test func keepsExplicitNulls() throws {
        let category = Category(
            id: "c", name: "Pay", group: "Income", kind: .income,
            variability: nil, rollover: false, emoji: "", disabled: false
        )
        let json = String(decoding: try JSONEncoder().encode(category), as: UTF8.self)
        #expect(json.contains("\"variability\":null"))
    }
}
