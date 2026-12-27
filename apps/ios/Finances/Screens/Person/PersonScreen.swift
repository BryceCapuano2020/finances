import FinancesKit
import SwiftUI

struct PersonScreen: View {
    let id: String
    @State private var view: PersonPageView?
    @State private var history: HistoryState?
    @State private var direction: String?
    @State private var bar: String?
    @State private var all = false
    @State private var launch = launchState("personState")

    var body: some View {
        TransactionOpener { open in
            ScrollViewReader { proxy in
                ScreenList {
                    if let view {
                        content(view, open: open)
                    } else {
                        ProgressView().frame(maxWidth: .infinity)
                    }
                }
                .task(id: view?.id) { await runLaunch(proxy) }
            }
        }
        .navigationTitle(view?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .loading(
            $view, history: $history, from: "personPage",
            with: PersonParams(id: id, direction: direction, all: all))
        .onChange(of: direction) { bar = nil }
    }

    @ViewBuilder
    private func content(_ view: PersonPageView, open: @escaping (String) -> Void) -> some View {
        if let figure = view.figure {
            Section {
                ObjectHeading(icon: nil, figure: figure, initials: view.initials)
                if let totals = view.totals, !totals.isEmpty {
                    FigureStrip {
                        ForEach(totals, id: \.label) { total in
                            Figure(label: total.label) {
                                Text(total.value).foregroundStyle(total.tone.color)
                            }
                        }
                    }
                }
            }
        }
        if let chart = view.chart {
            Section {
                if let directions = view.directions, !directions.isEmpty {
                    Picker("Chart", selection: shown(view)) {
                        ForEach(directions, id: \.key) { Text($0.label).tag($0.key) }
                    }
                    .pickerStyle(.segmented)
                    .listRowSeparator(.hidden)
                }
                MonthTrend(chart: chart, picked: bar) { bar = bar == $0 ? nil : $0 }
            } header: {
                SectionTitle(chart.title)
            }
        }
        Section {
            if let empty = view.empty { EmptyLine(text: empty) }
            ForEach(view.visits ?? []) { row in
                ObjectRowButton(row: row, showsDate: true, pageName: view.name, open: open)
            }
            if history == .failed {
                HistoryFailedLines(text: "Could not load older transactions")
            } else if history == .loading {
                ProgressView().frame(maxWidth: .infinity)
            } else if view.more == true {
                Button("Show all") { all = true }.id("more")
            }
        } header: {
            SectionTitle("Transactions")
        }
    }

    private func shown(_ view: PersonPageView) -> Binding<String> {
        Binding(get: { direction ?? view.direction ?? "" }, set: { direction = $0 })
    }

    private func runLaunch(_ proxy: ScrollViewProxy) async {
        guard view != nil, launch == "bottom" else { return }
        launch = nil
        try? await Task.sleep(for: .milliseconds(600))
        proxy.scrollTo("more", anchor: .bottom)
    }
}
