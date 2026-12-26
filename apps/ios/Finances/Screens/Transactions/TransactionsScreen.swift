import FinancesKit
import SwiftUI

struct TransactionsScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(Navigator.self) private var navigator
    @State private var view: TransactionsView?
    @State private var answered: ListAnswer?
    @State private var query = TransactionsQuery()
    @State private var group = "day"
    @State private var limit = TransactionsScreen.page
    @State private var older = Older.more
    @State private var olderPages = 0
    @State private var collapsed: Set<String> = []
    @State private var editMode = EditMode.inactive
    @State private var selection: Set<String> = []
    @State private var filtering = false
    @State private var opened: Opened?
    @State private var picking: Picking?
    @State private var search = ""
    @State private var launch = TransactionsLaunch(defaults: .standard)

    static let page = 100

    private enum Older { case more, done, failed }

    private struct Opened: Identifiable {
        let id: String
        var startsAtBottom = false
        var startsSplitting = false
    }

    private struct TotalKey: Hashable {
        let path: String?
        let revision: Int
    }

    private struct Picking: Identifiable {
        let ids: [String]
        var current: String?
        var reviews = false
        var id: String { ids.joined(separator: " ") }
    }

    var body: some View {
        List(selection: $selection) {
            SyncSection()
            if let view {
                chips(view)
                if let total = view.listTotal { totalLine(total) }
                if let empty = view.empty { EmptyLine(text: empty) }
                ForEach(view.groups, id: \.key) { section($0, view) }
                footer(view)
            } else if store.hasData || store.sync == .syncing {
                ProgressView().frame(maxWidth: .infinity)
            } else {
                EmptyLine(text: "No data")
            }
        }
        .environment(\.editMode, $editMode)
        .refreshable { await store.load(demo: store.demo) }
        .listSectionSpacing(.compact)
        .contentMargins(.top, 4, for: .scrollContent)
        .onAppear {
            guard let asked = navigator.transactionsRequest else { return }
            navigator.transactionsRequest = nil
            query = asked.query
            group = asked.group
        }
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Merchant, note or amount")
        .autocorrectionDisabled()
        .toolbar { toolbar }
        .onChange(of: editMode.isEditing ? "\(selection.count) selected" : nil) { _, title in
            navigator.selecting = title
        }
        .onDisappear { navigator.selecting = nil }
        .toolbar(editMode.isEditing ? .hidden : .automatic, for: .tabBar)
        .loading($view, from: "transactions", with: params)
        .task(id: TotalKey(path: view?.listTotalPath, revision: store.revision)) { await loadTotal() }
        .onChange(of: search) { query.text = search.isEmpty ? nil : search }
        .onChange(of: query) {
            limit = Self.page
            older = .more
            selection = []
            if query.text == nil { search = "" }
        }
        .onChange(of: group) { selection = [] }
        .task(id: view == nil) { await runLaunch() }
        .sheet(isPresented: $filtering) {
            TransactionFilterSheet(query: $query, group: $group, filters: view?.filters)
        }
        .sheet(item: $opened) {
            TransactionSheet(id: $0.id, startsAtBottom: $0.startsAtBottom, startsSplitting: $0.startsSplitting)
        }
        .sheet(item: $picking) { target in
            CategoryPickerSheet(current: target.current) { category in
                let set = RowPatch(categoryId: .some(category), reviewed: target.reviews ? true : nil)
                Task { try? await store.patch(target.ids, set) }
                finishSelecting()
            }
        }
    }

    private var params: TransactionsParams {
        TransactionsParams(query: query, group: group, limit: limit, demo: store.demo, answered: answered)
    }

    private func totalLine(_ total: ListFigure) -> some View {
        Section {
            Figure(label: total.label) {
                Text(total.amount.text)
                    .foregroundStyle(total.amount.tone == nil ? Color.primary : total.amount.tone.color)
            }
            .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16))
            .listRowBackground(Color.clear)
        }
    }

    private func loadTotal() async {
        guard let path = view?.listTotalPath else { return }
        let answer = await store.listTotal(path)
        if !Task.isCancelled { answered = answer }
    }

    private func chips(_ view: TransactionsView) -> some View {
        Section {
            HStack(spacing: 8) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        if let toReview = view.toReview, query.reviewed != false {
                            Button { query.reviewed = false } label: { chip(toReview) }
                        }
                        ForEach(view.filters.chips, id: \.key) { filter in
                            Button {
                                query.remove(filter.key)
                            } label: {
                                HStack(spacing: 6) {
                                    chip(filter.label)
                                    Image(systemName: "xmark").font(.caption2.weight(.bold))
                                }
                            }
                            .accessibilityLabel("Remove \(filter.label)")
                        }
                    }
                }
                if !editMode.isEditing {
                    Button { editMode = .active } label: { chip("Select") }
                }
                Button { filtering = true } label: {
                    Image(systemName: view.filters.active
                        ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
                        .frame(minWidth: 24, minHeight: 30)
                }
                .accessibilityLabel("Filters")
            }
            .buttonStyle(.bordered)
            .buttonBorderShape(.capsule)
            .font(.subheadline)
            .listRowInsets(EdgeInsets())
            .listRowBackground(Color.clear)
        }
    }

    private func chip(_ text: String) -> some View {
        Text(text).lineLimit(1).frame(minHeight: 30)
    }

    private func section(_ section: TransactionsView.Group, _ view: TransactionsView) -> some View {
        let byCategory = view.grouping == "category"
        let open = !collapsed.contains(section.key)
        return Section {
            if open {
                ForEach(section.rows) { row in
                    line(row, showsDate: byCategory)
                }
            }
        } header: {
            Button {
                if byCategory { collapsed.formSymmetricDifference([section.key]) }
            } label: {
                HStack(spacing: 6) {
                    if byCategory {
                        Image(systemName: open ? "chevron.down" : "chevron.right")
                            .font(.caption.weight(.semibold))
                            .frame(width: 14)
                    }
                    Text(section.title)
                    if let count = section.count {
                        Text(count, format: .number).foregroundStyle(.tertiary)
                    }
                    Spacer()
                    if let total = section.total {
                        Text(total.text)
                            .monospacedDigit()
                            .foregroundStyle(total.tone == nil ? Color.secondary : total.tone.color)
                    }
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
                .frame(minHeight: byCategory ? 44 : nil)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .textCase(nil)
        }
    }

    private func line(_ row: TransactionRowData, showsDate: Bool) -> some View {
        let split = row.category.text == "Split"
        return Button {
            opened = Opened(id: row.id)
        } label: {
            TransactionRow(row: row, showsDate: showsDate)
                .foregroundStyle(.primary)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .tag(row.id)
        .swipeActions(edge: .leading) {
            Button(row.reviewed ? "Unreview" : "Reviewed", systemImage: row.reviewed ? "circle" : "checkmark") {
                review([row.id], !row.reviewed)
            }
            .tint(.green)
        }
        .swipeActions(edge: .trailing) {
            if !split {
                Button("Category", systemImage: "square.grid.2x2") { pick(row) }
                    .tint(.accentColor)
            }
        }
        .contextMenu {
            Button(row.reviewed ? "Mark unreviewed" : "Mark reviewed", systemImage: "checkmark.circle") {
                review([row.id], !row.reviewed)
            }
            if !split {
                Button("Category", systemImage: "square.grid.2x2") { pick(row) }
            }
            Button(
                row.excluded ? "Include in reports" : "Exclude from reports",
                systemImage: row.excluded ? "eye" : "eye.slash"
            ) {
                Task { try? await store.patch([row.id], RowPatch(countAsSpending: .some(row.excluded))) }
            }
            Button("Select", systemImage: "checklist") {
                selection = [row.id]
                editMode = .active
            }
        }
    }

    @ViewBuilder
    private func footer(_ view: TransactionsView) -> some View {
        if view.more {
            ProgressView()
                .frame(maxWidth: .infinity)
                .id("more \(limit)")
                .onAppear { limit += Self.page }
        } else if !store.demo, older == .more {
            ProgressView()
                .frame(maxWidth: .infinity)
                .id("older \(olderPages)")
                .task(id: olderPages) { await loadOlder() }
        } else if older == .failed {
            Button("Load older") { older = .more }
                .frame(maxWidth: .infinity)
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        if editMode.isEditing {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Done") { finishSelecting() }
            }
        }
        if editMode.isEditing {
            ToolbarItemGroup(placement: .bottomBar) {
                Button("Reviewed") {
                    review(selected, true)
                    finishSelecting()
                }
                .disabled(selection.isEmpty)
                Spacer()
                Button("Category") {
                    picking = Picking(ids: selected)
                }
                .disabled(selection.isEmpty)
            }
        }
    }

    private var selected: [String] {
        (view?.groups.flatMap(\.rows) ?? []).map(\.id).filter(selection.contains)
    }

    private func pick(_ row: TransactionRowData) {
        Task {
            let page: TransactionPageView? = await store.view("transaction", IdParams(row.id))
            picking = Picking(ids: [row.id], current: page?.category?.id, reviews: true)
        }
    }

    private func review(_ ids: [String], _ reviewed: Bool) {
        Task { try? await store.patch(ids, RowPatch(reviewed: reviewed)) }
    }

    private func finishSelecting() {
        editMode = .inactive
        selection = []
    }

    private func loadOlder() async {
        do {
            switch try await store.loadOlder(query) {
            case true?: olderPages += 1
            case false?: older = .done
            case nil: break
            }
        } catch {
            if !Task.isCancelled { older = .failed }
        }
    }

    private func runLaunch() async {
        guard view != nil, let asked = launch else { return }
        launch = nil
        if asked.sample { try? await store.sample() }
        group = asked.group ?? group
        if let text = asked.search { search = text }
        if asked.needsReview { query.reviewed = false }
        if let name = asked.category, let found = view?.filters.categories.first(where: { $0.name == name }) {
            query.categoryIds = [found.id]
        }
        if asked.undo || asked.opens != nil {
            let shown: TransactionsView? = await store.view("transactions", TransactionsParams())
            let rows = shown?.groups.flatMap(\.rows) ?? []
            if asked.undo, let row = rows.first(where: { !$0.reviewed }) { review([row.id], true) }
            if let wanted = asked.opens, let row = TransactionsLaunch.row(wanted, in: rows) {
                opened = Opened(id: row.id, startsAtBottom: asked.atBottom, startsSplitting: asked.splitting)
            }
        }
        if asked.saved {
            let list: SavedFiltersView? = await store.view("savedFilters", SavedFiltersParams(query: query))
            query = list?.filters.first?.query ?? query
        }
        filtering = asked.filters
        if asked.selects { editMode = .active }
    }
}
