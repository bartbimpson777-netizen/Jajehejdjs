import SwiftUI
import UniformTypeIdentifiers
import AVFoundation

private func photo(_ encoded: String) -> UIImage? {
    guard !encoded.isEmpty, let bytes = Data(base64Encoded:encoded) else { return nil }
    return UIImage(data:bytes)
}

struct Avatar: View {
    let profile: EchoProfile
    let size: CGFloat
    var body: some View {
        Group {
            if let image = photo(profile.avatar) { Image(uiImage:image).resizable().scaledToFill() }
            else {
                ZStack {
                    Color(hex:profile.color)
                    Text(String(profile.name.prefix(1)).uppercased()).font(.system(size:size*0.47,weight:.bold)).foregroundColor(.black)
                }
            }
        }.frame(width:size,height:size).clipShape(Circle()).overlay(Flair(profile:profile,isFrame:true).padding(-2))
    }
}

struct ProfileCard: View {
    @EnvironmentObject var p: Player
    let profile: EchoProfile
    let owner: String?
    var tint: Color { Color(hex:profile.color) }
    var body: some View {
        VStack(alignment:.leading,spacing:10) {
            ZStack {
                LinearGradient(colors:[tint,tint.opacity(0.12)],startPoint:.topTrailing,endPoint:.bottomLeading)
                if let image = photo(profile.banner) {
                    GeometryReader { g in
                        Image(uiImage:image).resizable().scaledToFill().frame(width:g.size.width,height:g.size.height).clipped()
                    }
                }
                Flair(profile:profile,isFrame:false)
            }.frame(height:138).clipShape(RoundedRectangle(cornerRadius:20))
            HStack(alignment:.bottom) {
                Avatar(profile:profile,size:84).padding(4).background(.black,in:Circle()).padding(.leading,12)
                Text(profile.status).font(.subheadline).lineLimit(2).padding(.bottom,6)
            }.padding(.top,-46)
            Text(profile.name).font(.title.bold())
            if let owner { Text("@" + owner).foregroundStyle(.secondary) }
            HStack {
                badge(profile.artist ? "Артист" : "Слушатель",profile.artist ? "mic.fill" : "headphones")
                if !profile.songs.isEmpty { badge("Релиз","waveform") }
                if profile.favorite != nil { badge("Меломан","heart.fill") }
            }
            if !profile.bio.isEmpty { Text(profile.bio) }
            if let favorite = profile.favorite {
                Text("Любимая песня").font(.headline).padding(.top,8)
                song(favorite)
            }
            if !profile.songs.isEmpty {
                Text("Релизы").font(.title2.bold()).padding(.top,8)
                ForEach(profile.songs) { track in song(track) }
            }
        }.frame(maxWidth:.infinity,alignment:.leading)
    }
    private func badge(_ name:String,_ icon:String) -> some View {
        Label(name,systemImage:icon).font(.caption.bold()).padding(7).foregroundColor(tint).background(tint.opacity(0.16),in:Capsule())
    }
    private func song(_ item: EchoSong) -> some View {
        Button {
            if item.track.independent { p.setQueue([item.track], start:0); p.fullPlayer = true }
            else if p.user == nil { p.showLogin = true }
            else {
                Task {
                    do {
                        let tracks = try await p.api.tracks([item.id])
                        guard !tracks.isEmpty else { throw APIError(message:"Трек недоступен") }
                        p.setQueue(tracks,start:0); p.fullPlayer = true
                    } catch { p.toast(error.localizedDescription) }
                }
            }
        } label: {
            HStack(spacing:15) {
                Image(systemName:"play.fill").foregroundColor(tint)
                VStack(alignment:.leading) {
                    Text(item.title).font(.headline)
                    Text(item.artist).font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer()
            }.padding(14).surface(14)
        }.buttonStyle(.plain)
    }
}

struct ProfileSearch: View {
    @State private var username = ""
    @State private var owner = ""
    @State private var result: EchoProfile?
    @State private var message = ""
    var body: some View {
        ScrollView {
            HStack {
                TextField("Логин GitHub",text:$username).autocorrectionDisabled().textInputAutocapitalization(.never)
                Button("Найти") {
                    Task {
                        let store = EchoRepository(owner:username)
                        result = nil; message = "Ищу…"
                        do {
                            let (profile,_) = try await store.read()
                            owner = store.owner; result = profile
                            message = profile == nil ? "Профиль ещё не опубликован" : ""
                        } catch { message = error.localizedDescription }
                    }
                }.disabled(message == "Ищу…")
            }.padding().surface(16)
            if let result { ProfileCard(profile:result,owner:owner) }
            else { Text(message).padding() }
        }.padding(.horizontal).navigationTitle("Люди в Echo").miniPlayerInset()
    }
}

struct ProfileEditor: View {
    @EnvironmentObject var c: Community
    @EnvironmentObject var p: Player
    @State private var picker = false
    @State private var banner = false
    @State private var message = ""
    var body: some View {
        Form {
            Section("Обо мне") {
                TextField("Имя",text:$c.profile.name)
                TextField("Статус",text:$c.profile.status)
                TextField("Описание",text:$c.profile.bio,axis:.vertical)
                Picker("Тип профиля",selection:$c.profile.artist) {
                    Text("Слушатель").tag(false)
                    Text("Артист").tag(true)
                }
            }
            Section("Стиль") {
                HexPicker(title:"Цвет профиля",hex:$c.profile.color)
                Picker("Рамка",selection:Binding(get:{c.profile.frame ?? "none"},set:{c.profile.frame = $0})) {
                    Text("Без рамки").tag("none")
                    Text("Контур").tag("line")
                    Text("Бусины").tag("dots")
                    Text("Сияние").tag("halo")
                }
                Picker("Эффект баннера",selection:Binding(get:{c.profile.effect ?? "none"},set:{c.profile.effect = $0})) {
                    Text("Без эффекта").tag("none")
                    Text("Звёзды").tag("stars")
                    Text("Орбита").tag("orbit")
                }
                Button("Аватар") { banner = false; picker = true }
                Button("Баннер") { banner = true; picker = true }
                if !c.profile.avatar.isEmpty { Button("Убрать аватар") { c.profile.avatar = "" } }
                if !c.profile.banner.isEmpty { Button("Убрать баннер") { c.profile.banner = "" } }
                if !message.isEmpty { Text(message) }
            }
            Section("Любимая песня") {
                if let f = c.profile.favorite { Button("Снять · " + f.title) { c.profile.favorite = nil } }
                if let t = p.current { Button("Сейчас играет · " + t.title) { pin(t) } }
                ForEach(p.history.prefix(12)) { t in Button(t.title + " · " + t.artist) { pin(t) } }
                if p.history.isEmpty && p.current == nil { Text("Включите трек, чтобы закрепить его здесь") }
            }
        }.navigationTitle("Редактор")
        .fileImporter(isPresented:$picker,allowedContentTypes:[.image]) { r in
            do {
                let (_,data) = try localFile(r)
                guard let img = UIImage(data:data) else { throw APIError(message:"Не удалось открыть изображение") }
                let target = CGSize(width:banner ? 900 : 320,height:320)
                let scale = max(target.width/img.size.width,target.height/img.size.height)
                let size = CGSize(width:img.size.width*scale,height:img.size.height*scale)
                let fmt = UIGraphicsImageRendererFormat()
                fmt.scale = 1
                let crop = UIGraphicsImageRenderer(size:target,format:fmt).image { _ in
                    img.draw(in:CGRect(x:(target.width-size.width)/2,y:(target.height-size.height)/2,width:size.width,height:size.height))
                }
                let encoded = crop.jpegData(compressionQuality:0.75)?.base64EncodedString() ?? ""
                if banner { c.profile.banner = encoded } else { c.profile.avatar = encoded }
                message = ""
            } catch { message = error.localizedDescription }
        }
    }
    private func pin(_ track:Track) {
        c.profile.favorite = EchoSong(id:track.id,title:track.title,artist:track.artist)
    }
}

struct AccountView: View {
    @EnvironmentObject var c: Community
    @State private var key = ""
    @State private var picker = false
    @State private var confirm = false
    @State private var audio: Data?
    @State private var ext = ""
    @State private var title = ""
    var body: some View {
        Form {
            if let repo = c.repo {
                Section("@" + repo.owner) {
                    Button("Опубликовать профиль") { audio = nil; confirm = true }
                    Button("Выйти",role:.destructive) { audio = nil; c.logout() }
                }
                if c.profile.artist {
                    Section("Студия артиста") {
                        TextField("Название",text:$title)
                        Button("Выбрать MP3 или M4A · до 15 МБ") { picker = true }
                        if audio != nil {
                            Button("Опубликовать трек и профиль") { confirm = true }.disabled(title.isEmpty)
                        }
                    }
                } else { Text("Для публикации музыки выберите «Артист» в редакторе профиля.") }
            } else {
                Section("Аккаунт Echo через GitHub") {
                    Text("Создайте публичный репозиторий echo-music с README. Выдайте ключу доступ только к нему с правом Contents → Read and write. Ключ хранится до выхода или закрытия приложения.")
                    Link("Создать echo-music",destination:URL(string:"https://github.com/new?name=echo-music")!)
                    Link("Создать fine-grained token",destination:URL(string:"https://github.com/settings/personal-access-tokens/new")!)
                    SecureField("Ключ GitHub",text:$key).textInputAutocapitalization(.never).autocorrectionDisabled()
                    Button("Войти и загрузить профиль") {
                        let input = key; key = ""
                        Task { await c.login(input) }
                    }.disabled(key.isEmpty)
                }
            }
            if c.busy { ProgressView() }
            if !c.notice.isEmpty { Text(c.notice) }
            Text("Все публикации видны в открытом репозитории, включая историю версий. Загружайте только свои записи. Локальные настройки, история прослушивания и ключи в профиль не входят.")
        }.disabled(c.busy).navigationTitle("Аккаунт")
        .confirmationDialog("Опубликовать для всех на GitHub?",isPresented:$confirm,titleVisibility:.visible) {
            Button(audio == nil ? "Опубликовать профиль" : "Опубликовать профиль и мой трек") {
                let file = audio; audio = nil
                Task { await c.publish(audio:file,ext:ext,title:title) }
            }
        }
        .fileImporter(isPresented:$picker,allowedContentTypes:[.mp3,.mpeg4Audio]) { result in
            do {
                audio = nil
                let (url,data) = try localFile(result)
                ext = url.pathExtension.lowercased()
                guard ["mp3","m4a"].contains(ext), !data.isEmpty, AVURLAsset(url:url).isPlayable else { throw APIError(message:"Нужен MP3 или M4A") }
                title = url.deletingPathExtension().lastPathComponent
                audio = data; c.notice = ""
            } catch { c.notice = error.localizedDescription }
        }
    }
}

struct ProfileView: View {
    @EnvironmentObject var c: Community
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing:18) {
                    ProfileCard(profile:c.profile,owner:c.repo?.owner)
                    NavigationLink("Изменить профиль") { ProfileEditor() }.padding(12).frame(maxWidth:.infinity).surface(14)
                    VStack(spacing:0) {
                        NavigationLink { AccountView() } label: { row(c.profile.artist ? "Аккаунт и студия" : "Аккаунт GitHub","person.circle") }
                        NavigationLink { ProfileSearch() } label: { row("Люди в Echo","person.2") }
                        NavigationLink { AppearanceView() } label: { row("Оформление","paintpalette") }
                        NavigationLink { ServicesView() } label: { row("Музыкальные сервисы","headphones") }
                        NavigationLink { SettingsView() } label: { row("Настройки","slider.horizontal.3") }
                    }.surface(18)
                    Text(c.repo == nil ? "Локальный профиль · вход через GitHub для публикации" : "Опубликуйте изменения в разделе аккаунта до выхода.").font(.footnote).foregroundStyle(.secondary)
                }.padding()
            }.navigationTitle("Профиль").navigationBarTitleDisplayMode(.inline).miniPlayerInset()
        }
    }
    private func row(_ title: String,_ icon: String) -> some View {
        HStack { Label(title,systemImage:icon); Spacer(); Image(systemName:"chevron.right").foregroundStyle(.secondary) }.padding()
    }
}
