import FinancesKit
import SwiftUI

struct DisplayScreen: View {
    @Environment(AppStore.self) private var store
    @State private var view: DisplayView?
    @State private var error: String?

    var body: some View {
        ScreenList {
            if let error {
                ErrorLine(text: error)
            }
            ForEach(view?.sections ?? [], id: \.title) { section in
                Section(section.title) {
                    ForEach(section.rows) { row in
                        toggle(row)
                    }
                    if let accent = section.accent {
                        ForEach(accent.options, id: \.value) { option in
                            color(option)
                        }
                    }
                }
            }
        }
        .navigationTitle("Display")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "display")
    }

    private func toggle(_ row: DisplayView.Row) -> some View {
        Toggle(isOn: Binding(get: { row.on }, set: { on in save { try await store.setDisplay(row.key, on) } })) {
            VStack(alignment: .leading, spacing: 2) {
                Text(row.label)
                if let note = row.note {
                    Text(note).font(.footnote).foregroundStyle(.secondary)
                }
            }
        }
        .disabled(!row.enabled)
        .frame(minHeight: 36)
    }

    private func color(_ option: DisplayView.Accent.Option) -> some View {
        Button {
            guard !option.selected else { return }
            save { try await store.setAccent(option.value) }
        } label: {
            HStack(spacing: 12) {
                Circle()
                    .fill(Color(uiColor: .accent(option.swatch)))
                    .frame(width: 16, height: 16)
                    .accessibilityHidden(true)
                Text(option.label).foregroundStyle(Color.primary)
                Spacer()
                if option.selected {
                    Image(systemName: "checkmark").foregroundStyle(.tint)
                }
            }
            .frame(minHeight: 36)
            .contentShape(Rectangle())
        }
        .accessibilityAddTraits(option.selected ? .isSelected : [])
    }

    private func save(_ edit: @escaping () async throws -> Void) {
        error = nil
        Task {
            do {
                try await edit()
            } catch {
                self.error = "Not saved"
            }
        }
    }
}
