import Foundation
import JavaScriptCore

public enum SharedLogicError: Error, Equatable {
    case missingFacade
    case exception(String)
    case failed(String)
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

    public func call(_ method: String, input: String) throws -> String {
        context.exception = nil
        let result = facade.invokeMethod("call", withArguments: [method, input])
        if let exception = context.exception {
            throw SharedLogicError.exception(exception.toString())
        }
        guard let output = result?.toString() else { throw SharedLogicError.failed("No output from \(method)") }
        if let failure = try? JSONDecoder().decode(ErrorOutput.self, from: Data(output.utf8)) {
            throw SharedLogicError.failed(failure.error)
        }
        return output
    }

    func invoke<Input: Encodable, Output: Decodable>(_ method: String, _ input: Input) throws -> Output {
        let json = String(decoding: try JSONEncoder().encode(input), as: UTF8.self)
        return try JSONDecoder().decode(Output.self, from: Data(try call(method, input: json).utf8))
    }

    public func version() throws -> String {
        try (invoke("version", NoInput()) as VersionOutput).version
    }

    public func today(timeZone: String) throws -> String {
        try (invoke("today", TodayInput(timeZone: timeZone)) as TodayOutput).today
    }

    public func demo() throws -> Demo {
        try invoke("demo", NoInput())
    }

    public func rooms(snapshot: Snapshot, today: String) throws -> RoomFigures {
        try invoke("rooms", RoomsInput(snapshot: snapshot, today: today))
    }

    public func format(cents: Cents, style: MoneyStyle) throws -> String {
        try (invoke("format", FormatInput(cents: cents, style: style)) as FormatOutput).text
    }
}
