import FinancesKit
import SwiftUI

struct CategoriesScreen: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let categories = store.snapshot?.categories ?? []
        ScreenList {
            ForEach(Array(Set(categories.map(\.group))).sorted(), id: \.self) { group in
                Section(group) {
                    ForEach(categories.filter { $0.group == group }, id: \.id) { category in
                        NavigationLink(value: Destination.category(category.id)) {
                            Label { Text(category.name) } icon: { CategoryIcon(category: category) }
                        }
                    }
                }
            }
            if categories.isEmpty { EmptyLine(text: "No categories") }
        }
        .navigationTitle("Categories")
        .navigationBarTitleDisplayMode(.inline)
    }
}
