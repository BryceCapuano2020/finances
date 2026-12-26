import Foundation
import Testing
@testable import FinancesKit

private let us = Locale(identifier: "en_US")
private let germany = Locale(identifier: "de_DE")
private let france = Locale(identifier: "fr_FR")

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
        #expect(TypedAmount.ungrouped(new, after: old, us) == shown)
    }

    @Test(arguments: [
        ("1.500", "1.5000", "15000"),
        ("12", "12,", "12,"),
        ("12,5", "12,50", "12,50"),
        ("", "1.234,56", "1.234,56"),
    ])
    func anEditedGroupedAmountLosesItsDotsWhereDotsGroup(_ old: String, _ new: String, _ shown: String) {
        #expect(TypedAmount.ungrouped(new, after: old, germany) == shown)
    }

    @Test(arguments: [
        (us, "12.50", "12.50"), (us, "1,234.56", "1234.56"), (us, "1,2345", "12345"), (us, "12,50", "12,50"),
        (germany, "12,50", "12.50"), (germany, "1.234,56", "1234.56"), (germany, "1.2345", "12345"),
        (germany, "12.50", "12,50"), (france, "12,50", "12.50"), (france, "12.50", "12,50"),
    ])
    func anAmountTypedKeyByKeyIsNeverRead100TimesTooLarge(_ locale: Locale, _ keys: String, _ read: String) {
        var core = ""
        for key in keys {
            let old = TypedAmount.shown(core, locale)
            let typed = TypedAmount.ungrouped(old + String(key), after: old, locale)
            core = TypedAmount.read(typed, locale)
        }
        #expect(core == read)
    }

    @Test(arguments: [
        (us, "12.50", "12.50"),
        (us, "1,234.56", "1,234.56"),
        (us, "12.", "12."),
        (germany, "12,50", "12.50"),
        (germany, "1.234,56", "1,234.56"),
        (germany, "12,", "12."),
        (germany, "12.50", "12,50"),
        (france, "12,50", "12.50"),
        (france, "1\u{202F}234,56", "1,234.56"),
        (france, "1 234,56", "1,234.56"),
    ])
    func whatIsTypedReachesCoreInItsOneForm(_ locale: Locale, _ typed: String, _ read: String) {
        #expect(TypedAmount.read(typed, locale) == read)
    }

    @Test(arguments: [
        (us, "$1,500", "$1,500"),
        (us, "12.5", "12.5"),
        (germany, "$1,500", "$1.500"),
        (germany, "12.5", "12,5"),
        (germany, "12.", "12,"),
        (france, "12.5", "12,5"),
        (germany, "", ""),
    ])
    func whatCoreFillsInIsShownThePhonesWay(_ locale: Locale, _ core: String, _ shown: String) {
        #expect(TypedAmount.shown(core, locale) == shown)
        #expect(TypedAmount.read(shown, locale) == core)
    }

    @Test(.enabled(if: Golden.ready), arguments: [
        (us, "1,234.56", 123456), (germany, "1.234,56", 123456), (germany, "12,50", 1250), (us, "12.50", 1250),
        (us, "12,50", nil), (germany, "12.50", nil), (france, "12.50", nil),
    ])
    @MainActor
    func coreReadsTheAmountThatWasTyped(_ locale: Locale, _ typed: String, _ cents: Int?) async throws {
        let store = try makeStore()
        await store.load(demo: true)
        let read: AmountView? = await store.view("amount", AmountParams(TypedAmount.read(typed, locale)))
        #expect(read?.cents == cents)
    }
}

private let screens = URL(filePath: #filePath)
    .appending(path: "../../../../Finances").standardized

private func sources() -> [String] {
    (FileManager.default.enumerator(atPath: screens.path())?.allObjects as? [String] ?? [])
        .filter { $0.hasSuffix(".swift") }
}

struct AmountFieldTests {
    @Test func findsTheScreens() {
        #expect(sources().contains("Screens/AmountTyping.swift"))
    }

    @Test(arguments: sources())
    func everyDecimalFieldReadsThePhonesDecimalMark(_ file: String) throws {
        let text = try String(contentsOf: screens.appending(path: file), encoding: .utf8)
        let decimals = text.components(separatedBy: ".keyboardType(.decimalPad)").count - 1
        let read = text.split(separator: "\n").filter { $0.contains("TextField(") && $0.contains(".asTyped") }.count
        #expect(read == decimals)
    }
}
