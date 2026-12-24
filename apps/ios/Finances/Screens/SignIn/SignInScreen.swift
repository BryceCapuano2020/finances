import FinancesKit
import SwiftUI

struct SignInScreen: View {
    @Environment(AppStore.self) private var store
    @State private var form = CredentialsForm()
    @State private var error: String?
    @State private var saved = false
    @State private var checking = false
    @AppStorage("demo") private var demo = false

    var body: some View {
        Form {
            Section("Server") {
                TextField("Address", text: $form.address, prompt: Text(verbatim: "https://finances.example.com"))
                    .keyboardType(.URL)
                    .textContentType(.URL)
            }
            Section("Service token") {
                TextField("Client ID", text: $form.clientId)
                SecureField("Client secret", text: $form.clientSecret)
            }
            if let error { Section { ErrorLine(text: error) } }
            Section {
                Button(saved ? "Saved" : "Save", action: save).disabled(form.credentials == nil || checking)
                if store.signedIn {
                    Button("Sign out", role: .destructive, action: signOut).disabled(checking)
                }
            }
        }
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
        .navigationTitle("Sign-in")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { form = CredentialsForm(store.storedCredentials()) }
        .onChange(of: form.address + form.clientId + form.clientSecret) {
            saved = false
            error = nil
        }
    }

    private func save() {
        guard let credentials = form.credentials else { return }
        checking = true
        error = nil
        Task {
            let refusal = await store.signIn(credentials)
            checking = false
            if refusal == nil { demo = false }
            guard form.credentials == credentials else { return }
            saved = refusal == nil
            error = refusal
        }
    }

    private func signOut() {
        Task {
            await store.signOut()
            form = CredentialsForm()
        }
    }
}
