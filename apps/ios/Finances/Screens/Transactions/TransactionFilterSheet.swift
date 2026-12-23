import FinancesKit
import SwiftUI

struct TransactionFilterSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppStore.self) private var store
    @Binding var query: TransactionsQuery
    @Binding var group: String
    let filters: TransactionsView.Filters?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Group", selection: $group) {
                        Text("Day").tag("day")
                        Text("Category").tag("category")
                    }
                    .pickerStyle(.segmented)
                    Toggle("Needs review", isOn: needsReview)
                }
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
                Section("Dates") {
                    presets
                    bound("From", \.from)
                    bound("To", \.to)
                }
            }
            .environment(\.timeZone, .gmt)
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
        }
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
