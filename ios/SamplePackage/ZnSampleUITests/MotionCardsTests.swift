import XCTest

/// The swipe cards (route motionCardsLab, examples/sample/src/MotionCardsLab.tsx, part a): the lab counts a like or a
/// skip in the pan's onSettle, then puts the next dish on top and the card back in the middle. A120 (2026-11-29): the
/// ♥ and ✕ buttons go by pan.snapTo(), which sent no settle, so they left the card off screen and counted nothing; now
/// snapTo sends settle once it gets there (not when cut short), and so does the VoiceOver anchor action.
final class MotionCardsTests: ZnUITestCase {
    private static let cardLabel = "Dish card. Swipe right to like, left to skip."

    /// "Liked 0 · Skipped 0".
    private var counts: XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Liked ")).firstMatch
    }

    private var like: XCUIElement { app.buttons["Like this dish"] }
    private var skip: XCUIElement { app.buttons["Skip this dish"] }
    private var card: XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", Self.cardLabel)).firstMatch
    }

    /// The lab, on the swipe cards. [env]: more of the app's environment (ZN_A11Y_DUMP, ZN_A11Y_DO).
    private func open(_ env: [String: String] = [:]) {
        let app = newApp()
        app.launchEnvironment["ZN_ROUTE"] = "motionCardsLab"
        for (k, v) in env { app.launchEnvironment[k] = v }
        app.launch()
        self.app = app
        XCTAssertTrue(appears(counts, timeout: 30), "motionCardsLab: no \"Liked\" line after 30 s")
        XCTAssertEqual(counts.label, "Liked 0 · Skipped 0")
        XCTAssertTrue(text("Butter Chicken Thali").exists)
    }

    /// Nothing more comes for [s] seconds (a second settle would count again).
    private func still(_ s: TimeInterval) { RunLoop.current.run(until: Date().addingTimeInterval(s)) }

    /// The top card shows [dish] and is back in the middle.
    private func topCard(_ dish: String, file: StaticString = #filePath, line: UInt = #line) {
        // The deck shows three dishes: the top one and the two under it. The next one in is the third's.
        eventually("\(dish) is on the deck", file: file, line: line) { text(dish).exists }
        let window = app.windows.firstMatch.frame
        eventually("the top card is back in the middle (it is at \(card.frame))", file: file, line: line) {
            card.exists && abs(card.frame.midX - window.midX) < 4
        }
    }

    /// ♥ and ✕ count, and bring the next card, with the card back in the middle (before A120: off screen, no count).
    func testButtonsCountAndBringTheNextCard() {
        open()
        like.tap()
        waitLabel(counts, "Liked 1 · Skipped 0")
        topCard("Filter Coffee + Dosa")
        eventually("the first dish is gone") { !text("Butter Chicken Thali").exists }
        skip.tap()
        waitLabel(counts, "Liked 1 · Skipped 1")
        topCard("Schezwan Noodles")
        still(1)
        XCTAssertEqual(counts.label, "Liked 1 · Skipped 1")
    }

    /// Two quick taps on ♥ count once: the second snapTo cuts the first short, which sends no settle. Both presses do
    /// arrive: with the "not when cut short" check taken out of snapTo this counts 2 (checked 2026-11-29). The next
    /// test does the same without XCUITest's timing.
    func testTwoQuickLikesCountOnce() {
        open()
        like.doubleTap()
        waitLabel(counts, "Liked 1 · Skipped 0")
        topCard("Filter Coffee + Dosa")
        still(1.5)
        XCTAssertEqual(counts.label, "Liked 1 · Skipped 0")
    }

    /// Two presses on ♥ in the same main-thread turn (ZN_A11Y_DO runs VoiceOver's activate twice in a row), so the
    /// second snapTo surely starts while the first one flies and cuts it short: that one sends no settle, so it counts
    /// once (A120). With the "not when cut short" check taken out of snapTo it counts 2 too (checked 2026-11-29).
    func testTwoPressesInOneTurnCountOnce() {
        open(["ZN_A11Y_DUMP": "3", "ZN_A11Y_DO": "activate:Like this dish|activate:Like this dish"])
        waitLabel(counts, "Liked 1 · Skipped 0", timeout: 10)
        topCard("Filter Coffee + Dosa")
        still(1.5)
        XCTAssertEqual(counts.label, "Liked 1 · Skipped 0")
    }

    /// A flick right is one like, a flick left one skip (the release's settle, not doubled by anything else). Each is
    /// 330 pt, past half way to the side anchor (600), so it picks that side even when a busy simulator's release
    /// comes with little speed (a 220 pt flick went back to the middle once in 9 runs, 2026-11-29).
    func testFlickCountsOnce() {
        open()
        still(0.5)
        let left = card.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.5))
        left.press(forDuration: 0.05, thenDragTo: left.withOffset(CGVector(dx: 330, dy: 0)), withVelocity: 2000, thenHoldForDuration: 0)
        waitLabel(counts, "Liked 1 · Skipped 0")
        topCard("Filter Coffee + Dosa")
        still(1)
        XCTAssertEqual(counts.label, "Liked 1 · Skipped 0")
        let right = card.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5))
        right.press(forDuration: 0.05, thenDragTo: right.withOffset(CGVector(dx: -330, dy: 0)), withVelocity: 2000, thenHoldForDuration: 0)
        waitLabel(counts, "Liked 1 · Skipped 1")
        topCard("Schezwan Noodles")
        still(1)
        XCTAssertEqual(counts.label, "Liked 1 · Skipped 1")
    }

    /// A short slow drag lets the card come back to the middle: settle on "centre", which counts nothing.
    func testShortDragCountsNothing() {
        open()
        let mid = card.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        mid.press(forDuration: 0.05, thenDragTo: mid.withOffset(CGVector(dx: 60, dy: 0)), withVelocity: .slow, thenHoldForDuration: 0.3)
        topCard("Hyderabadi Biryani")
        still(1)
        XCTAssertEqual(counts.label, "Liked 0 · Skipped 0")
        XCTAssertTrue(text("Butter Chicken Thali").exists)
    }

    /// The card's VoiceOver action "…: right" (ZnGestureA11yActions, run in the app by ZN_A11Y_DO: XCUITest has no way
    /// to run a custom accessibility action) settles on "right": onSettle counts a like, as the button does (A120).
    func testAccessibilityAnchorActionCounts() {
        open(["ZN_A11Y_DUMP": "3", "ZN_A11Y_DO": "action:\(Self.cardLabel): right"])
        waitLabel(counts, "Liked 1 · Skipped 0", timeout: 10)
        topCard("Filter Coffee + Dosa")
        still(1)
        XCTAssertEqual(counts.label, "Liked 1 · Skipped 0")
    }
}
