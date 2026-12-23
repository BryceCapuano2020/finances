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

struct ReviewInsights: View {
    let insights: [ReviewView.Insight]
    let dismiss: (String) -> Void

    var body: some View {
        Section("Insights") {
            ForEach(insights, id: \.key) { insight in
                HStack(spacing: 8) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(insight.label).lineLimit(2)
                        FlowLayout(spacing: 12) {
                            ForEach(insight.figures, id: \.label) { figure in
                                VStack(alignment: .leading, spacing: 0) {
                                    Text(figure.label).font(.caption).foregroundStyle(.secondary)
                                    Text(figure.value).font(.subheadline).monospacedDigit()
                                }
                            }
                        }
                    }
                    Spacer(minLength: 0)
                    Button("Dismiss \(insight.label)", systemImage: "xmark") { dismiss(insight.key) }
                        .labelStyle(.iconOnly)
                        .buttonStyle(.borderless)
                        .foregroundStyle(.secondary)
                        .frame(minWidth: 44, minHeight: 44)
                }
            }
        }
    }
}
