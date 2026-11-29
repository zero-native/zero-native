// <Text> on iOS, as android/runtime's ZnRenderer.kt TEXT branch: the text (template or slot), textTransform, colour,
// size, weight, italic, letterSpacing, lineHeight, alignment, numberOfLines (with "…"), textDecorationLine with
// textDecorationStyle (solid, dashed, dotted: SwiftUI's own line patterns, where Android draws its own dashes), and
// nested <Text> spans (registry 16): one style per piece, the pieces joined by U+001F (compile.ts `textChildren`),
// static in the template or JSON in a slot when they change at runtime. A span with onPress is a link; a tap sends
// onSpanPress with its index. Inside a Pressable (a row "I agree to the terms"), a tap on a link's words goes to the
// link and a tap on the other words to the Pressable, as on Android (ZnSpanLinkBoxes).
// fontSize, lineHeight and letterSpacing may come from slots (registry 23): read here, so a change redraws this Text alone.
// The sizes follow Dynamic Type, capped by maxFontScale, and fontFamily picks the font, also per span (registry 24,
// ZnTextStyle.swift). A motion value shown as text (`v.format(...)`) is formatted from its value each frame.
// A top-level onPress / onLongPress (registry 23) makes the text a button, as Android's clickable Text: no press
// feedback, the touch area the text inside its padding, nothing under pointerEvents "none".
// selectable (registry 23, or its slot): a long press shows iOS's Copy / Share menu for the whole text (SwiftUI's
// textSelection, as React Native on iOS). A Text with onPress / onLongPress keeps its own taps (no menu).
// adjustsFontSizeToFit with numberOfLines (registry 23): the text shrinks to fit its box in those lines, down to
// minimumFontScale (0.5 when not written, kept within 0.01...1), then ends in "…", as Android's TextAutoSize.
// iOS differences: includeFontPadding is Android-only (ignored). lineHeight adds the difference to the font's own
// line height as line spacing (RN on iOS places the extra space differently: above each line), so N lines are the
// font's height + (N - 1) × lineHeight, as Compose's trimmed default; a lineHeight below the font's own is ignored
// (Android tightens the lines: SwiftUI's lineSpacing can't go below 0, and iOS 26's exact lineHeight cut the last
// line's descenders off, 2026-11-24). letterSpacing is drawn as Android's, half on each side of each letter
// (znLetterSpacingEnds), so spaced labels stay centred. selectable copies the whole text: SwiftUI's Text can't select
// a range on iOS (Android shows handles for a range). Auto-fit shrinks smoothly, not in Android's 0.5 sp steps.
import SwiftUI
import UIKit

/// One span's style (parseSpans in ZnTemplate.kt). Absent values: the parent's.
struct ZnSpan: Equatable {
    var color: Color?
    var fontSize: CGFloat?
    var fontWeight: Int?
    var italic: Bool?
    var decorationLine: Int?
    var letterSpacing: CGFloat?
    var background: Color?
    var pressable = false
    /// The span's own fontFamily (an app font, a system name); nil: the parent's.
    var fontFamily: String?

    static func parse(_ json: String) -> [ZnSpan]? {
        guard let data = json.data(using: .utf8),
              let list = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { return nil }
        return list.map { o in
            func num(_ k: String) -> Double? { (o[k] as? NSNumber)?.doubleValue }
            func argb(_ k: String) -> Color? { num(k).flatMap { znColor(.number($0)) } }
            return ZnSpan(color: argb("color"), fontSize: num("fontSize").map { CGFloat($0) },
                          fontWeight: num("fontWeight").map { Int($0) },
                          italic: num("fontStyle").map { Int($0) == Registry.FontStyle.italic },
                          decorationLine: num("textDecorationLine").map { Int($0) },
                          letterSpacing: num("letterSpacing").map { CGFloat($0) }, background: argb("backgroundColor"),
                          pressable: num("p") == 1, fontFamily: (o["fontFamily"] as? String).flatMap { $0.isEmpty ? nil : $0 })
        }
    }
}

struct ZnTextView: View {
    let ctx: ZnContext
    let s: ZnNodeSpec
    let inst: ZnInstance
    /// The phone's text size (Dynamic Type): read here, so a change in Settings redraws the text at once.
    @Environment(\.dynamicTypeSize) private var typeSize
    /// A Pressable around it reads this text itself (ZnAccessibility.swift): VoiceOver skips it here.
    @Environment(\.znA11yMerged) private var merged

    var body: some View {
        let _ = ZnDebug.hit(name: "TextLeaf", inst: inst, node: s.index)
        let value = znTextNow(s, inst)
        let color = s.colorSlot >= 0 ? (znColor(inst.slot(s.colorSlot).value) ?? .black) : (s.color ?? .black)
        let spans = s.spansSlot >= 0 ? inst.slot(s.spansSlot).value.string.flatMap(ZnSpan.parse) : s.spans
        // Sizes scaled by the phone's text size and capped by maxFontScale (Android: sp × fontScaleCap), spans too.
        let k = s.textScale(typeSize)
        let size = max(s.fontSizeNow(inst), 0) * k
        // The UIKit font only for lineHeight (its natural line height); the text's fonts come from znFont.
        let extra = s.lineHeightNow(inst).map {
            max($0 * k - znUIFont(s.fontFamily, size: size, weight: s.fontWeight, italic: s.italic).lineHeight, 0)
        } ?? 0
        let selectable = s.selectableSlot >= 0 ? inst.slot(s.selectableSlot).value == .bool(true) : s.selectable
        // numberOfLines={0} is React Native's "no limit" (SwiftUI's lineLimit(0) showed one line and "…").
        let maxLines = znTextLineLimit(s.maxLines)
        // Auto-fit only with numberOfLines, as Android (without a line limit there is nothing to fit to).
        let minScale = znTextMinScale(autoFit: s.adjustsFontSizeToFit, maxLines: maxLines, minimumFontScale: s.minimumFontScale)
        let kern = s.letterSpacingNow(inst).map { $0 * k }
        var text = attributed(value, spans: spans, color: color, size: size, kern: kern, k: k)
        let pads = znLetterSpacingEnds(&text)
        // Span links in a Text that takes no taps itself: where their words are, so a Pressable around it leaves those
        // taps to them (from the template, so the branch never changes).
        let linkBoxes = s.onSpanPress != 0 && s.onPress == 0 && s.onLongPress == 0
        Text(text)
            .multilineTextAlignment(s.textAlign == Registry.TextAlign.center ? .center
                                    : s.textAlign == Registry.TextAlign.end ? .trailing : .leading)
            .lineLimit(maxLines)
            .minimumScaleFactor(minScale)
            .truncationMode(.tail)
            .lineSpacing(extra)
            .background {
                if linkBoxes {
                    ZnSpanLinkBoxes(text: linkLayout(value, spans: spans, size: size, kern: kern, k: k),
                                    align: s.textAlign == Registry.TextAlign.center ? .center
                                        : s.textAlign == Registry.TextAlign.end ? .trailing : .leading,
                                    lineSpacing: extra, maxLines: maxLines, key: ZnFieldFocus.key(inst, s.index))
                    // Out of SwiftUI's accessibility tree too (the UIKit flags alone left an empty element there with
                    // the Text's testID, and one per link piece).
                    .accessibilityHidden(true)
                }
            }
            .padding(.leading, pads.lead)
            .padding(.trailing, pads.trail)
            .modifier(ZnTextSelect(on: selectable && s.onPress == 0 && s.onLongPress == 0))
            .modifier(ZnTextPress(ctx: ctx, s: s, inst: inst, selectable: selectable))
            .accessibilityHidden(merged && s.isMergedText)
    }

    private func pattern(_ style: Int) -> Text.LineStyle.Pattern {
        switch style {
        case Registry.TextDecorationStyle.dashed: return .dash
        case Registry.TextDecorationStyle.dotted: return .dot
        default: return .solid
        }
    }

    /// The text with the node's style, then each span's on its piece. [size] and [kern] are scaled already; a span's
    /// own size and spacing are scaled by [k] here.
    private func attributed(_ text: String, spans: [ZnSpan]?, color: Color, size: CGFloat, kern: CGFloat?,
                            k: CGFloat) -> AttributedString {
        func style(_ a: inout AttributedString, family: String?, size: CGFloat, weight: Int?, italic: Bool, line: Int,
                   kern: CGFloat?, color: Color, background: Color?) {
            a.font = znFont(family, size: size, weight: weight, italic: italic)
            a.foregroundColor = color
            if let kern { a.kern = kern }
            if let background { a.backgroundColor = background }
            let p = pattern(s.decorationStyle)
            if line == Registry.TextDecorationLine.underline { a.underlineStyle = Text.LineStyle(pattern: p, color: color) }
            if line == Registry.TextDecorationLine.lineThrough { a.strikethroughStyle = Text.LineStyle(pattern: p, color: color) }
        }
        guard let spans else {
            var a = AttributedString(text)
            style(&a, family: s.fontFamily, size: size, weight: s.fontWeight, italic: s.italic, line: s.decorationLine,
                  kern: kern, color: color, background: nil)
            return a
        }
        var out = AttributedString()
        for (i, piece) in text.split(separator: "\u{1F}", omittingEmptySubsequences: false).enumerated() {
            let sp = i < spans.count ? spans[i] : ZnSpan()
            var a = AttributedString(String(piece))
            style(&a, family: sp.fontFamily ?? s.fontFamily, size: sp.fontSize.map { max($0, 0) * k } ?? size,
                  weight: sp.fontWeight ?? s.fontWeight, italic: sp.italic ?? s.italic,
                  line: sp.decorationLine ?? s.decorationLine, kern: sp.letterSpacing.map { $0 * k } ?? kern,
                  color: sp.color ?? color, background: sp.background)
            if sp.pressable { a.link = URL(string: "zn-span:\(i)") }
            out += a
        }
        return out
    }

    /// The same text for TextKit (ZnSpanLinkBoxes): each piece's UIKit font and letter spacing, a link's characters
    /// marked with its span index. Nil without a link.
    private func linkLayout(_ text: String, spans: [ZnSpan]?, size: CGFloat, kern: CGFloat?, k: CGFloat) -> NSAttributedString? {
        guard let spans, spans.contains(where: \.pressable) else { return nil }
        let out = NSMutableAttributedString()
        for (i, piece) in text.split(separator: "\u{1F}", omittingEmptySubsequences: false).enumerated() {
            let sp = i < spans.count ? spans[i] : ZnSpan()
            var attrs: [NSAttributedString.Key: Any] = [
                .font: znUIFont(sp.fontFamily ?? s.fontFamily, size: sp.fontSize.map { max($0, 0) * k } ?? size,
                                weight: sp.fontWeight ?? s.fontWeight, italic: sp.italic ?? s.italic),
            ]
            if let kern = sp.letterSpacing.map({ $0 * k }) ?? kern { attrs[.kern] = kern }
            if sp.pressable { attrs[znSpanLinkKey] = i }
            out.append(NSAttributedString(string: String(piece), attributes: attrs))
        }
        return out
    }
}

/// Where a Text's span links are drawn, for the Pressable around it (ZnTouchControl.hitTest): an empty UIView behind
/// the Text with one empty subview over each link's words on each line (ZnTextLinkRects.swift), each a box in
/// ZnFieldFocus ("link:" keys), as a TextField's. A tap in one is left to the Text, whose link sends onSpanPress; a tap
/// on the other words stays with the Pressable (its press look, onPressIn, onPress, onLongPress), as on Android, where
/// each link takes the taps on its own lines. Outside a Pressable nothing reads them: the links work as before. Hidden
/// under pointerEvents "none" and on a hidden tab, as the other boxes. Not in the accessibility tree: VoiceOver reads
/// the Text's links from the Text.
struct ZnSpanLinkBoxes: UIViewRepresentable {
    /// ZnTextView.linkLayout's text; nil: no link now (spans from a slot can change).
    let text: NSAttributedString?
    let align: ZnSpanLinkAlign
    let lineSpacing: CGFloat
    let maxLines: Int?
    let key: String

    func makeUIView(context: Context) -> ZnSpanLinkBoxView {
        let v = ZnSpanLinkBoxView()
        v.isUserInteractionEnabled = false
        v.accessibilityElementsHidden = true
        return v
    }

    func updateUIView(_ v: ZnSpanLinkBoxView, context: Context) {
        let env = context.environment
        let laid = text.map { znSpanLinkParagraphs($0, align: align, rtl: env.layoutDirection == .rightToLeft, lineSpacing: lineSpacing) }
        v.update(text: laid, maxLines: maxLines, key: key, hidden: env.znTouchOff || env.znInHiddenTab,
                 ancestors: env.znPressAncestors)
    }
}

/// ZnSpanLinkBoxes' view: lays the text out again when it or the Text's size changes, and keeps one box per link piece.
final class ZnSpanLinkBoxView: UIView {
    private var text: NSAttributedString?
    private var maxLines: Int?
    private var key = ""
    private var off = false
    private var ancestors: [ObjectIdentifier] = []
    private var pieces: [UIView] = []
    private var laidWidth: CGFloat = -1

    // Only places: never an accessibility element, nor its pieces (VoiceOver reads the links from the Text).
    override var isAccessibilityElement: Bool { get { false } set {} }
    override var accessibilityElementsHidden: Bool { get { true } set {} }
    override var accessibilityElements: [Any]? { get { [] } set {} }
    override func accessibilityElementCount() -> Int { 0 }

    func update(text: NSAttributedString?, maxLines: Int?, key: String, hidden: Bool, ancestors: [ObjectIdentifier]) {
        let changed = text != self.text || maxLines != self.maxLines
        let moved = key != self.key || ancestors != self.ancestors
        self.text = text
        self.maxLines = maxLines
        self.key = key
        self.ancestors = ancestors
        if hidden != off {
            off = hidden
            for p in pieces { p.isHidden = hidden }
        }
        if changed {
            laidWidth = -1
            setNeedsLayout()
        } else if moved {
            register()
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard bounds.width != laidWidth else { return }
        laidWidth = bounds.width
        let rects = text.map { znSpanLinkRects($0, width: bounds.width, maxLines: maxLines) } ?? []
        while pieces.count < rects.count {
            let p = UIView()
            p.isUserInteractionEnabled = false
            p.accessibilityElementsHidden = true
            p.isHidden = off
            addSubview(p)
            pieces.append(p)
        }
        while pieces.count > rects.count { pieces.removeLast().removeFromSuperview() }
        for (p, r) in zip(pieces, rects) { p.frame = r.rect }
        register()
    }

    /// Each piece under its own key; a piece taken away is gone from ZnFieldFocus with its view (a weak entry).
    private func register() {
        for (i, p) in pieces.enumerated() { ZnFieldFocus.registerBox(p, "link:\(key):\(i)", ancestors: ancestors) }
    }
}

/// letterSpacing as Android draws it: half the spacing before each letter and half after (Minikin), so a spaced label
/// stays centred in its pill. iOS's kern puts all of it after each letter, the last one too, so centred text sat half a
/// spacing to the left. The kerns to change and the Text's padding (half the spacing on each side, so it is as wide as
/// before) are znLetterSpacingPlan's (ZnFontRules.swift, checked on the Mac in ios/tests/text). Linear in the text's
/// length: one walk along the characters, and the changed letters set in one new string made of the old one's pieces.
/// Returns the padding for the start and the end.
func znLetterSpacingEnds(_ a: inout AttributedString) -> (lead: CGFloat, trail: CGFloat) {
    // Most Texts have no letterSpacing: nothing to do (one look along the runs).
    guard a.runs.contains(where: { ($0.kern ?? 0) > 0 }) else { return (0, 0) }
    // Each character's start, kern and kind, read once (the runs are walked beside the characters).
    var starts: [AttributedString.Index] = [], kerns: [CGFloat] = [], spaces: [Bool] = [], breaks: [Bool] = []
    var runs = a.runs.makeIterator()
    var run = runs.next()
    var i = a.startIndex
    while i < a.endIndex {
        while let r = run, r.range.upperBound <= i { run = runs.next() }
        let ch = a.characters[i]
        starts.append(i)
        kerns.append(run?.kern ?? 0)
        spaces.append(ch.isWhitespace)
        breaks.append(ch.isNewline)
        i = a.characters.index(after: i)
    }
    let plan = znLetterSpacingPlan(kerns: kerns, spaces: spaces, breaks: breaks)
    guard !plan.changes.isEmpty else { return (plan.lead, plan.trail) }
    // The old string isn't changed while it is read, so its indices stay good.
    var out = AttributedString()
    var from = a.startIndex
    for c in plan.changes {
        let at = starts[c.at], end = c.at + 1 < starts.count ? starts[c.at + 1] : a.endIndex
        out.append(a[from..<at])
        var one = AttributedString(a[at..<end])
        one.kern = c.kern
        out.append(one)
        from = end
    }
    out.append(a[from..<a.endIndex])
    a = out
    return (plan.lead, plan.trail)
}

/// A Text slot's string as shown. A motion value shown as text (`v.format(...)`, "\u{0}f<id>|<format>") is its number
/// now, formatted (ZnMotionEngine.text): only this Text reads the value, so only it draws again as the value moves. A
/// disposed value keeps its last number (a leaving screen's counter); one not made yet shows nothing, never the
/// control characters.
@MainActor func znTextShown(_ v: ZnValue) -> String {
    if case .string(let raw) = v, raw.hasPrefix(ZnMotionEngine.textPrefix) { return ZnMotionEngine.shared.text(raw) ?? "" }
    return znDisplay(v)
}

/// selectable: iOS's long-press Copy / Share menu. A branch, not a value: the two TextSelectability types differ.
struct ZnTextSelect: ViewModifier {
    let on: Bool

    func body(content: Content) -> some View {
        if on { content.textSelection(.enabled) } else { content }
    }
}

/// A span link's tap: zn-span:<index> sends onSpanPress with the index; [fired] runs after it.
@MainActor
func znSpanLinks(_ ctx: ZnContext, _ s: ZnNodeSpec, _ inst: ZnInstance, fired: @escaping () -> Void = {}) -> OpenURLAction {
    OpenURLAction { url in
        guard url.scheme == "zn-span", let i = Int(url.absoluteString.dropFirst("zn-span:".count)) else {
            return .systemAction
        }
        fired()
        if s.onSpanPress != 0 { ctx.send(inst.id, s.onSpanPress, .number(Double(i))) }
        return .handled
    }
}

/// A top-level onPress / onLongPress on a Text (ZnRenderer.kt TEXT: clickable / combinedClickable, no indication,
/// Role.Button). The UIKit touch view a Pressable uses, over the text: a tap sends onPress, a hold of 0.5 s onLongPress
/// (then no onPress), a scroll cancels; inside a Pressable the text's own taps win, as Android's innermost clickable.
/// A Text whose spans are links keeps SwiftUI's taps instead (a touch view over it would take the links' taps): a tap
/// sends onPress unless a link just fired. A Text with neither takes no taps, so a tap goes through to what is under it,
/// as on Android; its span links take theirs (inside a Pressable too: ZnSpanLinkBoxes).
/// The press state is made only for a Text with a handler (in ZnTextTouch / ZnTextLinkPress): most Texts have none,
/// and a @State's first value is built again every time the parent's body runs.
struct ZnTextPress: ViewModifier {
    let ctx: ZnContext
    let s: ZnNodeSpec
    let inst: ZnInstance
    /// A selectable Text takes touches (its long press shows the Copy menu).
    var selectable = false

    func body(content: Content) -> some View {
        // Which branch never changes for a node: its events are in the template.
        if s.onPress == 0 && s.onLongPress == 0 {
            content.environment(\.openURL, znSpanLinks(ctx, s, inst)).allowsHitTesting(s.onSpanPress != 0 || selectable)
        } else if s.onSpanPress != 0 {
            content.modifier(ZnTextLinkPress(ctx: ctx, s: s, inst: inst))
        } else {
            content.modifier(ZnTextTouch(ctx: ctx, s: s, inst: inst))
        }
    }
}

/// onLongPress is there and JS still has a handler (the hasLongPress slot), as ZnTouchTarget's.
@MainActor
private func znTextLongPressOn(_ s: ZnNodeSpec, _ inst: ZnInstance) -> Bool {
    s.onLongPress != 0 && (s.hasLongPressSlot < 0 || inst.slot(s.hasLongPressSlot).value != .bool(false))
}

/// A tappable Text without links: ZnTouchControl over it, as a Pressable's (no press feedback).
struct ZnTextTouch: ViewModifier {
    let ctx: ZnContext
    let s: ZnNodeSpec
    let inst: ZnInstance
    @State private var press = ZnPressState()

    func body(content: Content) -> some View {
        content
            .overlay(ZnTouchTarget(ctx: ctx, s: s, inst: inst, state: press, disabled: false))
            // One element with the touch view: alone, the touch view was a second one with the testID and no label (an
            // empty "link" for VoiceOver, and UI tests found it before the text; 2026-11-24).
            .accessibilityElement(children: .combine)
            .modifier(ZnTextButtonA11y(ctx: ctx, s: s, inst: inst, longPress: znTextLongPressOn(s, inst)))
    }
}

/// When the Text's last span link fired, so a tap that came with it doesn't also send onPress, and whether the touch
/// now down was a long press.
@MainActor
final class ZnTextLinkTaps {
    var lastLinkAt: CFTimeInterval = 0
    var longFired = false
}

/// A tappable Text with span links: SwiftUI's tap and long press, so the links keep their taps. Inside a Pressable it
/// takes its own taps, as Android's innermost clickable: its frame is a box the Pressable's touch view leaves to it
/// (ZnFieldFocus.boxes, as a TextField's).
struct ZnTextLinkPress: ViewModifier {
    let ctx: ZnContext
    let s: ZnNodeSpec
    let inst: ZnInstance
    @State private var taps = ZnTextLinkTaps()
    @Environment(\.znTouchOff) private var touchOff
    @Environment(\.znReorderRow) private var reorderRow

    func body(content: Content) -> some View {
        // In a row of a reorderable List the long press picks the row up (decision 7, ZnListReorder.swift).
        let longPressOn = !reorderRow && znTextLongPressOn(s, inst)
        content
            .environment(\.openURL, znSpanLinks(ctx, s, inst) { taps.lastLinkAt = CACurrentMediaTime() })
            .simultaneousGesture(LongPressGesture(minimumDuration: 0.5)
                // A new touch: a hold that ended with no tap (the finger moved away) no longer counts.
                .onChanged { _ in taps.longFired = false }
                .onEnded { _ in
                    guard !touchOff, longPressOn else { return }
                    taps.longFired = true
                    ctx.send(inst.id, s.onLongPress, .none)
                })
            .simultaneousGesture(TapGesture().onEnded {
                // After this run of the main loop, so a link's openURL (it fires on the same touch) is seen first.
                DispatchQueue.main.async {
                    defer { taps.longFired = false }
                    guard !touchOff, !taps.longFired, s.onPress != 0,
                          CACurrentMediaTime() - taps.lastLinkAt > 0.15 else { return }
                    ctx.send(inst.id, s.onPress, .none)
                }
            })
            .background(ZnFieldBoxMarker(key: "text:" + ZnFieldFocus.key(inst, s.index), off: touchOff))
            .modifier(ZnTextButtonA11y(ctx: ctx, s: s, inst: inst, longPress: longPressOn))
    }
}

/// A tappable Text reads as a button; VoiceOver's double tap sends onPress, and a "Long press" action (only on a Text
/// with onLongPress) sends onLongPress. Another accessibilityRole ("link", "none", ...) takes the button and the static
/// text off, as a Pressable's (ZnPressA11y; Android keeps Role.Button, A50): ZnA11y adds the role's own trait (a "link" read
/// as a link, not a text with a link trait: UI tests find it in app.links, as a Pressable's).
struct ZnTextButtonA11y: ViewModifier {
    let ctx: ZnContext
    let s: ZnNodeSpec
    let inst: ZnInstance
    let longPress: Bool
    @Environment(\.znReorderRow) private var reorderRow

    func body(content: Content) -> some View {
        let role = s.accessibilityRole
        let button = content
            .accessibilityAction { if s.onPress != 0 { ctx.send(inst.id, s.onPress, .none) } }
            .accessibilityAddTraits(role < 0 || role == Registry.AccessibilityRole.button ? .isButton : [])
            .accessibilityRemoveTraits(role < 0 || role == Registry.AccessibilityRole.button ? [] : [.isButton, .isStaticText])
        // On the template's onLongPress, so the branch never changes; [longPress] says JS still has a handler. None in
        // a row of a reorderable List (decision 7: VoiceOver's drag actions move the row there).
        if s.onLongPress != 0 && !reorderRow {
            button.accessibilityAction(named: Text("Long press")) { if longPress { ctx.send(inst.id, s.onLongPress, .none) } }
        } else {
            button
        }
    }
}
