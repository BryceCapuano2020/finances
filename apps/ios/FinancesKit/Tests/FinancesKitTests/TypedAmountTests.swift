import Testing
@testable import FinancesKit

struct TypedAmountTests {
    @Test(arguments: [
        ("$1,500", "$1,5000", "$15000"),
        ("$1,500", "$1,50", "$150"),
        ("1,234,567", "1,234,56", "123456"),
        ("150", "1,500", "1,500"),
        ("12", "12,", "12,"),
        ("", "$1,500", "$1,500"),
    ])
    func anEditedGroupedAmountLosesItsCommas(_ old: String, _ new: String, _ shown: String) {
        #expect(TypedAmount.ungrouped(new, after: old) == shown)
    }
}
