import SwiftUI

struct Reaction: Codable {
    let to: String
    let track: EchoSong
    let emoji: String
    let sent: Double
    static let choices = ["❤️","🔥","👏","🎧"]
}

struct Activity: Codable {
    var track: EchoSong?
    var until = 0.0
    var reactions = [Reaction]()
    var now: EchoSong? {
        let left = until - Date().timeIntervalSince1970
        guard left > 0, left <= 210, track?.valid == true else { return nil }
        return track
    }
}

extension EchoRepository {
    func activity(_ login:String) async throws -> (Activity,String?) {
        guard login.range(of:"^[a-z0-9-]{1,39}$",options:.regularExpression) != nil else { throw APIError(message:"Проверьте логин") }
        let file = try await api("repos/\(login)/echo-music/contents/activity.json",optional:true)
        if file.isEmpty { return (Activity(),nil) }
        guard let sha = file["sha"] as? String,let encoded = file["content"] as? String,
              let data = Data(base64Encoded:encoded,options:.ignoreUnknownCharacters), data.count < 80000 else { throw APIError(message:"Неверный формат статуса") }
        let state = try JSONDecoder().decode(Activity.self,from:data)
        return (state,sha)
    }
    func updateActivity(track:EchoSong? = nil,reaction:Reaction? = nil) async throws {
        var (state,sha) = try await activity(owner)
        if let reaction {
            state.reactions.removeAll { $0.to == reaction.to && $0.track.id == reaction.track.id }
            state.reactions = [reaction] + Array(state.reactions.prefix(19))
        } else {
            state.track = track
            state.until = track == nil ? 0 : Date().timeIntervalSince1970+180
        }
        try Task.checkCancellation()
        _ = try await put("activity.json",data:JSONEncoder().encode(state),sha:sha)
    }
}

extension Community {
    func broadcast(_ track:Track?) async {
        guard let repo else { return }
        do {
            let song = track.map { EchoSong(id:$0.id,title:$0.title,artist:$0.artist) }
            try await repo.updateActivity(track:song)
            socialError = ""
        } catch { if !Task.isCancelled { socialError = error.localizedDescription } }
    }
}

struct PresenceTask: ViewModifier {
    @EnvironmentObject var p: Player
    @EnvironmentObject var c: Community
    @State private var announced = false
    func body(content:Content) -> some View {
        let track = c.sharing && p.isPlaying ? p.current : nil
        let key = (c.repo?.owner ?? "") + "|" + (track?.id ?? "")
        content.task(id:key) {
            guard c.repo != nil else { announced = false; return }
            guard let track else {
                if announced {
                    await c.broadcast(nil)
                    if !Task.isCancelled { announced = false }
                }
                return
            }
            try? await Task.sleep(nanoseconds:3_000_000_000)
            while !Task.isCancelled {
                announced = true
                await c.broadcast(track)
                try? await Task.sleep(nanoseconds:110_000_000_000)
            }
        }
    }
}

struct FriendsView: View {
    @EnvironmentObject var c: Community
    @EnvironmentObject var p: Player
    @State private var name = ""
    @State private var friends = [String]()
    @State private var feed = [String:Activity]()
    @State private var issue = ""
    @State private var optIn = false
    @State private var target = ""
    @State private var reaction: Reaction?
    @State private var confirm = false
    @State private var checking = false
    @State private var unavailable = Set<String>()
    private var storage:String { "friends."+(c.repo?.owner ?? "guest") }

    var body: some View {
        NavigationStack {
            List {
                if let repo = c.repo {
                    Section {
                        Toggle("Показывать, что я слушаю",isOn:Binding(get:{c.sharing},set:{ on in
                            if on { optIn = true } else { c.sharing = false }
                        }))
                    } footer: {
                        Text("Статус и реакции публичны в истории GitHub. Обновление каждые 45 секунд. Чтобы видеть реакции друг друга, добавьте друг друга по логину.")
                    }
                    Section {
                        HStack {
                            TextField("Логин GitHub",text:$name).textInputAutocapitalization(.never).autocorrectionDisabled()
                            Button("Добавить") { Task { await add(repo) } }.disabled(checking || name.isEmpty)
                        }
                        if !issue.isEmpty { Text(issue).font(.footnote) }
                        if !c.socialError.isEmpty { Text(c.socialError).font(.footnote) }
                    }
                    Section("Друзья") {
                        if friends.isEmpty { Text("Добавьте первого друга в Echo").foregroundStyle(.secondary) }
                        ForEach(friends,id:\.self) { login in
                            friend(login,repo:repo)
                        }.onDelete { friends.remove(atOffsets:$0); save() }
                    }
                } else {
                    Section {
                        Text("Войдите через GitHub, чтобы добавить друзей и обмениваться реакциями.")
                        NavigationLink("Аккаунт Echo") { AccountView() }
                    }
                }
            }
            .navigationTitle("Друзья").miniPlayerInset()
            .refreshable { await refresh() }
            .onAppear { friends = UserDefaults.standard.stringArray(forKey:storage) ?? [] }
            .onChange(of:storage) { _ in friends = UserDefaults.standard.stringArray(forKey:storage) ?? []; feed = [:] }
            .task(id:storage+"|"+friends.joined(separator:",")) {
                while !Task.isCancelled {
                    await refresh()
                    try? await Task.sleep(nanoseconds:45_000_000_000)
                }
            }
            .alert("Публиковать прослушивания?",isPresented:$optIn) {
                Button("Включить до выхода") { c.sharing = true }
                Button("Отмена",role:.cancel) {}
            } message: { Text("Имя артиста, название и ID каждого трека Echo будут доступны всем, включая прошлые версии файла activity.json. Статус истекает за 3 минуты.") }
            .confirmationDialog("Опубликовать реакцию для @"+target+" в вашем GitHub?",isPresented:$confirm,titleVisibility:.visible) {
                Button("Опубликовать реакцию") {
                    Task {
                        guard let reaction, let repo = c.repo else { return }
                        do { try await repo.updateActivity(reaction:reaction); issue = "Реакция отправлена" }
                        catch { issue = error.localizedDescription }
                    }
                }
            }
        }
    }

    private func friend(_ login:String,repo:EchoRepository) -> some View {
        VStack(alignment:.leading,spacing:10) {
            Text("@"+login).font(.headline)
            if let track = feed[login]?.now {
                Button { p.setQueue([track.track],start:0) } label: {
                    Label(track.title+" · "+track.artist,systemImage:"waveform")
                }.buttonStyle(.borderless)
                HStack(spacing:18) {
                    ForEach(Reaction.choices,id:\.self) { emoji in
                        Button(emoji) {
                            target = login
                            reaction = Reaction(to:login,track:track,emoji:emoji,sent:Date().timeIntervalSince1970)
                            confirm = true
                        }.font(.title2).buttonStyle(.borderless)
                    }
                }
            } else { Text(unavailable.contains(login) ? "Не удалось обновить" : "Нет активного статуса").font(.subheadline).foregroundStyle(.secondary) }
            if let r = feed[login]?.reactions.first(where:{ $0.to == repo.owner && Reaction.choices.contains($0.emoji) }) {
                Text(r.emoji+" на вашу песню «"+r.track.title+"»").font(.footnote)
            }
        }.padding(.vertical,6)
    }
    private func save() { UserDefaults.standard.set(friends,forKey:storage) }
    private func add(_ repo:EchoRepository) async {
        let login = name.trimmingCharacters(in:.whitespacesAndNewlines).lowercased()
        guard !friends.contains(login),login != repo.owner,friends.count < 24 else { issue = "Нужен другой логин. Лимит — 24 друга."; return }
        checking = true
        defer { checking = false }
        do {
            let (profile,_) = try await EchoRepository(owner:login).read()
            guard profile != nil else { issue = "Профиль ещё не опубликован"; return }
            guard repo.owner == c.repo?.owner else { return }
            friends.append(login); save(); issue = ""; name = ""
        } catch { issue = error.localizedDescription }
    }
    private func refresh() async {
        guard let repo = c.repo else { return }
        for login in friends {
            guard !Task.isCancelled, repo.owner == c.repo?.owner else { return }
            do {
                let (value,_) = try await repo.activity(login)
                guard !Task.isCancelled else { return }
                feed[login] = value
                unavailable.remove(login)
            } catch { if !Task.isCancelled { feed[login] = nil; unavailable.insert(login) } }
        }
    }
}
