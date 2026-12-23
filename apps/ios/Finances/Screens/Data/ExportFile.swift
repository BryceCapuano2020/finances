import Foundation
import SwiftUI
import UIKit

enum ExportFile: String, CaseIterable, Identifiable {
    case all, transactions

    var id: String { rawValue }
    var label: String { self == .all ? "All data" : "Transactions" }
    var format: String { self == .all ? "JSON" : "CSV" }
    var path: String { self == .all ? "api/data/export.json" : "api/data/transactions.csv" }

    func name(on day: String) -> String {
        self == .all ? "ingot-export-\(day).json" : "ingot-transactions-\(day).csv"
    }
}

struct SharedFile: Identifiable {
    private static let folder = URL.temporaryDirectory.appending(path: "export", directoryHint: .isDirectory)

    let url: URL

    var id: URL { url }

    init(name: String, data: Data) throws {
        Self.clear()
        try FileManager.default.createDirectory(at: Self.folder, withIntermediateDirectories: true)
        url = Self.folder.appending(path: name)
        try data.write(to: url, options: [.atomic, .completeFileProtection])
    }

    static func clear() {
        try? FileManager.default.removeItem(at: folder)
    }
}

struct ShareSheet: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [url], applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
