import FinancesKit
import SwiftUI

struct PeriodBar: View {
    @Environment(PeriodState.self) private var periods
    @Environment(AppStore.self) private var store
    var label: String?
    var kinds = PeriodKind.allCases
    var loadedOnly = false

    var body: some View {
        if let shown = periods.shown(loadedOnly: loadedOnly) {
            let period = shown.period
            HStack {
                Button("Previous", systemImage: "chevron.left") { move(-1) }
                    .frame(minWidth: 44, minHeight: 44)
                    .disabled(!shown.canStepBack)
                Spacer()
                Menu {
                    ForEach(kinds, id: \.self) { kind in
                        Button(kind.rawValue.capitalized) { Task { try? await periods.choose(kind) } }
                    }
                } label: {
                    VStack(spacing: 0) {
                        HStack(spacing: 4) {
                            Text(label ?? PeriodLabel.text(period))
                                .font(.headline)
                                .multilineTextAlignment(.center)
                            Image(systemName: "chevron.up.chevron.down")
                                .font(.caption2.weight(.semibold))
                                .accessibilityHidden(true)
                        }
                        if period.start > periods.today {
                            Text("Upcoming").font(.caption).foregroundStyle(Color(.secondaryLabel))
                        }
                    }
                }
                Spacer()
                Button("Next", systemImage: "chevron.right") { move(1) }
                    .frame(minWidth: 44, minHeight: 44)
                    .disabled(!shown.canStepForward)
            }
            .labelStyle(.iconOnly)
            .buttonStyle(.borderless)
        } else if store.hasData, store.sync != .syncing {
            ErrorLine(text: "Period unavailable")
        }
    }

    private func move(_ steps: Int) {
        Task { try? await periods.step(steps, loadedOnly: loadedOnly) }
    }
}

enum PeriodLabel {
    static func text(_ period: Period) -> String {
        switch period.kind {
        case .day: date(period.start, .dateTime.month(.abbreviated).day().year())
        case .week: "\(date(period.start, .dateTime.month(.abbreviated).day())) to \(date(period.end, .dateTime.month(.abbreviated).day().year()))"
        case .month: date(period.start, .dateTime.month(.wide).year())
        case .year: String(period.start.prefix(4))
        }
    }

    static func date(_ iso: String, _ format: Date.FormatStyle) -> String {
        guard let date = try? Date(iso, strategy: .iso8601.year().month().day()) else { return iso }
        var style = format
        style.timeZone = .gmt
        return date.formatted(style)
    }
}
