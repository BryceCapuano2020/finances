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

    @Test(arguments: [
        (String(repeating: "a", count: 101), 100),
        (String(repeating: "😀", count: 100), 50),
        ("a" + String(repeating: "😀", count: 50), 50),
        (String(repeating: "👨‍👩‍👧", count: 13), 12),
        ("Corner Cafe", 11),
    ])
    func cutsAtWhatTheServerCountsWithoutSplittingACharacter(_ typed: String, _ characters: Int) {
        let cut = MerchantName.cut(typed)
        #expect(cut.utf16.count <= 100)
        #expect(cut.count == characters)
        #expect(typed.hasPrefix(cut))
    }
}
