import FinancesKit
import SwiftUI

struct DataScreen: View {
    @Environment(AppStore.self) private var store
    @State private var busy: ExportFile?
    @State private var shared: SharedFile?
    @State private var error: String?

    var body: some View {
        ScreenList {
            Section("Export") {
                ForEach(ExportFile.allCases) { file in
                    Button { export(file) } label: {
                        HStack {
                            Text(file.label).foregroundStyle(.primary)
                            Spacer()
                            if busy == file {
                                ProgressView()
                            } else {
                                Text(file.format)
                            }
                        }
                        .frame(minHeight: 36)
                    }
                    .disabled(store.demo || busy != nil)
                    .accessibilityLabel("Export \(file.label.lowercased()) as \(file.format)")
                }
                if store.demo { EmptyLine(text: "Not in demo") }
                if let error { ErrorLine(text: error) }
            }
        }
        .navigationTitle("Data")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $shared, onDismiss: SharedFile.clear) { file in
            ShareSheet(url: file.url)
                .presentationDetents([.medium, .large])
        }
        .onAppear(perform: SharedFile.clear)
    }

    private func export(_ file: ExportFile) {
        busy = file
        error = nil
        Task {
            do {
                shared = try SharedFile(name: file.name(on: store.today), data: try await store.download(file.path))
            } catch {
                self.error = "Could not export"
            }
            busy = nil
        }
    }
}
