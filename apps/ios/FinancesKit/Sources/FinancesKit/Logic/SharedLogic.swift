import Foundation
import JavaScriptCore

public enum SharedLogicError: Error, Equatable {
    case missingFacade
    case exception(String)
    case failed(String)
}

private struct Failure: Decodable {
    var error: String
}

private struct Opened: Decodable {
    var changed: Bool
}

private struct Mark: Decodable {
    var mark: Int
}

private struct Version: Decodable {
    var version: String
}

private struct Confirmed: Decodable {
    var label: String?
}

private struct Today: Decodable {
    var today: String
}

private struct TimeZoneInput: Encodable {
    var timeZone: String
}

public actor SharedLogic: FinanceLogic {
    private let context: JSContext
    private let facade: JSValue

    public init(script: String) throws {
        guard let context = JSContext() else { throw SharedLogicError.missingFacade }
        context.evaluateScript(script)
        if let exception = context.exception {
            throw SharedLogicError.exception(exception.toString())
        }
        guard let facade = context.objectForKeyedSubscript("Finances"), facade.hasProperty("call") else {
            throw SharedLogicError.missingFacade
        }
        self.context = context
        self.facade = facade
    }

    private func run(_ function: String, _ arguments: [Any]) throws -> String {
        context.exception = nil
        let result = facade.invokeMethod(function, withArguments: arguments)
        if let exception = context.exception {
            throw SharedLogicError.exception(exception.toString())
        }
        guard let output = result?.toString() else { throw SharedLogicError.failed("No output from \(function)") }
        if output.hasPrefix(#"{"error":"#) {
            throw SharedLogicError.failed(try JSONDecoder().decode(Failure.self, from: Data(output.utf8)).error)
        }
        return output
    }

    private func json(_ value: some Encodable) throws -> String {
        String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
    }

    private func decoded<Output: Decodable>(_ output: String) throws -> Output {
        try JSONDecoder().decode(Output.self, from: Data(output.utf8))
    }

    func call<Output: Decodable>(_ method: String, _ input: some Encodable) throws -> Output {
        try decoded(run("call", [method, json(input)]))
    }

    public func version() throws -> String {
        try (call("version", NoParams()) as Version).version
    }

    public func today(timeZone: String) throws -> String {
        try (call("today", TimeZoneInput(timeZone: timeZone)) as Today).today
    }

    public func demo() throws -> Demo {
        try call("demo", NoParams())
    }

    public func open(_ text: String, today: String, since: Int? = nil) throws -> Bool {
        let arguments: [Any] = since.map { [text, today, $0] } ?? [text, today]
        return try (decoded(run("open", arguments)) as Opened).changed
    }

    public func mark() throws -> Int {
        try (decoded(run("mark", [])) as Mark).mark
    }

    public func view<View: Decodable & Sendable>(_ name: String, _ params: some Encodable & Sendable) throws -> View {
        try decoded(run("view", [name, json(params)]))
    }

    public func edit(_ name: String, _ input: some Encodable & Sendable) throws -> PendingEdit {
        try decoded(run("edit", [name, json(input)]))
    }

    @discardableResult
    public func confirm(_ token: Int, _ replies: [String]) -> String? {
        let confirmed: Confirmed? = try? decoded(run("confirm", [token, replies]))
        return confirmed?.label
    }

    public func olderRequest(_ params: some Encodable & Sendable) throws -> OlderPage {
        try decoded(run("olderRequest", [json(params)]))
    }

    public func addOlder(_ params: some Encodable & Sendable, _ page: String) throws {
        _ = try run("addOlder", [json(params), page])
    }

    public func rereadStart() throws -> OlderPage {
        try decoded(run("rereadStart", []))
    }

    public func rereadAdd(_ page: String) throws -> OlderPage {
        try decoded(run("rereadAdd", [page]))
    }

    public func putLonger(_ text: String) throws {
        _ = try run("putLonger", [text])
    }

    public func historyRequest(retry: Bool) throws -> OlderPage {
        try decoded(run("historyRequest", [retry]))
    }

    public func putHistory(_ text: String) throws {
        _ = try run("putHistory", [text])
    }

    public func put(_ name: String, _ list: String) throws {
        _ = try run("put", [name, list])
    }

    public func revert(_ token: Int) {
        _ = try? run("revert", [token])
    }

    public func savedText() throws -> String {
        try run("text", [])
    }

    public func close() {
        _ = try? run("close", [])
    }
}
