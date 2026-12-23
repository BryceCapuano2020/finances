import FinancesKit
import SwiftUI

struct MarkChip: View {
    let mark: CompareMark

    var body: some View {
        HStack(spacing: 2) {
            Image(systemName: mark.arrow == "up" ? "arrow.up" : "arrow.down")
                .imageScale(.small)
            Text(mark.amount).monospacedDigit()
        }
        .font(.footnote.weight(.medium))
        .foregroundStyle(mark.tone == "pos" ? Color.green : Color.secondary)
        .fixedSize()
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .background(mark.tone == "pos" ? Color.green.opacity(0.14) : Color(.tertiarySystemFill), in: Capsule())
        .accessibilityElement()
        .accessibilityLabel("\(mark.arrow == "up" ? "Up" : "Down") \(mark.amount)")
    }
}

struct SmallFigure: View {
    let label: String
    let value: String
    var color = Color.primary

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(label).font(.caption).foregroundStyle(Color.secondary)
            Text(value).font(.subheadline).monospacedDigit().foregroundStyle(color)
        }
        .accessibilityElement(children: .combine)
    }
}

struct StatusMark: View {
    let text: String
    let symbol: String
    var color = Color.secondary

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: symbol).accessibilityHidden(true)
            Text(text)
        }
        .foregroundStyle(color)
        .fixedSize()
    }
}

struct AmountButton: View {
    let label: String
    let cell: BudgetCell
    let edit: (BudgetCell) -> Void

    var body: some View {
        if cell.editable {
            Button {
                edit(cell)
            } label: {
                VStack(alignment: .leading, spacing: 1) {
                    Text(label).font(.caption).foregroundStyle(Color.secondary)
                    Text(cell.text ?? "Set").font(.subheadline.weight(.medium)).monospacedDigit()
                }
                .frame(minWidth: 44, minHeight: 44, alignment: .topLeading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .accessibilityLabel("\(cell.text == nil ? "Set" : "Edit") \(label.lowercased()) for \(cell.name)")
            .accessibilityValue(cell.text ?? "")
        } else if let text = cell.text {
            SmallFigure(label: label, value: text)
        }
    }
}

struct BudgetLineRow: View {
    let row: BudgetView.Row
    let edit: (BudgetCell) -> Void
    let open: () -> Void
    let turnOff: (() -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button(action: open) {
                IconLine(icon: row.icon, title: row.name) {
                    HStack(spacing: 8) {
                        Text(row.spent.text).foregroundStyle(row.spent.tone.color)
                        if row.opens {
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.tertiary)
                        }
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .foregroundStyle(.primary)
            .disabled(!row.opens)
            VStack(alignment: .leading, spacing: 6) {
                if let bar = row.bar {
                    ShareBar(fraction: bar.fill, tick: bar.tick, color: bar.spill > 0 ? .red : .accentColor)
                        .padding(.vertical, 3)
                }
                if hasDetails { details }
            }
            .padding(.leading, 44)
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: false) { turnOffButton }
        .contextMenu { turnOffButton }
    }

    private var hasDetails: Bool {
        row.cell != nil || row.left != nil || row.over != nil || row.average != nil
            || row.rollover != nil || row.chip != nil
    }

    private var details: some View {
        HStack(alignment: .center, spacing: 8) {
            FigureStrip {
                if let cell = row.cell { AmountButton(label: "Plan", cell: cell, edit: edit) }
                if let rollover = row.rollover { SmallFigure(label: " ", value: rollover) }
                if let left = row.left { SmallFigure(label: left.label, value: left.value) }
                if let over = row.over { SmallFigure(label: " ", value: over, color: .red) }
                if let average = row.average { SmallFigure(label: average.label, value: average.value) }
            }
            if let chip = row.chip { MarkChip(mark: chip) }
        }
    }

    @ViewBuilder
    private var turnOffButton: some View {
        if let turnOff {
            Button("Turn off", systemImage: "eye.slash", action: turnOff).tint(.gray)
        }
    }
}

struct BillsSection: View {
    let bills: BudgetView.Bills
    let edit: (BudgetCell) -> Void
    let open: (Destination) -> Void
    let turnOff: (String) -> Void

    var body: some View {
        Section {
            ForEach(bills.rows, id: \.key) { bill in
                BillLineRow(bill: bill, edit: edit, open: open)
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) { turnOffButton(bill) }
                    .contextMenu { turnOffButton(bill) }
            }
        } header: {
            SectionTitle(title: bills.title) {
                Text(bills.paid).monospacedDigit().foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder
    private func turnOffButton(_ bill: BudgetView.BillRow) -> some View {
        if bill.canTurnOff, !bill.id.isEmpty {
            Button("Turn off", systemImage: "eye.slash") { turnOff(bill.id) }.tint(.gray)
        }
    }
}

struct BillLineRow: View {
    let bill: BudgetView.BillRow
    let edit: (BudgetCell) -> Void
    let open: (Destination) -> Void

    var body: some View {
        HStack(spacing: 8) {
            Button {
                if let destination { open(destination) }
            } label: {
                IconLine(icon: bill.icon, title: bill.name, tag: bill.due) {}
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .foregroundStyle(.primary)
            .disabled(destination == nil)
            VStack(alignment: .trailing, spacing: 4) {
                if let spent = bill.spent { Text(spent) }
                if let cell = bill.cell, cell.editable {
                    Button(cell.text ?? "Set") { edit(cell) }
                        .buttonStyle(.bordered)
                        .frame(minHeight: 44)
                        .accessibilityLabel("Edit amount for \(cell.name)")
                        .accessibilityValue(cell.text ?? "")
                } else if let amount = bill.cell?.text ?? bill.amount {
                    Text(amount)
                }
                status
            }
            .monospacedDigit()
            .fixedSize()
        }
    }

    private var destination: Destination? {
        guard !bill.opensId.isEmpty else { return nil }
        return switch bill.opens {
        case "bill": .bill(id: bill.opensId, month: bill.month)
        case "category": .category(bill.id)
        default: nil
        }
    }

    @ViewBuilder
    private var status: some View {
        if let label = bill.statusLabel {
            StatusMark(text: label, symbol: bill.status == "paid" ? "checkmark" : "clock", color: statusColor)
                .font(.caption.weight(bill.status == "late" ? .semibold : .regular))
        }
    }

    private var statusColor: Color {
        switch bill.status {
        case "paid": .green
        case "late": .orange
        default: .secondary
        }
    }
}
