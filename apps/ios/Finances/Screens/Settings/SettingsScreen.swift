import SwiftUI

struct SettingsScreen: View {
    @Binding var demo: Bool

    var body: some View {
        ScreenList {
            Section { Toggle("Demo", isOn: $demo) }
            Section {
                NavigationLink("Categories", value: Destination.categories)
                NavigationLink("Rules", value: Destination.rules)
                NavigationLink("Connections", value: Destination.connections)
            }
            Section { NavigationLink("Sign-in", value: Destination.signIn) }
        }
        .navigationTitle("Settings")
    }
}
