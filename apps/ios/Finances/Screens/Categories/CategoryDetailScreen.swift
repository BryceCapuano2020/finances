import FinancesKit
import SwiftUI

struct CategoryDetailScreen: View {
    @Environment(AppStore.self) private var store
    let id: String

    var body: some View {
        let category = store.snapshot?.category(id)
        ScreenList {
            if let category {
                Section {
                    HStack { CategoryIcon(category: category); Text(category.group).foregroundStyle(.secondary) }
                    Figure("Kind", text: category.kind.rawValue.capitalized)
                }
            } else {
                EmptyLine(text: "Category not found")
            }
        }
        .navigationTitle(category?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
    }
}
