// <Sheet> on iOS, both ways (i.1c). Contract, as android/runtime's ZnSheet.kt: `visible` is a JS slot and native never
// writes it; a drag-down (or a tap outside) sends onDismiss, and JS decides: visible false → the sheet goes, true →
// it stays. Detents "content" (its content's height), "half", "full"; the first is where it opens. A drag that comes
// to rest on another detent sends onDetentChange with its name (not on open, close, or a spring back to the same one).
// The sheet card is the Sheet's backgroundColor (white when not written) with its borderRadius on the top corners
// (iOS's 10 pt when not written; Android's default is 24 dp). The content inside paints the same style again, so a
// see-through backgroundColor looks more solid below the grabber band. Android no longer does (A29, 2026-11-28): its
// content box leaves out a static backgroundColor, so the card is one even tint there. Logged in
// docs/guides/platform-differences.md until iOS does the same.
//
// UIKit variant: our own sheet in a layer over the full screen (ZnSheetLayer, as Android's), not
// UISheetPresentationController, whose dismiss blocks every touch for ~0.3 s (2026-11-12). The layer sits in ZnPopups'
// box (not presented): it opens and closes alone, and goes with its screen at the nav step (finding 20, 2026-11-18).
// SwiftUI variant: .sheet(isPresented:) + presentationDetents. SwiftUI has no "attempted to dismiss" callback: the
// sheet is already gone when the binding's setter tells us, so JS can't keep it (it would come back up).
import SwiftUI
import UIKit

struct ZnSheetHost: View {
    let ctx: ZnContext
    let t: ZnTemplate
    let inst: ZnInstance
    let s: ZnNodeSpec

    var body: some View {
        let visible = s.visibleSlot >= 0 ? inst.slot(s.visibleSlot).value == .bool(true) : s.visible
        // The whole card's colour, read here so a change (scheme() on a light/dark switch, a signal) redraws it.
        let background = s.sheetBackground(inst)
        switch ZnImpl.sheet {
        case .swiftUI:
            Color.clear.frame(width: 0, height: 0)
                .sheet(isPresented: Binding(get: { visible }, set: { shown in
                    if !shown, s.onDismiss != 0 { ctx.send(inst.id, s.onDismiss, .none) }
                })) {
                    ZnSheetSwiftUIBody(ctx: ctx, t: t, inst: inst, s: s)
                        .presentationBackground(background ?? .white)
                        .presentationCornerRadius(s.radius > 0 ? s.radius : nil)
                }
        case .uiKit:
            // `motion={m}`: read here (a miss redraws when JS's element arrives), given to the sheet for m.progress.
            ZnSheetPresenter(ctx: ctx, t: t, inst: inst, s: s, visible: visible, background: background.map(UIColor.init),
                             element: s.motionSlot >= 0 ? s.elementNow(inst) : nil)
                .frame(width: 0, height: 0)
        }
    }
}

extension ZnNodeSpec {
    /// A Sheet's card colour: its backgroundColor slot's value when it has one (scheme(light, dark), a signal), else the
    /// fixed backgroundColor; nil is white. The whole card, the grabber's row and the room under the content too, not
    /// only the content (a dark scheme() sheet had a white strip on top; as android/runtime's ZnSheet.kt, a621f35).
    @MainActor func sheetBackground(_ inst: ZnInstance) -> Color? {
        guard backgroundSlot >= 0 else { return background }
        return znColor(inst.slot(backgroundSlot).value) ?? background
    }
}

/// The sheet's own content: the Sheet node drawn as a Column (its style: padding, gap), full width.
struct ZnSheetContent: View {
    let ctx: ZnContext
    let t: ZnTemplate
    let inst: ZnInstance
    let s: ZnNodeSpec
    /// UIKit variant: its height whenever it changes, so the "content" detent follows the content (text set after the
    /// sheet opened, a row added; ZeroBill's scanner sheets get their title and text after they open, 2026-11-09).
    var onHeight: ((CGFloat) -> Void)? = nil
    /// UIKit variant: the screen's environment, which a hosting controller doesn't get (its own SwiftUI tree): the
    /// entry (impressions inside count under the screen, as Android's), a hidden tab, pointerEvents "none" around it.
    var env: ZnHostedEnvBox? = nil

    var body: some View {
        if let onHeight {
            if s.detents.contains("content") {
                // Measured: as tall as it wants (the "content" detent is that), at the top of the sheet's area.
                node(fillHeight: false)
                    .fixedSize(horizontal: false, vertical: true)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { onHeight($0) }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            } else {
                // Half / full only: the sheet's height (as Android), so a list inside (flex: 1) fills it. Measured at
                // its own height, a List had none and the sheet showed blank (2026-11-12).
                node(fillHeight: true).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            }
        } else {
            node(fillHeight: false)
        }
    }

    @ViewBuilder private func node(fillHeight: Bool) -> some View {
        let v = ZnNodeView(ctx: ctx, t: t, inst: inst, n: s.index, outer: ZnOuter(fillWidth: true, fillHeight: fillHeight),
                           definiteWidth: true, sheetBody: true)
            .padding(.top, 20)  // room for the grabber
        if let env { ZnHostedEnvView(box: env) { v } } else { v }
    }
}

// MARK: - SwiftUI

struct ZnSheetSwiftUIBody: View {
    let ctx: ZnContext
    let t: ZnTemplate
    let inst: ZnInstance
    let s: ZnNodeSpec
    @State private var height: CGFloat = 300
    /// The detent it rests on, by name ("content", "half", "full").
    @State private var detent: String?

    var body: some View {
        let first = s.detents.first ?? "content"
        ZnSheetContent(ctx: ctx, t: t, inst: inst, s: s)
            .fixedSize(horizontal: false, vertical: true)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
            .presentationDetents(Set(s.detents.map(presentation)), selection: Binding(
                get: { presentation(detent ?? first) },
                set: { d in
                    let name = d == .medium ? "half" : d == .large ? "full" : "content"
                    guard name != (detent ?? first) else { return }
                    detent = name
                    if s.onDetentChange != 0 { ctx.send(inst.id, s.onDetentChange, .string(name)) }
                }))
            .presentationDragIndicator(.visible)
            .interactiveDismissDisabled(!s.dismissible)
    }

    private func presentation(_ d: String) -> PresentationDetent {
        switch d {
        case "half": return .medium
        case "full": return .large
        default: return .height(height)
        }
    }
}

// MARK: - UIKit

struct ZnSheetPresenter: UIViewControllerRepresentable {
    let ctx: ZnContext
    let t: ZnTemplate
    let inst: ZnInstance
    let s: ZnNodeSpec
    let visible: Bool
    /// The card's colour (ZnNodeSpec.sheetBackground): set again on an open sheet when it changes.
    var background: UIColor? = nil
    var element: ZnElementMotion? = nil

    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeUIViewController(context: Context) -> UIViewController { UIViewController() }

    func updateUIViewController(_ host: UIViewController, context: Context) {
        let c = context.coordinator
        c.sheet?.element = element
        c.sheet?.setBackground(background)
        c.onAttempt = { [ctx, inst, s] in if s.onDismiss != 0 { ctx.send(inst.id, s.onDismiss, .none) } }
        c.onDetent = { [ctx, inst, s] d in if s.onDetentChange != 0 { ctx.send(inst.id, s.onDetentChange, .string(d)) } }
        // The screen's environment, for the sheet's own SwiftUI tree (a new value redraws what reads it).
        var env = ZnHostedEnv(context.environment)
        env.gestureDepth = 0  // the sheet's gestures have their own hub
        env.pressAncestors = []  // and its Pressables aren't inside the one around the Sheet (a new layer, as Android's dialog)
        if c.env.env != env { c.env.env = env }
        if visible, c.sheet == nil {
            let layer = ZnSheetLayer(detents: s.detents, dismissible: s.dismissible,
                                     background: background, radius: s.radius)
            layer.content = UIHostingController(rootView: ZnSheetContent(ctx: ctx, t: t, inst: inst, s: s, onHeight: { [weak layer] h in
                layer?.contentHeight(h)
            }, env: c.env))
            layer.onAttempt = { [weak c] in c?.onAttempt() }
            layer.onDetentChange = { [weak c] d in c?.onDetent(d) }
            layer.element = element
            c.sheet = layer
            // animateIn={false}: already at rest, no slide-up or dimming fade (a sheet that is part of a restored
            // screen). Read now, when it opens; later opens read it again.
            let animated = s.animateInSlot >= 0 ? inst.slot(s.animateInSlot).value != .bool(false) : s.animateIn
            layer.atRestOnOpen = !animated
            // Added now, in this update (a close in a later one finds it); it slides up a turn later. A layer that
            // isn't opened (its screen has left) stays in c.sheet, so later updates don't try again.
            let key = ZnPopups.Key(entry: znScreenEntry(inst), node: inst.id, index: s.index)
            print("zn t=\(ZnDebug.ms()) sheet: open \(key)\(animated ? "" : " (animateIn false: at rest)")")
            ZnPopups.shared.open(layer, key: key)
        } else if !visible, let sheet = c.sheet {
            c.sheet = nil
            // In the same batch as a stack change (pick an app → receipt), or while the runtime is replaced: at once,
            // no slide down over the navigation transition (2026-11-08) or over the OTA cover.
            let animated = Self.leavesAnimated
            print("zn t=\(ZnDebug.ms()) sheet: dismiss (JS set visible false\(animated ? "" : ", with a stack change: no animation"))")
            ZnPopups.shared.close(sheet, animated: animated, why: "JS set visible false")
        }
    }

    static func dismantleUIViewController(_ host: UIViewController, coordinator: Coordinator) {
        // The Sheet's node left the tree while open: a {cond && <Sheet/>} turned false, or the error screen took its
        // screen's place. The layer goes with it (review finding 4). A screen that left the stack closed its layers
        // at the nav step already (ZnApp): then this finds nothing to close. No onDismiss: the node is gone.
        coordinator.onAttempt = {}
        coordinator.onDetent = { _ in }
        guard let sheet = coordinator.sheet else { return }
        coordinator.sheet = nil
        sheet.nodeGone = true
        ZnPopups.shared.close(sheet, animated: Self.leavesAnimated, why: "its node left the screen")
    }

    /// A sheet whose node left closes without its slide-down picture with a stack change, and while the runtime is
    /// replaced (an OTA apply or rollback): ZnOta's cover hides that swap, and the picture is drawn over it (it was,
    /// for 0.3 s: 2026-11-18 review of ca3734d).
    @MainActor static var leavesAnimated: Bool { !ZnApp.shared.batchChangesStack && !ZnApp.shared.restarting }

    @MainActor final class Coordinator {
        var sheet: ZnSheetLayer?
        let env = ZnHostedEnvBox()
        var onAttempt: () -> Void = {}
        var onDetent: (String) -> Void = { _ in }
    }
}

/// The UIKit variant's sheet: a layer over the full screen, in ZnPopups' box (as ZnModal), in which we draw the dim and
/// the sheet and run its drag, detents and slides ourselves, as android/runtime's ZnSheet.kt does.
///
/// Not UISheetPresentationController: while it dismisses, UIKit sends no touch to any window of the app for ~0.3 s,
/// even with dismiss(animated: false) (2026-11-12, a test window over the app got none either), so the first tap after
/// "Continue" was lost (ZeroBill's keypad after the offers sheet). The rule both OSes keep: once a sheet starts closing,
/// the screen below takes the next tap at once, and onDismiss is sent once per close.
/// - A drag-down, a fling or a tap outside sends onDismiss and slides the sheet down, taking no touches; if JS keeps
///   `visible` true, it comes back up after `keepOpen` (Android's KEEP_OPEN_MS). Not dismissible: it springs back.
/// - JS closes it: it leaves the screen at once and a picture of it slides down, taking no touches (in the user's close,
///   already sliding down, that slide goes on and it leaves at its end).
/// - Looks as UIKit's sheet did on iOS 18: dim black 12%, corners 10 pt, a 36 x 5 grabber 5 pt from the top. The
///   Sheet's backgroundColor and borderRadius, when written, colour the card and round its top corners.
final class ZnSheetLayer: UIViewController, UIGestureRecognizerDelegate {
    static let dimAlpha: CGFloat = 0.12
    static let keepOpen = 0.4
    /// pt/s: a faster release is a fling (to the next detent; 1.5x down: a close).
    static let fling: CGFloat = 500

    let detents: [String]
    let dismissible: Bool
    var content: UIHostingController<ZnSheetContent>!
    /// Sends onDismiss (the user asked to close).
    var onAttempt: () -> Void = {}
    /// Sends onDetentChange: a drag came to rest on another detent.
    var onDetentChange: (String) -> Void = { _ in }
    private var background: UIColor?
    private let radius: CGFloat
    var atRestOnOpen = false
    private(set) var closed = false
    /// shown() came before the view had its size: the first real layout slides it up.
    private var waitsToOpen = false
    /// The user asked to close and JS hasn't answered yet.
    private var dismissing = false
    /// JS closed it while the user's close slid it down: it leaves the box when that slide ends.
    private var leaveWhenDown: (() -> Void)?
    /// It closes because its node left the tree (a {cond && <Sheet/>} turned false), not because JS set `visible` false.
    var nodeGone = false
    private var dragging = false
    private var moved = false
    private var open = false
    private var detent: String
    private var contentH: CGFloat = 0
    /// The sheet's top edge, in the view.
    private var top: CGFloat = 0
    private var keyboard: CGFloat = 0
    private var laidOut: [CGFloat] = []
    private var lastY: CGFloat = 0
    private weak var scroll: UIScrollView?
    /// The sheet moved in this drag: the list under the finger stays still for the rest of it.
    private var holdList = false
    private let dim = UIView(), card = UIView(), grabber = UIView()

    init(detents: [String], dismissible: Bool, background: UIColor? = nil, radius: CGFloat = 0) {
        self.detents = detents.isEmpty ? ["content"] : detents
        self.dismissible = dismissible
        self.background = background
        self.radius = radius
        detent = self.detents[0]
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    /// The card's colour changed while it is open (the backgroundColor slot: scheme() on a light/dark switch, a signal).
    func setBackground(_ color: UIColor?) {
        guard color != background else { return }
        background = color
        if isViewLoaded { card.backgroundColor = color ?? .white }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.accessibilityViewIsModal = true
        dim.backgroundColor = .black
        dim.alpha = 0
        dim.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapOutside)))
        view.addSubview(dim)
        card.backgroundColor = background ?? .white
        card.layer.cornerRadius = radius > 0 ? radius : 10
        card.layer.cornerCurve = .continuous
        card.layer.maskedCorners = [.layerMinXMinYCorner, .layerMaxXMinYCorner]
        card.clipsToBounds = true
        view.addSubview(card)
        // The content sees no safe area and no keyboard: the sheet keeps it clear of the home indicator and lifts it
        // over the keyboard, and a drag doesn't lay it out again.
        content.safeAreaRegions = []
        content.view.backgroundColor = .clear
        addChild(content)
        card.addSubview(content.view)
        content.didMove(toParent: self)
        grabber.backgroundColor = UIColor(red: 197 / 255, green: 197 / 255, blue: 200 / 255, alpha: 1)
        grabber.layer.cornerRadius = 2.5
        card.addSubview(grabber)
        let pan = UIPanGestureRecognizer(target: self, action: #selector(pan(_:)))
        pan.name = "zn.sheetPan"  // (a zn gesture inside makes it wait: ZnGestureHub.swift)
        pan.delegate = self
        card.addGestureRecognizer(pan)
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardMoves(_:)),
                                               name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    }

    // MARK: Geometry

    private var screenH: CGFloat { view.bounds.height }
    /// Where the sheet's bottom edge rests: the screen's bottom, or the keyboard's top.
    private var bottom: CGFloat { screenH - keyboard }
    private var safeBottom: CGFloat { keyboard > 0 ? 0 : view.safeAreaInsets.bottom }
    private var maxHeight: CGFloat { max(0, bottom - safeBottom - view.safeAreaInsets.top - 10) }

    /// A detent's height, above the home indicator (as UIKit's detents).
    private func height(_ d: String) -> CGFloat {
        switch d {
        case "half": return min(screenH / 2 - view.safeAreaInsets.bottom, maxHeight)
        case "full": return maxHeight
        default: return min(contentH, maxHeight)
        }
    }

    private func rest(_ d: String) -> CGFloat { bottom - safeBottom - height(d) }
    private var rests: [CGFloat] { detents.map(rest) }

    // MARK: Progress (useElementMotion)

    /// `<Sheet motion={m}>`: m.progress, 0 closed → 1 at its tallest detent (Android: ZnSheet.kt progressOf, the
    /// shown height over the tallest detent's height), each frame it moves: the drag, the slides and springs (read
    /// from the card's presentation layer while a UIKit animation runs), the picture that slides down after JS closed
    /// it. Once it has gone the value stays at 0 (a lambda source keeps its last value).
    var element: ZnElementMotion? {
        didSet {
            guard element !== oldValue else { return }
            if let old = oldValue { ZnProvided.release(old.lambda("progress"), by: self) }
            if let e = element, !gone {
                let p = progress
                ZnProvided.provide(e.lambda("progress"), by: self) { p.v }
            }
        }
    }
    private let progress = ZnCell(0)
    private var progressLink: CADisplayLink?
    /// What the link reads: the card, or the picture sliding down after a close, and how far that picture's top is
    /// from the card's place in the view.
    private weak var tracked: UIView?
    private var trackedShift: CGFloat = 0
    /// Closed and its slide-down done: no more progress.
    private var gone = false

    /// Where the sheet's bottom rests and its tallest detent's height, from the last place() (they hold after it left
    /// the window, for the picture sliding down).
    private var restBottom: CGFloat = 0, tallest: CGFloat = 0

    /// Progress for the sheet's top edge at [y] (the view's points).
    private func progressAt(_ y: CGFloat) -> Float {
        ZnSheetMath.progress(top: y, restBottom: restBottom, tallest: tallest)
    }

    /// Follows [v]'s presentation layer each frame until its animations end (a UIKit animation sets the end values at
    /// once; the presentation layer has the frame on screen).
    ///
    /// [from]: where the animation starts, read while the presentation layer doesn't have it yet (2026-11-24 iPhone
    /// check, a flick close moved m.progress in steps):
    /// - a picture made for the slide-down has no presentation layer before its first frame is drawn, and its frame is
    ///   already the end: read that, the progress dropped to 0 for a frame and came back;
    /// - right after a drag, a tick can come before the animation is committed: the presentation layer still holds
    ///   the place before the drag's last move (a step back against the finger). Until it moves from there, [from].
    private func trackProgress(_ v: UIView, shift: CGFloat = 0, from: CGFloat? = nil) {
        guard element != nil, !gone else { return }
        tracked = v
        trackedShift = shift
        trackedFrom = from
        staleY = from == nil ? nil : v.layer.presentation()?.frame.minY
        guard progressLink == nil else { return }
        let link = CADisplayLink(target: ZnSheetTick(self), selector: #selector(ZnSheetTick.tick(_:)))
        link.add(to: .main, forMode: .common)
        progressLink = link
    }

    private func stopProgress() {
        progressLink?.invalidate()
        progressLink = nil
        tracked = nil
        trackedFrom = nil
        staleY = nil
    }

    private var trackedFrom: CGFloat?
    /// The presentation layer's place when the animation was added: while it still reads that, it isn't drawn yet.
    private var staleY: CGFloat?
    #if DEBUG
    /// The top edge the progress was last read from (the frame log).
    private var shownY: CGFloat?
    #endif

    fileprivate func progressTick() {
        guard let v = tracked else { return stopProgress() }
        let shown = v.layer.presentation()?.frame.minY
        if let shown, shown != staleY { trackedFrom = nil; staleY = nil }  // the animation is drawn now
        // (Not drawn yet and no start given: its frame, as before; the stop check below still runs.)
        let y = trackedFrom ?? ((shown ?? v.frame.minY) + trackedShift)
        #if DEBUG
        shownY = y
        #endif
        setProgress(progressAt(y))
        if v.layer.animationKeys()?.isEmpty ?? true { stopProgress() }
    }

    private func setProgress(_ p: Float) {
        #if DEBUG
        // ZN_GESTURE_LOG=1: each tenth it passes (the lab check reads these).
        if ZnGestureHub.log, element != nil, Int(p * 10) != Int(progress.v * 10) || (p == 0) != (progress.v == 0) {
            print("zn t=\(ZnDebug.ms()) sheet: progress \(String(format: "%.2f", p))")
        }
        frameWrites += 1
        #endif
        progress.write(p)
    }

    #if DEBUG
    /// ZN_SHEET_FRAMES=1 (Debug): one line per display frame while the sheet slides (open, close, spring), with the
    /// progress on that frame and how many times it was written since the frame before, so a step (a frame with no
    /// write while the sheet moves) shows in the log.
    static let frames = ProcessInfo.processInfo.environment["ZN_SHEET_FRAMES"] == "1"
    private var frameWrites = 0
    private var frameLink: CADisplayLink?
    private var frameQuiet = 0
    private var frameWhy = ""

    /// Starts (or keeps) the frame log, naming why it runs.
    func logFrames(_ why: String) {
        guard Self.frames, element != nil else { return }
        frameWhy = why
        frameQuiet = 0
        guard frameLink == nil else { return }
        let link = CADisplayLink(target: ZnSheetTick(self), selector: #selector(ZnSheetTick.frame(_:)))
        link.add(to: .main, forMode: .common)
        frameLink = link
    }

    fileprivate func frameTick(_ link: CADisplayLink) {
        // The top edge the progress was read from last (the drag's own, or the followed view's on screen).
        let y = shownY ?? top
        print("zn t=\(ZnDebug.ms()) sheet-frame: \(frameWhy) p=\(String(format: "%.4f", progress.v)) writes=\(frameWrites) y=\(String(format: "%.1f", y))\(progressLink == nil ? "" : " link")\(gone ? " gone" : "")")
        // Stops 10 frames after the progress stopped being written.
        frameQuiet = frameWrites == 0 ? frameQuiet + 1 : 0
        frameWrites = 0
        if frameQuiet >= 10 {
            link.invalidate()
            frameLink = nil
        }
    }
    #endif

    /// The sheet has gone: 0, and its reader goes (the value keeps 0).
    private func progressGone() {
        stopProgress()
        setProgress(0)
        gone = true
        if let e = element { ZnProvided.release(e.lambda("progress"), by: self) }
    }

    private func place() {
        restBottom = bottom - safeBottom
        tallest = detents.map(height).max() ?? 0
        // (While a UIKit animation runs, the link reads where the card is drawn: these are its end values.)
        if progressLink == nil, !gone {
            #if DEBUG
            shownY = top
            #endif
            setProgress(progressAt(top))
        }
        let w = view.bounds.width
        dim.frame = view.bounds
        let lowest = rests.max() ?? screenH
        let shown = screenH - lowest > 1 ? (screenH - top) / (screenH - lowest) : 0
        dim.alpha = Self.dimAlpha * min(max(shown, 0), 1)
        // The content is as tall as the tallest detent (as Android): moving between detents shows more or less of
        // it, without laying it out again.
        let h = detents.map(height).max() ?? 0
        // Down to the screen's bottom at least: pulled above its top, no gap shows under it.
        card.frame = CGRect(x: 0, y: top, width: w, height: max(screenH - top, height(detent) + safeBottom))
        content.view.frame = CGRect(x: 0, y: 0, width: w, height: h)
        grabber.frame = CGRect(x: (w - 36) / 2, y: 5, width: 36, height: 5)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard view.bounds.height > 0 else { return }  // not sized yet: not its first layout
        let key = [view.bounds.width, view.bounds.height, view.safeAreaInsets.top, view.safeAreaInsets.bottom]
        guard key != laidOut else { return }
        let first = laidOut.isEmpty
        laidOut = key
        if first {
            // Before the content has reported its height (onHeight comes after its first layout).
            if contentH == 0 {
                contentH = content.sizeThatFits(in: CGSize(width: view.bounds.width, height: .greatestFiniteMagnitude)).height
            }
            open = atRestOnOpen
            top = atRestOnOpen ? rest(detent) : screenH
        } else if open, !dragging, !dismissing, !closed {
            top = rest(detent)
        }
        place()
        if first, waitsToOpen {
            waitsToOpen = false
            DispatchQueue.main.async { [weak self] in self?.opened() }
        }
    }

    /// On screen (a turn after ZnPopups added it): slide up, unless it opened at rest.
    func opened() {
        guard !closed, !open else { return }
        view.layoutIfNeeded()
        guard !laidOut.isEmpty else { waitsToOpen = true; return }  // no size yet: its first real layout opens it
        guard !open else { return }  // opened at rest in that layout (animateIn false)
        open = true
        #if DEBUG
        logFrames("open")
        #endif
        animate(to: rest(detent), duration: 0.45)
    }

    /// The content's height whenever it changes: the "content" detent follows it (text set after the sheet opened,
    /// rows added), as Android.
    func contentHeight(_ h: CGFloat) {
        guard abs(h - contentH) > 0.5 else { return }
        contentH = h
        guard isViewLoaded, !laidOut.isEmpty else { return }
        guard open, !dragging, !dismissing, !closed else { return place() }
        print("zn t=\(ZnDebug.ms()) sheet: content now \(Int(h)) pt tall: resize")
        animate(to: rest(detent))
    }

    private func animate(to y: CGFloat, velocity: CGFloat = 0, duration: TimeInterval = 0.4,
                         done: ((Bool) -> Void)? = nil) {
        let distance = y - top
        // Not moving (after a drag): the slide starts at its place now, which the presentation layer may not have yet.
        let still = card.layer.animationKeys()?.isEmpty ?? true
        trackProgress(card, from: still ? top : nil)
        top = y
        UIView.animate(withDuration: duration, delay: 0, usingSpringWithDamping: 1,
                       initialSpringVelocity: abs(distance) > 1 ? velocity / distance : 0,
                       options: [.allowUserInteraction, .beginFromCurrentState]) { self.place() } completion: { done?($0) }
    }

    // MARK: Closing

    /// Takes touches or lets them through to what is below (another layer, the screen). Its own view only: the box
    /// lets a touch through where no layer takes it, and the other layers in it keep theirs.
    private func takesTouches(_ on: Bool) {
        view.isUserInteractionEnabled = on
    }

    /// The user asks to close (drag, fling, tap outside): onDismiss, slide down; back up if JS keeps it.
    private func askToClose(velocity: CGFloat = 0) {
        guard !closed, !dismissing else { return }
        guard dismissible else { return animate(to: rest(detent), velocity: velocity) }
        dismissing = true
        takesTouches(false)
        print("zn t=\(ZnDebug.ms()) sheet: closed by the user → onDismiss to JS")
        #if DEBUG
        logFrames("close")
        #endif
        onAttempt()
        animate(to: screenH, velocity: velocity, duration: 0.3) { [weak self] _ in
            // JS closed it on the way down: it goes now.
            if let go = self?.leaveWhenDown {
                self?.leaveWhenDown = nil
                return go()
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.keepOpen) {
                guard let self, self.dismissing, !self.closed else { return }
                print("zn t=\(ZnDebug.ms()) sheet: JS kept it open: back up")
                self.dismissing = false
                self.takesTouches(true)
                self.animate(to: self.rest(self.detent))
            }
        }
    }

    @objc private func tapOutside() { askToClose() }

    override func accessibilityPerformEscape() -> Bool {
        askToClose()
        return true
    }

    // MARK: Drag

    func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
        guard let pan = g as? UIPanGestureRecognizer else { return true }
        scroll = nil
        holdList = false
        let v = pan.velocity(in: view)
        guard abs(v.y) > abs(v.x) else { return false }
        // A list inside scrolls first; at its top, pulling down moves the sheet (as UIKit's sheet and Android).
        var hit = card.hitTest(pan.location(in: card), with: nil)
        while let h = hit, h !== card {
            if let s = h as? UIScrollView, s.isScrollEnabled,
               s.contentSize.height + s.adjustedContentInset.top + s.adjustedContentInset.bottom > s.bounds.height + 1 {
                scroll = s
                break
            }
            hit = h.superview
        }
        return true
    }

    func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        other.view is UIScrollView
    }

    @objc private func pan(_ g: UIPanGestureRecognizer) {
        let y = g.translation(in: view).y
        switch g.state {
        case .began:
            guard !closed, !dismissing else { return }
            dragging = true
            moved = false
            #if DEBUG
            logFrames("drag")
            #endif
            // Caught while it moves: from where it is on screen.
            if let p = card.layer.presentation() { top = p.frame.minY }
            [card, dim, content.view, grabber].forEach { $0.layer.removeAllAnimations() }
            stopProgress()
            place()
            lastY = y
        case .changed:
            guard dragging, !closed, !dismissing else { return }
            let dy = y - lastY
            lastY = y
            guard dy != 0 else { return }  // (a still step would take the drag from the list)
            let highest = rests.min() ?? 0, lowest = rests.max() ?? screenH
            if let s = scroll, !holdList {
                let atTop = s.contentOffset.y <= -s.adjustedContentInset.top + 0.5
                if dy < 0, top <= highest + 0.5 { return }  // at its tallest: the list scrolls
                if dy > 0, !atTop { return }  // the list scrolls back to its top first
                // The sheet moves: the list's own drag ends here (off and on cancels it), so it stays still and
                // doesn't fling. Pinning its offset on each change looped forever (2026-11-12).
                holdList = true
                s.panGestureRecognizer.isEnabled = false
                s.panGestureRecognizer.isEnabled = true
                s.contentOffset.y = -s.adjustedContentInset.top
            }
            let next = top + dy
            // Rubber-band above its tallest detent, and below its lowest when it can't be dismissed.
            top = next < highest || (!dismissible && next > lowest) ? top + dy * 0.25 : next
            moved = true
            place()
        case .ended, .cancelled, .failed:
            guard dragging else { return }
            dragging = false
            guard moved, !closed, !dismissing else { return }
            settle(velocity: g.velocity(in: view).y)
        default:
            break
        }
    }

    private func settle(velocity v: CGFloat) {
        let named = detents.map { ($0, rest($0)) }.sorted { $0.1 < $1.1 }  // tallest first
        let lowest = named.last?.1 ?? screenH
        if v > Self.fling * 1.5 || (top - lowest > (screenH - lowest) * 0.35 && v > -Self.fling) {
            return askToClose(velocity: v)
        }
        let target = v < -Self.fling ? (named.last { $0.1 < top - 1 } ?? named[0])
            : v > Self.fling ? (named.first { $0.1 > top + 1 } ?? named[named.count - 1])
            : named.min { abs($0.1 - top) < abs($1.1 - top) }!
        // As Android's settle(): only a new detent counts (a spring back to the same one sends nothing).
        let changed = target.0 != detent
        detent = target.0
        animate(to: target.1, velocity: v)
        if changed {
            print("zn t=\(ZnDebug.ms()) sheet: rests on \(target.0) → onDetentChange")
            onDetentChange(target.0)
        }
    }

    // MARK: Keyboard

    /// Over the keyboard, as UIKit's sheet: it rests on the keyboard's top edge.
    @objc private func keyboardMoves(_ n: Notification) {
        guard let end = (n.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue,
              let screen = view.window?.screen else { return }
        let kb = view.convert(end, from: screen.coordinateSpace)
        keyboard = max(0, view.bounds.maxY - kb.minY)
        guard open, !dragging, !dismissing, !closed else { return }
        let duration = n.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
        let curve = n.userInfo?[UIResponder.keyboardAnimationCurveUserInfoKey] as? UInt ?? 7
        top = rest(detent)
        trackProgress(card)
        UIView.animate(withDuration: duration, delay: 0,
                       options: [.beginFromCurrentState, UIView.AnimationOptions(rawValue: curve << 16)]) { self.place() }
    }
}

extension ZnSheetLayer: ZnPopupLayer {
    func willAppear(in box: ZnPopupBox) {}

    func shown() { opened() }

    /// It closes (JS, its screen left, its node left): it leaves the box at once, so the next tap goes below, and a
    /// picture of it slides down in its place, taking no touches. What it presented is ZnPopups' business (S5).
    func leave(animated: Bool, in box: ZnPopupBox) {
        closed = true
        #if DEBUG
        logFrames("leave")
        #endif
        takesTouches(false)
        if isViewLoaded { view.accessibilityElementsHidden = true }
        // The user's close (a drag, a flick, a tap outside) is sliding it down, and JS answered with visible false: that
        // slide goes on, taking no touches, and it leaves the box at its end, as Android's sheet slides down itself. A
        // picture in its place started again from standing still, a frame or two late (the snapshot and the drop on
        // the main thread): the sheet and m.progress stopped and started again in a flick close (2026-11-24 iPhone
        // check).
        // Its node left the tree instead (the onDismiss set a {cond && <Sheet/>} false): the content's node is gone, so
        // a picture of the content takes its place in the card, and the card's own slide still goes on.
        if animated, dismissing, isViewLoaded, !(card.layer.animationKeys()?.isEmpty ?? true) {
            if nodeGone { freezeContent() }
            leaveWhenDown = { [weak self, weak box] in
                guard let self else { return }
                self.progressGone()
                box?.drop(self)
            }
            return
        }
        if animated, isViewLoaded, !laidOut.isEmpty, let pic = card.snapshotView(afterScreenUpdates: false) {
            let from = card.layer.presentation()?.frame.minY ?? card.frame.minY
            if from < screenH - 1 {
                let ghost = UIView(frame: box.bounds)
                ghost.isUserInteractionEnabled = false
                ghost.accessibilityElementsHidden = true
                let shade = UIView(frame: box.bounds)
                shade.backgroundColor = .black
                shade.alpha = CGFloat(dim.layer.presentation()?.opacity ?? Float(dim.alpha))
                pic.frame = CGRect(origin: view.convert(CGPoint(x: 0, y: from), to: box), size: pic.bounds.size)
                ghost.addSubview(shade)
                ghost.addSubview(pic)
                box.insertSubview(ghost, aboveSubview: view)  // in its own place: under any layer over it
                // m.progress follows the picture down (Android's sheet slides down itself).
                stopProgress()
                trackProgress(pic, shift: from - pic.frame.minY, from: from)
                UIView.animate(withDuration: 0.3, delay: 0, usingSpringWithDamping: 1, initialSpringVelocity: 0) {
                    pic.frame.origin.y = box.bounds.height
                    shade.alpha = 0
                } completion: { _ in
                    ghost.removeFromSuperview()
                    self.progressGone()  // (holds the layer until then)
                }
                box.drop(self)
                return
            }
        }
        progressGone()
        box.drop(self)
    }
}

extension ZnSheetLayer {
    /// A picture of the content in its place in the card, and the content (its SwiftUI tree over the node that left)
    /// goes: what slides down no longer draws a node that is gone.
    fileprivate func freezeContent() {
        guard let c = content, c.parent === self else { return }
        let pic = c.view.snapshotView(afterScreenUpdates: false)
        if let pic {
            pic.frame = c.view.frame
            pic.isUserInteractionEnabled = false
            c.view.superview?.insertSubview(pic, aboveSubview: c.view)
        }
        c.willMove(toParent: nil)
        c.view.removeFromSuperview()
        c.removeFromParent()
        print("zn t=\(ZnDebug.ms()) sheet: its node left in the user's close: \(pic == nil ? "no picture of the content (none drawn)" : "a picture of the content slides down in the card")")
    }
}

/// The display link's target (a link keeps its target): ticks the sheet while it lives.
@MainActor
private final class ZnSheetTick: NSObject {
    weak var sheet: ZnSheetLayer?
    init(_ s: ZnSheetLayer) { sheet = s }

    @objc func tick(_ link: CADisplayLink) {
        guard let sheet else { return link.invalidate() }
        sheet.progressTick()
    }

    #if DEBUG
    @objc func frame(_ link: CADisplayLink) {
        guard let sheet else { return link.invalidate() }
        sheet.frameTick(link)
    }
    #endif
}
