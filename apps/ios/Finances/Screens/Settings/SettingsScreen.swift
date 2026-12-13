import SwiftUI

struct SettingsScreen: View {
    @Environment(Navigator.self) private var navigator
    @Environment(\.dismiss) private var dismiss
    @Binding var demo: Bool

    var body: some View {
        @Bindable var navigator = navigator
        NavigationStack(path: $navigator.settingsPath) {
            List {
                Section { Toggle("Demo", isOn: $demo) }
                Section {
                    NavigationLink("Categories", value: Destination.categories)
                    NavigationLink("Rules", value: Destination.rules)
                    NavigationLink("Connections", value: Destination.connections)
                }
                Section { NavigationLink("Sign-in", value: Destination.signIn) }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .destinations()
        }
    }
}
