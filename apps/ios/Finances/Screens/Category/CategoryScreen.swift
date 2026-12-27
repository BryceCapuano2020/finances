import FinancesKit
import SwiftUI

struct CategoryScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    var openedMonth: String?
    @State private var view: CategoryPageView?
    @State private var history: HistoryState?
    @State private var month: String?
    @State private var editing = false
    @State private var deleting = false
    @State private var planning = false
    @State private var plan = ""
    @State private var failure = ""
    @State private var failed = false
    @State private var opened: OpenedTransaction?
    @State private var launch = launchState("categorySheet")

    var body: some View {
        ScrollViewReader { proxy in
            ScreenList {
                if let view, view.missing == nil {
                    content(view)
                } else if let missing = view?.missing {
                    EmptyLine(text: missing)
                } else if history == .failed {
                    HistoryFailedLines()
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .task(id: view?.id) { await runLaunch(proxy) }
        }
        .navigationTitle(view?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if view?.edit != nil {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Edit", systemImage: "pencil") { editing = true }
                }
            }
        }
        .loading(
            $view, history: $history, from: "categoryPage",
            with: CategoryPageParams(id: id, month: month ?? openedMonth))
        .readsLonger(view?.longer)
        .sheet(item: $opened) { TransactionSheet(id: $0.id) }
        .sheet(isPresented: $editing) {
            if let edit = view?.edit {
                CategoryEditSheet(edit: edit) { into in merge(into, verb: "Merged") }
            }
        }
        .sheet(isPresented: $deleting) {
            if let edit = view?.edit, let name = view?.name {
                CategoryDeleteSheet(name: name, targets: edit.targets) { into in merge(into, verb: "Deleted") }
            }
        }
        .ungrouping($plan.asTyped)
        .alert("Plan", isPresented: $planning) {
            TextField("Amount", text: $plan.asTyped).keyboardType(.decimalPad)
            Button("Cancel", role: .cancel) {}
            Button("Save", action: savePlan)
        }
        .alert(failure, isPresented: $failed) {
            Button("OK", role: .cancel) {}
        }
    }

    @ViewBuilder private func content(_ view: CategoryPageView) -> some View {
        Section {
            ObjectHeading(icon: view.icon, figure: view.figure, chip: view.chip, over: view.over)
            if let line = view.plan {
                Button {
                    Task { await askPlan(line.cents) }
                } label: {
                    LabeledContent(line.label) { Text(line.value).monospacedDigit() }
                        .frame(minHeight: 44)
                }
                .tint(.primary)
                .disabled(line.readOnly)
            }
        }
        if let chart = view.chart {
            Section {
                MonthTrend(chart: chart, namesLine: true) { month = $0 }
            } header: {
                SectionTitle(chart.title)
            }
        }
        merchants(view.topMonth, month: view.month)
        merchants(view.topYear, month: view.month)
        transactions(view)
        ObjectHistorySection(kind: "category", id: id)
        if view.edit?.targets.isEmpty == false {
            Section {
                Button("Delete", systemImage: "trash", role: .destructive) { deleting = true }
            }
        }
    }

    @ViewBuilder private func merchants(_ list: CategoryPageView.Merchants?, month: String?) -> some View {
        if let list, list.loading == true || list.failed != nil {
            Section {
                if let failed = list.failed {
                    ErrorLine(text: failed)
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            } header: {
                SectionTitle(list.title)
            }
        } else if let list, !list.rows.isEmpty {
            Section {
                ForEach(list.rows) { merchant in
                    NavigationLink(value: Destination.merchant(merchant.id, month: month)) {
                        HStack {
                            Text(merchant.name).lineLimit(2)
                            Spacer(minLength: 8)
                            if let trend = merchant.trend {
                                WealthSparkline(values: trend, label: merchant.trendLabel)
                                    .frame(width: 56, height: 16)
                            }
                            Text(merchant.amount).monospacedDigit().fixedSize()
                        }
                        .frame(minHeight: 44)
                    }
                }
            } header: {
                SectionTitle(list.title)
            }
        }
    }

    @ViewBuilder private func transactions(_ view: CategoryPageView) -> some View {
        if let empty = view.empty {
            Section {
                EmptyLine(text: empty)
            } header: {
                SectionTitle("Transactions")
            }
            .id("transactions")
        }
        ForEach(view.days ?? [], id: \.date) { day in
            Section {
                ForEach(day.rows) { row in
                    ObjectRowButton(row: row) { opened = OpenedTransaction(id: $0) }
                }
            } header: {
                SectionTitle(title: day.title) {
                    if let total = day.total { Text(total).monospacedDigit() }
                }
            }
            .id(day.date == view.days?.first?.date ? "transactions" : day.date)
        }
    }

    private func askPlan(_ cents: Int) async {
        let typed: AmountView? = await store.view("amount", AmountParams(cents: cents))
        plan = cents > 0 ? typed?.text ?? "" : ""
        planning = true
    }

    private func savePlan() {
        guard let month = view?.month else { return }
        let text = plan.trimmingCharacters(in: .whitespacesAndNewlines)
        Task {
            let read: AmountView? = await store.view("amount", AmountParams(text.isEmpty ? "0" : text))
            guard let cents = read?.cents, cents >= 0 else {
                return fail("Invalid amount")
            }
            do { try await store.planCategory(id, month: month, cents: cents) } catch {
                fail("Plan not saved")
            }
        }
    }

    private func fail(_ text: String) {
        failure = text
        failed = true
    }

    private func merge(_ into: String, verb: String) {
        editing = false
        deleting = false
        Task { try? await store.mergeCategory(id, into: into, verb: verb) }
        dismiss()
    }

    private func runLaunch(_ proxy: ScrollViewProxy) async {
        guard view?.edit != nil, let asked = launch else { return }
        launch = nil
        try? await Task.sleep(for: .milliseconds(600))
        switch asked {
        case "edit", "merge": editing = true
        case "delete": deleting = true
        case "bottom": proxy.scrollTo("transactions", anchor: .top)
        default: break
        }
    }
}
