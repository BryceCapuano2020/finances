import Foundation

public enum ApiError: Error, Equatable {
    case missingCredentials
    case expired
    case offline
    case status(Int)

    static let offlineCodes: Set<URLError.Code> = [
        .notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotFindHost, .cannotConnectToHost,
    ]

    static func check(_ response: URLResponse) throws {
        guard let http = response as? HTTPURLResponse else { return }
        if [401, 403].contains(http.statusCode) { throw ApiError.expired }
        if http.value(forHTTPHeaderField: "Content-Type")?.contains("text/html") == true { throw ApiError.expired }
        if !(200..<300).contains(http.statusCode) { throw ApiError.status(http.statusCode) }
    }

    static func from(_ error: Error) -> Error {
        guard let url = error as? URLError, offlineCodes.contains(url.code) else { return error }
        return ApiError.offline
    }
}
