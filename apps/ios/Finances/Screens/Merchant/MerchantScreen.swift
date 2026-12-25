import FinancesKit
import SwiftUI

struct MerchantScreen: View {
    @Environment(AppStore.self) private var store
    let id: String
    var month: String?
    @State private var view: MerchantPageView?
    @State private var history: HistoryState?
    @State private var rhythm = false
    @State private var bar: String?
    @State private var all = false
    @State private var renaming = false
    @State private var name = ""
    @State private var failed = false
    @State private var opened: OpenedTransaction?
    @State private var launch = launchState("merchantState")
    private static let shown = 10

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
            if let current = view?.renames {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Rename", systemImage: "pencil") { ask(current) }
                }
            }
        }
        .loading(
            $view, history: $history, from: "merchantPage",
            with: MerchantParams(id: id, rhythm: rhythm, month: month))
        .onChange(of: rhythm) { bar = nil }
        .sheet(item: $opened) { TransactionSheet(id: $0.id) }
        .alert("Rename merchant", isPresented: $renaming) {
            TextField("Merchant", text: $name)
                .autocorrectionDisabled()
            Button("Cancel", role: .cancel) {}
            Button("Save", action: rename)
        }
        .alert("Rename failed", isPresented: $failed) {
            Button("OK", role: .cancel) {}
        }
    }

    @ViewBuilder private func content(_ view: MerchantPageView) -> some View {
        Section {
            ObjectHeading(icon: view.icon, figure: view.figure, chip: view.chip)
        }
        Section {
            if let category = view.category {
                NavigationLink(value: Destination.category(category.id, month: month)) {
                    LabeledContent("Category", value: category.name)
                }
            }
            if let rule = view.rule {
                NavigationLink(rule.label, value: Destination.rule(rule.id))
            }
            if let offer = view.offer {
                Button {
                    Task { try? await store.alwaysCategorize(offer.transactionId) }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(offer.label)
                        Text(offer.matches).font(.footnote).foregroundStyle(.secondary).monospacedDigit()
                    }
                    .frame(minHeight: 44)
                }
            }
        }
        if let chart = view.chart {
            Section {
                Picker("Chart", selection: $rhythm) {
                    Text("Monthly").tag(false)
                    Text("Weekly").tag(true)
                }
                .pickerStyle(.segmented)
                .listRowSeparator(.hidden)
                MonthTrend(chart: chart, picked: bar) { bar = bar == $0 ? nil : $0 }
            } header: {
                SectionTitle(chart.title)
            }
        }
        rows("Paybacks", view.paybacks ?? [])
        rows("Visits", view.visits ?? [], limit: all ? nil : Self.shown, on: view)
        ObjectHistorySection(kind: "merchant", id: id).id("history")
    }

    @ViewBuilder private func rows(
        _ title: String, _ rows: [TransactionRowData], limit: Int? = nil, on view: MerchantPageView? = nil
    ) -> some View {
        if !rows.isEmpty {
            Section {
                ForEach(limit.map { Array(rows.prefix($0)) } ?? rows) { row in
                    ObjectRowButton(
                        row: row, showsDate: true, pageName: view?.name,
                        pageCategory: view?.category?.name
                    ) { opened = OpenedTransaction(id: $0) }
                }
                if let limit, rows.count > limit {
                    Button("Show all") { all = true }
                }
            } header: {
                SectionTitle(title)
            }
        }
    }

    private func ask(_ current: String) {
        name = current
        renaming = true
    }

    private func rename() {
        let wanted = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !wanted.isEmpty, wanted != view?.renames else { return }
        Task {
            do { try await store.renameMerchant(id, to: wanted) } catch { failed = true }
        }
    }

    private func runLaunch(_ proxy: ScrollViewProxy) async {
        guard let current = view?.renames, let asked = launch else { return }
        launch = nil
        if asked == "weekly" { rhythm = true }
        if asked == "bottom" {
            try? await Task.sleep(for: .milliseconds(600))
            proxy.scrollTo("history", anchor: .bottom)
        }
        if asked == "excluded", let row = view?.visits?.first {
            try? await store.patch([row.id], RowPatch(countAsSpending: .some(false)))
            try? await Task.sleep(for: .milliseconds(600))
            proxy.scrollTo(row.id, anchor: .center)
        }
        if asked == "rename" {
            try? await Task.sleep(for: .milliseconds(600))
            ask(current)
        }
    }
}
