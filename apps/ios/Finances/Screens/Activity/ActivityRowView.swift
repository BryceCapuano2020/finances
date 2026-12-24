import FinancesKit
import SwiftUI

struct ActivityRowView: View {
    let row: ActivityRow
    let busy: ActivityOp?
    let open: Bool
    let toggle: () -> Void
    let run: (ActivityAction) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let large = typeSize.isAccessibilitySize
        let layout = large
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        layout {
            ActorIcon(row.actor.kind)
            VStack(alignment: .leading, spacing: 4) {
                let top = large
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
                    : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
                top {
                    heading
                    trailing
                }
                summary
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .multilineTextAlignment(.leading)
        .frame(minHeight: 44)
        .contentShape(Rectangle())
        .onTapGesture {
            if !row.details.isEmpty { toggle() }
        }
    }

    private var heading: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(row.title)
                .foregroundStyle(row.undone == nil ? .primary : .secondary)
                .lineLimit(2)
            meta
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var summary: some View {
        if let chip = row.chip {
            ActivityTag(text: chip)
        } else {
            ActivityChange(field: row.field, before: row.from, after: row.to)
        }
        if !row.pills.isEmpty {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) { pills }
                VStack(alignment: .leading, spacing: 4) { pills }
            }
        }
        if let undone = row.undone {
            Text(undone)
                .font(.footnote.weight(.medium))
                .foregroundStyle(.secondary)
        }
        if let skipped = row.skipped {
            ActivityTag(text: skipped, caution: true)
        }
        if !row.details.isEmpty {
            Button(action: toggle) {
                HStack(spacing: 4) {
                    Text("Details")
                    Image(systemName: open ? "chevron.down" : "chevron.right")
                        .font(.caption2.weight(.semibold))
                }
                .font(.footnote)
                .frame(minHeight: 28)
                .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .tint(.secondary)
            .accessibilityValue(open ? "Expanded" : "Collapsed")
        }
    }

    private var meta: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) { metaParts }
            VStack(alignment: .leading, spacing: 2) { metaParts }
        }
        .font(.footnote)
        .foregroundStyle(.secondary)
    }

    @ViewBuilder
    private var metaParts: some View {
        Text(row.time).monospacedDigit()
        if row.kind != .run {
            Text(row.actor.name).lineLimit(1)
        }
        if let count = row.count {
            Text(count)
        }
    }

    private var pills: some View {
        ForEach(row.pills, id: \.self) { ActivityTag(text: $0) }
    }

    private var trailing: some View {
        VStack(alignment: typeSize.isAccessibilitySize ? .leading : .trailing, spacing: 0) {
            if let amount = row.amount {
                Text(amount.text)
                    .monospacedDigit()
                    .foregroundStyle(amount.tone == .moneyIn ? Color.green : Color.primary)
                    .lineLimit(1)
                    .fixedSize()
            }
            if let total = row.total {
                Text(total)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .fixedSize()
            }
            if let action = row.undo ?? row.redo {
                ActivityButton(action: action, busy: busy != nil, run: run)
            }
        }
    }
}

struct ActivitySessionRow: View {
    let row: ActivityRow
    let busy: ActivityOp?
    let run: (ActivityAction) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(spacing: 12))
        layout {
            ActorIcon(row.actor.kind)
            VStack(alignment: .leading, spacing: 4) {
                Text(row.title)
                    .font(.headline)
                    .lineLimit(2)
                if let name = row.runName {
                    Text(name)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                if let count = row.count {
                    Text(count)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                if let undone = row.undone {
                    Text(undone)
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(.secondary)
                }
                if let skipped = row.skipped {
                    ActivityTag(text: skipped, caution: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let action = row.undo {
                ActivityButton(action: action, busy: busy != nil, run: run)
            }
        }
        .frame(minHeight: 44)
    }
}

struct ActivityDetailRow: View {
    let detail: ActivityDetail

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(detail.title)
                    .font(.subheadline)
                    .lineLimit(2)
                Spacer(minLength: 0)
                if let amount = detail.amount {
                    Text(amount.text)
                        .font(.subheadline)
                        .monospacedDigit()
                        .foregroundStyle(amount.tone == .moneyIn ? Color.green : Color.primary)
                        .fixedSize()
                }
            }
            if !detail.date.isEmpty {
                Text(detail.date)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            ActivityChange(field: detail.field, before: detail.before, after: detail.after)
        }
        .padding(.leading, 44)
    }
}

struct ActivityPausedRow: View {
    let paused: ActivityPaused
    let busy: ActivityOp?
    let run: (ActivityAction) -> Void

    var body: some View {
        HStack(spacing: 12) {
            ActorIcon(symbol: "pause.fill")
            VStack(alignment: .leading, spacing: 4) {
                Text(paused.name)
                    .lineLimit(2)
                HStack(spacing: 10) {
                    Text(paused.state)
                    if let time = paused.time {
                        Text(time).monospacedDigit()
                    }
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            ActivityButton(action: paused.resume, busy: busy != nil, run: run)
        }
        .frame(minHeight: 44)
    }
}
