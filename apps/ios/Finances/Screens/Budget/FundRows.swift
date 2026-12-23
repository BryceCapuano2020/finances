import FinancesKit
import SwiftUI

struct FundsSection: View {
    @Environment(AppStore.self) private var store
    let funds: BudgetView.Funds
    let edit: (BudgetCell) -> Void
    let open: (Destination) -> Void

    var body: some View {
        Section {
            ForEach(funds.rows) { fund in
                VStack(alignment: .leading, spacing: 6) {
                    Button {
                        open(.category(fund.id))
                    } label: {
                        IconLine(icon: fund.icon, title: fund.name) {
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.tertiary)
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.borderless)
                    .foregroundStyle(.primary)
                    VStack(alignment: .leading, spacing: 6) {
                        FigureStrip {
                            AmountButton(label: "Target", cell: fund.target, edit: edit)
                            SmallFigure(label: "Saved", value: fund.saved)
                            SmallFigure(label: "Monthly", value: fund.monthly)
                        }
                        DatePicker("Next due", selection: due(fund), displayedComponents: .date)
                            .environment(\.timeZone, .gmt)
                            .font(.subheadline)
                    }
                    .padding(.leading, 44)
                }
                .swipeActions(edge: .trailing, allowsFullSwipe: false) { remove(fund) }
                .contextMenu { remove(fund) }
            }
            if !funds.candidates.isEmpty {
                Menu {
                    ForEach(funds.candidates) { category in
                        Button(category.name) {
                            Task { try? await store.setFund(category.id, due: funds.defaultDue) }
                        }
                    }
                } label: {
                    Label("Add a fund", systemImage: "plus")
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                }
            } else if funds.rows.isEmpty {
                EmptyLine(text: "No funds")
            }
        } header: {
            SectionTitle(funds.title)
        }
    }

    private func due(_ fund: BudgetView.Fund) -> Binding<Date> {
        Binding(
            get: { IsoDay.date(fund.due) },
            set: { date in Task { try? await store.setFund(fund.id, due: IsoDay.text(date)) } })
    }

    private func remove(_ fund: BudgetView.Fund) -> some View {
        Button("Remove", systemImage: "trash", role: .destructive) {
            Task { try? await store.setFund(fund.id, remove: true) }
        }
    }
}

enum IsoDay {
    static func date(_ text: String) -> Date {
        (try? Date(text, strategy: .iso8601.year().month().day())) ?? .now
    }

    static func text(_ date: Date) -> String {
        date.formatted(.iso8601.year().month().day())
    }
}
