import SwiftUI

struct RuleDetailScreen: View {
    let id: String

    var body: some View {
        RuleEditorScreen(id: id)
    }
}
