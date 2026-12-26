import FinancesKit
import SwiftUI

struct SplitEditorSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var view: SplitDraftView?
    @State private var draft: [SplitDraftLine]?
    @State private var picking: Int?

    var body: some View {
        PageStack {
            List {
                ForEach(Array((view?.lines ?? []).enumerated()), id: \.offset) { index, line in
                    VStack(alignment: .leading, spacing: 4) {
                        row(index, line)
                        if let problem = line.problem {
                            ErrorLine(text: problem).font(.footnote)
                                .frame(maxWidth: .infinity, alignment: .trailing)
                        }
                    }
                        .deleteDisabled((view?.lines.count ?? 0) <= 2)
                }
                .onDelete { offsets in change { $0.remove(atOffsets: offsets) } }
                if view?.canAdd == true {
                    Button("Add line", systemImage: "plus") {
                        change { $0.append(SplitDraftLine(categoryId: nil, text: "")) }
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Split")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save split") {
                        guard let lines = view?.save else { return }
                        Task { try? await store.split(id, lines) }
                        dismiss()
                    }
                    .disabled(view?.save == nil)
                }
            }
            .loading($view, from: "splitDraft", with: SplitDraftParams(id: id, draft: draft))
            .sheet(isPresented: picks) {
                CategoryPickerSheet(current: picking.flatMap { lines.indices.contains($0) ? lines[$0].categoryId : nil }) { category in
                    guard let index = picking else { return }
                    change { if $0.indices.contains(index) { $0[index].categoryId = category } }
                }
            }
        }
    }

    private func row(_ index: Int, _ line: SplitDraftLine) -> some View {
        HStack(spacing: 12) {
            Button {
                picking = index
            } label: {
                Text(line.name ?? "").lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
            }
            .buttonStyle(.plain)
            .frame(minHeight: 44)
            if index == (view?.lines.count ?? 0) - 1 {
                Text(view?.rest ?? "")
                    .monospacedDigit()
                    .foregroundStyle(view?.caution == true ? Color.orange : .primary)
            } else {
                TextField("0", text: amount(index).asTyped)
                    .keyboardType(.decimalPad)
                    .ungrouping(amount(index).asTyped)
                    .multilineTextAlignment(.trailing)
                    .monospacedDigit()
                    .frame(width: 110)
                    .accessibilityLabel("Line \(index + 1) amount")
            }
        }
    }

    private var picks: Binding<Bool> {
        Binding(get: { picking != nil }) { if !$0 { picking = nil } }
    }

    private func amount(_ index: Int) -> Binding<String> {
        Binding(get: { lines.indices.contains(index) ? lines[index].text : "" }) { text in
            change { if $0.indices.contains(index) { $0[index].text = text } }
        }
    }

    private var lines: [SplitDraftLine] {
        draft ?? view?.lines ?? []
    }

    private func change(_ edit: (inout [SplitDraftLine]) -> Void) {
        var next = lines
        edit(&next)
        draft = next
    }
}
