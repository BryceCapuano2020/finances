import FinancesKit

extension AppStore {
    func prefer(_ asked: String) async {
        for choice in asked.split(separator: ",") {
            let parts = choice.split(separator: "=").map(String.init)
            if parts.count == 2, parts[0] == "accent" {
                try? await setAccent(parts[1])
            } else if let key = parts.first {
                try? await setDisplay(key, true)
            }
        }
    }
}
