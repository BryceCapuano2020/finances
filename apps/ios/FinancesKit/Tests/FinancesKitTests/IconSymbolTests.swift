import Foundation
import Testing
@testable import FinancesKit

struct IconSymbolTests {
    @Test func everySharedIconKeyHasASymbol() throws {
        let source = try String(contentsOf: Golden.repo.appending(path: "packages/views/src/category-icon.ts"), encoding: .utf8)
        let list = try #require(source.split(separator: "ICON_KEYS = [").last?.split(separator: "] as const").first)
        let keys = list.split(separator: "\"").enumerated().filter { $0.offset % 2 == 1 }.map { String($0.element) }
        #expect(keys.count > 40)
        #expect(keys.filter { IconSymbol.byKey[$0] == nil } == [])
    }
}
