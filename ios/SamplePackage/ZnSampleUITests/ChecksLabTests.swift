import XCTest

/// The checks lab (route checksLab, examples/sample/src/ChecksLab.tsx): checks that had no screen before (open items
/// 2026-11-24, "built but never run"). Each action writes "status: ..." into checks-status.
final class ChecksLabTests: ZnUITestCase {
    override func setUp() {
        super.setUp()
        launch("checksLab", ready: "checks-status")
    }

    private func status(_ s: String, file: StaticString = #filePath, line: UInt = #line) {
        waitLabel(id("checks-status"), "status: \(s)", file: file, line: line)
    }

    /// Motion text (v.format) groups by en-IN by default: 12,34,567; the minus before the prefix; standard 1,234,567.
    func testMotionTextGrouping() {
        waitLabel(id("lakh-in"), "₹12,34,567")
        waitLabel(id("lakh-minus"), "-₹1,23,456.50")
        waitLabel(id("lakh-standard"), "1,234,567")
        reveal(id("lakh-up")).tap()
        status("lakh up")
        waitLabel(id("lakh-in"), "₹9,87,65,432")
    }

    /// A Pressable turned 40° about Y (the depth effect), one tilted about X, and a field turned with them: each takes a
    /// tap at its drawn centre, the turned card not a tap past its drawn far edge, and the field still focuses.
    func testTapsOn3DTurnedViews() {
        let card = reveal(id("turned-card"))
        card.tap()
        status("turned 1")
        id("tilted-card").tap()
        status("tilted 1")
        // The element's frame is the drawn card's bounding box (about 60 to 165 pt across; laid out 59 to 189), so
        // offsets go from its right edge, the drawn far edge. 10 pt inside it: still the card.
        let drawn = card.frame
        let farEdge = card.coordinate(withNormalizedOffset: CGVector(dx: 1, dy: 0.5))
        farEdge.withOffset(CGVector(dx: -10, dy: 0)).tap()
        // Its ripple shows for ~0.4 s, cut to the card: the frame stays the card's, read at once and until then. (The
        // ripple's whole circle counted, about 120 x 152 pt, and the next tap, placed by the frame then, went 30 pt
        // lower, onto the field.)
        let pressed = Date()
        repeat {
            let now = card.frame
            XCTAssertTrue(abs(now.minX - drawn.minX) < 0.5 && abs(now.maxX - drawn.maxX) < 0.5 && abs(now.minY - drawn.minY) < 0.5
                          && abs(now.maxY - drawn.maxY) < 0.5, "the card's frame is \(now) while its ripple shows, not \(drawn)")
        } while Date().timeIntervalSince(pressed) < 0.4
        status("turned 2")
        // 14 pt past it: inside the laid-out 130 pt (24 pt short of its edge) but not on the drawn card, so not pressed.
        // This tap fails if hit testing goes by the laid-out rect (checked by hand too, 2026-11-24).
        farEdge.withOffset(CGVector(dx: 14, dy: 0)).tap()
        Thread.sleep(forTimeInterval: 0.6)
        XCTAssertEqual(id("checks-status").label, "status: turned 2", "a tap outside the drawn card pressed it")
        // 12 pt above the turned field's drawn top, in its middle: still in the laid-out card (its last 2 pt) but on
        // neither as drawn, so the card isn't pressed and the field isn't focused (SwiftUI gave the field's box taps up
        // to ~20 pt past it, 2026-11-28).
        let field = id("turned-field")
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: -12)).tap()
        Thread.sleep(forTimeInterval: 0.6)
        XCTAssertEqual(id("checks-status").label, "status: turned 2", "a tap above the drawn field pressed the card or focused the field")
        // 4 pt in from the drawn field's left edge, on its middle line: its padding (10 pt), not its text, still
        // focuses it (the box's tap goes by the turned box, mapped back). Return closes it; then the same on the right.
        func focused() -> Bool { field.value(forKey: "hasKeyboardFocus") as? Bool ?? false }
        reveal(field).coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5)).withOffset(CGVector(dx: 4, dy: 0)).tap()
        status("turned field focused")
        app.typeText("\n")
        eventually("Return closes the turned field", timeout: 3) { !focused() }
        reveal(field).coordinate(withNormalizedOffset: CGVector(dx: 1, dy: 0.5)).withOffset(CGVector(dx: -4, dy: 0)).tap()
        eventually("a tap in the turned field's right padding focuses it", timeout: 3) { focused() }
    }

    /// Reorder in a sideways List and in an inverted List with rows of mixed heights: a long press picks the first
    /// item up, a drag past two others drops it there (JS hears onReorder 0 → 2 and the order line follows).
    func testReorderSidewaysAndInverted() {
        let chips = reveal(id("chips-list"))
        let chai = chips.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5)).withOffset(CGVector(dx: 30, dy: 0))
        // Chai (65 pt), Groceries (105), Rent (67), 8 pt apart: 175 pt right is past Rent's middle, before Fuel's.
        chai.press(forDuration: 0.8, thenDragTo: chai.withOffset(CGVector(dx: 175, dy: 0)), withVelocity: .slow, thenHoldForDuration: 0.4)
        status("reorder chips 0 → 2")
        waitLabel(id("chips-order"), "chips: Groceries, Rent, Chai, Fuel and tolls, Gym, Books")
        let rows = reveal(id("rows-list"))
        // Inverted: row 1 (44 pt) is at the bottom, rows 2 (100) and 3 (60) above it, 6 pt apart: 190 pt up is past
        // row 3's middle, before row 4's.
        let r1 = rows.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 1)).withOffset(CGVector(dx: 0, dy: -28))
        r1.press(forDuration: 0.8, thenDragTo: r1.withOffset(CGVector(dx: 0, dy: -190)), withVelocity: .slow, thenHoldForDuration: 0.4)
        status("reorder rows 0 → 2")
        waitLabel(id("rows-order"), "rows: r2, r3, r1, r4, r5, r6")
    }

    /// A NativeView's box found by testID takes its own tap; a box with pointerEvents none lets the tap through to the
    /// Pressable under it (the native view in it gets nothing).
    func testNativeViewTestIDAndPointerEvents() {
        let withID = reveal(id("native-with-id"))
        withID.tap()
        status("view event 1")
        reveal(id("under-native")).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        status("under 1")
    }

    /// The same with testID and pointerEvents on the NativeView itself (A112): the view is found by its own testID and
    /// takes its tap; pointerEvents="none" on it lets the tap through to the Pressable under it.
    func testNativeViewOwnTestIDAndPointerEvents() {
        reveal(id("native-direct-id")).tap()
        status("direct view event 1")
        // The middle of the Pressable is under the native view.
        reveal(id("under-direct")).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        status("under direct 1")
        XCTAssertTrue(id("native-direct-none").exists, "the native view with pointerEvents none keeps its testID")
    }

    /// An inverted List's dropped row shows at its new place once it lands: its cell is hidden while the drag preview
    /// flies there (ZnListReorder.drop) and must come back, also for a drop where it started. Read from the screen's
    /// pixels: the row's grey (#F1F5F9), not the list's white behind a hidden cell. (The preview itself, upright while
    /// dragged, is checked by eye in a recording: XCUITest's drag can't be paused.)
    func testInvertedDropShowsTheRow() {
        let rows = reveal(id("rows-list"))
        let r1 = rows.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 1)).withOffset(CGVector(dx: 0, dy: -28))
        // Picked up and let go where it was (a small move and back): no reorder, the row still shows.
        r1.press(forDuration: 0.8, thenDragTo: r1.withOffset(CGVector(dx: 0, dy: -10)), withVelocity: .slow, thenHoldForDuration: 0.6)
        landed("Row 1 (44)")
        XCTAssertEqual(id("rows-order").label, "rows: r1, r2, r3, r4, r5, r6")
        assertRowShows("Row 1 (44)")
        // Moved past two rows: it lands between Row 3 and Row 4 and shows there.
        r1.press(forDuration: 0.8, thenDragTo: r1.withOffset(CGVector(dx: 0, dy: -190)), withVelocity: .slow, thenHoldForDuration: 0.4)
        status("reorder rows 0 → 2")
        landed("Row 1 (44)")
        let row1 = text("Row 1 (44)").frame, row3 = text("Row 3 (60)").frame, row4 = text("Row 4 (120)").frame
        XCTAssertTrue(row4.midY < row1.midY && row1.midY < row3.midY, "Row 1 at \(row1), not between Row 4 \(row4) and Row 3 \(row3)")
        assertRowShows("Row 1 (44)")
    }

    /// The dropped row [label] has landed: its cell, hidden from VoiceOver too while the drag preview flies (drop), is
    /// back in the accessibility tree (it isn't if the drop's end never comes), and the preview has gone with it.
    private func landed(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(text(label).waitForExistence(timeout: 3), "\(label): its cell is still hidden", file: file, line: line)
        Thread.sleep(forTimeInterval: 0.3)
    }

    /// The row whose label is [label] is drawn: a pixel near the List's right end, on the label's line, is the row's
    /// grey, not the section's white. (Not just right of the label: a Text's element spans its row's width.)
    private func assertRowShows(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let f = text(label).frame, list = id("rows-list").frame
        let shot = XCUIScreen.main.screenshot().image
        guard let cg = shot.cgImage, let data = cg.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
            return XCTFail("no screenshot", file: file, line: line)
        }
        let scale = CGFloat(cg.width) / shot.size.width
        // 20 pt in from the List's right edge (the row has an 8 pt margin and 12 pt padding there), on the label's
        // middle line: the row's own background.
        let x = Int((list.maxX - 20) * scale), y = Int(f.midY * scale)
        let i = y * cg.bytesPerRow + x * (cg.bitsPerPixel / 8)
        let (r, g, b) = (Int(bytes[i]), Int(bytes[i + 1]), Int(bytes[i + 2]))
        // BGRA or RGBA: the grey's channels are 241, 245, 249 either way round; white is 255, 255, 255.
        XCTAssertTrue(max(r, b) <= 251 && min(r, b) >= 237 && abs(g - 245) <= 4,
                      "\(label): pixel (\(r), \(g), \(b)) at \(x),\(y) is not the row's grey: its cell is hidden", file: file, line: line)
    }

    /// A tap in the empty space 12 pt beside a field (the section's padding, the Scroll's) leaves it alone, as on
    /// Android: only a tap in its box focuses it. SwiftUI gave the box's tap gesture taps up to ~20 pt past it.
    func testTapBesideAFieldLeavesIt() {
        let field = reveal(id("max4"), hittable: false)
        func focused() -> Bool { field.value(forKey: "hasKeyboardFocus") as? Bool ?? false }
        for (side, d) in [(CGFloat(0), CGFloat(-12)), (1, 12)] {
            field.coordinate(withNormalizedOffset: CGVector(dx: side, dy: 0.5)).withOffset(CGVector(dx: d, dy: 0)).tap()
            Thread.sleep(forTimeInterval: 0.6)
            XCTAssertFalse(focused(), "a tap \(d) pt beside the field focused it")
        }
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        eventually("a tap in the field focuses it", timeout: 3) { focused() }
    }

    /// h) A Switch and a Checkbox in empty space take taps only in their 48 x 48 pt touch area, as on Android: none at
    /// 4, 12, 16 or 24 pt past it on any side, and one turn for a tap 4 pt inside each edge (outside the drawn switch
    /// or box). SwiftUI gave their Button taps up to 16 pt past it (2026-11-28).
    func testSwitchAndCheckboxTakeTapsOnlyInTheirTouchArea() {
        ChecksLabTests.reachChecks(self)
    }

    static func reachChecks(_ t: ZnUITestCase, file: StaticString = #filePath, line: UInt = #line) {
        let reach = t.id("reach-status")
        var turns = [0, 0]
        for (n, testID) in ["reach-switch", "reach-check"].enumerated() {
            let ctl = t.reveal(t.id(testID))
            let f = ctl.frame
            // The element is the touch area (the drawn switch is 36 x 20, the box 20 x 20).
            XCTAssertTrue(abs(f.width - 48) < 0.5 && abs(f.height - 48) < 0.5, "\(testID)'s frame is \(f), not 48 x 48",
                          file: file, line: line)
            let origin = t.app.coordinate(withNormalizedOffset: .zero)
            func tap(_ x: CGFloat, _ y: CGFloat) { origin.withOffset(CGVector(dx: x, dy: y)).tap() }
            func said() -> String { "switch \(turns[0]) · check \(turns[1])" }
            for d: CGFloat in [4, 12, 16, 24] {
                for (side, x, y) in [("left of", f.minX - d, f.midY), ("right of", f.maxX + d, f.midY),
                                     ("above", f.midX, f.minY - d), ("below", f.midX, f.maxY + d)] {
                    tap(x, y)
                    Thread.sleep(forTimeInterval: 0.3)
                    XCTAssertEqual(reach.label, said(), "a tap \(Int(d)) pt \(side) \(testID)'s touch area turned it",
                                   file: file, line: line)
                }
            }
            for (side, x, y) in [("left", f.minX + 4, f.midY), ("right", f.maxX - 4, f.midY),
                                 ("top", f.midX, f.minY + 4), ("bottom", f.midX, f.maxY - 4)] {
                tap(x, y)
                turns[n] += 1
                t.waitLabel(reach, said(), timeout: 3, file: file, line: line)
                // Once: nothing more a moment later.
                Thread.sleep(forTimeInterval: 0.4)
                XCTAssertEqual(reach.label, said(), "a tap 4 pt inside \(testID)'s \(side) edge turned it more than once",
                               file: file, line: line)
            }
            XCTAssertEqual(ctl.value as? String, "0", "\(testID) turned 4 times is not off again", file: file, line: line)
        }
    }

    /// h) A Switch turned 40° about Y and a Checkbox scaled 1.5 times take taps in their touch area as drawn: one turn
    /// for a tap 4 pt inside each drawn edge (8 pt at the turned one's top and bottom: its near edge is 52 pt tall, its
    /// middle less), none 12 or 24 pt past it. The watch maps the finger to the area through the transforms
    /// (location(in:)), as SwiftUI does for the Button.
    func testTurnedAndScaledTakeTapsInTheirAreaAsDrawn() {
        let reach = id("reach-drawn-status")
        var turns = [0, 0]
        for (n, (testID, size)) in [("reach-turned-switch", CGSize(width: 37, height: 52)),
                                    ("reach-scaled-check", CGSize(width: 72, height: 72))].enumerated() {
            let ctl = reveal(id(testID))
            let f = ctl.frame
            // The element's frame is the area as drawn: 48 x 48 turned (37 wide, its near edge 52 tall), or 72 x 72.
            XCTAssertTrue(abs(f.width - size.width) < 3 && abs(f.height - size.height) < 3, "\(testID)'s frame is \(f)")
            let origin = app.coordinate(withNormalizedOffset: .zero)
            func tap(_ x: CGFloat, _ y: CGFloat) { origin.withOffset(CGVector(dx: x, dy: y)).tap() }
            func said() -> String { "turned \(turns[0]) · scaled \(turns[1])" }
            for d: CGFloat in [12, 24] {
                for (side, x, y) in [("left of", f.minX - d, f.midY), ("right of", f.maxX + d, f.midY),
                                     ("above", f.midX, f.minY - d), ("below", f.midX, f.maxY + d)] {
                    tap(x, y)
                    Thread.sleep(forTimeInterval: 0.3)
                    XCTAssertEqual(reach.label, said(), "a tap \(Int(d)) pt \(side) \(testID)'s drawn area turned it")
                }
            }
            let v: CGFloat = n == 0 ? 8 : 4
            for (side, x, y) in [("left", f.minX + 4, f.midY), ("right", f.maxX - 4, f.midY),
                                 ("top", f.midX, f.minY + v), ("bottom", f.midX, f.maxY - v)] {
                tap(x, y)
                turns[n] += 1
                waitLabel(reach, said(), timeout: 3)
                Thread.sleep(forTimeInterval: 0.4)
                XCTAssertEqual(reach.label, said(), "a tap inside \(testID)'s drawn \(side) edge turned it more than once")
            }
        }
    }

    /// h) The halo shows only for a press that will turn it: none while a finger is held 12 pt left of or 16 pt above
    /// the touch area (which turns nothing), and it shows while one is held 4 pt inside its left or top edge (which
    /// turns it at the lift), in some of four screenshots during the press. Read from the screen's pixels 16 pt above the control's middle: in the halo (radius 20)
    /// but off the drawn switch (20 pt tall) and box (20 x 20); black at 16 % on the section's white is about 214.
    func testHaloOnlyForATouchThatTurnsIt() {
        let reach = id("reach-status")
        var turns = [0, 0]
        for (n, testID) in ["reach-switch", "reach-check"].enumerated() {
            let f = reveal(id(testID)).frame
            let origin = app.coordinate(withNormalizedOffset: .zero)
            for (place, x, y, turnsIt) in [("12 pt left of", f.minX - 12, f.midY, false), ("16 pt above", f.midX, f.minY - 16, false),
                                           ("4 pt inside the left edge of", f.minX + 4, f.midY, true),
                                           ("4 pt inside the top edge of", f.midX, f.minY + 4, true)] {
                let greys = pressedGreys(origin.withOffset(CGVector(dx: x, dy: y)), at: CGPoint(x: f.midX, y: f.midY - 16))
                if turnsIt {
                    XCTAssertTrue(greys.contains { $0 < 232 }, "no halo while held \(place) \(testID)'s touch area \(greys)")
                    turns[n] += 1
                } else {
                    XCTAssertTrue(greys.allSatisfy { $0 > 246 }, "a halo while held \(place) \(testID)'s touch area \(greys)")
                }
                waitLabel(reach, "switch \(turns[0]) · check \(turns[1])", timeout: 3)
                Thread.sleep(forTimeInterval: 0.5)  // the halo has gone
            }
        }
    }

    /// The brightest channel at [p] (points) in screenshots taken 0.5, 0.8, 1.1 and 1.4 s into a 1.8 s press at [c]
    /// (XCUITest's finger may go down a few tenths of a second after the call): on another thread, as
    /// press(forDuration:) holds this one until the lift.
    private func pressedGreys(_ c: XCUICoordinate, at p: CGPoint) -> [Int] {
        var shots: [XCUIScreenshot] = []
        let taken = DispatchSemaphore(value: 0)
        let start = DispatchTime.now()
        DispatchQueue.global().async {
            for t in [0.5, 0.8, 1.1, 1.4] {
                Thread.sleep(forTimeInterval: max(0, t - Double(DispatchTime.now().uptimeNanoseconds - start.uptimeNanoseconds) / 1e9))
                shots.append(XCUIScreen.main.screenshot())
            }
            taken.signal()
        }
        c.press(forDuration: 1.8)
        taken.wait()
        return shots.map { shot in
            guard let cg = shot.image.cgImage, let data = cg.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
                XCTFail("no screenshot")
                return 0
            }
            let scale = CGFloat(cg.width) / shot.image.size.width
            let i = Int(p.y * scale) * cg.bytesPerRow + Int(p.x * scale) * (cg.bitsPerPixel / 8)
            return max(Int(bytes[i]), Int(bytes[i + 1]), Int(bytes[i + 2]))
        }
    }

    /// h) A drag that starts on the Switch or the Checkbox scrolls the page and turns nothing (down: h) is at the end of
    /// the page); one that starts on it and leaves sideways turns nothing either.
    func testDragFromASwitchOrCheckboxTurnsNothing() {
        let reach = id("reach-status")
        // Sideways 150 pt toward the middle: far past the touch area. (90 pt from its middle still turns it, before this
        // fix and after (checked once, 2026-11-28), as UIKit's buttons, which cancel ~70 pt out; Android cancels at its
        // bounds.)
        for (testID, dx) in [("reach-switch", CGFloat(150)), ("reach-check", -150)] {
            let ctl = reveal(id(testID))
            let y0 = ctl.frame.minY
            let mid = ctl.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            mid.press(forDuration: 0.05, thenDragTo: mid.withOffset(CGVector(dx: 0, dy: 120)), withVelocity: .slow,
                      thenHoldForDuration: 0.1)
            Thread.sleep(forTimeInterval: 0.4)
            XCTAssertGreaterThan(ctl.frame.minY, y0 + 60, "a drag from \(testID) didn't scroll the page")
            XCTAssertEqual(reach.label, "switch 0 · check 0", "a drag from \(testID) turned it")
            let back = reveal(id(testID)).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            back.press(forDuration: 0.3, thenDragTo: back.withOffset(CGVector(dx: dx, dy: 0)), withVelocity: .slow,
                       thenHoldForDuration: 0.1)
            Thread.sleep(forTimeInterval: 0.4)
            XCTAssertEqual(reach.label, "switch 0 · check 0", "a drag that left \(testID) sideways turned it")
        }
    }

    /// The f) fields: seven keys in one burst into a multiline field JS regroups all count (A93: a key typed during
    /// JS's regroup was put before the last digit, 12,35,674); JS's 6 digits go whole into a focused maxLength 4 field,
    /// one-line and multiline (they go in through UITextInput's replace then, which must not ask the field's
    /// maxLength), and into one that isn't focused (`text =`); a read-only field takes JS's text. (The burst passes
    /// before A93's fix too, as InputTests.testBurst says.)
    func testValuesJSPutsInFields() {
        let multi = reveal(id("multi-group"), hittable: false)
        multi.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        multi.typeText("1234567")
        waitValue(multi, "12,34,567", timeout: 3)
        // Typing 0 makes JS put 123456 into the field while it has the focus.
        for f in ["max4", "max4-multi"] {
            let field = reveal(id(f), hittable: false)
            field.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            field.typeText("0")
            waitValue(field, "123456", timeout: 3)
        }
        // max4 isn't focused now (max4-multi is).
        reveal(id("set-values")).tap()
        status("values set")
        waitValue(id("max4"), "654321")
        waitValue(id("ro-js"), "read-only 1")
    }

    /// returnKeyType "next" goes by row order, as Android's focus search: n1 (at the bottom of the inverted List) →
    /// n2 → n3 → n4 (each above the last), then the sideways List after it: s1 → s2 → s3 → s4 (s4 starts past the
    /// List's edge: it is shown, then focused).
    func testNextByRowOrder() {
        ChecksLabTests.nextGoesByRowOrder(self)
    }

    static func nextGoesByRowOrder(_ t: ZnUITestCase) {
        let n1 = t.app.textFields.matching(NSPredicate(format: "placeholderValue == %@", "n1 (next)")).firstMatch
        t.reveal(n1).tap()
        t.waitLabel(t.id("next-focus"), "focus n1")
        for next in ["n2", "n3", "n4", "s1", "s2", "s3", "s4"] {
            t.app.typeText("\n")
            t.waitLabel(t.id("next-focus"), "focus \(next)")
        }
    }
}

/// "next" in a right-to-left layout (forced with -AppleTextDirection / -NSForceRightToLeftWritingDirection, so the
/// sample needn't list an RTL language): still row order, so in the sideways List s2 is left of s1.
final class NextRtlTests: ZnUITestCase {
    func testNextByRowOrderRightToLeft() {
        launch("checksLab", arguments: ["-AppleTextDirection", "YES", "-NSForceRightToLeftWritingDirection", "YES"],
               ready: "checks-status")
        let s1 = app.textFields.matching(NSPredicate(format: "placeholderValue == %@", "s1 (next)")).firstMatch
        let s2 = app.textFields.matching(NSPredicate(format: "placeholderValue == %@", "s2 (next)")).firstMatch
        reveal(s1)
        XCTAssertLessThan(s2.frame.midX, s1.frame.midX, "the layout isn't right to left")
        ChecksLabTests.nextGoesByRowOrder(self)
    }
}

/// h) in a right-to-left layout: the Switch and the Checkbox still take taps only in their touch area.
final class ToggleReachRtlTests: ZnUITestCase {
    func testSwitchAndCheckboxTakeTapsOnlyInTheirTouchAreaRightToLeft() {
        launch("checksLab", arguments: ["-AppleTextDirection", "YES", "-NSForceRightToLeftWritingDirection", "YES"],
               ready: "checks-status")
        let sw = reveal(id("reach-switch")), check = id("reach-check")
        XCTAssertLessThan(check.frame.midX, sw.frame.midX, "the layout isn't right to left")
        ChecksLabTests.reachChecks(self)
    }
}
