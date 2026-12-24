import FinancesKit
import SwiftUI

struct RuleField<Content: View>: View {
    let label: String
    var issue: String?
    var remove: (() -> Void)?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(label)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Spacer()
                if let remove {
                    Button("Remove \(label.lowercased())", systemImage: "xmark.circle.fill", action: remove)
                        .labelStyle(.iconOnly)
                        .foregroundStyle(.tertiary)
                        .frame(width: 44, height: 32)
                }
            }
            content
            if let issue {
                Text(issue)
                    .font(.footnote)
                    .foregroundStyle(.orange)
            }
        }
        .buttonStyle(.borderless)
    }
}

struct RuleAddMenu: View {
    let title: String
    let options: [RuleEditorView.Option]
    let add: (String) -> Void

    var body: some View {
        if !options.isEmpty {
            Menu {
                ForEach(options, id: \.value) { option in
                    Button(option.label) { add(option.value) }
                }
            } label: {
                Label(title, systemImage: "plus")
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            }
        }
    }
}
