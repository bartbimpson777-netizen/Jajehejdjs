import SwiftUI

struct Welcome: View {
    @EnvironmentObject var look: Look
    @EnvironmentObject var p:Player
    @Environment(\.accessibilityReduceMotion) var reduce
    @AppStorage("echo.welcome") var finished = false
    @State private var step = 0
    @State private var spinning = false
    private let titles = ["Это Echo","Твой плеер","С чего начнём?"]
    private let notes = ["Свои плейлисты, новые релизы и музыка друзей.","Выбери вид и цвет. Всё можно изменить позже.","Слушай музыку или создай профиль, чтобы найти друзей."]
    private func finish(_ tab:Int) {
        p.tab = tab
        finished = true
    }
    var body: some View {
        VStack(spacing:18) {
            HStack {
                ForEach(0..<3) { i in
                    Capsule().fill(i <= step ? Color(hex:look.accent) : .white.opacity(0.18)).frame(width:i == step ? 30 : 8,height:7)
                }
                Spacer()
                Button("Пропустить"){finish(1)}.foregroundStyle(.secondary)
            }
            Spacer(minLength:0)
            ZStack {
                OrbitLines().opacity(0.7)
                if step == 1 {
                    ZStack {
                        if look.layout == "poster" {
                            Image("Brand").resizable().scaledToFill().frame(width:145,height:212).clipped()
                        } else if look.layout == "card" { Color(white:0.065) }
                        else { Aurora() }
                        VStack {
                            if look.layout != "poster" { Image("Brand").resizable().frame(width:116,height:116).cornerRadius(14) }
                            Spacer(minLength:8)
                            Capsule().frame(height:3)
                            HStack(spacing:16) {
                                Image(systemName:"backward.end.fill")
                                Image(systemName:"play.circle.fill").font(.title)
                                Image(systemName:"forward.end.fill")
                            }
                        }.padding(14)
                    }.frame(width:145,height:212).clipShape(RoundedRectangle(cornerRadius:20))
                } else {
                    Image("Brand").resizable().frame(width:130,height:130).clipShape(RoundedRectangle(cornerRadius:30))
                        .rotationEffect(.degrees(spinning && !reduce && look.motion ? 5 : -5))
                        .animation(.easeInOut(duration:2.4).repeatForever(autoreverses:true),value:spinning)
                }
            }.frame(maxHeight:285).id(step).transition(.scale(scale:0.9).combined(with:.opacity))
            Spacer(minLength:0)
            VStack(spacing:10){
                Text(titles[step]).font(.largeTitle.bold())
                Text(notes[step]).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }.id(step)
            if step == 1 {
                LayoutPicker()
                HStack(spacing:18){
                    ForEach(look.palettes,id:\.self) { pair in
                        Button { look.preset(pair) } label: {
                            Circle().fill(LinearGradient(colors:pair.map{Color(hex:$0)},startPoint:.topLeading,endPoint:.bottomTrailing))
                                .frame(width:38,height:38).overlay(Circle().stroke(look.accent == pair[2] ? Color.white : .clear,lineWidth:2))
                        }
                    }
                }
            }
            if step == 2 {
                Button("Войти в Echo или создать профиль") { finish(4) }
                Button("Перенести музыку") { finish(3) }
            }
            Button { if step == 2 { finish(1) } else { step += 1 } } label: {
                Text(step == 2 ? "На главную" : "Продолжить").font(.headline).frame(maxWidth:.infinity).padding().foregroundColor(.black).background(Color(hex:look.accent),in:Capsule())
            }
            if step > 0 { Button("Назад") { step -= 1 }.font(.subheadline) }
        }.buttonStyle(.plain).padding(24).background(Color(white:0.04).ignoresSafeArea())
        .animation(reduce ? nil : .spring(response:0.48,dampingFraction:0.86),value:step)
        .animation(reduce ? nil : .easeInOut,value:look.layout).onAppear { spinning = true }
    }
}

struct LayoutPicker: View {
    @EnvironmentObject var look:Look
    var body: some View {
        Picker("Вид плеера",selection:$look.layout) {
            Text("Карточка").tag("card")
            Text("Постер").tag("poster")
            Text("Градиент").tag("gradient")
        }.pickerStyle(.segmented)
    }
}
