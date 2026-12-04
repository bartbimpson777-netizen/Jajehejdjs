import SwiftUI

@main
struct EchoApp: App {
    @StateObject private var player = Player()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(player)
                .preferredColorScheme(.dark)
                .task { await player.bootstrap() }
        }
    }
}
