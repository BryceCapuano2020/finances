import FinancesKit
import SwiftUI

struct SettingsView: View {
    let model: RoomsModel
    @Binding var demo: Bool
    @Environment(\.dismiss) private var dismiss
    @State private var form = CredentialsForm()
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section { Toggle("Demo", isOn: $demo) }
                Section("Server") {
                    TextField("https://finances.example.com", text: $form.address)
                        .keyboardType(.URL)
                        .textContentType(.URL)
                }
                Section("Service token") {
                    TextField("Client ID", text: $form.clientId)
                    SecureField("Client secret", text: $form.clientSecret)
                }
                if let error {
                    Section { Text(error).foregroundStyle(.red) }
                }
                Section {
                    Button("Sign out", role: .destructive, action: signOut)
                }
            }
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done", action: done).disabled(!form.isEmpty && form.credentials == nil)
                }
            }
            .onAppear { form = CredentialsForm(model.storedCredentials()) }
        }
    }

    private func done() {
        do {
            if let credentials = form.credentials { try model.save(credentials) }
            dismiss()
        } catch {
            self.error = String(describing: error)
        }
    }

    private func signOut() {
        Task {
            await model.signOut()
            form = CredentialsForm()
        }
    }
}
