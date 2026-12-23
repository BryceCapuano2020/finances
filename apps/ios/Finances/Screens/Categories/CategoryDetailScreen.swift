import FinancesKit
import SwiftUI

struct CategoryDetailScreen: View {
    let id: String
    @State private var view: CategoryView?

    var body: some View {
        ScreenList {
            if let category = view?.category {
                Section {
                    HStack { CategoryIcon(category: category); Text(category.group).foregroundStyle(.secondary) }
                    Figure("Kind", text: category.kind.rawValue.capitalized)
                }
            } else if view != nil {
                EmptyLine(text: "Category not found")
            }
        }
        .navigationTitle(view?.category?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "category", with: IdParams(id))
    }
}
