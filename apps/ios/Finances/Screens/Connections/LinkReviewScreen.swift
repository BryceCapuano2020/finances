import FinancesKit
import SwiftUI

struct LinkReviewScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let itemId: String
    @State private var view: LinkReviewView?
    @State private var server = ServerReads()
    @State private var picks: [String: String?] = [:]
    @State private var unchecked: Set<String> = []
    @State private var name = "Review link"
    @State private var done: String?
    @State private var problem: String?
    @State private var busy = false

    private struct ServerReads: Hashable {
        var items: String?
        var preview: String?
        var link: String?
        var failed = false
    }

    var body: some View {
        ScreenList {
            switch done ?? view?.state {
            case "saved": finished("\(name) linked", symbol: "checkmark.circle")
            case "discarded": finished(view?.held == true ? "Not added" : "Link discarded", symbol: "trash")
            case "linking": linking
            case "empty": EmptyLine(text: "Nothing to review")
            case "failed":
                ErrorLine(text: "Can't load")
                Button("Retry") { Task { await read() } }
            case "ready": ready
            default: ProgressView().frame(maxWidth: .infinity)
            }
            if let view {
                Section {
                    DetailsDisclosure {
                        ForEach(view.notes, id: \.self) { note in
                            Text(note).font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle(name)
        .navigationBarTitleDisplayMode(.inline)
        .task { await read() }
        .task(id: polls) { await poll() }
        .loading($view, from: "linkReview", with: params)
        .onChange(of: view) {
            if let view, view.name != "Review link" { name = view.name }
        }
    }

    private var params: LinkReviewParams? {
        LinkReviewParams(
            demo: store.demo, itemId: itemId, items: server.items, preview: server.preview,
            link: server.link, failed: server.failed, picks: picks, unchecked: unchecked.sorted()
        )
    }

    private var polls: Bool {
        !store.demo && done == nil && view?.state == "linking" && view?.progress?.error == nil
    }

    @ViewBuilder
    private var ready: some View {
        if let view {
            ForEach(view.accounts) { account in
                LinkAccountSection(
                    account: account,
                    pick: { picks.updateValue($0, forKey: account.id) },
                    toggle: { if unchecked.remove($0) == nil { unchecked.insert($0) } }
                )
            }
            Section {
                if let message = problem ?? view.bankError { ErrorLine(text: message) }
                ConnectionStatusLabel(status: ConnectionStatus(label: view.footer.text, tone: view.footer.tone))
                Button("Confirm", systemImage: "checkmark") {
                    settle { try await store.confirmLink(itemId, body: view.body) }
                }
                .disabled(!view.ready || busy)
                Button("Discard", systemImage: "trash", role: .destructive) {
                    settle("discarded") { try await store.discardLink(itemId) }
                }
                .disabled(busy)
            }
        }
    }

    @ViewBuilder
    private var linking: some View {
        if let progress = view?.progress {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(progress.error == nil ? "Linking \(name)" : "Linking stopped").font(.headline)
                    ProgressView(value: min(max(progress.fraction, 0), 1)) {
                        Text("Moving history").font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                .padding(.vertical, 4)
                if let message = problem ?? progress.error {
                    ErrorLine(text: message)
                    Button("Finish linking", systemImage: "arrow.clockwise") {
                        settle { try await store.finishLink(itemId) }
                    }
                    .disabled(busy)
                }
            }
        }
    }

    private func finished(_ title: String, symbol: String) -> some View {
        Section {
            Label(title, systemImage: symbol).font(.headline)
            Button("Back to Connections") { dismiss() }
        }
    }

    private func settle(_ outcome: String = "saved", _ send: @escaping @MainActor () async throws -> LinkResult) {
        busy = true
        problem = nil
        Task {
            defer { busy = false }
            do {
                switch try await send() {
                case .saved: done = outcome
                case .linking:
                    server.link = #"{"status":"linking","done":0,"total":0,"error":null}"#
                case .reload:
                    picks = [:]
                    unchecked = []
                    await read()
                case .refused(let message): problem = message
                }
            } catch {
                problem = Self.message(for: error)
            }
        }
    }

    private func read() async {
        guard !store.demo else { return }
        var next = ServerReads()
        next.items = try? await store.fetch("api/plaid/items")
        next.link = try? await store.fetch(store.linkPath(itemId, "link"))
        if Self.state(next.link)?.status != "linking" {
            do {
                next.preview = try await store.fetch(store.linkPath(itemId, "preview"))
            } catch {
                next.failed = true
            }
        }
        guard !Task.isCancelled else { return }
        server = next
    }

    private func poll() async {
        while polls {
            try? await Task.sleep(for: .seconds(1.5))
            guard !Task.isCancelled else { return }
            guard let text = try? await store.fetch(store.linkPath(itemId, "link")),
                  let state = Self.state(text)
            else { continue }
            if state.status == "live", state.error == nil {
                await store.reload()
                done = "saved"
                return
            }
            guard state.status == "linking" else { return await read() }
            server.link = text
        }
    }

    private static func message(for error: Error) -> String {
        switch error {
        case ApiError.offline: "Offline"
        case ApiError.expired: "Access expired"
        case ApiError.missingCredentials: "Add service token"
        case ApiError.status(let code): "The server answered \(code)"
        default: error.localizedDescription
        }
    }

    private static func state(_ text: String?) -> LinkState? {
        text.flatMap { try? JSONDecoder().decode(LinkState.self, from: Data($0.utf8)) }
    }
}
