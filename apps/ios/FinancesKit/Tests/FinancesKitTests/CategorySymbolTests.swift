import Foundation
import Testing
@testable import FinancesKit

struct CategorySymbolTests {
    func category(_ name: String, kind: CategoryKind = .expense) -> CategoryRef {
        CategoryRef(id: name, name: name, group: "", kind: kind)
    }

    @Test func everySharedIconKeyHasASymbol() throws {
        let source = try String(contentsOf: Golden.repo.appending(path: "packages/views/src/category-icon.ts"), encoding: .utf8)
        let list = try #require(source.split(separator: "ICON_KEYS = [").last?.split(separator: "] as const").first)
        let keys = list.split(separator: "\"").enumerated().filter { $0.offset % 2 == 1 }.map { String($0.element) }
        #expect(keys.count > 40)
        #expect(keys.filter { CategorySymbol.byKey[$0] == nil } == [])
    }

    @Test func picksBySymbolKeyword() {
        #expect(CategorySymbol.name(for: category("Groceries")) == "cart")
        #expect(CategorySymbol.name(for: category("Credit card payment", kind: .transfer)) == "arrow.left.arrow.right")
        #expect(CategorySymbol.name(for: category("Misc")) == "tag")
        #expect(CategorySymbol.name(for: nil) == "questionmark.circle")
    }
}
