import FinancesKit
import SwiftUI

struct CashFlowPanelSheet: View {
    @Environment(\.dismiss) private var dismiss
    let params: CashFlowParams
    let node: String
    @State private var sort = "newest"
    @State private var view: CashFlowView?
    @State private var history: HistoryState?
    @State private var opened: OpenedTransaction?

    private var asked: CashFlowParams {
        var asked = params
        asked.selected = node
        asked.sort = sort
        return asked
    }

    var body: some View {
        PageStack {
            ScreenList {
                if let panel = view?.panel {
                    content(panel)
                } else if view != nil {
                    EmptyLine(text: "Nothing in this period")
                } else if history == .failed {
                    HistoryFailedLines()
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .navigationTitle(view?.panel?.name ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .loading($view, history: $history, from: "cashFlow", with: asked)
            .readsLonger(view?.longer)
            .sheet(item: $opened) { TransactionSheet(id: $0.id) }
        }
        .overlay(alignment: .bottom) { UndoToast(lift: 12) }
        .presentationDragIndicator(.visible)
    }

    @ViewBuilder private func content(_ panel: CashFlowView.Panel) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 8) {
                Text(panel.period).font(.subheadline).foregroundStyle(.secondary)
                FigureStrip {
                    ForEach(panel.figures, id: \.label) { Figure($0.label, text: $0.value) }
                }
            }
            if let category = panel.categoryId {
                NavigationLink(panel.name, value: Destination.category(category, month: view?.linkMonth))
            }
        }
        if panel.loading {
            ProgressView().frame(maxWidth: .infinity)
        } else if let failed = panel.failed {
            ErrorLine(text: failed)
        }
        if !panel.rows.isEmpty {
            Section {
                ForEach(panel.rows) { row in
                    ObjectRowButton(row: row, showsDate: true) { opened = OpenedTransaction(id: $0) }
                }
            } header: {
                SectionTitle(title: "Transactions \(panel.count)") {
                    Picker("Sort transactions", selection: $sort) {
                        ForEach(panel.sorts, id: \.key) { Text($0.label).tag($0.key) }
                    }
                    .pickerStyle(.menu)
                    .frame(minHeight: 44)
                }
            }
        }
        if !panel.upcoming.isEmpty {
            Section {
                ForEach(panel.upcoming) { bill in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(bill.name).lineLimit(2)
                            Text(bill.date).font(.footnote).foregroundStyle(.secondary)
                        }
                        Spacer(minLength: 8)
                        Text(bill.amount).monospacedDigit().fixedSize()
                    }
                    .frame(minHeight: 44)
                }
            } header: {
                SectionTitle("Upcoming")
            }
        }
    }
}
