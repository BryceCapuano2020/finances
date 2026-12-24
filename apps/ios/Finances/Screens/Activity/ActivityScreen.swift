import FinancesKit
import SwiftUI

struct ActivityScreen: View {
    @Environment(AppStore.self) private var store
    @State private var model: ActivityModel
    @State private var opened: Set<String> = []
    @State private var shownAll: Set<String> = []
    @State private var launch: String?

    init(connection: String? = nil) {
        _model = State(initialValue: ActivityModel(connection: connection ?? ActivityLaunch.connection))
    }

    var body: some View {
        ScreenList {
            filter
            if model.status == .failed {
                Section {
                    ErrorLine(text: "Can't load")
                    Button("Retry") { Task { await model.load(store) } }
                }
            } else if let view = model.view, model.status == .ready {
                content(view)
            } else {
                Section { ProgressView().frame(maxWidth: .infinity, minHeight: 44) }
            }
        }
        .navigationTitle("Activity")
        .navigationBarTitleDisplayMode(.inline)
        .loading($model.view, from: "activity", with: model.params(demo: store.demo))
        .task(id: [store.hasData, store.demo]) {
            launch = launch ?? ActivityLaunch.take()
            await model.load(store)
        }
        .refreshable {
            await store.reload()
            await model.load(store)
        }
        .onChange(of: model.view) { _, view in start(view) }
        .safeAreaInset(edge: .bottom) { toast }
    }

    @ViewBuilder
    private var filter: some View {
        if let filter = model.view?.filter {
            Section {
                HStack(spacing: 12) {
                    ActivityTag(text: filter.name)
                    Spacer()
                    Button("Clear") { Task { await model.clearFilter(store) } }
                        .frame(minWidth: 44, minHeight: 44)
                }
            }
        }
    }

    @ViewBuilder
    private func content(_ view: ActivityView) -> some View {
        if let empty = view.empty {
            Section { EmptyLine(text: empty) }
        }
        if view.days.isEmpty, !view.paused.isEmpty {
            Section { paused(view) }
        }
        ForEach(view.days) { day in
            Section {
                if day.id == view.days.first?.id { paused(view) }
                ForEach(day.rows) { row in
                    if row.kind == .session {
                        ActivitySessionRow(row: row, busy: model.busy, run: run)
                        ForEach(row.rows) { entry($0, indent: 20) }
                    } else {
                        entry(row)
                    }
                }
            } header: {
                SectionTitle(day.title)
            }
        }
        if view.next != nil, !view.days.isEmpty {
            Section {
                Button("More") { Task { await model.more(store) } }
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .onAppear { Task { await model.more(store) } }
                    .id(view.ids.count)
            }
        }
    }

    private func paused(_ view: ActivityView) -> some View {
        ForEach(view.paused) { ActivityPausedRow(paused: $0, busy: model.busy, run: run) }
    }

    @ViewBuilder
    private func entry(_ row: ActivityRow, indent: CGFloat = 0) -> some View {
        let asked = row.undo.flatMap { undo in model.asked.flatMap { $0.run == undo.op.id ? (undo.op, $0.view) : nil } }
        let shown = asked == nil ? row : row.withoutUndo
        ActivityRowView(
            row: shown, busy: model.busy, open: opened.contains(row.id),
            toggle: { opened.formSymmetricDifference([row.id]) }, run: run
        )
        .padding(.leading, indent)
        .swipeActions {
            if let action = shown.undo ?? shown.redo {
                Button(action.label) { run(action) }.tint(.accentColor)
            }
        }
        if let (op, question) = asked {
            RunQuestionRow(
                question: question, busy: model.busy != nil,
                cancel: model.cancel, confirm: { Task { await model.confirm(op, store) } }
            )
            .padding(.leading, indent)
        }
        if opened.contains(row.id) {
            let all = shownAll.contains(row.id)
            ForEach(row.details.prefix(all ? row.details.count : row.preview ?? row.details.count), id: \.key) {
                ActivityDetailRow(detail: $0).padding(.leading, indent)
            }
            if !all, let more = row.more {
                Button(more) { shownAll.insert(row.id) }
                    .padding(.leading, indent + 44)
                    .frame(minHeight: 44)
            }
        }
    }

    @ViewBuilder
    private var toast: some View {
        if let message = model.message {
            Text(message.text)
                .font(.subheadline)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(16)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                .shadow(color: .black.opacity(0.12), radius: 10, y: 4)
                .padding(.horizontal)
                .padding(.bottom, 8)
                .accessibilityAddTraits(.updatesFrequently)
                .task(id: message.id) {
                    AccessibilityNotification.Announcement(message.text).post()
                    try? await Task.sleep(for: UndoToast.shownFor)
                    guard !Task.isCancelled else { return }
                    model.dismissMessage()
                }
        }
    }

    private func run(_ action: ActivityAction) {
        Task { await model.act(action, store) }
    }

    private func start(_ view: ActivityView?) {
        guard let view, !view.days.isEmpty, let state = launch else { return }
        launch = nil
        if state == "expanded" { opened = ActivityLaunch.opened(in: view) }
        if let action = ActivityLaunch.action(for: state, in: view) { run(action) }
    }
}

private extension ActivityRow {
    var withoutUndo: ActivityRow {
        var row = self
        row.undo = nil
        return row
    }
}
