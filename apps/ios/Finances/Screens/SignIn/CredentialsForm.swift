import FinancesKit
import Foundation

struct CredentialsForm {
    var address = ""
    var clientId = ""
    var clientSecret = ""

    init(_ stored: Credentials? = nil) {
        address = stored?.baseURL.absoluteString ?? ""
        clientId = stored?.clientId ?? ""
        clientSecret = stored?.clientSecret ?? ""
    }

    var isEmpty: Bool {
        [address, clientId, clientSecret].allSatisfy { $0.trimmingCharacters(in: .whitespaces).isEmpty }
    }

    var credentials: Credentials? {
        let trimmed = [address, clientId, clientSecret].map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        guard let url = URL(string: trimmed[0]), url.scheme == "https", url.host() != nil,
              !trimmed[1].isEmpty, !trimmed[2].isEmpty
        else { return nil }
        return Credentials(baseURL: url, clientId: trimmed[1], clientSecret: trimmed[2])
    }
}
