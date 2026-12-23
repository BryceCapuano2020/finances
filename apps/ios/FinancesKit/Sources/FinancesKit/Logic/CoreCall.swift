import Foundation

struct CoreArgs: Encodable {
    let values: [any Encodable & Sendable]

    init(_ values: any Encodable & Sendable...) {
        self.values = values
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.unkeyedContainer()
        for value in values { try container.encode(value) }
    }
}

extension SharedLogic {
    func core<Result: Decodable>(_ fn: String, _ args: CoreArgs) throws -> Result {
        try invoke("core.\(fn)", args)
    }
}
