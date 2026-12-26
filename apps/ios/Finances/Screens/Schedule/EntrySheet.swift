import FinancesKit
import SwiftUI

struct EntrySheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppStore.self) private var store
    let entry: String?
    var launch: ScheduleLaunch?
    @State private var form: ScheduleForm?
    @State private var draft: ScheduleDraft?
    @State private var error: String?

    var body: some View {
        PageStack {
            ScrollViewReader { proxy in
                Form {
                    if let form, let draft = Binding($draft) {
                        if let error {
                            Section { ErrorLine(text: error) }.id("error")
                        }
                        fields(form, draft)
                        actions(form)
                    }
                }
                .onChange(of: error) {
                    if error != nil { withAnimation { proxy.scrollTo("error", anchor: .top) } }
                }
            }
            .navigationTitle(form?.title ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { save() } }
            }
            .task(id: store.revision) { await fill() }
        }
    }

    @ViewBuilder
    private func fields(_ form: ScheduleForm, _ draft: Binding<ScheduleDraft>) -> some View {
        Section {
            Picker("Kind", selection: draft.kind) { options(form.kinds) }
                .pickerStyle(.segmented)
            LabeledContent("Name") {
                TextField("Name", text: draft.name)
                    .multilineTextAlignment(.trailing)
                    .autocorrectionDisabled()
            }
            LabeledContent("Amount") {
                TextField("Amount", text: draft.amount.asTyped)
                    .keyboardType(.decimalPad)
                    .ungrouping(draft.amount.asTyped)
                    .multilineTextAlignment(.trailing)
                    .monospacedDigit()
            }
            Toggle("Varies", isOn: draft.varies)
        }
        Section {
            Picker("How often", selection: draft.choice) { options(form.choices) }
                .tint(.primary)
            DatePicker("Next date", selection: day(draft.next, form.today), displayedComponents: .date)
                .environment(\.timeZone, .gmt)
            if draft.wrappedValue.choice == "Twice a month" {
                Picker("Second day", selection: draft.second) { options(form.days) }
                    .tint(.primary)
            }
            Picker("Account", selection: draft.accountId) { options(form.accounts) }
                .tint(.primary)
            Picker("Category", selection: draft.categoryId) { options(form.categories) }
                .tint(.primary)
            Toggle("Ends", isOn: ends(draft, form.today))
            if !draft.wrappedValue.endsOn.isEmpty {
                DatePicker("End date", selection: day(draft.endsOn, form.today), displayedComponents: .date)
                    .environment(\.timeZone, .gmt)
            }
        }
    }

    @ViewBuilder
    private func actions(_ form: ScheduleForm) -> some View {
        if let id = form.id {
            Section {
                if form.canDismiss {
                    Button("Dismiss") { send { try await store.decideEntries([id], "dismiss", applied: $0) } }
                }
                if form.canEnd {
                    Button("End") { send { try await store.decideEntries([id], "end", applied: $0) } }
                }
                if form.canDelete {
                    Button("Delete", role: .destructive) {
                        send { try await store.deleteEntry(id, applied: $0) }
                    }
                }
            }
        }
    }

    private func options(_ list: [ScheduleForm.Option]) -> some View {
        ForEach(list, id: \.value) { Text($0.label).tag($0.value) }
    }

    private func day(_ text: Binding<String>, _ today: String) -> Binding<Date> {
        Binding(
            get: { IsoDay.date(text.wrappedValue.isEmpty ? today : text.wrappedValue) },
            set: { text.wrappedValue = IsoDay.text($0) })
    }

    private func ends(_ draft: Binding<ScheduleDraft>, _ today: String) -> Binding<Bool> {
        Binding(
            get: { !draft.wrappedValue.endsOn.isEmpty },
            set: { draft.wrappedValue.endsOn = $0 ? today : "" })
    }

    private func fill() async {
        let typed = draft
        let params = ScheduleFormParams(id: entry, base: form?.base, draft: typed)
        let fresh: ScheduleForm? = await store.view("scheduleDraft", params)
        guard let fresh, fresh.id == entry, draft == typed else { return }
        form = fresh
        draft = fresh.draft
    }

    private func save() {
        guard let draft else { return }
        send { try await store.saveEntry(entry, draft, applied: $0) }
    }

    private func send(_ work: @escaping (@escaping AppStore.Applied) async throws -> Void) {
        error = nil
        Task {
            do {
                try await work { _ in dismiss() }
                dismiss()
            } catch SharedLogicError.failed(let message) {
                error = message
            } catch {
                dismiss()
            }
        }
    }
}
