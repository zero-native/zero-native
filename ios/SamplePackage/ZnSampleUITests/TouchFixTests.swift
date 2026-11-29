import UIKit
import XCTest

/// The touch fixes lab (route touchFixLab, examples/sample/src/TouchFixLab.tsx): a control inside a Pressable takes
/// its own tap (A53, the innermost wins), a disabled one leaves it to the Pressable around it, and a long press inside a
/// Scroll is timed from the finger, and a Pressable drawn over a control (a dim) keeps the tap; a Text's span links
/// inside a tappable row take the taps on their own words. Each action writes "status: ..." into fx-status and adds it
/// to fx-log.
final class TouchFixTests: ZnUITestCase {
    override func setUp() {
        super.setUp()
        launch("touchFixLab", ready: "fx-status")
    }

    private func status(_ s: String, file: StaticString = #filePath, line: UInt = #line) {
        waitLabel(id("fx-status"), "status: \(s)", file: file, line: line)
    }

    /// fx-log: every event so far, in order (the lab keeps the last 8). Read after a short wait, so an event that came
    /// with the one a test waited for (the row pressed as well as the Switch turned) is seen too.
    private func log(_ events: [String], file: StaticString = #filePath, line: UInt = #line) {
        RunLoop.current.run(until: Date().addingTimeInterval(0.6))
        waitLabel(id("fx-log"), "log: " + events.joined(separator: ", "), file: file, line: line)
    }

    private func at(_ e: XCUIElement, _ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        e.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
    }

    func testControlsInsideARow() {
        let sw = id("fx-switch")
        XCTAssertEqual(sw.value as? String, "0")
        sw.tap()
        status("switch on")  // the row would say "switch row"
        waitValue(sw, "1")
        let check = id("fx-check")
        check.tap()
        status("check on")
        waitValue(check, "1")
        // The row's text presses the row; the controls stay as they were.
        at(id("fx-row-switch"), 0.15, 0.5).tap()
        status("switch row")
        at(id("fx-row-check"), 0.15, 0.5).tap()
        status("check row")
        XCTAssertEqual(sw.value as? String, "1")
        XCTAssertEqual(check.value as? String, "1")
        log(["switch on", "check on", "switch row", "check row"])
    }

    func testSwitchInARailInsideACard() {
        let sw = id("fx-rail-switch")
        sw.tap()
        status("rail switch on")  // not "rail card": the card isn't pressed as well
        waitValue(sw, "1")
        // A chip of the rail (no Pressable): the card takes the tap.
        at(id("fx-rail-card"), 0.7, 0.72).tap()
        status("rail card")
        XCTAssertEqual(sw.value as? String, "1")
        log(["rail switch on", "rail card"])
    }

    func testDisabledInsideTakesNoTap() {
        // A disabled Switch in a row: the row takes the tap, the Switch stays on.
        let locked = reveal(id("fx-disabled-switch"))
        XCTAssertEqual(locked.value as? String, "1")
        at(locked, 0.5, 0.5).tap()
        status("disabled switch row")
        XCTAssertEqual(locked.value as? String, "1")
        // A disabled button in a card: the card takes the tap (iOS ate it before, 2026-11-24).
        let apply = reveal(id("fx-disabled-button"))
        at(apply, 0.5, 0.5).tap()
        status("card")
        log(["disabled switch row", "card"])
    }

    func testDimOverASwitchAndAFieldTakesTheTap() {
        // A tap-outside dim drawn over a Switch row and a field: the dim takes the tap (as Android, the topmost takes
        // it). The Switch's and the field's boxes inside the dim's area used to win by size: the dim closed nothing.
        let dim = reveal(id("fx-dim"))
        let sw = id("fx-under-switch")
        XCTAssertEqual(sw.value as? String, "0")
        let swAt = sw.frame, dimAt = dim.frame
        dim.coordinate(withNormalizedOffset: CGVector(dx: (swAt.midX - dimAt.minX) / dimAt.width, dy: (swAt.midY - dimAt.minY) / dimAt.height)).tap()
        status("dim")
        XCTAssertEqual(sw.value as? String, "0", "the Switch under the dim turned")
        let field = id("fx-under-field")
        let fieldAt = field.frame
        dim.coordinate(withNormalizedOffset: CGVector(dx: (fieldAt.midX - dimAt.minX) / dimAt.width, dy: (fieldAt.midY - dimAt.minY) / dimAt.height)).tap()
        log(["dim", "dim"])
        XCTAssertFalse(app.keyboards.firstMatch.exists, "the field under the dim got focus")
    }

    func testSwitchDrawnOverACardTakesItsTap() {
        // A Switch drawn after (over) a tappable card, not inside it: the Switch takes its tap and the card doesn't fire.
        let sw = reveal(id("fx-over-switch"))
        sw.tap()
        status("over switch on")
        waitValue(sw, "1")
        at(id("fx-over-card"), 0.2, 0.5).tap()
        status("over card")
        log(["over switch on", "over card"])
    }

    /// How wide [pieces] are drawn side by side (each in its font): where the lab's link words start and end.
    private func width(_ pieces: [(String, UIFont)]) -> CGFloat {
        let s = NSMutableAttributedString()
        for (t, f) in pieces { s.append(NSAttributedString(string: t, attributes: [.font: f])) }
        return s.size().width
    }

    /// Where the link span [label] of [text] is drawn (screen points). From VoiceOver's link inside the Text when the
    /// tree has it (iOS 26), and then [measured] (worked out from the lab's own words and fonts) must agree with it.
    /// iOS 18.0's tree lists no span links under a Text (on main too, before the link boxes): there the measured place
    /// is used, so the taps still check where SwiftUI's own links are (a tap fires a link only where SwiftUI has it).
    private func linkFrame(_ text: XCUIElement, _ label: String, measured: CGRect, file: StaticString = #filePath,
                           line: UInt = #line) -> CGRect {
        let link = text.descendants(matching: .link).matching(NSPredicate(format: "label == %@", label)).firstMatch
        if link.exists {
            let f = link.frame
            XCTAssertEqual(f.minX, measured.minX, accuracy: 3, "\(label) starts elsewhere (\(f), not \(measured))", file: file, line: line)
            XCTAssertEqual(f.maxX, measured.maxX, accuracy: 3, "\(label) ends elsewhere (\(f), not \(measured))", file: file, line: line)
            return f
        }
        // VoiceOver keeps each span as a link of the Text.
        if #available(iOS 26, *) { XCTFail("the link \(label) isn't in the accessibility tree", file: file, line: line) }
        return measured
    }

    /// A tap at [x], [y] on the screen.
    private func tap(_ x: CGFloat, _ y: CGFloat) {
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)).tap()
    }

    func testLinksInsideARow() throws {
        // "I agree to the terms and privacy" in a tappable row: a tap on a link's words fires the link and not the
        // row; a tap on the other words fires the row (as Android: each link takes the taps on its own words). The
        // row took every tap before, so the links never fired.
        try linksInsideARow()
    }

    func testLinksInsideARowRightToLeft() throws {
        // The same in a right-to-left layout (the row's text sits on the right): the link places follow it.
        app.terminate()
        launch("touchFixLab", arguments: ["-AppleTextDirection", "YES", "-NSForceRightToLeftWritingDirection", "YES"],
               ready: "fx-status")
        try linksInsideARow()
    }

    private func linksInsideARow() throws {
        let text = reveal(id("fx-agree-text"))
        let t = text.frame, body = UIFont.systemFont(ofSize: 14)
        try noUnnamedElements(over: t)
        // One line of English: "I agree to the " then "terms", " and ", "privacy", from the Text's left edge.
        let a = width([("I agree to the ", body)]), tw = width([("terms", body)])
        let pStart = width([("I agree to the terms and ", body)]), pw = width([("privacy", body)])
        let terms = linkFrame(text, "terms", measured: CGRect(x: t.minX + a, y: t.minY, width: tw, height: t.height))
        let privacy = linkFrame(text, "privacy", measured: CGRect(x: t.minX + pStart, y: t.minY, width: pw, height: t.height))
        tap(terms.midX, terms.midY)
        status("link terms")
        tap(privacy.midX, privacy.midY)
        status("link privacy")
        // Near both ends of "terms" (where SwiftUI draws it): still the link.
        tap(terms.minX + 3, terms.midY)
        tap(terms.maxX - 3, terms.midY)
        log(["link terms", "link privacy", "link terms", "link terms"])
        // "I agree" (the start of the text) and "and" (between the links): the row.
        tap(t.minX + 6, terms.midY)
        status("agree row")
        tap((terms.maxX + privacy.minX) / 2, terms.midY)
        log(["link terms", "link privacy", "link terms", "link terms", "agree row", "agree row"])
    }

    func testAWrappedLinkTakesBothLines() {
        // A link that breaks across two lines: its words on both lines fire it; the words before it (the start of the
        // first line) and after it (the end of the second line) fire the row.
        let text = reveal(id("fx-wrap-text"))
        let t = text.frame
        // Two lines: the link runs from the first line's end round to the second line's start, so the frame that holds
        // both its lines is the Text's own.
        XCTAssertGreaterThan(t.height, 30, "the text doesn't wrap (frame \(t)): the case needs a link on two lines")
        let f = linkFrame(text, "the whole refund and returns policy", measured: t)
        XCTAssertGreaterThan(f.height, 30, "the link doesn't wrap (frame \(f)): the case needs a link on two lines")
        // Its first line's last word is at the top right, its second line's first word at the bottom left.
        let lineTop = f.minY + 8, lineBottom = f.maxY - 8
        tap(f.maxX - 10, lineTop)
        status("link wrap")
        tap(f.minX + 10, lineBottom)
        log(["link wrap", "link wrap"])
        tap(t.minX + 6, lineTop)  // "Returns ..."
        status("wrap row")
        tap(t.maxX - 8, lineBottom)  // "... the rest."
        log(["link wrap", "link wrap", "wrap row", "wrap row"])
    }

    /// No VoiceOver stop without words on [rect]: an audit for elements with no description finds none there (the
    /// link places behind a Text are no elements). Issues elsewhere in the lab are not this test's.
    private func noUnnamedElements(over rect: CGRect) throws {
        try app.performAccessibilityAudit(for: .sufficientElementDescription) { issue in
            guard let e = issue.element else { return true }
            return !e.frame.intersects(rect)
        }
    }

    func testLinksOutsideAPressable() throws {
        // A sign-up screen's "By continuing, you agree to our Terms of Service & Privacy Policy" (no Pressable around
        // it): each span opens its own link and the other words do nothing.
        let text = reveal(id("fx-legal-text"))
        let t = text.frame
        // One text with its testID, and no element without words over it (ZeroBill's sign-up sentence reads as before).
        XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "identifier == %@", "fx-legal-text")).count, 1)
        XCTAssertEqual(count("fx-legal-text"), 1)
        try noUnnamedElements(over: t)
        // The second line, centred: "Terms of Service" (bold), "  &  " (medium), "Privacy Policy" (bold).
        let bold = UIFont.systemFont(ofSize: 12, weight: .bold), medium = UIFont.systemFont(ofSize: 12, weight: .medium)
        let tw = width([("Terms of Service", bold)]), gap = width([("  &  ", medium)]), pw = width([("Privacy Policy", bold)])
        let start = t.minX + (t.width - (tw + gap + pw)) / 2, second = CGRect(x: 0, y: t.midY, width: 0, height: t.height / 2)
        let tos = linkFrame(text, "Terms of Service", measured: CGRect(x: start, y: second.minY, width: tw, height: second.height))
        let policy = linkFrame(text, "Privacy Policy",
                               measured: CGRect(x: start + tw + gap, y: second.minY, width: pw, height: second.height))
        tap(tos.midX, tos.midY)
        status("link tos")
        tap(policy.midX, policy.midY)
        status("link policy")
        // "By continuing" (the first line's middle) and the "&" between the links: nothing.
        tap(t.midX, t.minY + 6)
        tap((tos.maxX + policy.minX) / 2, tos.midY)
        log(["link tos", "link policy"])
    }

    func testLongPressInScrollFromTheFinger() {
        // Held 0.6 s: onLongPress comes 0.5 s after the finger went down. The press began after UIKit's content delay
        // (~150 ms), so it says ~350 ms from onPressIn. Before, it came 0.5 s after that late press (0.65 s in all):
        // a 0.6 s hold was a tap.
        let card = reveal(id("fx-long"))
        at(card, 0.5, 0.5).press(forDuration: 0.6)
        let st = id("fx-status")
        eventually("a long press (it is \"\(st.label)\")") { st.label.hasPrefix("status: long ") && st.label.hasSuffix("after press in") }
        let ms = Int(st.label.split(separator: " ")[2]) ?? 999
        XCTAssertLessThan(ms, 450, "onLongPress came \(ms) ms after the late press in (timed from the press, not the finger)")
    }
}
