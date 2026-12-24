import FinancesKit
import SwiftUI

struct DuplicatesScreen: View {
    @Environment(AppStore.self) private var store
    @State private var view: DuplicatesView?
    @State private var found: String?
    @State private var failed = false
    @State private var choices: [String: Bool] = [:]

    var body: some View {
        ScreenList {
            switch view?.state {
            case "ready":
                if let view { content(view) }
            case "empty":
                EmptyLine(text: "No duplicates")
            case "failed":
                ErrorLine(text: "Can't load")
                Button("Retry") { Task { await read() } }
            default:
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .navigationTitle("Duplicates")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let view, view.state == "ready" {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(view.merge) { merge(view.refs) }
                        .disabled(view.selected == "0")
                }
            }
        }
        .task(id: store.revision) { await read() }
        .loading($view, from: "duplicates", with: params)
    }

    private var params: DuplicatesParams? {
        DuplicatesParams(demo: store.demo, duplicates: found, failed: failed, choices: choices)
    }

    @ViewBuilder
    private func content(_ view: DuplicatesView) -> some View {
        Section {
            FigureStrip {
                Figure("Selected", text: view.selected)
                Figure("Total", text: view.total)
            }
        }
        ForEach(view.sure) { group in
            Section {
                ForEach(group.rows) { row($0) }
            } header: {
                SectionTitle(title: group.name) {
                    Button(group.checked ? "Clear" : "Select all") {
                        for line in group.rows { choices[line.id] = !group.checked }
                    }
                    .frame(minHeight: 44)
                }
            }
        }
        if !view.tied.isEmpty {
            ForEach(view.tied) { group in
                Section {
                    ForEach(group.rows) { row($0) }
                } header: {
                    SectionTitle(title: "Not sure") { Text(group.name).foregroundStyle(Color.secondary) }
                }
            }
        }
    }

    private func row(_ line: DuplicatesView.Row) -> some View {
        DuplicatePairRow(line: line) { choices[line.id] = !line.checked }
    }

    private func merge(_ refs: String) {
        Task {
            try? await store.mergeDuplicates(refs)
            choices = [:]
        }
    }

    private func read() async {
        guard !store.demo else { return }
        do {
            let next = try await store.fetch("api/duplicates")
            guard !Task.isCancelled else { return }
            found = next
            failed = false
        } catch {
            guard !Task.isCancelled else { return }
            failed = true
        }
    }
}
