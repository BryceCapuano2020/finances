import FinancesKit
import SwiftUI

struct ReviewDone: View {
    let done: ReviewView.Done

    var body: some View {
        Section {
            VStack(spacing: 20) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 44))
                    .foregroundStyle(.tint)
                HStack(alignment: .top, spacing: 40) {
                    figure(done.reviewedLabel) { Text(done.reviewed, format: .number) }
                    figure(done.spentLabel) { Text(done.spent) }
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 24)
        }
    }

    private func figure(_ label: String, value: () -> Text) -> some View {
        VStack(spacing: 2) {
            Text(label).font(.subheadline).foregroundStyle(.secondary)
            value().font(.headline).monospacedDigit()
        }
        .accessibilityElement(children: .combine)
    }
}

struct ReviewNext: View {
    let next: [ReviewView.Next]
    let go: (Int) -> Void

    var body: some View {
        Section("Next") {
            ForEach(next) { entry in
                Button {
                    go(entry.index)
                } label: {
                    HStack(spacing: 12) {
                        CategoryIcon(key: entry.icon)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(entry.title).lineLimit(2)
                            HStack(spacing: 8) {
                                if let detail = entry.chip ?? entry.category { Text(detail) }
                                if entry.count > 1 { Mark(text: "×\(entry.count)") }
                            }
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                        }
                        Spacer(minLength: 8)
                        SignedChip(amount: entry.amount)
                    }
                    .foregroundStyle(.primary)
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }
}
