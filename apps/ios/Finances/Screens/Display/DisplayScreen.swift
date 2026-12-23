import SwiftUI

struct DisplayScreen: View {
    var body: some View {
        ScreenList {}
            .navigationTitle("Display")
            .navigationBarTitleDisplayMode(.inline)
    }
}
