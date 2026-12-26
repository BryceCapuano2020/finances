import FinancesKit
import SwiftUI

struct AddEntrySheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppStore.self) private var store
    @State private var model = AddEntryModel()
    @State private var view: AddEntryView?
    @State private var picksCategory = false
    @State private var launch = launchState("add")
    @FocusState private var typingAmount: Bool

    var body: some View {
        PageStack {
            ScrollViewReader { proxy in
                Form {
                    if let view {
                        if let error = model.error {
                            Section { ErrorLine(text: error) }.id("error")
                        }
                        fields(view)
                    }
                }
                .disabled(model.busy)
                .onChange(of: model.error) {
                    if model.error != nil { withAnimation { proxy.scrollTo("error", anchor: .top) } }
                }
            }
            .navigationTitle(view?.title ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }.disabled(model.busy)
                }
                ToolbarItem(placement: .confirmationAction) {
                    if model.busy {
                        ProgressView()
                    } else {
                        Button(view?.save ?? "Add", action: save).disabled(view == nil)
                    }
                }
            }
            .task(id: Fill(form: model.form, revision: store.revision)) { await fill() }
            .sheet(isPresented: $picksCategory) {
                CategoryPickerSheet(
                    current: model.form.categoryId.isEmpty ? nil : model.form.categoryId,
                    unset: "Automatic"
                ) { model.form.categoryId = $0 ?? "" }
            }
        }
        .interactiveDismissDisabled(model.busy)
    }

    private struct Fill: Hashable {
        let form: EntryForm
        let revision: Int
    }

    @ViewBuilder
    private func fields(_ view: AddEntryView) -> some View {
        @Bindable var model = model
        Section {
            LabeledContent("Amount") {
                TextField("0", text: $model.form.amount.asTyped)
                    .accessibilityLabel("Amount")
                    .keyboardType(.decimalPad)
                    .ungrouping($model.form.amount.asTyped)
                    .focused($typingAmount)
                    .onAppear { typingAmount = model.form.amount.isEmpty }
                    .multilineTextAlignment(.trailing)
                    .monospacedDigit()
            }
            Picker("Kind", selection: $model.form.income) {
                ForEach(Array(view.kinds.enumerated()), id: \.offset) { index, kind in
                    Text(kind).tag(index == 1)
                }
            }
            .pickerStyle(.segmented)
        }
        Section {
            LabeledContent("Merchant") {
                TextField("", text: $model.form.merchant)
                    .accessibilityLabel("Merchant")
                    .multilineTextAlignment(.trailing)
                    .autocorrectionDisabled()
                    .submitLabel(.done)
                    .onChange(of: model.form.merchant) {
                        let cut = MerchantName.cut(model.form.merchant)
                        if cut != model.form.merchant { model.form.merchant = cut }
                    }
            }
            DatePicker(
                "Date", selection: day(view.date),
                in: IsoDay.date(view.firstDay)...IsoDay.date(view.today), displayedComponents: .date
            )
            .environment(\.timeZone, .gmt)
            Picker("Account", selection: account(view.account)) {
                ForEach(view.accounts, id: \.value) { account in
                    VStack {
                        Text(account.label)
                        if let hint = account.hint { Text(hint) }
                    }
                    .tag(account.value)
                }
            }
            .tint(.primary)
            if let label = view.nowLabel {
                LabeledContent(label) {
                    TextField("0", text: $model.form.now.asTyped)
                        .accessibilityLabel(label)
                        .keyboardType(.decimalPad)
                        .ungrouping($model.form.now.asTyped)
                        .multilineTextAlignment(.trailing)
                        .monospacedDigit()
                }
            }
            Button { picksCategory = true } label: {
                LabeledContent("Category") { Text(view.category) }
                    .foregroundStyle(Color.primary)
            }
        }
    }

    private func account(_ shown: String) -> Binding<String> {
        Binding(get: { shown }, set: { model.form.account = $0 })
    }

    private func day(_ shown: String) -> Binding<Date> {
        Binding(
            get: { IsoDay.date(shown) },
            set: { model.form.date = IsoDay.text($0) })
    }

    private func fill() async {
        let asked = model.form
        let fresh: AddEntryView? = await store.view("addEntry", asked)
        guard let fresh, asked == model.form else { return }
        view = fresh
        model.pin(fresh)
        await runLaunch()
    }

    private func save() {
        Task {
            if await model.save(in: store) { dismiss() }
        }
    }

    private func runLaunch() async {
        guard !model.form.account.isEmpty, let asked = launch, asked != "open" else { return }
        launch = nil
        model.form.amount = "12.50"
        model.form.now = "20"
        if asked == "filled" { model.form.merchant = "Corner Stall" }
        if asked == "refused" { save() }
    }
}
