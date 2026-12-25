import FinancesKit
import SwiftUI

struct BudgetScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods
    @Environment(Navigator.self) private var navigator
    @State private var view: BudgetView?
    @State private var keep: [String] = []
    @State private var opened: Set<String> = []
    @State private var editing: BudgetCell?
    @State private var suggesting = false
    @State private var showsUnused = false
    @State private var launch = BudgetLaunch(defaults: .standard)

    private var params: BudgetParams? {
        periods.shown(loadedOnly: true).flatMap { shown in
            let period = shown.period
            guard period.kind == .month else { return nil }
            let month = String(period.start.prefix(7))
            return BudgetParams(month: month, keep: keep, opened: opened.contains(month))
        }
    }

    var body: some View {
        ScrollViewReader { scroll in
            ScreenList {
                PeriodBar(kinds: [.month], loadedOnly: true)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                if let view {
                    summary(view)
                    groups(view)
                } else if store.hasData || store.sync == .syncing {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    EmptyLine(text: "No data")
                }
            }
            .listSectionSpacing(.compact)
            .task(id: view == nil) { await runLaunch(scroll) }
        }
        .contentMargins(.top, 8, for: .scrollContent)
        .navigationTitle("Budget")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "budget", with: params)
        .onChange(of: periods.loaded?.period) { keep = [] }
        .onChange(of: view?.fresh) {
            if view?.fresh == true, let month = view?.month { opened.insert(month) }
        }
        .task(id: periods.loaded?.period) {
            if let period = periods.loaded?.period, period.kind != .month { try? await periods.choose(.month) }
        }
        .sheet(item: $editing) { cell in
            AmountSheet(title: cell.name, start: cell.input) { text in
                guard let params else { return }
                if cell.key.hasPrefix("fund:") {
                    try await store.setFund(String(cell.key.dropFirst(5)), target: text) { _ in editing = nil }
                } else {
                    try await store.setPlan(cell.key, to: text, in: params) { _ in
                        keepRow(cell.key)
                        editing = nil
                    }
                }
            }
        }
        .sheet(isPresented: $suggesting) {
            if let month = view?.month { SuggestSheet(month: month) }
        }
    }

    @ViewBuilder
    private func summary(_ view: BudgetView) -> some View {
        Section {
            FigureStrip {
                ForEach(view.tiles, id: \.label) { tile in
                    Figure(label: tile.label) {
                        HStack(spacing: 6) {
                            Text(tile.value).foregroundStyle(tile.over ? .red : .primary)
                            if let chip = tile.chip { MarkChip(mark: chip) }
                        }
                        .fixedSize()
                    }
                }
            }
            if let third = view.third {
                LabeledContent(third.label, value: third.value)
                    .monospacedDigit()
            }
            Picker("Compare against", selection: compare(view)) {
                ForEach(view.views, id: \.value) { Text($0.label).tag($0.value) }
            }
            .pickerStyle(.segmented)
        }
        if let suggest = view.suggest {
            Section {
                Button("Suggest a budget", systemImage: "wand.and.stars") { suggesting = true }
                    .disabled(!suggest.enabled)
            }
        }
    }

    private func compare(_ view: BudgetView) -> Binding<String> {
        Binding(
            get: { view.views.first(where: \.selected)?.value ?? "" },
            set: { value in Task { try? await store.compareBudget(value) } })
    }

    @ViewBuilder
    private func groups(_ view: BudgetView) -> some View {
        if let group = view.flexible { section(group, view) }
        if let bills = view.bills {
            BillsSection(bills: bills, edit: { editing = $0 }, open: open, turnOff: turnOff)
                .id("bills")
        }
        Section {
            NavigationLink("Bills and paychecks", value: Destination.schedule)
        }
        if let group = view.nonMonthly { section(group, view) }
        if let group = view.unplanned { section(group, view) }
        if let group = view.unused {
            Section {
                DisclosureGroup(group.title, isExpanded: $showsUnused) {
                    ForEach(group.rows) { row($0, view) }
                }
            }
            .id("unused")
        }
        if !view.turnedOff.isEmpty {
            Section {
                ForEach(view.turnedOff) { category in
                    HStack {
                        Text(category.name).foregroundStyle(.secondary)
                        Spacer()
                        Button("Turn on") { turnOff(category.id) }
                            .buttonStyle(.borderless)
                            .frame(minHeight: 44)
                    }
                }
            } header: {
                SectionTitle("Turned off")
            }
        }
        FundsSection(funds: view.funds, edit: { editing = $0 }, open: open).id("funds")
    }

    private func section(_ group: BudgetView.Group, _ view: BudgetView) -> some View {
        Section {
            ForEach(group.rows) { row($0, view) }
        } header: {
            SectionTitle(title: group.title) {
                if let aside = group.aside {
                    Text(aside).monospacedDigit().foregroundStyle(.secondary)
                }
            }
        }
        .id(group.key)
    }

    private func row(_ row: BudgetView.Row, _ view: BudgetView) -> some View {
        BudgetLineRow(
            row: row,
            edit: { editing = $0 },
            open: { open(.category(row.id)) },
            turnOff: row.canTurnOff ? { turnOff(row.id) } : nil)
    }

    private func open(_ destination: Destination) {
        navigator.paths[navigator.tab, default: []].append(destination)
    }

    private func turnOff(_ id: String) {
        Task { try? await store.toggleBudgetLine(id) }
    }

    private func keepRow(_ key: String) {
        guard key.hasPrefix("row:") else { return }
        let id = String(key.dropFirst(4))
        if !keep.contains(id) { keep.append(id) }
    }

    private func runLaunch(_ scroll: ScrollViewProxy) async {
        guard let view, let options = launch else { return }
        launch = nil
        await options.run(view, store: store, scroll: scroll, params: params) { action in
            switch action {
            case .edit(let cell): editing = cell
            case .open(let destination): open(destination)
            case .suggest: suggesting = true
            }
        }
    }
}
