import FinancesKit
import SwiftUI

struct CategoriesScreen: View {
    @State private var view: CategoriesView?

    var body: some View {
        ScreenList {
            ForEach(view?.groups ?? [], id: \.title) { group in
                Section(group.title) {
                    ForEach(group.rows) { category in
                        NavigationLink(value: Destination.category(category.id)) {
                            Label { Text(category.name) } icon: { CategoryIcon(category: category) }
                        }
                    }
                }
            }
            if view?.groups.isEmpty == true { EmptyLine(text: "No categories") }
        }
        .navigationTitle("Categories")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "categories")
    }
}
