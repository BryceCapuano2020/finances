import FinancesKit
import SwiftUI

struct ConnectionsScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var phase
    @State private var view: ConnectionsView?
    @State private var server = ServerReads()
    @State private var expanded: Set<String> = []
    @State private var reviewing: ReviewTarget?
    @State private var showsDuplicates = false
    @State private var syncing = false
    @State private var refusal: String?
    @State private var refresh: Task<Void, Never>?
    @State private var launch = UserDefaults.standard.string(forKey: "connState")

    private struct ServerReads: Hashable {
        var items: String?
        var syncs: String?
        var duplicates: String?
        var failed = false
        var now = ""
    }

    var body: some View {
        ScreenList {
            if let view {
                if let refusal {
                    Section { ErrorLine(text: refusal) }
                }
                if let duplicates = view.duplicates {
                    DuplicatesEntry(entry: duplicates) { showsDuplicates = true }
                }
                banks(view)
                sources(view)
                Section {
                    DetailsDisclosure {
                        ForEach(view.notes, id: \.self) { note in
                            Text(note).font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .onDisappear {
            refresh?.cancel()
            syncing = false
        }
        .navigationTitle("Connections")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if view?.canRefresh == true {
                ToolbarItem(placement: .topBarTrailing) {
                    if syncing {
                        ProgressView()
                    } else {
                        Button("Refresh", systemImage: "arrow.clockwise") { syncBanks() }
                            .disabled(store.demo)
                    }
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Menu("Add", systemImage: "plus") {
                    Button("Add bank", systemImage: "building.columns") { openWeb() }
                    Button("Add investments", systemImage: "chart.line.uptrend.xyaxis") { openWeb() }
                }
                .disabled(!canLink)
            }
        }
        .navigationDestination(item: $reviewing) { LinkReviewScreen(itemId: $0.id) }
        .navigationDestination(isPresented: $showsDuplicates) { DuplicatesScreen() }
        .refreshable {
            await store.reload()
            await read()
        }
        .task(id: store.revision) { await read() }
        .onChange(of: phase) {
            if phase == .active { Task { await read() } }
        }
        .loading($view, from: "connections", with: params)
        .onChange(of: view) { runLaunch() }
    }

    private var params: ConnectionsParams? {
        ConnectionsParams(
            demo: store.demo, now: server.now, items: server.items, syncs: server.syncs,
            duplicates: server.duplicates, failed: server.failed
        )
    }

    private var canLink: Bool {
        !store.demo && store.serverURL != nil
    }

    @ViewBuilder
    private func banks(_ view: ConnectionsView) -> some View {
        switch view.state {
        case "loading":
            Section { ProgressView().frame(maxWidth: .infinity) }
        case "failed":
            Section {
                ErrorLine(text: "Can't load banks")
                Button("Retry") { Task { await read() } }
            }
        default:
            if view.banks.isEmpty {
                Section("Banks") { EmptyLine(text: "No banks") }
            }
            ForEach(view.banks) { bank in
                BankSection(
                    bank: bank,
                    expanded: expanded.contains(bank.id),
                    canLink: canLink,
                    act: { act($0, on: bank) },
                    account: { change($0, on: $1) }
                )
            }
        }
    }

    @ViewBuilder
    private func sources(_ view: ConnectionsView) -> some View {
        if !view.sources.isEmpty {
            Section("Sources") {
                ForEach(view.sources) { SourceRow(source: $0) }
            }
        }
    }

    private func act(_ action: BankAction, on bank: BankConnection) {
        switch action {
        case .toggle:
            if expanded.remove(bank.id) == nil { expanded.insert(bank.id) }
        case .review:
            reviewing = ReviewTarget(id: bank.id)
        case .web:
            openWeb()
        case .resume:
            Task { try? await store.resumeBank(bank.id) }
        case .remove:
            Task { try? await store.removeBank(bank.id, name: bank.name) }
        }
    }

    private func change(_ change: AccountChange, on account: ConnectionAccount) {
        Task {
            switch change {
            case .keepByStatement: try? await store.keepByStatement(account.id)
            case .close: try? await store.closeAccount(account.id)
            }
        }
    }

    private func syncBanks() {
        syncing = true
        refresh = Task {
            refusal = await store.syncBanks()
            await read()
            syncing = false
        }
    }

    private func openWeb() {
        guard let base = store.serverURL?.absoluteString else { return }
        let slash = base.hasSuffix("/") ? "" : "/"
        if let url = URL(string: "\(base)\(slash)#/settings/connections") { openURL(url) }
    }

    private func read() async {
        var next = server
        next.now = Date().ISO8601Format()
        if !store.demo {
            do {
                next.items = try await store.fetch("api/plaid/items")
                next.failed = false
            } catch {
                next.failed = true
            }
            next.syncs = (try? await store.fetch("api/sync-status")) ?? next.syncs
            next.duplicates = (try? await store.fetch("api/duplicates")) ?? next.duplicates
        }
        guard !Task.isCancelled else { return }
        server = next
    }

    private func runLaunch() {
        guard let state = launch, let view, view.state == "ready" else { return }
        launch = nil
        switch state {
        case "review": reviewing = ReviewTarget(id: "item5")
        case "linking": reviewing = ReviewTarget(id: "item11")
        case "duplicates": showsDuplicates = true
        case "accounts": expanded = Set(view.banks.prefix(1).map(\.id))
        default: break
        }
    }
}

struct ReviewTarget: Identifiable, Hashable {
    let id: String
}
