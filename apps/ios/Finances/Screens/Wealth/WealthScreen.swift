import FinancesKit
import SwiftUI

struct WealthScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(SideData.self) private var side
    @Environment(Navigator.self) private var navigator
    @State private var view: WealthView?
    @State private var range = "1Y"
    @State private var showHidden = false
    @State private var point: Int?
    @State private var renaming: RenamedAccount?
    @State private var table = false
    @State private var launch: WealthLaunch? = WealthLaunch(defaults: .standard)

    private struct Reading: Hashable {
        let reads: [SideRead]
        let settled: Bool
    }

    private var params: WealthParams {
        WealthParams(range: range, investmentRange: "1Y", showHidden: showHidden, demo: store.demo).filled(side, for: store)
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScreenList {
                if let view {
                    sections(view)
                } else if store.hasData || store.sync == .syncing {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    EmptyLine(text: "No data")
                }
            }
            .wealthListLook()
            .refreshable {
                await store.load(demo: store.demo)
                await side.refresh(view?.reads ?? [], from: store)
            }
            .task(id: view == nil) { await runLaunch(proxy) }
        }
        .navigationTitle("Wealth")
        .toolbar { toolbar }
        .loading($view, from: "wealth", with: params)
        .task(id: Reading(reads: view?.reads ?? [], settled: store.sync == .idle)) {
            await side.refresh(view?.reads ?? [], from: store)
        }
        .onChange(of: range) { point = nil }
        .onChange(of: view?.hidden == nil) { if view?.hidden == nil { showHidden = false } }
        .renaming($renaming, limit: view?.maxName ?? 0)
        .sheet(isPresented: $table) {
            if let chart = view?.chart, let rows = view?.table {
                WealthTableSheet(title: chart.label, table: rows)
            }
        }
    }

    @ViewBuilder private func sections(_ view: WealthView) -> some View {
        NetWorthSection(
            view: view, range: $range, point: $point,
            failed: side.texts["netWorthError"] != nil
        )
        .id("chart")
        ForEach(view.groups, id: \.key) { group in
            Section {
                ForEach(group.rows) { row in line(row) }
                if group.key == "investment", let investments = view.investments {
                    performance(investments)
                }
            } header: {
                SectionTitle(title: group.title) {
                    if let total = group.total {
                        Text(total).monospacedDigit().fontWeight(.semibold).foregroundStyle(.primary)
                    }
                }
            }
            .id(group.key)
        }
        if view.groups.isEmpty {
            EmptyLine(text: "No accounts")
        }
    }

    private func performance(_ investments: WealthView.Investments) -> some View {
        NavigationLink(value: Destination.performance) {
            HStack(spacing: 8) {
                Text("Performance")
                Spacer()
                if let result = investments.tiles.first(where: { $0.label == "Return" }) {
                    Text("1Y").foregroundStyle(.secondary)
                    Text(result.value).monospacedDigit()
                }
            }
            .accessibilityElement(children: .combine)
        }
    }

    private func line(_ row: WealthRow) -> some View {
        WealthAccountRow(row: row)
            .swipeActions(edge: .trailing) {
                Button(row.hidden ? "Show" : "Hide", systemImage: row.hidden ? "eye" : "eye.slash") { hide(row) }
                    .tint(.gray)
            }
            .swipeActions(edge: .leading) {
                Button("Rename", systemImage: "pencil") { rename(row) }
                    .tint(.accentColor)
            }
            .contextMenu {
                Button("Rename", systemImage: "pencil") { rename(row) }
                Button(row.hidden ? "Show" : "Hide", systemImage: row.hidden ? "eye" : "eye.slash") { hide(row) }
                if row.statement == "offer" {
                    Button("Keep by statement", systemImage: "doc.text") {
                        Task { try? await store.keepByStatement(row.id) }
                    }
                }
            }
    }

    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        if let view, view.table != nil || view.backfill != nil || view.hidden != nil {
            ToolbarItem(placement: .topBarTrailing) {
                Menu("More", systemImage: "ellipsis") {
                    if view.table != nil {
                        Button("Table", systemImage: "tablecells") { table = true }
                    }
                    if let hidden = view.hidden {
                        Toggle("Hidden accounts, \(hidden.count)", systemImage: "eye", isOn: $showHidden)
                    }
                    if let backfill = view.backfill {
                        Toggle("Estimate earlier balances", isOn: Binding(
                            get: { backfill.on },
                            set: { on in Task { try? await store.includeBeforeConnected(on) } }
                        ))
                    }
                }
            }
        }
    }

    private func rename(_ row: WealthRow) {
        renaming = RenamedAccount(id: row.id, name: row.name)
    }

    private func hide(_ row: WealthRow) {
        Task { try? await store.hideAccount(row.id, !row.hidden) }
    }

    private func runLaunch(_ proxy: ScrollViewProxy) async {
        guard view != nil, let asked = launch else { return }
        launch = nil
        range = asked.range ?? range
        if let id = asked.hide {
            try? await store.hideAccount(id, true)
            showHidden = true
        }
        if asked.section == "investments" { navigator.paths[.wealth] = [.performance] }
        if asked.sample { try? await store.sample() }
        if let id = asked.account { navigator.paths[.wealth] = [.account(id)] }
        try? await Task.sleep(for: .milliseconds(500))
        point = asked.point
        table = asked.table
        if asked.rename, let row = view?.groups.first?.rows.first { rename(row) }
        if let section = asked.section { proxy.scrollTo(section, anchor: .top) }
    }
}
