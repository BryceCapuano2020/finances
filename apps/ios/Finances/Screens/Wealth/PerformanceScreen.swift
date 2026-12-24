import FinancesKit
import SwiftUI

struct PerformanceScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(SideData.self) private var side
    @State private var view: WealthView?
    @State private var range = "1Y"
    @State private var point: Int?

    private var params: WealthParams {
        WealthParams(range: "1Y", investmentRange: range, showHidden: false, demo: store.demo).filled(side, for: store)
    }

    var body: some View {
        List {
            if let investments = view?.investments {
                InvestmentsSection(investments: investments, range: $range, point: $point)
            } else if view == nil {
                ProgressView().frame(maxWidth: .infinity)
            } else {
                EmptyLine(text: "No data yet")
            }
        }
        .wealthListLook()
        .refreshable { await side.refresh(view?.reads ?? [], from: store) }
        .navigationTitle("Performance")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "wealth", with: params)
        .task(id: view?.reads ?? []) { await side.refresh(view?.reads ?? [], from: store) }
        .onChange(of: range) { point = nil }
    }
}
