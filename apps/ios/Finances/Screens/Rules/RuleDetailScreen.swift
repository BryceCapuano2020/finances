import FinancesKit
import SwiftUI

struct RuleDetailScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var view: RulePageView?
    @State private var bar: String?
    @State private var all = false
    @State private var editing = false
    @State private var launch = launchState("rulePageState")

    var body: some View {
        TransactionOpener { open in
            ScrollViewReader { proxy in
                ScreenList {
                    if let view, view.missing == nil {
                        content(view, open: open)
                    } else if let missing = view?.missing {
                        EmptyLine(text: missing)
                    } else {
                        ProgressView().frame(maxWidth: .infinity)
                    }
                }
                .task(id: view?.id) { await runLaunch(proxy) }
            }
        }
        .navigationTitle(view?.title ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if view?.title != nil {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Edit", systemImage: "pencil") { editing = true }
                }
            }
        }
        .loading($view, from: "rulePage", with: RulePageParams(id: id, all: all))
        .onChange(of: view) { old, new in
            if old?.title != nil, new?.missing != nil { dismiss() }
        }
        .sheet(isPresented: $editing) {
            PageStack {
                RuleEditorScreen(id: id, presented: true)
            }
            .overlay(alignment: .bottom) { UndoToast(lift: 12) }
        }
    }

    @ViewBuilder
    private func content(_ view: RulePageView, open: @escaping (String) -> Void) -> some View {
        Section {
            ObjectHeading(icon: view.icon, figure: view.figure)
        }
        Section {
            if let effect = view.then { actions(effect) }
            if let extras = view.when?.extras {
                LabeledContent("And") {
                    Text(extras.joined(separator: "\n")).multilineTextAlignment(.trailing)
                }
            }
        }
        if let chart = view.chart {
            Section {
                MonthTrend(chart: chart, picked: bar) { bar = bar == $0 ? nil : $0 }
            } header: {
                SectionTitle(chart.title)
            }
        }
        Section {
            if let empty = view.empty { EmptyLine(text: empty) }
            ForEach(view.visits ?? []) { row in
                ObjectRowButton(
                    row: row, showsDate: true, pageName: view.title,
                    pageCategory: view.then?.category?.name, open: open
                )
            }
            if view.more == true {
                Button("Show all") { all = true }.id("more")
            }
        } header: {
            SectionTitle("Transactions")
        }
        Section {
            Button("Delete rule", systemImage: "trash", role: .destructive) {
                Task { try? await store.deleteRule(id) }
            }
        }
    }

    @ViewBuilder
    private func actions(_ then: RulePageView.Then) -> some View {
        if let category = then.category {
            NavigationLink(value: Destination.category(category.id)) {
                LabeledContent("Category", value: category.name)
            }
        }
        ForEach(then.notes, id: \.self) { Text($0) }
        if then.none { EmptyLine(text: "No actions") }
    }

    private func runLaunch(_ proxy: ScrollViewProxy) async {
        guard view?.title != nil, launch == "bottom" else { return }
        launch = nil
        try? await Task.sleep(for: .seconds(2))
        proxy.scrollTo("more", anchor: .bottom)
    }
}
