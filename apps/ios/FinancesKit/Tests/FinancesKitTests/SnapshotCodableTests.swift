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

    @Test func roundTripsScheduleEntries() throws {
        let raw = Data(
            #"""
            [{"id":"a","kind":"bill","name":"Power","payees":["Power"],"categoryId":null,
            "accountId":null,"amountCents":-100,"amountVaries":true,"amountFrom":null,
            "cadence":{"every":"month","interval":3,"day":"last"},"anchor":"2030-01-31",
            "endsOn":null,"state":"confirmed","strength":null,
            "dismissedEdits":[{"reason":"amount","value":-200},{"reason":"payee","value":"P"}]},
            {"id":"b","kind":"paycheck","name":"Pay","payees":[],"categoryId":"c",
            "accountId":"x","amountCents":100,"amountVaries":false,"amountFrom":"2030-01-01",
            "cadence":{"every":"half-month","days":[1,"last"]},"anchor":"2030-01-01",
            "endsOn":"2030-12-31","state":"suggested","strength":"weak","dismissedEdits":[]}]
            """#.utf8
        )
        let decoded = try JSONDecoder().decode([ScheduleEntry].self, from: raw)
        #expect(try sameJSON(JSONEncoder().encode(decoded), raw))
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
