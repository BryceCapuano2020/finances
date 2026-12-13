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
                    Figure("Transactions", text: String(store.snapshot?.transactions.count { $0.categoryId == id } ?? 0))
                }
            } else {
                EmptyLine(text: "Category not found")
            }
        }
        .navigationTitle(category?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
    }
}
