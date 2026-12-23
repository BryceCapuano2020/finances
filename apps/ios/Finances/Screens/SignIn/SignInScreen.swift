import FinancesKit
import SwiftUI

struct SignInScreen: View {
    @Environment(AppStore.self) private var store
    @State private var form = CredentialsForm()
    @State private var error: String?
    @State private var saved = false

    var body: some View {
        Form {
            Section("Server") {
                TextField("https://finances.example.com", text: $form.address)
                    .keyboardType(.URL)
                    .textContentType(.URL)
            }
            Section("Service token") {
                TextField("Client ID", text: $form.clientId)
                SecureField("Client secret", text: $form.clientSecret)
            }
            if let error { Section { ErrorLine(text: error) } }
            Section {
                Button(saved ? "Saved" : "Save", action: save).disabled(form.credentials == nil)
                Button("Sign out", role: .destructive, action: signOut)
            }
        }
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
        .navigationTitle("Sign-in")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { form = CredentialsForm(store.storedCredentials()) }
        .onChange(of: form.address + form.clientId + form.clientSecret) { saved = false }
    }

    private func save() {
        guard let credentials = form.credentials else { return }
        do {
            try store.save(credentials)
            saved = true
            Task { await store.load(demo: store.demo) }
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func signOut() {
        Task {
            await store.signOut()
            form = CredentialsForm()
        }
    }
}
