import SwiftUI

@main
struct EchoApp: App {
    @StateObject private var player = Player()
    @StateObject private var look = Look()
    @StateObject private var community = Community()
    @StateObject private var spotify = Spotify()

    var body: some Scene {
        WindowGroup {
            RootView()
                .modifier(PresenceTask())
                .environmentObject(player)
                .environmentObject(look).environmentObject(community).environmentObject(spotify)
                .preferredColorScheme(.dark)
                .task { await player.bootstrap() }
        }
    }
}
