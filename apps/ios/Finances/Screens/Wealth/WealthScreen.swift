import FinancesKit
import SwiftUI

struct WealthScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(SideData.self) private var side
    @Environment(Navigator.self) private var navigator
    @State private var view: WealthView?
    @State private var range = "1Y"
    @State private var investmentRange = "1Y"
    @State private var showHidden = false
    @State private var point: Int?
    @State private var investPoint: Int?
    @State private var renaming: RenamedAccount?
    @State private var table = false
    @State private var launch: WealthLaunch? = WealthLaunch(defaults: .standard)

    private struct Reading: Hashable {
        let reads: [SideRead]
        let settled: Bool
    }

    private var params: WealthParams {
        WealthParams(range: range, investmentRange: investmentRange, showHidden: showHidden, demo: store.demo).filled(side, for: store)
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScreenList {
                if let view {
                    sections(view)
                } else if store.hasData || store.sync == .syncing {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    EmptyLine(text: "No data yet")
                }
            }
            .listSectionSpacing(.compact)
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
        .onChange(of: investmentRange) { investPoint = nil }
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
            failed: side.texts["netWorthError"] != nil, showTable: { table = true }
        )
        .id("chart")
        if let investments = view.investments {
            InvestmentsSection(investments: investments, range: $investmentRange, point: $investPoint)
                .id("investments")
        }
        ForEach(view.groups, id: \.key) { group in
            Section {
                ForEach(group.rows) { row in line(row) }
                if let total = group.total {
                    LabeledContent("Total") { Text(total).monospacedDigit().foregroundStyle(.primary) }
                        .fontWeight(.semibold)
                }
            } header: {
                SectionTitle(group.title)
            }
            .id(group.key)
        }
        if view.groups.isEmpty {
            EmptyLine(text: "No accounts")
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
        if let hidden = view?.hidden {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    showHidden.toggle()
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: hidden.shown ? "eye.slash" : "eye")
                        Text("Hidden")
                        Text(hidden.count, format: .number).monospacedDigit()
                    }
                }
                .accessibilityAddTraits(hidden.shown ? .isSelected : [])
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
        if let id = asked.account { navigator.paths[.wealth] = [.account(id)] }
        try? await Task.sleep(for: .milliseconds(500))
        point = asked.point
        investPoint = asked.investPoint
        table = asked.table
        if asked.rename, let row = view?.groups.first?.rows.first { rename(row) }
        if let section = asked.section { proxy.scrollTo(section, anchor: .top) }
    }
}
