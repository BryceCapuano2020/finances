import FinancesKit
import SwiftUI

struct TransactionFilterSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppStore.self) private var store
    @Binding var query: TransactionsQuery
    @Binding var group: String
    let filters: TransactionsView.Filters?
    @State private var saved: SavedFiltersView?
    @State private var naming = false
    @State private var name = ""
    @State private var minText = ""
    @State private var maxText = ""
    @State private var named: SavedFiltersView?

    var body: some View {
        PageStack {
            Form {
                Section {
                    Picker("Group", selection: $group) {
                        Text("Day").tag("day")
                        Text("Category").tag("category")
                    }
                    .pickerStyle(.segmented)
                    Toggle("Needs review", isOn: needsReview)
                }
                savedSection
                Section {
                    Picker("Account", selection: account) {
                        Text("All").tag("")
                        ForEach(filters?.accounts ?? []) { Text($0.name).tag($0.id) }
                    }
                    Picker("Category", selection: first(\.categoryIds)) {
                        Text("All").tag("")
                        ForEach(filters?.categories ?? []) { Text($0.name).tag($0.id) }
                    }
                    Picker("Tag", selection: first(\.tagIds)) {
                        Text("All").tag("")
                        ForEach(filters?.tags ?? []) { Text("#\($0.name)").tag($0.id) }
                    }
                    Picker("Direction", selection: direction) {
                        Text("All").tag("")
                        Text("In").tag("in")
                        Text("Out").tag("out")
                    }
                }
                .tint(.secondary)
                Section("Amount") {
                    amount("Min amount", $minText, \.minCents)
                    amount("Max amount", $maxText, \.maxCents)
                }
                Section("Dates") {
                    presets
                    bound("From", \.from)
                    bound("To", \.to)
                }
            }
            .environment(\.timeZone, .gmt)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Filters")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Clear") {
                        query = TransactionsQuery()
                    }
                    .disabled(filters?.active != true)
                }
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .overlay(alignment: .bottom) { UndoToast(lift: 12) }
            .task { await store.loadLists() }
            .task(id: [query.minCents, query.maxCents]) {
                await show(query.minCents, in: $minText)
                await show(query.maxCents, in: $maxText)
            }
            .loading($saved, from: "savedFilters", with: SavedFiltersParams(query: query))
            .loading($named, from: "savedFilters", with: SavedFiltersParams(query: query, name: name))
            .alert("Name this filter", isPresented: $naming) {
                TextField("Filter name", text: $name)
                    .autocorrectionDisabled()
                Button("Cancel", role: .cancel) {}
                Button("Save") {
                    let entered = name.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !entered.isEmpty, named?.problem == nil else { return }
                    Task { try? await store.saveFilter(entered, query) }
                }
            } message: {
                if let problem = named?.problem { Text(problem) }
            }
        }
    }

    @ViewBuilder
    private var savedSection: some View {
        if saved?.filters.isEmpty == false || saved?.canSave == true {
            Section("Saved") {
                ForEach(saved?.filters ?? []) { filter in
                    savedRow(filter)
                        .swipeActions {
                            Button("Delete", role: .destructive) { Task { try? await store.deleteFilter(filter.id) } }
                        }
                        .contextMenu {
                            Button("Delete", systemImage: "trash", role: .destructive) {
                                Task { try? await store.deleteFilter(filter.id) }
                            }
                        }
                }
                if saved?.canSave == true {
                    Button("Save filter") {
                        name = ""
                        naming = true
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func savedRow(_ filter: SavedFiltersView.Filter) -> some View {
        if let applied = filter.query {
            Button {
                query = applied
            } label: {
                HStack {
                    Text(filter.name)
                    Spacer()
                    if filter.on { Image(systemName: "checkmark").foregroundStyle(.tint) }
                }
            }
            .tint(.primary)
        } else {
            VStack(alignment: .leading) {
                Text(filter.name)
                if let note = filter.note { Text(note).font(.caption) }
            }
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
    }

    private func amount(
        _ label: String, _ text: Binding<String>, _ path: WritableKeyPath<TransactionsQuery, Int?>
    ) -> some View {
        HStack {
            Text(label)
            TextField("Any", text: text.asTyped)
                .keyboardType(.decimalPad)
                .ungrouping(text.asTyped)
                .multilineTextAlignment(.trailing)
        }
        .onChange(of: text.wrappedValue) { _, typed in
            Task {
                let read: AmountView? = await store.view("amount", AmountParams(typed))
                if typed == text.wrappedValue, query[keyPath: path] != read?.cents {
                    query[keyPath: path] = read?.cents
                }
            }
        }
    }

    private func show(_ cents: Int?, in text: Binding<String>) async {
        let typed: AmountView? = await store.view("amount", AmountParams(text.wrappedValue))
        guard typed?.cents != cents else { return }
        guard let cents else {
            text.wrappedValue = ""
            return
        }
        let shown: AmountView? = await store.view("amount", AmountParams(cents: cents))
        text.wrappedValue = shown?.text ?? ""
    }

    private var presets: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(filters?.presets ?? [], id: \.name) { preset in
                    Button {
                        query.from = preset.from
                        query.to = preset.to
                    } label: {
                        Text(preset.name)
                            .fontWeight(preset.selected ? .semibold : .regular)
                            .frame(minWidth: 44, minHeight: 30)
                    }
                    .buttonStyle(.bordered)
                    .buttonBorderShape(.capsule)
                    .tint(preset.selected ? .accentColor : .secondary)
                    .foregroundStyle(preset.selected ? Color.accentColor : .primary)
                    .accessibilityAddTraits(preset.selected ? .isSelected : [])
                }
            }
            .padding(.horizontal, 16)
        }
        .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 8, trailing: 0))
    }

    @ViewBuilder
    private func bound(_ title: String, _ path: WritableKeyPath<TransactionsQuery, String?>) -> some View {
        let isSet = Binding(get: { query[keyPath: path] != nil }) { on in
            query[keyPath: path] = on ? store.today : nil
        }
        Toggle(title, isOn: isSet)
        if let iso = query[keyPath: path] {
            DatePicker(
                title,
                selection: Binding(
                    get: { (try? Date(iso, strategy: .iso8601.year().month().day())) ?? .now },
                    set: { query[keyPath: path] = text($0) }
                ),
                displayedComponents: .date
            )
        }
    }

    private func text(_ date: Date) -> String {
        date.formatted(.iso8601.year().month().day())
    }

    private var needsReview: Binding<Bool> {
        Binding(get: { query.reviewed == false }) { query.reviewed = $0 ? false : nil }
    }

    private var direction: Binding<String> {
        Binding(get: { query.direction ?? "" }) { query.direction = $0.isEmpty ? nil : $0 }
    }

    private var account: Binding<String> {
        Binding(get: {
            filters?.accounts.first { Set($0.accountIds) == Set(query.accountIds ?? []) }?.id ?? ""
        }) { id in
            query.accountIds = filters?.accounts.first { $0.id == id }?.accountIds
        }
    }

    private func first(_ path: WritableKeyPath<TransactionsQuery, [String]?>) -> Binding<String> {
        Binding(get: { query[keyPath: path]?.first ?? "" }) { query[keyPath: path] = $0.isEmpty ? nil : [$0] }
    }
}
