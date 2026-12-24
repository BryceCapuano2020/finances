import FinancesKit
import SwiftUI

struct WealthAccountRow: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dynamicTypeSize) private var typeSize
    let row: WealthRow

    private var wide: Bool { typeSize >= .xxLarge }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            NavigationLink(value: Destination.account(row.id)) { line }
            if row.notListed { notListed }
        }
        .opacity(row.hidden ? 0.6 : 1)
    }

    private var line: some View {
        HStack(spacing: 10) {
            AccountLogo(logo: row.logo, initials: row.initials, venmo: row.venmo)
            VStack(alignment: .leading, spacing: 2) {
                Text(row.name).lineLimit(wide ? 3 : 2)
                if wide {
                    Text(row.institution).font(.footnote).foregroundStyle(.secondary)
                    AccountAgeMark(age: row.age).font(.footnote)
                    balance
                } else {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 8) {
                            institution
                            AccountAgeMark(age: row.age)
                        }
                        VStack(alignment: .leading, spacing: 2) {
                            institution
                            AccountAgeMark(age: row.age)
                        }
                    }
                    .font(.footnote)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !wide {
                if row.spark.count > 1 {
                    WealthSparkline(values: row.spark)
                        .frame(width: 44, height: 18)
                        .accessibilityLabel("\(row.name) balance, 90 days")
                }
                balance
            }
        }
        .frame(minHeight: 44)
        .accessibilityElement(children: .combine)
    }

    private var institution: some View {
        Text(row.institution).foregroundStyle(.secondary).lineLimit(1)
    }

    private var balance: some View {
        Text(row.balance).monospacedDigit().fixedSize()
    }

    private var notListed: some View {
        VStack(alignment: .leading, spacing: 4) {
            Label("Not listed by bank", systemImage: "circle.slash")
                .font(.footnote)
                .foregroundStyle(.orange)
            Button("Close account") { Task { try? await store.closeAccount(row.id) } }
                .buttonStyle(.bordered)
                .disabled(store.demo)
                .frame(minHeight: 44)
        }
        .padding(.leading, 42)
    }
}
