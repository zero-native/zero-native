import XCTest

/// The drawer (route motionSheetsLab, tab "Drawer", examples/sample/src/MotionSheetsLab.tsx MsDrawerDemo): its
/// "Drawer: Open / Closed" line is set in the pan's onSettle (and after the menu button's snapTo). A120 (2026-11-29):
/// the VoiceOver anchor actions "Main menu: open / closed" moved the drawer but sent no settle, so the line (and the
/// backdrop's touches) stayed as they were; now they send settle as a release does.
final class MotionDrawerTests: ZnUITestCase {
    private var status: XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Drawer: ")).firstMatch
    }

    /// The lab on its Drawer tab. [env]: more of the app's environment (ZN_A11Y_DUMP, ZN_A11Y_DO).
    private func open(_ env: [String: String] = [:]) {
        let app = newApp()
        app.launchEnvironment["ZN_ROUTE"] = "motionSheetsLab"
        for (k, v) in env { app.launchEnvironment[k] = v }
        app.launch()
        self.app = app
        let tab = app.buttons["Drawer"]
        XCTAssertTrue(appears(tab, timeout: 30), "motionSheetsLab: no Drawer tab after 30 s")
        tab.tap()
        XCTAssertTrue(appears(status, timeout: 5), "no \"Drawer:\" line")
        XCTAssertEqual(status.label, "Drawer: Closed")
    }

    /// The menu button (snapTo "open") and the dim backdrop (snapTo "closed").
    func testMenuButtonOpensAndTheBackdropCloses() {
        open()
        app.buttons["Open menu"].tap()
        waitLabel(status, "Drawer: Open")
        // The backdrop takes touches only once open() is true, which onSettle / snapTo's answer set.
        let backdrop = app.buttons["Close menu"]
        XCTAssertTrue(appears(backdrop, timeout: 2))
        backdrop.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        waitLabel(status, "Drawer: Closed")
    }

    /// The drawer's VoiceOver action "Main menu: open" (run in the app by ZN_A11Y_DO; XCUITest can't run a custom
    /// accessibility action): onSettle runs and says Open (A120; before, it stayed "Drawer: Closed").
    func testAccessibilityOpenActionSettles() {
        open(["ZN_A11Y_DUMP": "6", "ZN_A11Y_DO": "action:Main menu: open"])
        waitLabel(status, "Drawer: Open", timeout: 12)
    }
}
