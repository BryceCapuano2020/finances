import FinancesKit
import SwiftUI

enum ReviewCommand {
    case action(ReviewView.Action)
    case pick(ReviewView.Pick)
    case payback(ReviewView.Match)
    case other
}

struct ReviewCard: View {
    let card: ReviewView.Card
    let act: (ReviewCommand) -> Void
    @Environment(\.push) private var push

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            header
            if let match = card.match { paybackButton(match) }
            if !card.compact { categories }
            actions
        }
        .padding(.vertical, 8)
    }

    private var header: some View {
        VStack(spacing: 6) {
            CategoryIcon(key: card.icon, size: 52)
            title
            if let memo = card.memo {
                Text(memo).font(.subheadline).foregroundStyle(.secondary)
            }
            SignedChip(amount: card.amount, font: .headline)
            VStack(spacing: 2) {
                Text(card.date)
                Text(card.account).multilineTextAlignment(.center)
            }
            .font(.footnote)
            .foregroundStyle(.secondary)
            if !card.chips.isEmpty { chips }
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var title: some View {
        let name = Text(card.title)
            .font(.title3.weight(.semibold))
            .multilineTextAlignment(.center)
        if let person = card.person {
            Button { push(.person(person)) } label: {
                HStack(spacing: 4) {
                    name
                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        } else {
            name
        }
    }

    private var chips: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 6) { marks }
            VStack(spacing: 4) { marks }
        }
    }

    private var marks: some View {
        ForEach(card.chips, id: \.self) { Mark(text: $0) }
    }

    private func paybackButton(_ match: ReviewView.Match) -> some View {
        Button {
            act(.payback(match))
        } label: {
            HStack(spacing: 8) {
                Image(systemName: "link")
                Text(match.title).lineLimit(2)
                Spacer()
                Text(match.amount).monospacedDigit().fixedSize()
            }
            .frame(maxWidth: .infinity, minHeight: 32)
        }
        .buttonStyle(.bordered)
    }

    private var categories: some View {
        FlowLayout(spacing: 8) {
            ForEach(card.picks, id: \.categoryId) { pick in
                Button {
                    act(.pick(pick))
                } label: {
                    HStack(spacing: 4) {
                        if pick.selected { Image(systemName: "checkmark") }
                        Text(pick.name)
                    }
                    .frame(minHeight: 30)
                }
                .tint(pick.selected ? .accentColor : .secondary)
            }
            if let current = card.current {
                Button {} label: {
                    Label(current, systemImage: "checkmark").frame(minHeight: 30)
                }
                .allowsHitTesting(false)
            }
            Button {
                act(.other)
            } label: {
                Text("Other").frame(minHeight: 30)
            }
            .tint(.secondary)
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
    }

    private var actions: some View {
        HStack(spacing: 8) {
            ForEach(card.actions.reversed(), id: \.type) { action in
                if action.type == "confirm" {
                    button(action).buttonStyle(.borderedProminent)
                } else {
                    button(action).buttonStyle(.bordered)
                }
            }
        }
    }

    private func button(_ action: ReviewView.Action) -> some View {
        Button {
            act(.action(action))
        } label: {
            Text(action.label)
                .fontWeight(.semibold)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity, minHeight: 32)
        }
    }
}
