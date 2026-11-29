import XCTest

/// The composer lab (route composerLab, examples/sample/src/ComposerLab.tsx): a multiline field that grows while the
/// user types (ZeroBill's chat composer) keeps its last line (the cursor's, typing at the end), its bottom and Send
/// above the keyboard, as Android keeps the cursor in view. Before, the field was put in view on focus and while the
/// keyboard moved, not when it grew, and on iOS 17 (SwiftUI's Scroll has no keyboard inset there) a field under the
/// keyboard counted as shown: in a Scroll its last lines and Send stayed under the keyboard (testGrowsInScroll and
/// testGrowsPastTheScreenInScroll fail on iOS 17 without the fix; on iOS 26 every test here passed without it too).
final class ComposerTests: ZnUITestCase {
    private func open(_ mode: String) {
        launch("composerLab", params: #"{"mode":"\#(mode)"}"#, ready: "cl-title")
    }

    /// Each key on its own, about as fast as a person types.
    private func type(_ text: String) {
        for ch in text {
            app.typeText(String(ch))
            RunLoop.current.run(until: Date().addingTimeInterval(0.12))
        }
    }

    /// Drags the content until [element]'s bottom is near the screen's bottom (60 pt above it), under where the
    /// keyboard's top will be: on focus it is then shown just above the keyboard, and each line it grows by goes down.
    private func lower(_ element: XCUIElement) {
        let window = app.windows.firstMatch.frame
        for _ in 0..<5 {
            let d = (window.maxY - 60) - element.frame.maxY  // > 0: the content moves down
            if abs(d) < 6 { return }
            let step = max(min(d, window.height * 0.6), -window.height * 0.6)
            let start = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: window.midX, dy: window.midY - step / 2))
            start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: step)), withVelocity: .slow,
                        thenHoldForDuration: 0.2)
        }
    }

    /// Focuses the composer, types [lines] one-letter lines and checks that its last line, its bottom (11 pt of padding
    /// under the text) and Send are above the keyboard's top, that it grew ([grows]: at least this tall) and, when it
    /// fits ([topShows]), that its top is still on the screen.
    private func typeAndCheck(lines: Int, grows: CGFloat, topShows: Bool = true, file: StaticString = #filePath, line: UInt = #line) {
        let field = id("cl-field")
        XCTAssertTrue(appears(field, timeout: 5), "no composer", file: file, line: line)
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 5), "no keyboard", file: file, line: line)
        RunLoop.current.run(until: Date().addingTimeInterval(1))  // the keyboard and the screen settle
        let letters = "abcdefghijklmnopqrstuvwxyz".map(String.init)
        let text = (0..<lines).map { letters[$0 % letters.count] }.joined(separator: "\n")
        type(text)
        eventually("the composer has all \(lines) lines", file: file, line: line) {
            (field.value as? String)?.hasSuffix(letters[(lines - 1) % letters.count]) == true
                && (field.value as? String)?.split(separator: "\n").count == lines
        }
        RunLoop.current.run(until: Date().addingTimeInterval(1))  // the last line's growth settles
        let top = keyboard.frame.minY
        let f = field.frame, send = id("cl-send").frame
        print("ZN-COMPOSER: keyboard top \(top), field \(f), send \(send), row \(id("cl-row").frame)")
        XCTAssertGreaterThanOrEqual(f.height, grows, "the composer didn't grow (\(f.height) pt)", file: file, line: line)
        XCTAssertLessThanOrEqual(f.maxY, top + 0.5, "the composer's last line is under the keyboard (text to \(f.maxY), keyboard from \(top))", file: file, line: line)
        XCTAssertLessThanOrEqual(f.maxY + 11, top + 1, "the composer's bottom is under the keyboard (box to \(f.maxY + 11), keyboard from \(top))", file: file, line: line)
        XCTAssertLessThanOrEqual(send.maxY, top + 1, "Send is under the keyboard (to \(send.maxY), keyboard from \(top))", file: file, line: line)
        if topShows { XCTAssertGreaterThan(f.minY, app.windows.firstMatch.frame.minY + 40, "the composer's top went off the screen (\(f))", file: file, line: line) }
    }

    /// Low in a Scroll, capped at 120 (98 pt of text): it grows to the cap and stays above the keyboard.
    func testGrowsInScroll() {
        open("scroll")
        reveal(id("cl-field"), hittable: false)
        lower(id("cl-row"))
        typeAndCheck(lines: 7, grows: 80)
    }

    /// In a Scroll with no cap: it grows past what shows above the keyboard; the cursor line and the field's bottom stay up.
    func testGrowsPastTheScreenInScroll() {
        open("tall")
        reveal(id("cl-field"), hittable: false)
        lower(id("cl-row"))
        typeAndCheck(lines: 24, grows: 300, topShows: false)
    }

    /// Last in a Scroll, nothing under it. iOS 17: SwiftUI's ScrollView takes no keyboard inset there, so the Scroll
    /// can't scroll on past its end to lift the composer above the keyboard (iOS 26 can). An iPhone 11 with iOS 18.7
    /// does the same (2026-11-29; the iOS 18.0 simulator passes): a known issue below iOS 26, to fix in 0.1.1
    /// (docs/guides/platform-differences.md, TextField), so a failure there is expected and a pass is fine.
    func testGrowsAtTheEndOfAScroll() {
        open("end")
        reveal(id("cl-field"), hittable: false)
        lower(id("cl-row"))
        if #unavailable(iOS 26) {
            XCTExpectFailure("below iOS 26 (iOS 17; an iPhone with iOS 18.7): the Scroll can't scroll past its end to lift the last field (known issue, 0.1.1)", strict: false)
        }
        typeAndCheck(lines: 7, grows: 80)
    }

    /// In the last row of a List.
    func testGrowsInListRow() {
        open("list")
        reveal(id("cl-field"), hittable: false)
        lower(id("cl-row"))
        typeAndCheck(lines: 7, grows: 80)
    }

    /// In the first row of an inverted List (at the bottom, as a chat's newest row).
    func testGrowsInInvertedListRow() {
        open("inverted")
        typeAndCheck(lines: 7, grows: 80)
    }

    /// In a Sheet (content detent): the sheet rests on the keyboard and grows up with the field.
    func testGrowsInSheet() {
        open("sheet")
        id("cl-open").tap()
        typeAndCheck(lines: 7, grows: 80)
    }

    /// At the bottom of a transparent Modal (ZeroBill's review box).
    func testGrowsInModal() {
        open("modal")
        id("cl-open").tap()
        typeAndCheck(lines: 7, grows: 80)
    }

    /// Pinned under an inverted List, in no scroll view (ZeroBill's chat screen): the screen shrinks above the keyboard
    /// and the composer grows up from its bottom.
    func testGrowsPinnedUnderList() {
        open("pinned")
        typeAndCheck(lines: 7, grows: 80)
    }
}
