import Testing
@testable import FinancesKit

struct MerchantNameTests {
    @Test(arguments: [
        ("Corner Cafe", nil),
        ("  Corner Cafe  ", nil),
        ("CORNER CAFE #12", nil),
        ("", nil),
        ("   ", nil),
        ("Corner Bakery", "Corner Bakery"),
        (" Corner\nBakery ", "Corner Bakery"),
    ] as [(String, String?)])
    func onlyAChangedNameIsSaved(_ typed: String, _ saved: String?) {
        #expect(MerchantName.renamed(typed, shown: "Corner Cafe", stored: "CORNER CAFE #12") == saved)
    }

    @Test func aLongNameIsCut() {
        let long = String(repeating: "a", count: 130)
        #expect(MerchantName.renamed(long, shown: "Cafe", stored: "Cafe")?.count == 100)
    }
}
