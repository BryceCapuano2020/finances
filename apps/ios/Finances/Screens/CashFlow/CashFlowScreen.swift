import FinancesKit
import SwiftUI

struct CashFlowScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var view: CashFlowView?
    @State private var failed = false
    @State private var history: HistoryState?
    @State private var choices = CashFlowChoices()
    @State private var width = 0
    @State private var picked: Picked?
    @State private var launch: CashFlowLaunch? = CashFlowLaunch(defaults: .standard)

    private struct Picked: Identifiable {
        let id: String
    }

    private struct Key: Hashable {
        let revision: Int
        let params: CashFlowParams?
    }

    private var params: CashFlowParams? {
        width > 0 ? periods.period.map { choices.params($0, width: width) } : nil
    }

    private var listed: Bool { choices.table || typeSize >= .xxLarge }

    var body: some View {
        ScreenList {
            Section {
                PeriodBar(label: view?.label)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
            }
            if let view {
                figures(view)
                flow(view)
            } else if history == .failed {
                HistoryFailedLines()
            } else if failed {
                ErrorLine(text: "Cash flow unavailable")
            } else if store.hasData || store.sync == .syncing {
                ProgressView().frame(maxWidth: .infinity)
            } else {
                EmptyLine(text: "No data")
            }
        }
        .listSectionSpacing(16)
        .contentMargins(.top, 0, for: .scrollContent)
        .onGeometryChange(for: Int.self) { Int($0.size.width) - 48 } action: { width = max(280, $0) }
        .refreshable { await store.load(demo: store.demo) }
        .task(id: Key(revision: store.revision, params: params)) { await load() }
        .onChange(of: periods.period) {
            choices.open = []
            choices.all = false
        }
        .sheet(item: $picked) { node in
            if let params { CashFlowPanelSheet(params: params, node: node.id) }
        }
    }

    private func figures(_ view: CashFlowView) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 8) {
                FigureStrip {
                    Figure(label: view.lead.label) {
                        Text(view.lead.value).foregroundStyle(view.lead.tone.color)
                    }
                    if let expected = view.expected {
                        Figure(expected.label, text: expected.value)
                    }
                }
                FigureStrip {
                    ForEach(view.figures, id: \.label) { Figure($0.label, text: $0.value) }
                }
            }
        }
    }

    private func flow(_ view: CashFlowView) -> some View {
        Section {
            if view.canProject {
                Picker("Projection", selection: $choices.projected) {
                    Text("So far").tag(false)
                    Text("Projected").tag(true)
                }
                .pickerStyle(.segmented)
                .listRowSeparator(.hidden)
            }
            if let empty = view.empty {
                EmptyLine(text: empty)
            } else {
                if listed {
                    FlowList(rows: view.table, averageLabel: view.averageLabel, compare: choices.compare) {
                        tap($0.id, $0.opens)
                    }
                } else {
                    FlowChart(chart: view.chart) { tap($0.id, $0.opens) }
                        .frame(maxWidth: .infinity)
                        .listRowInsets(EdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 8))
                }
            }
        } header: {
            SectionTitle(title: "Income to categories") {
                Menu {
                    Picker("Level", selection: level) {
                        Text("Groups").tag(false)
                        Text("Categories").tag(true)
                    }
                    Toggle(view.compareLabel, isOn: $choices.compare)
                    Toggle("Table", isOn: $choices.table)
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .frame(minWidth: 44, minHeight: 44)
                        .accessibilityLabel("View options")
                }
                .disabled(view.empty != nil)
            }
        }
    }

    private var level: Binding<Bool> {
        Binding(get: { choices.all }) {
            choices.all = $0
            choices.open = []
        }
    }

    private func tap(_ id: String, _ opens: String?) {
        switch opens {
        case "group":
            var open = choices.all ? view?.chart.nodes.filter { $0.opens == "group" }.map(\.id) ?? [] : choices.open
            if open.contains(id) { open.removeAll { $0 == id } } else { open.append(id) }
            choices.all = false
            choices.open = open
        case "panel": picked = Picked(id: id)
        default: break
        }
    }

    private func load() async {
        guard let params else { return }
        if let asked = launch {
            launch = nil
            if let kind = asked.kind { try? await periods.choose(kind) }
            if asked.steps != 0 { try? await periods.step(asked.steps) }
            try? await Task.sleep(for: .milliseconds(300))
            choices = asked.choices
            if let node = asked.node { picked = Picked(id: node) }
            if self.params != params { return }
        }
        let read: Read<CashFlowView>? = await store.read("cashFlow", params)
        guard !Task.isCancelled else { return }
        view = read?.value
        history = read?.history
        failed = read == nil && store.hasData
    }
}

struct CashFlowChoices: Equatable {
    var projected = false
    var compare = false
    var table = false
    var all = false
    var open: [String] = []

    func params(_ period: Period, width: Int) -> CashFlowParams {
        var params = CashFlowParams(period: period)
        params.projected = projected
        params.compare = compare
        params.all = all
        params.open = open
        params.width = width
        return params
    }
}

struct CashFlowLaunch {
    var kind: PeriodKind?
    var steps = 0
    var choices = CashFlowChoices()
    var node: String?

    init(defaults: UserDefaults) {
        #if DEBUG
        kind = defaults.string(forKey: "period").flatMap(PeriodKind.init)
        steps = defaults.integer(forKey: "steps")
        choices.projected = defaults.bool(forKey: "projected")
        choices.compare = defaults.bool(forKey: "flowCompare")
        choices.table = defaults.bool(forKey: "flowTable")
        choices.all = defaults.bool(forKey: "flowAll")
        node = defaults.string(forKey: "flowNode")
        #endif
    }
}
