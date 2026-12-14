import SwiftUI

struct Flair: View {
    let profile: EchoProfile
    let isFrame: Bool
    @EnvironmentObject var look: Look
    @Environment(\.accessibilityReduceMotion) private var reduce
    var body: some View {
        let animate = !reduce && look.motion && (isFrame ? profile.frame == "halo" : profile.effect != "none")
        TimelineView(.animation(minimumInterval:1/24.0,paused:!animate)) { tick in
            let t = animate ? tick.date.timeIntervalSinceReferenceDate : 0
            let tint = Color(hex:profile.color)
            if isFrame {
                if profile.frame == "halo" {
                    Circle().stroke(AngularGradient(colors:[tint,.white,.indigo,tint],center:.center),lineWidth:3)
                        .rotationEffect(.degrees(t*36))
                } else if profile.frame == "dots" {
                    Circle().stroke(tint,style:StrokeStyle(lineWidth:3,lineCap:.round,dash:[1,6]))
                } else if profile.frame == "line" {
                    Circle().stroke(tint,lineWidth:3)
                }
            } else if profile.effect == "orbit" {
                OrbitLines()
            } else if profile.effect == "stars" {
                Canvas { ctx,size in
                    for i in 0..<34 {
                        let n = Double(i)
                        let x = CGFloat((n*0.618).truncatingRemainder(dividingBy:1))*size.width
                        let y = CGFloat((n*0.37 + t*0.035).truncatingRemainder(dividingBy:1))*size.height
                        let r = CGFloat(1.7+sin(t*1.3+n))
                        ctx.fill(Path(ellipseIn:CGRect(x:x,y:y,width:r,height:r)),with:.color(.white.opacity(0.86)))
                    }
                }
            }
        }.allowsHitTesting(false)
    }
}
