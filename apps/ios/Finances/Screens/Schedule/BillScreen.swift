import FinancesKit
import SwiftUI

struct BillScreen: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppStore.self) private var store
    let id: String
    let month: String
    @State private var view: BillPageView?
    @State private var history: HistoryState?
    @State private var editing: BudgetCell?
    @State private var opened: Payment?

    private struct Payment: Identifiable {
        let id: String
    }

    var body: some View {
        ScreenList {
            if let page = view?.page {
                header(page)
                payments(page)
                if page.canNotABill {
                    Section {
                        Button("Not a bill", systemImage: "eye.slash") {
                            Task {
                                try? await store.markBill(id, isBill: false) { _ in dismiss() }
                            }
                        }
                    }
                }
            } else if let missing = view?.missing {
                EmptyLine(text: missing)
            } else if history == .failed {
                HistoryFailedLines()
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .navigationTitle(view?.page?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, history: $history, from: "bill", with: BillParams(id: id, month: month))
        .sheet(item: $opened) { TransactionSheet(id: $0.id) }
        .sheet(item: $editing) { cell in
            AmountSheet(title: cell.name, start: cell.input) { text in
                try await store.setBillPlan(id, month: month, to: text) { _ in editing = nil }
            }
        }
    }

    private func header(_ page: BillPageView.Page) -> some View {
        Section {
            HStack(spacing: 12) {
                CategoryIcon(key: page.icon, size: 44)
                Figure(page.figure.label, text: page.figure.value)
            }
            LabeledContent("Merchant", value: page.merchant)
            LabeledContent("Due", value: page.due)
            LabeledContent("Status") {
                StatusMark(
                    text: page.status.label, symbol: page.status.key == "paid" ? "checkmark" : "clock",
                    color: statusColor(page.status.key))
            }
            if let plan = page.plan {
                LabeledContent("Plan") {
                    if plan.editable {
                        Button(plan.text ?? "Set") { editing = plan }
                            .buttonStyle(.bordered)
                            .monospacedDigit()
                    } else {
                        Text(plan.text ?? "")
                    }
                }
                .frame(minHeight: 44)
            }
            if let category = page.category {
                NavigationLink(value: Destination.category(category.id)) {
                    LabeledContent("Category", value: category.name)
                }
            }
        }
    }

    private func payments(_ page: BillPageView.Page) -> some View {
        Section {
            if page.payments.isEmpty { EmptyLine(text: "None") }
            ForEach(page.payments) { payment in
                Button {
                    opened = Payment(id: payment.id)
                } label: {
                    LabeledContent(payment.date) {
                        Text(payment.amount).monospacedDigit()
                    }
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .foregroundStyle(.primary)
            }
        } header: {
            SectionTitle("Last payments")
        }
    }

    private func statusColor(_ key: String) -> Color {
        switch key {
        case "paid": .green
        case "late": .orange
        default: .secondary
        }
    }
}
