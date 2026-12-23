import FinancesKit
import SwiftUI

struct AgentsScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.scenePhase) private var phase
    @State private var view: AgentsView?
    @State private var body_: String?
    @State private var failed = false
    @State private var revoking: [String: Task<Void, Never>] = [:]
    @State private var removed: Set<String> = []
    @State private var capping: AgentsView.Row?
    @State private var message: String?
    @State private var caps: [String: Int] = [:]

    var body: some View {
        ScreenList {
            if failed {
                Section {
                    ErrorLine(text: "Can't load")
                    Button("Retry") { Task { await read() } }
                }
            }
            if let message { Section { ErrorLine(text: message) } }
            if rows.isEmpty && view != nil && !failed {
                Section {
                    EmptyLine(text: "No agents connected")
                    ServerAddressRow()
                }
            }
            ForEach(rows) { row in
                AgentSection(
                    row: row, revoked: revoking[row.id] != nil,
                    revoke: { stage(row.id) }, undo: { unstage(row.id) }, editCap: { capping = row }
                )
            }
            if let notes = view?.notes {
                Section {
                    DetailsDisclosure {
                        ForEach(notes, id: \.self) { Text($0).font(.footnote).foregroundStyle(.secondary) }
                    }
                }
            }
        }
        .navigationTitle("Agents")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: store.demo) { await read() }
        .refreshable { await read() }
        .loading($view, from: "agents", with: params)
        .sheet(item: $capping) { row in
            AgentCapSheet(row: row) { cap in save(row.id, cap) }
        }
        .onDisappear(perform: commitAll)
        .onChange(of: phase) { if phase == .background { commitAll() } }
    }

    private var rows: [AgentsView.Row] {
        (view?.rows ?? []).filter { !removed.contains($0.id) }
    }

    private var params: AgentsParams? {
        if store.demo { return AgentsParams(demo: true, body: nil, caps: caps) }
        return body_.map { AgentsParams(demo: false, body: $0, nowMs: Date.nowMs) }
    }

    private func read() async {
        do {
            body_ = try await store.fetch("api/connections")
            failed = false
        } catch {
            failed = true
        }
    }

    private func stage(_ id: String) {
        revoking[id] = Task {
            try? await Task.sleep(for: .seconds(10))
            guard !Task.isCancelled else { return }
            await commit(id)
        }
    }

    private func unstage(_ id: String) {
        revoking.removeValue(forKey: id)?.cancel()
    }

    private func commitAll() {
        let staged = revoking
        guard !staged.isEmpty else { return }
        revoking = [:]
        for task in staged.values { task.cancel() }
        let background = UIApplication.shared.beginBackgroundTask()
        Task {
            for id in staged.keys { await commit(id) }
            UIApplication.shared.endBackgroundTask(background)
        }
    }

    private func commit(_ id: String) async {
        revoking[id] = nil
        removed.insert(id)
        do {
            try await store.revokeAgent(id)
        } catch {
            removed.remove(id)
            message = "Revoke failed"
            await read()
        }
    }

    private func save(_ id: String, _ cap: Int) {
        if store.demo { caps[id] = cap }
        Task {
            do {
                try await store.setAgentCap(id, cap)
                message = nil
                await read()
            } catch {
                message = "Cap not saved"
            }
        }
    }
}
