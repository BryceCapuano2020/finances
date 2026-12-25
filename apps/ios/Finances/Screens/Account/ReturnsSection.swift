import FinancesKit
import SwiftUI

struct ReturnsSection: View {
    let returns: AccountPageView.Returns
    @Binding var range: String

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 12) {
                FigureGrid(columns: 2) {
                    ForEach(returns.figures, id: \.label) { figure in
                        Figure(label: figure.label) { ArrowText(text: figure.value, arrow: figure.arrow) }
                    }
                }
                Picker("Returns range", selection: $range) {
                    ForEach(returns.ranges, id: \.value) { Text($0.value).tag($0.value) }
                }
                .pickerStyle(.segmented)
            }
            .padding(.vertical, 4)
        } header: {
            SectionTitle(title: "Returns") {
                if let dates = returns.dates { Text(dates).foregroundStyle(.secondary).monospacedDigit() }
            }
        }
        .id("returns")
    }
}
