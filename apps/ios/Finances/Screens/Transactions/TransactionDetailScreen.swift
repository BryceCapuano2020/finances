import FinancesKit
import SwiftUI

struct TransactionDetailScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    var startsAtBottom = false
    var startsSplitting = false
    @State private var view: TransactionPageView?
    @State private var name = ""
    @State private var notes = ""
    @State private var picksCategory = false
    @State private var picksTags = false
    @State private var splitting = false
    @FocusState private var focus: Field?

    private enum Field { case name, notes }

    var body: some View {
        ScrollViewReader { scroll in
            ScreenList {
                if let view, view.missing == nil {
                    header(view)
                    fields(view)
                    links(view)
                    tags(view)
                    Section("Notes") {
                        TextField("Notes", text: $notes, axis: .vertical)
                            .lineLimit(3...8)
                            .focused($focus, equals: .notes)
                    }
                    toggles(view)
                    Section { source(view) }
                    deletion(view).id("bottom")
                } else if let missing = view?.missing {
                    EmptyLine(text: missing)
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .onChange(of: view?.id) {
                if startsAtBottom { scroll.scrollTo("bottom", anchor: .bottom) }
                splitting = startsSplitting
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(view?.title ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") { focus = nil }
            }
        }
        .loading($view, from: "transaction", with: IdParams(id))
        .onChange(of: view) { fill() }
        .onChange(of: focus) { old, _ in save(old) }
        .onDisappear { save(focus) }
        .sheet(isPresented: $picksCategory) {
            CategoryPickerSheet(current: view?.category?.id) { category in
                patch(RowPatch(categoryId: .some(category)))
            }
        }
        .sheet(isPresented: $splitting) { SplitEditorSheet(id: id) }
        .sheet(isPresented: $picksTags) {
            TagPickerSheet(id: id, selected: view?.tags?.map(\.id) ?? [])
        }
    }

    private func header(_ view: TransactionPageView) -> some View {
        Section {
            HStack(spacing: 12) {
                CategoryIcon(key: view.icon, size: 44)
                VStack(alignment: .leading, spacing: 3) {
                    Text(view.title ?? "").font(.headline)
                    if let memo = view.memo {
                        Text(memo).font(.subheadline).foregroundStyle(.secondary)
                    }
                    HStack(spacing: 6) {
                        if let amount = view.amount {
                            SignedChip(amount: amount, font: .headline)
                        }
                        if let badge = view.badge { Mark(text: badge) }
                    }
                }
            }
            .padding(.vertical, 4)
        }
    }

    private func fields(_ view: TransactionPageView) -> some View {
        Section {
            if view.venmo != true {
                LabeledField("Merchant") {
                    TextField("Merchant", text: $name)
                        .focused($focus, equals: .name)
                        .submitLabel(.done)
                }
            }
            DatePicker("Date", selection: date(view), in: ...day(view.today), displayedComponents: .date)
                .environment(\.timeZone, .gmt)
            if view.splits?.isEmpty == false {
                splits(view)
            } else {
                Button {
                    picksCategory = true
                } label: {
                    HStack {
                        Text("Category")
                        Spacer()
                        Text(view.category?.name ?? "").foregroundStyle(.secondary)
                        Image(systemName: "chevron.up.chevron.down").font(.footnote).foregroundStyle(.tertiary)
                    }
                }
                .tint(.primary)
                Button("Split", systemImage: "arrow.triangle.branch") { splitting = true }
            }
        }
    }

    private func splits(_ view: TransactionPageView) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Split").font(.subheadline).foregroundStyle(.secondary)
            ForEach(Array((view.splits ?? []).enumerated()), id: \.offset) { _, line in
                HStack {
                    Text(line.category)
                    Spacer()
                    Text(line.amount).monospacedDigit()
                }
            }
            HStack(spacing: 20) {
                Button("Edit split") { splitting = true }
                Button("Remove split") { Task { try? await store.split(id, []) } }
            }
            .buttonStyle(.borderless)
            .frame(minHeight: 44)
        }
    }

    @ViewBuilder
    private func links(_ view: TransactionPageView) -> some View {
        if view.merchantId != nil || view.category != nil || view.splits?.isEmpty == false
            || view.rule != nil || view.payback != nil || view.net != nil {
            Section {
                if let merchant = view.merchantId {
                    NavigationLink(value: Destination.merchant(merchant)) {
                        LabeledField("Merchant page") { Text(view.merchant ?? "") }
                    }
                }
                if let id = view.category?.id {
                    NavigationLink(value: Destination.category(id)) {
                        LabeledField("Category page") { Text(view.category?.name ?? "") }
                    }
                }
                ForEach(Array((view.splits ?? []).enumerated()), id: \.offset) { _, line in
                    if let id = line.categoryId {
                        NavigationLink(value: Destination.category(id)) {
                            LabeledField("Category page") { Text(line.category) }
                        }
                    }
                }
                if let rule = view.rule {
                    NavigationLink(value: Destination.rule(rule.id)) {
                        LabeledField(rule.label) { Text(rule.name ?? "") }
                    }
                }
                if let payback = view.payback { paybackPicker(payback) }
                if let net = view.net {
                    LabeledField(net.label) {
                        Text(net.value).font(.headline).monospacedDigit()
                    }
                    DisclosureGroup("Details") {
                        Text(net.details).font(.footnote).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    private func paybackPicker(_ payback: TransactionPageView.Payback) -> some View {
        let chosen = Binding(get: { payback.linked?.id ?? "" }) { picked in
            Task { try? await store.link(id, chargeId: picked.isEmpty ? nil : picked) }
        }
        return Picker(payback.label, selection: chosen) {
            Text("None").tag("")
            ForEach(payback.choices ?? []) { choice in
                VStack(alignment: .leading, spacing: 2) {
                    Text(choice.title).lineLimit(2)
                    Text(choice.hint).font(.footnote).foregroundStyle(.secondary)
                }
                .tag(choice.id)
            }
        }
        .pickerStyle(.navigationLink)
    }

    private func tags(_ view: TransactionPageView) -> some View {
        Section("Tags") {
            ForEach(view.tags ?? []) { tag in
                Text("#\(tag.name)")
                    .swipeActions {
                        Button("Remove", role: .destructive) { remove(tag.id) }
                    }
                    .contextMenu {
                        Button("Remove", systemImage: "tag.slash", role: .destructive) { remove(tag.id) }
                    }
            }
            Button("Add tag", systemImage: "plus") { picksTags = true }
        }
    }

    private func toggles(_ view: TransactionPageView) -> some View {
        Section {
            ForEach(view.toggles ?? [], id: \.key) { toggle in
                Toggle(toggle.label, isOn: binding(toggle))
            }
            if let add = view.addBill {
                Button(add, systemImage: "calendar.badge.plus") {
                    Task { try? await store.addBill(id) }
                }
            }
        }
    }

    private func deletion(_ view: TransactionPageView) -> some View {
        Section {
            Button("Delete", role: .destructive) {
                Task { try? await store.delete(id) }
                dismiss()
            }
        } footer: {
            if let effects = view.deleteEffects { Text(effects) }
        }
    }

    private func source(_ view: TransactionPageView) -> some View {
        ForEach(view.source ?? [], id: \.label) { line in
            LabeledField(line.label) { Text(line.value).textSelection(.enabled) }
        }
    }

    private func binding(_ toggle: TransactionPageView.Toggle) -> Binding<Bool> {
        Binding(get: { toggle.on }) { on in
            switch toggle.key {
            case "reviewed": patch(RowPatch(reviewed: on))
            case "excluded": patch(RowPatch(countAsSpending: .some(!on)))
            case "recurring": Task { try? await store.setRecurring(id, on) }
            default: break
            }
        }
    }

    private func date(_ view: TransactionPageView) -> Binding<Date> {
        Binding(get: { day(view.date) }) { picked in
            let text = picked.formatted(.iso8601.year().month().day())
            if text != view.date { patch(RowPatch(date: text)) }
        }
    }

    private func day(_ iso: String?) -> Date {
        (try? Date(iso ?? "", strategy: .iso8601.year().month().day())) ?? .now
    }

    private func fill() {
        if focus != .name { name = view?.merchant ?? "" }
        if focus != .notes { notes = view?.notes ?? "" }
    }

    private func save(_ field: Field?) {
        guard let view, view.missing == nil else { return }
        switch field {
        case .name:
            let trimmed = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
            if trimmed.isEmpty {
                name = view.merchant ?? ""
            } else if trimmed != view.merchant {
                patch(RowPatch(merchant: trimmed))
            }
        case .notes:
            if notes != view.notes { patch(RowPatch(notes: notes)) }
        case nil: break
        }
    }

    private func remove(_ tag: String) {
        let kept = view?.tags?.map(\.id).filter { $0 != tag } ?? []
        Task { try? await store.setTags(id, kept) }
    }

    private func patch(_ set: RowPatch) {
        Task { try? await store.patch([id], set) }
    }
}

struct LabeledField<Value: View>: View {
    let label: String
    @ViewBuilder let value: Value

    init(_ label: String, @ViewBuilder value: () -> Value) {
        self.label = label
        self.value = value()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.footnote).foregroundStyle(.secondary)
            value
        }
        .padding(.vertical, 2)
    }
}

struct TransactionSheet: View {
    @Environment(\.dismiss) private var dismiss
    let id: String
    var startsAtBottom = false
    var startsSplitting = false

    var body: some View {
        NavigationStack {
            TransactionDetailScreen(id: id, startsAtBottom: startsAtBottom, startsSplitting: startsSplitting)
                .destinations()
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
                }
        }
        .overlay(alignment: .bottom) { UndoToast(lift: 12) }
        .presentationDragIndicator(.visible)
    }
}
