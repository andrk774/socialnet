import SwiftUI
import AVFoundation
import AuthenticationServices

@MainActor final class Client: NSObject, ObservableObject, ASWebAuthenticationPresentationContextProviding {
    @Published private(set) var signedIn = false
    @Published private(set) var connecting = false
    @Published private(set) var entries: [Entry] = []
    @Published private(set) var songs: [Song] = []
    @Published private(set) var current: Song?
    @Published private(set) var link: TVLink?
    @Published private(set) var status: TVState?
    @Published private(set) var sending = false
    @Published var message: String?
    let player = AVPlayer()
    private var api = SocialAPI()
    private var login: ASWebAuthenticationSession?
    private var anchor: ASPresentationAnchor?

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        anchor ?? ASPresentationAnchor()
    }

    func signIn() {
        guard !connecting, !signedIn else { return }
        anchor = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .first(where: { $0.activationState == .foregroundActive })?.windows.first(where: { $0.isKeyWindow })
        guard anchor != nil else { message = "Не удалось открыть окно входа"; return }
        do {
            let proof = try Proof()
            let browser = ASWebAuthenticationSession(url: try proof.start(),
                callbackURLScheme: Proof.scheme) { [weak self] url, error in
                Task { @MainActor in
                    guard let client = self else { return }
                    client.anchor = nil
                    client.login = nil
                    defer { client.connecting = false }
                    if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin { return }
                    do {
                        guard let url = url, error == nil else { throw SessionError.login }
                        try await client.api.exchange(proof.code(from: url), proof: proof)
                        client.signedIn = true
                    } catch {
                        client.message = "Не удалось завершить вход через Mango ID. Попробуйте ещё раз."
                    }
                }
            }
            browser.presentationContextProvider = self
            browser.prefersEphemeralWebBrowserSession = true
            connecting = true
            login = browser
            if !browser.start() { throw SessionError.login }
        } catch {
            anchor = nil
            connecting = false
            login = nil
            message = "Не удалось открыть Mango ID"
        }
    }

    func signOut() {
        let old = api
        let key = link?.controller
        api = SocialAPI()
        signedIn = false
        link = nil
        status = nil
        sending = false
        entries = []
        songs = []
        current = nil
        player.pause()
        player.replaceCurrentItem(with: nil)
        Task { await old.close(controller: key) }
    }

    private func failed(_ error: Error, _ source: SocialAPI, _ reason: String) {
        guard source === api, !Task.isCancelled else { return }
        if case SessionError.expired = error {
            signOut()
            message = "Сеанс истёк. Войдите снова."
        } else { message = reason }
    }

    func reload(music: Bool) async {
        let original = api
        do {
            if music {
                let list: Items<Song> = try await original.read("/music/catalog")
                if original === api && !Task.isCancelled { songs = list.items.filter { $0.media != nil } }
            } else {
                let list: Items<Entry> = try await original.read("/feed?mode=recommendations&limit=30")
                if original === api && !Task.isCancelled { entries = list.items }
            }
        } catch { failed(error, original, "Не удалось обновить раздел. Потяните список вниз для повтора.") }
    }

    func play(_ song: Song) {
        guard let url = song.media else { return }
        current = song
        player.replaceCurrentItem(with: AVPlayerItem(url: url))
        player.play()
    }

    func pair(pin: String) async {
        guard !sending, link == nil, pin.utf8.count == 6,
              pin.utf8.allSatisfy({ (48...57).contains($0) }) else { return }
        let original = api
        sending = true
        defer { if original === api { sending = false } }
        do {
            let result: TVLink = try await original.read("/tv/link", ["code":pin])
            guard original === api else { return }
            guard !result.controller.isEmpty, result.challenge.utf8.count == 4,
                  result.challenge.utf8.allSatisfy({ (48...57).contains($0) }) else { throw SessionError.unavailable }
            link = result
        } catch { failed(error, original, "Код недействителен или телевизор недоступен.") }
    }

    func pollTV() async {
        guard let controller = link?.controller else { return }
        let original = api
        var failures = 0
        while original === api && link?.controller == controller && !Task.isCancelled {
            if !sending {
                do {
                    let reply: TVState = try await original.read("/tv/control", ["controller":controller,"action":"status"])
                    if !sending && link?.controller == controller && original === api && !Task.isCancelled &&
                        reply.revision >= (status?.revision ?? 0) { status = reply }
                    failures = 0
                } catch {
                    guard original === api, link?.controller == controller, !Task.isCancelled else { return }
                    failures += 1
                    if failures >= 3 {
                        status = nil
                        link = nil
                        failed(error, original, "Потеряна связь с ТВ. Получите новый код.")
                        return
                    }
                }
            }
            do { try await Task.sleep(nanoseconds: 1_500_000_000) } catch { return }
        }
    }

    func command(_ action: String) async {
        guard let controller = link?.controller, !sending else { return }
        let original = api
        sending = true
        defer { if original === api { sending = false } }
        if action == "close" {
            struct Closed: Decodable { let closed: Bool }
            do {
                let _: Closed = try await original.read("/tv/control", ["controller":controller,"action":"close"])
                if original === api { link = nil; status = nil }
            } catch { failed(error, original, "Отключение не подтверждено. Завершите сеанс на телевизоре.") }
            return
        }
        guard status?.ready == true else { return }
        var body: [String:Any] = ["controller":controller,"action":action]
        let item = player.currentItem
        if action == "load" {
            guard let song = current, song.media != nil else { return }
            body["paths"] = [song.url]
            let time = player.currentTime().seconds
            body["position"] = time.isFinite ? Int(min(86400, max(0,time))*1000) : 0
        }
        do {
            let result: TVState = try await original.read("/tv/control",body)
            guard original === api, link?.controller == controller else { return }
            status = result
            if action == "load" && item === player.currentItem { player.pause() }
        } catch { failed(error, original, "Команда не подтверждена. Проверьте состояние ТВ.") }
    }
}

@main @MainActor struct SocialNetApp: App {
    @StateObject private var client = Client()

    var body: some Scene {
        WindowGroup {
            Group {
                if client.signedIn {
                    TabView {
                        NavigationStack {
                            List {
                                if client.entries.isEmpty { Text("Пока нет записей").foregroundStyle(.secondary) }
                                ForEach(client.entries) { entry in
                                    VStack(alignment: .leading, spacing: 8) {
                                        Text(entry.author.first_name + " " + entry.author.last_name).font(.headline)
                                        Text("@" + entry.author.username).font(.caption).foregroundStyle(.secondary)
                                        Text(entry.text.isEmpty ? "Публикация с вложением" : entry.text)
                                        Link("Открыть запись", destination: URL(string: SocialAPI.origin + "/p/\(entry.id)")!)
                                    }.padding(.vertical, 8)
                                }
                            }
                            .navigationTitle("Рекомендации")
                            .toolbar { Button("Выйти") { client.signOut() } }
                            .task { await client.reload(music: false) }
                            .refreshable { await client.reload(music: false) }
                        }.tabItem { Label("Лента", systemImage:"newspaper") }
                        MusicView(client: client).tabItem { Label("Музыка",systemImage:"music.note") }
                        RemoteView(client: client).tabItem { Label("ТВ",systemImage:"tv") }
                    }
                } else {
                    VStack(spacing: 22) {
                        Image(systemName: "music.note.house.fill").font(.system(size: 62)).foregroundStyle(.purple)
                        Text("SocialNet").font(.largeTitle.bold())
                        Text("Лента, музыка и управление телевизором").multilineTextAlignment(.center)
                        Button(client.connecting ? "Подключение…" : "Войти через Mango ID") { client.signIn() }
                            .buttonStyle(.borderedProminent).controlSize(.large).disabled(client.connecting)
                    }.padding()
                }
            }.tint(.purple)
             .alert("SocialNet", isPresented: Binding(get: { client.message != nil },
                set: { if !$0 { client.message = nil } })) {
                 Button("Хорошо") { client.message = nil }
             } message: { Text(client.message ?? "") }
        }
    }
}

@MainActor struct Playback: View {
    let player: AVPlayer
    @State private var drag: Double?
    private func clock(_ time: Double) -> String {
        let n = Int(max(0, min(86400, time)))
        return String(format:"%d:%02d",n / 60,n % 60)
    }

    var body: some View {
        TimelineView(.periodic(from:.now,by:0.5)) { _ in
            let total = player.currentItem?.duration.seconds ?? 0
            let duration = total.isFinite ? min(86400, max(0,total)) : 0
            let elapsed = player.currentTime().seconds
            let time = elapsed.isFinite ? min(duration, max(0,elapsed)) : 0
            let stopped = player.timeControlStatus == .paused
            if player.currentItem?.status == .failed {
                Text("Трек недоступен. Выберите его снова.").foregroundStyle(.secondary)
            } else {
                HStack(spacing:12) {
                    Button {
                        if stopped {
                            if duration > 0 && time >= duration - 0.1 { player.seek(to: .zero) }
                            player.play()
                        } else { player.pause() }
                    } label: {
                        Image(systemName: stopped ? "play.circle.fill" : "pause.circle.fill")
                            .font(.largeTitle).frame(width:44,height:44)
                    }.accessibilityLabel(stopped ? "Продолжить" : "Пауза").buttonStyle(.borderless)
                    VStack {
                        Slider(value:Binding(get:{ drag ?? time },set:{ drag = $0 }),
                               in:0...max(1,duration),onEditingChanged:{ editing in
                            if !editing, let target = drag {
                                player.seek(to:CMTime(seconds:target,preferredTimescale:600))
                                drag = nil
                            }
                        }).disabled(duration <= 0).accessibilityLabel("Позиция трека")
                        HStack { Text(clock(drag ?? time)); Spacer(); Text(clock(duration)) }
                            .font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }
}

@MainActor struct MusicView: View {
    @ObservedObject var client: Client
    var body: some View {
        NavigationStack {
            List {
                if let current = client.current {
                    Section("Сейчас играет") {
                        Text(current.artist + " · " + current.title).font(.headline)
                        Playback(player:client.player).id(current.id)
                    }
                }
                Section("Каталог") {
                    if client.songs.isEmpty { Text("Нет доступных треков").foregroundStyle(.secondary) }
                    ForEach(client.songs) { song in
                        Button { client.play(song) } label: {
                            HStack {
                                Image(systemName: client.current?.id == song.id ? "waveform" : "play.circle")
                                VStack(alignment:.leading) {
                                    Text(song.title).font(.headline).foregroundStyle(.primary)
                                    Text(song.artist).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
            }.navigationTitle("Музыка")
             .task { await client.reload(music:true) }
             .refreshable { await client.reload(music:true) }
        }
    }
}

@MainActor struct RemoteView: View {
    @ObservedObject var client: Client
    @State private var code = ""
    @Environment(\.scenePhase) private var phase
    var body: some View {
        NavigationStack {
            Form {
                if let link = client.link {
                    if let status = client.status, status.confirmed {
                        Section("Телевизор подключён") {
                            if status.count > 0 {
                                Text(status.title)
                                Button(status.state == "playing" ? "Пауза" : "Продолжить") {
                                    Task { await client.command(status.state == "playing" ? "pause" : "play") }
                                }.disabled(!status.ready || client.sending)
                            }
                            if let current = client.current {
                                Button("Передать на ТВ · " + current.title) {
                                    Task { await client.command("load") }
                                }.disabled(!status.ready || client.sending)
                            } else { Text("Сначала выберите трек в разделе «Музыка».") }
                        }
                    } else {
                        Section("Сверьте эти цифры и подтвердите на ТВ") {
                            Text(link.challenge).font(.largeTitle.monospacedDigit())
                        }
                    }
                    Button("Отключить", role:.destructive) {
                        Task { await client.command("close") }
                    }.disabled(client.sending)
                } else {
                    Section("Введите шесть цифр с экрана ТВ") {
                        TextField("Код подключения",text:$code).keyboardType(.numberPad)
                            .onChange(of: code) { code = String($0.filter { $0.isASCII && $0.isNumber }.prefix(6)) }
                        Button("Подключить") {
                            let pin = code
                            code = ""
                            Task { await client.pair(pin:pin) }
                        }.disabled(code.count != 6 || client.sending)
                    }
                }
            }.navigationTitle("Телевизор")
             .task(id:phase == .active ? client.link?.controller : nil) {
                 if phase == .active { await client.pollTV() }
             }
        }
    }
}
