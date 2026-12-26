import FinancesKit
import SwiftUI
import UIKit

struct AccountLogo: View {
    let logo: String?
    let initials: String
    let venmo: Bool
    var icon: String?
    var size: CGFloat = 32

    var body: some View {
        Group {
            if venmo {
                mark("V", fill: Color.blue, text: .white)
            } else if let image = decoded {
                Image(uiImage: image).resizable().scaledToFit()
            } else if let url = logo.flatMap(URL.init(string:)), url.scheme == "https" {
                AsyncImage(url: url) { $0.resizable().scaledToFit() } placeholder: { fallback }
            } else {
                fallback
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }

    @ViewBuilder private var fallback: some View {
        if let icon {
            Circle().fill(Color.brand.opacity(0.12)).overlay {
                Image(systemName: CategorySymbol.name(forKey: icon))
                    .font(.system(size: size * 0.45))
                    .foregroundStyle(Color.brand)
            }
        } else {
            mark(initials, fill: Color.brand.opacity(0.12), text: Color.brand)
        }
    }

    private func mark(_ letters: String, fill: Color, text: Color) -> some View {
        Circle().fill(fill).overlay {
            Text(letters)
                .font(.system(size: size * 0.38, weight: .semibold))
                .foregroundStyle(text)
        }
    }

    private var decoded: UIImage? {
        guard let logo, logo.hasPrefix("data:"), let comma = logo.firstIndex(of: ","),
              let data = Data(base64Encoded: String(logo[logo.index(after: comma)...]))
        else { return nil }
        return UIImage(data: data)
    }
}
