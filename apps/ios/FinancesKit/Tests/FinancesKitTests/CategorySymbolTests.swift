import Testing
@testable import FinancesKit

struct CategorySymbolTests {
    func category(_ name: String, kind: CategoryKind = .expense) -> CategoryRef {
        CategoryRef(id: name, name: name, group: "", kind: kind)
    }

    @Test func picksBySymbolKeyword() {
        #expect(CategorySymbol.name(for: category("Groceries")) == "cart")
        #expect(CategorySymbol.name(for: category("Credit card payment", kind: .transfer)) == "arrow.left.arrow.right")
        #expect(CategorySymbol.name(for: category("Misc")) == "tag")
        #expect(CategorySymbol.name(for: nil) == "questionmark.circle")
    }
}
