import FinancesKit
import SwiftUI

struct ScheduleScreen: View {
    @Environment(AppStore.self) private var store
    @State private var view: ScheduleView?
    @State private var editing: Editing?
    @State private var launch = ScheduleLaunch(defaults: .standard)

    private struct Editing: Identifiable {
        let entry: String?
        var id: String { entry ?? "" }
    }

    var body: some View {
        ScreenList {
            if let view {
                if let empty = view.empty { EmptyLine(text: empty) }
                if let all = view.confirmAll {
                    Section {
                        Button(all.label, systemImage: "checkmark.circle") { decide(all.ids, "confirm") }
                    }
                }
                ForEach(view.groups, id: \.key) { group in
                    Section {
                        ForEach(group.rows) { row($0) }
                    } header: {
                        SectionTitle(group.label)
                    }
                }
            } else if store.hasData || store.sync == .syncing {
                ProgressView().frame(maxWidth: .infinity)
            } else {
                EmptyLine(text: "No data yet")
            }
        }
        .navigationTitle(view?.title ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Add", systemImage: "plus") { editing = Editing(entry: nil) }
            }
        }
        .loading($view, from: "schedule")
        .readsLonger(view?.longer)
        .sheet(item: $editing) { EntrySheet(entry: $0.entry, launch: launch) }
        .task(id: view == nil) { await runLaunch() }
    }

    private func row(_ row: ScheduleView.Row) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Button {
                editing = Editing(entry: row.id)
            } label: {
                IconLine(
                    icon: row.icon, title: row.title, tag: row.sub, tagColor: row.caution ? .orange : .secondary
                ) {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(row.amount.text).foregroundStyle(row.amount.tone.color)
                        HStack(spacing: 6) {
                            Text(row.date)
                            if let status = row.status {
                                Text(status.text)
                                    .fontWeight(status.tone == nil ? .regular : .semibold)
                                    .foregroundStyle(status.tone.color)
                            }
                        }
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .foregroundStyle(.primary)
            if row.canConfirm || !row.offers.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    if row.canConfirm {
                        Button("Confirm") {
                            if row.needsCadence {
                                editing = Editing(entry: row.id)
                            } else {
                                decide([row.id], "confirm")
                            }
                        }
                        .buttonStyle(.bordered)
                        .fixedSize()
                        .frame(minHeight: 44)
                    }
                    ForEach(row.offers, id: \.reason) { offer in
                        offerLine(row, offer)
                    }
                }
                .padding(.leading, 44)
            }
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: false) { end(row) }
        .contextMenu {
            Button("Edit", systemImage: "pencil") { editing = Editing(entry: row.id) }
            end(row)
        }
    }

    private func offerLine(_ row: ScheduleView.Row, _ offer: ScheduleView.Offer) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(offer.text).font(.subheadline)
            HStack(spacing: 12) {
                Button("Accept") { answer(row.id, offer.reason, true) }
                    .buttonStyle(.bordered)
                    .fixedSize()
                Button("Dismiss") { answer(row.id, offer.reason, false) }
                    .buttonStyle(.borderless)
                    .foregroundStyle(.secondary)
                    .fixedSize()
            }
            .frame(minHeight: 44)
        }
    }

    @ViewBuilder
    private func end(_ row: ScheduleView.Row) -> some View {
        if row.canEnd {
            Button("End", systemImage: "stop.circle") { decide([row.id], "end") }.tint(.orange)
        }
    }

    private func decide(_ ids: [String], _ decision: String) {
        Task { try? await store.decideEntries(ids, decision) }
    }

    private func answer(_ id: String, _ reason: String, _ accept: Bool) {
        Task { try? await store.answerOffer(id, reason, accept: accept) }
    }

    private func runLaunch() async {
        guard view != nil, let options = launch, !options.done else { return }
        launch?.done = true
        try? await Task.sleep(for: .milliseconds(600))
        if options.adds { editing = Editing(entry: nil) }
        if options.late { await ScheduleLaunch.addLate(to: store) }
    }
}
