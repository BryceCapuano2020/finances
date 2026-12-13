import Foundation
import Testing
@testable import FinancesKit

enum Golden {
    static let repo = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    static let folder = repo.appending(path: "packages/bridge/golden")
    static let bundle = repo.appending(path: "packages/bridge/dist/shared.js")

    static var ready: Bool {
        FileManager.default.fileExists(atPath: folder.path) && FileManager.default.fileExists(atPath: bundle.path)
    }

    static var methods: [String] {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        return names.filter { $0.hasSuffix(".json") }.map { String($0.dropLast(5)) }.sorted()
    }

    static func load(_ method: String) throws -> (input: Data, output: Data) {
        let data = try Data(contentsOf: folder.appending(path: "\(method).json"))
        let pair = try JSONSerialization.jsonObject(with: data) as! [String: Any]
        let encode = { (value: Any) in try JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed) }
        return (try encode(pair["input"] as Any), try encode(pair["output"] as Any))
    }
}

struct GoldenTests {
    @Test(.enabled(if: Golden.ready, "packages/bridge golden files and bundle are not built yet"), arguments: Golden.methods)
    func matchesTheBridge(method: String) async throws {
        let logic = try SharedLogic(script: String(contentsOf: Golden.bundle, encoding: .utf8))
        let golden = try Golden.load(method)
        let actual = try await run(method, input: golden.input, on: logic)
        if method == "today" {
            let today = try JSONDecoder().decode(TodayOutput.self, from: actual).today
            #expect(today.wholeMatch(of: /\d{4}-\d{2}-\d{2}/) != nil)
        } else {
            #expect(try sameJSON(actual, golden.output), "\(method) drifted from its golden")
        }
    }

    func run(_ method: String, input: Data, on logic: SharedLogic) async throws -> Data {
        let decoder = JSONDecoder()
        let encoder = JSONEncoder()
        switch method {
        case "version":
            return try encoder.encode(VersionOutput(version: try await logic.version()))
        case "today":
            let request = try decoder.decode(TodayInput.self, from: input)
            return try encoder.encode(TodayOutput(today: try await logic.today(timeZone: request.timeZone)))
        case "demo":
            return try encoder.encode(try await logic.demo())
        case "rooms":
            let request = try decoder.decode(RoomsInput.self, from: input)
            return try encoder.encode(try await logic.rooms(snapshot: request.snapshot, today: request.today))
        case "format":
            let request = try decoder.decode(FormatInput.self, from: input)
            return try encoder.encode(FormatOutput(text: try await logic.format(cents: request.cents, style: request.style)))
        default:
            return Data(try await logic.call(method, input: String(decoding: input, as: UTF8.self)).utf8)
        }
    }
}
