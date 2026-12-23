import FinancesKit
import SwiftUI

struct SourceRow: View {
    let source: SourceConnection

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(source.name).font(.headline)
            ConnectionStatusLabel(status: source.status)
            if !source.fed.isEmpty {
                Text(source.fed).font(.subheadline).foregroundStyle(.secondary)
            }
            if let imported = source.imported {
                Text(imported).font(.subheadline).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
        if let error = source.error {
            DetailsDisclosure { ErrorLine(text: error) }
        }
        ForEach(source.accounts) { account in
            NavigationLink(value: Destination.account(account.id)) {
                Text(account.name).lineLimit(2)
            }
        }
    }
}
