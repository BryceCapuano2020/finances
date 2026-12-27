import FinancesKit
import SwiftUI

struct TransactionDetailScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    var startsAtBottom = false
    var startsSplitting = false
    @State private var view: TransactionPageView?
    @State private var history: HistoryState?
    @State private var name = ""
    @State private var notes = ""
    @State private var picksCategory = false
    @State private var picksTags = false
    @State private var splitting = false
    @Environment(\.push) private var push
    @FocusState private var focus: Field?

    private enum Field { case name, notes }

    var body: some View {
        ScrollViewReader { scroll in
            ScreenList {
                if let view, view.missing == nil {
                    header(view)
                    fields(view)
                    paybacks(view)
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
                } else if history == .failed {
                    HistoryFailedLines()
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .onChange(of: view?.id) {
                if startsAtBottom { scroll.scrollTo("bottom", anchor: .bottom) }
                splitting = startsSplitting
                if launchState("txPush") == "rule", let rule = view?.rule { push(.rule(rule.id)) }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") { focus = nil }
            }
        }
        .loading($view, history: $history, from: "transaction", with: IdParams(id))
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
            TagPickerSheet(id: id, pick: toggleTag, create: createTag)
        }
    }

    private func toggleTag(_ tag: TagChoicesView.Choice) {
        let selected = view?.tags?.map(\.id) ?? []
        let next = tag.selected ? selected.filter { $0 != tag.id } : selected + [tag.id]
        Task { try? await store.setTags(id, next) }
    }

    private func createTag(_ name: String) {
        let selected = view?.tags?.map(\.id) ?? []
        Task {
            guard let made = try? await store.createTag(name) else { return }
            let page: TransactionPageView? = await store.view("transaction", IdParams(id))
            try? await store.setTags(id, (page?.tags?.map(\.id) ?? selected) + [made])
        }
    }

    private func header(_ view: TransactionPageView) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 12) {
                    CategoryIcon(key: view.icon, size: 44)
                    VStack(alignment: .leading, spacing: 3) {
                        title(view)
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
                links(view)
            }
            .padding(.vertical, 4)
        }
    }

    @ViewBuilder
    private func title(_ view: TransactionPageView) -> some View {
        if view.venmo == true {
            Text(view.title ?? "").font(.headline)
        } else {
            HStack(spacing: 6) {
                TextField("Merchant", text: $name, axis: .vertical)
                    .autocorrectionDisabled()
                    .font(.headline)
                    .focused($focus, equals: .name)
                    .submitLabel(.done)
                    .onChange(of: name) { _, typed in
                        if typed.contains("\n") {
                            name = typed.replacingOccurrences(of: "\n", with: "")
                            focus = nil
                        }
                    }
                Image(systemName: "pencil")
                    .font(.footnote)
                    .foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
                    .onTapGesture { focus = .name }
            }
            .frame(minHeight: 32)
        }
    }

    @ViewBuilder
    private func links(_ view: TransactionPageView) -> some View {
        if view.person != nil || view.merchantId != nil || view.category?.id != nil || view.rule != nil {
            FlowLayout(spacing: 8) {
                if let person = view.person { link("Person", .person(person)) }
                if let merchant = view.merchantId { link("Merchant", .merchant(merchant, month: view.month)) }
                if let category = view.category?.id { link("Category", .category(category, month: view.month)) }
                if let rule = view.rule {
                    link(rule.label, .rule(rule.id))
                        .accessibilityLabel([rule.label, rule.name].compactMap(\.self).joined(separator: " "))
                }
            }
        }
    }

    private func link(_ label: String, _ destination: Destination) -> some View {
        Button { push(destination) } label: {
            HStack(spacing: 4) {
                Text(label)
                Image(systemName: "chevron.right").font(.caption2.weight(.semibold))
            }
            .font(.footnote.weight(.medium))
            .frame(minHeight: 28)
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
        .controlSize(.small)
    }

    private func fields(_ view: TransactionPageView) -> some View {
        Section {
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
                Button { line.categoryId.map { push(.category($0, month: view.month)) } } label: {
                    HStack {
                        Text(line.category)
                        if line.categoryId != nil {
                            Image(systemName: "chevron.right").font(.caption2).foregroundStyle(.tertiary)
                        }
                        Spacer()
                        Text(line.amount).monospacedDigit()
                    }
                    .frame(minHeight: 32)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(line.categoryId == nil)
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
    private func paybacks(_ view: TransactionPageView) -> some View {
        if view.payback != nil || view.net != nil {
            Section {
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
        if focus != .name { name = view?.title ?? "" }
        if focus != .notes { notes = view?.notes ?? "" }
    }

    private func save(_ field: Field?) {
        guard let view, view.missing == nil else { return }
        switch field {
        case .name:
            guard view.venmo != true else { return }
            if let renamed = MerchantName.renamed(name, shown: view.title ?? "", stored: view.merchant ?? "") {
                patch(RowPatch(merchant: renamed))
            } else {
                name = view.title ?? ""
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
        PageStack {
            TransactionDetailScreen(id: id, startsAtBottom: startsAtBottom, startsSplitting: startsSplitting)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
                }
        }
        .environment(\.inSheet, true)
        .overlay(alignment: .bottom) { UndoToast(lift: 12) }
        .presentationDragIndicator(.visible)
    }
}
