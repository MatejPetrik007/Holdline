// SPDX-License-Identifier: GPL-3.0-only
import XCTest

/// Goes through the whole app with the demo unit: alert, confirmation, question, language, update, restart. Leaves pictures behind.
final class DemoTests: XCTestCase {
    private let app = XCUIApplication()

    private func picture(_ name: String) throws {
        let shot = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        // xcodebuild hands over TEST_RUNNER_PICTURES without its prefix. The simulator can write to the Mac's folders.
        if let folder = ProcessInfo.processInfo.environment["PICTURES"] {
            try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
            try shot.pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/\(name).png"))
        }
    }

    private func find(_ start: String) -> XCUIElement { app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch }
    private func reach(_ element: XCUIElement) {
        for _ in 0..<12 where !element.isHittable { app.swipeUp(velocity: .slow) }
        XCTAssertTrue(element.isHittable, "\(element)")
    }

    @MainActor
    func testWholeWay() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(cs)", "-AppleLocale", "cs_CZ"]
        app.launch()
        XCTAssertTrue(app.buttons["Vyzkoušet bez jednotky"].waitForExistence(timeout: 20))
        try picture("1-connect")
        app.buttons["Vyzkoušet bez jednotky"].tap()
        XCTAssertTrue(find("Ukázka: Voda").waitForExistence(timeout: 10))
        try picture("2-unit")
        let confirm = app.buttons["Potvrdit přečtení"]
        reach(confirm)
        confirm.tap()
        XCTAssertTrue(find("Přečtení potvrzeno").waitForExistence(timeout: 10))

        let topic = app.buttons["Voda a jídlo"]
        reach(topic)
        topic.tap()
        reach(app.buttons["Odeslat dotaz"])
        try picture("3-question")
        app.buttons["Odeslat dotaz"].tap()
        XCTAssertTrue(find("Jednotka dotaz převzala").waitForExistence(timeout: 10))
        // Ten seconds later the app looks at what has become of both.
        XCTAssertTrue(find("Dotaz dorazil krizovému štábu").waitForExistence(timeout: 20))
        XCTAssertTrue(find("Krizový štáb ví").exists)

        let update = app.buttons["Aktualizovat na 1.1.0"]
        reach(update)
        try picture("4-update")
        reach(app.buttons["English"])
        app.buttons["English"].tap()
        for _ in 0..<12 where !update.isHittable { app.swipeDown(velocity: .slow) }
        update.tap()
        XCTAssertTrue(find("Posílám do jednotky").waitForExistence(timeout: 10))
        for _ in 0..<6 { app.swipeDown() }
        try picture("5-sending")
        XCTAssertTrue(find("Hotovo.").waitForExistence(timeout: 90))
        reach(find("Hotovo."))
        try picture("6-done")
        for _ in 0..<6 { app.swipeDown() }
        XCTAssertTrue(find("Example: Tap water").waitForExistence(timeout: 10))
    }
}
