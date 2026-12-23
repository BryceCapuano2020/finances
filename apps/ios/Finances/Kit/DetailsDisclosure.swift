import SwiftUI

struct DetailsDisclosure<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        DisclosureGroup("Details") { content }
    }
}
