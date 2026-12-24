import FinancesKit
import SwiftUI

struct AgentSection: View {
    let row: AgentsView.Row
    let revoked: Bool
    let revoke: () -> Void
    let undo: () -> Void
    let editCap: () -> Void

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 8) {
                Text(row.name).font(.headline)
                Text(row.access).font(.subheadline).foregroundStyle(.secondary)
                FigureStrip {
                    Figure("Last used", text: row.lastUsed)
                    Figure("Connected", text: row.connected)
                }
            }
            if row.write {
                Button(action: editCap) {
                    VStack(alignment: .leading, spacing: 6) {
                        Figure("Rows changed today", text: "\(row.used) of \(row.cap)")
                        ShareBar(fraction: row.fraction, color: row.hot ? .orange : .accentColor)
                        if row.paused { Text("Paused").font(.subheadline).foregroundStyle(.secondary) }
                    }
                }
                .foregroundStyle(.primary)
                .disabled(revoked)
                .accessibilityHint("Changes the daily cap")
            }
            NavigationLink(value: Destination.connectionActivity(row.id)) {
                Text("Activity")
            }
            if revoked {
                HStack {
                    Text("Revoked").foregroundStyle(.secondary)
                    Spacer()
                    Button("Undo", action: undo).frame(minWidth: 44, minHeight: 44)
                }
                .buttonStyle(.borderless)
            } else {
                Button("Revoke", role: .destructive, action: revoke)
            }
        }
    }
}
