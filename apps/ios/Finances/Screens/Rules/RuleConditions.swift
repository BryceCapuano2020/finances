import FinancesKit
import SwiftUI

struct RuleConditions: View {
    let view: RuleEditorView
    @Binding var draft: RuleDraft
    @Binding var shown: [String]

    var body: some View {
        Section {
            RuleField(label: "Merchant", issue: view.issues.merchant) {
                Picker("Merchant match", selection: $draft.merchantOp) {
                    Text("is").tag("eq")
                    Text("contains").tag("contains")
                }
                .pickerStyle(.segmented)
                TextField("Merchant", text: $draft.merchant)
                    .autocorrectionDisabled()
                    .frame(minHeight: 44)
            }
            if shown.contains("statement") {
                RuleField(label: "Statement contains", issue: view.issues.statement, remove: { remove("statement") }) {
                    TextField("Statement text", text: $draft.statement)
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)
                        .frame(minHeight: 44)
                }
            }
            if shown.contains("amount") {
                RuleField(label: "Amount out", issue: view.issues.amount, remove: { remove("amount") }) {
                    Picker("Amount", selection: $draft.amountOp) {
                        Text("Over").tag("gt")
                        Text("Under").tag("lt")
                        Text("Between").tag("between")
                        Text("Exactly").tag("eq")
                    }
                    .pickerStyle(.menu)
                    .labelsHidden()
                    .tint(.primary)
                    TextField(draft.amountOp == "between" ? "From" : "Value", text: $draft.from.asTyped)
                        .keyboardType(.decimalPad)
                        .ungrouping($draft.from.asTyped)
                        .frame(minHeight: 44)
                    if draft.amountOp == "between" {
                        TextField("To", text: $draft.to.asTyped)
                            .keyboardType(.decimalPad)
                            .ungrouping($draft.to.asTyped)
                            .frame(minHeight: 44)
                    }
                }
            }
            if shown.contains("account") {
                RuleField(label: "Account", issue: view.issues.account, remove: { remove("account") }) {
                    Menu {
                        ForEach(view.accounts) { account in
                            Button(account.name) { draft.accountIds = [account.id] }
                        }
                    } label: {
                        Text(view.account)
                            .foregroundStyle(Color.primary)
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    }
                }
            }
            RuleAddMenu(title: "Add condition", options: view.conditions) { field in
                shown.append(field)
                draft.add(field)
            }
        } header: {
            SectionTitle("When")
        }
    }

    private func remove(_ field: String) {
        shown.removeAll { $0 == field }
        draft.remove(field)
    }
}
