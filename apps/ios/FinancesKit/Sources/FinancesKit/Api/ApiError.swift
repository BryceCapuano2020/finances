import Foundation

public enum ApiError: Error, Equatable {
    case missingCredentials
    case expired
    case status(Int)

    static func check(_ response: URLResponse) throws {
        guard let http = response as? HTTPURLResponse else { return }
        if [401, 403].contains(http.statusCode) { throw ApiError.expired }
        if http.value(forHTTPHeaderField: "Content-Type")?.contains("text/html") == true { throw ApiError.expired }
        if !(200..<300).contains(http.statusCode) { throw ApiError.status(http.statusCode) }
    }
}
