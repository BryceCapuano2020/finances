import FinancesKit
import SwiftUI

struct DataScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.openURL) private var openURL
    @State private var busy: ExportFile?
    @State private var shared: SharedFile?
    @State private var error: String?
    @State private var running: Task<Void, Never>?
    private let folder = ExportFolder()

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
            deletion
        }
        .navigationTitle("Data")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $shared, onDismiss: folder.clear) { file in
            ShareSheet(url: file.url)
                .presentationDetents([.medium, .large])
        }
        .onAppear(perform: folder.clear)
        .onDisappear {
            running?.cancel()
            busy = nil
            folder.clear()
        }
    }

    private var deletion: some View {
        let page = store.webPage("settings/data")
        return Section("Delete") {
            Button {
                if let page { openURL(page) }
            } label: {
                HStack {
                    Text("Delete all data").foregroundStyle(Color.primary)
                    Spacer()
                    Image(systemName: "arrow.up.forward")
                }
                .frame(minHeight: 36)
            }
            .disabled(page == nil)
            .accessibilityHint("Opens the web page")
            if store.demo { EmptyLine(text: "Not in demo") }
        }
    }

    private func export(_ file: ExportFile) {
        busy = file
        error = nil
        running = Task {
            do {
                let url = try await folder.save(file.name(on: store.today)) { try await store.download(file.path) }
                shared = url.map(SharedFile.init)
            } catch {
                self.error = "Export failed"
            }
            if !Task.isCancelled { busy = nil }
        }
    }
}
