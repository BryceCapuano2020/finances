import Foundation
import Testing
@testable import FinancesKit

struct ApiReplyTests {
    @Test func readsTheServerWordsFromARefusal() {
        #expect(ApiReply(status: 409, body: #"{"error":"Already undone"}"#).message == "Already undone")
        #expect(ApiReply(status: 500, body: "").message == "The server answered 500")
        #expect(!ApiReply(status: 409, body: "").ok)
    }
}
