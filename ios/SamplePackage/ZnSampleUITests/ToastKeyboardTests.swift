import XCTest

/// The toast rides up and down with the keyboard while it shows (Android pads it by navigationBars ∪ ime on every
/// frame). Before 2026-11-24 its place was fixed when it was shown: a keyboard opening after it covered it, and one
/// closing left it floating a keyboard's height up the screen. Navigation race lab's toast row (NavRaceLab.tsx).
final class ToastKeyboardTests: ZnUITestCase {
    func testToastFollowsKeyboard() throws {
        launch("navRaceLab", until: { self.text("Navigation race") })
        let field = app.textFields["A field for the keyboard"].firstMatch
        let keyboard = app.keyboards.firstMatch
        let toast = text("Saved")
        // The keyboard comes up while the toast shows: the toast moves above it.
        app.buttons["Toast"].firstMatch.tap()
        XCTAssertTrue(appears(toast, timeout: 2), "no toast")
        let low = toast.frame
        field.tap()
        guard appears(keyboard, timeout: 3) else {
            // A hardware keyboard on the simulator (I/O > Keyboard > Connect Hardware Keyboard): nothing to follow.
            throw XCTSkip("no on-screen keyboard")
        }
        eventually("the toast sits above the keyboard (toast \(toast.frame), keyboard \(keyboard.frame))") {
            toast.exists && toast.frame.maxY <= keyboard.frame.minY && toast.frame.minY < low.minY - 100
        }
        // Wait for this toast to go, then show one over the keyboard and close the keyboard: it comes back down.
        eventually("the first toast goes", timeout: 6) { !toast.exists }
        app.buttons["Toast"].firstMatch.tap()
        XCTAssertTrue(appears(toast, timeout: 2), "no second toast")
        app.buttons["Hide keyboard"].firstMatch.tap()
        eventually("the toast is back near the bottom (toast \(toast.frame), first \(low))") {
            toast.exists && abs(toast.frame.minY - low.minY) < 2
        }
    }
}

/// A65: a gesture that snapTo put on an anchor rests there and follows it. The floating video lab's card flies to its
/// bottom-right corner by snapTo (no finger), and that corner rises with the keyboard (MotionVideoLab.tsx). Before
/// 2026-11-29 snapTo never attached, so the card stayed where it was, under the keyboard.
final class SnapToKeyboardTests: ZnUITestCase {
    func testSnapToCardFollowsKeyboard() throws {
        launch("motionVideoLab", until: { self.text("Floating video") })
        // The card (its a11yLabel), not the title of the same words.
        let card = app.descendants(matching: .any).matching(NSPredicate(
            format: "label == %@ AND elementType != %d", "Floating video", XCUIElement.ElementType.staticText.rawValue)).firstMatch
        let window = app.windows.firstMatch.frame
        // snapTo("br") 150 ms after the first layout: the card ends near the bottom-right corner.
        eventually("the card flies to the bottom right (card \(card.frame), window \(window))") {
            card.exists && card.frame.maxX > window.midX && card.frame.maxY > window.maxY - 120
        }
        let low = card.frame
        app.textFields["Tap here to open the keyboard"].firstMatch.tap()
        let keyboard = app.keyboards.firstMatch
        guard appears(keyboard, timeout: 3) else { throw XCTSkip("no on-screen keyboard") }
        eventually("the card rises above the keyboard (card \(card.frame), keyboard \(keyboard.frame))") {
            card.frame.maxY <= keyboard.frame.minY && card.frame.minY < low.minY - 100
        }
        // Closing the keyboard (return ends the field's editing): it goes back down to the corner.
        app.typeText("\n")
        XCTAssertTrue(waitsGone(keyboard), "the keyboard didn't close (keyboard \(keyboard.frame))")
        eventually("the card is back in the corner (card \(card.frame), first \(low))") {
            abs(card.frame.minY - low.minY) < 2
        }
    }

    /// Whether [element] goes within 3 s.
    private func waitsGone(_ element: XCUIElement) -> Bool {
        let end = Date().addingTimeInterval(3)
        while element.exists {
            if Date() >= end { return false }
            RunLoop.current.run(until: Date().addingTimeInterval(0.1))
        }
        return true
    }
}
