import { captureScreen, isStillScreenshot, waitForStillScreenIfNeeded } from '../../screen.js'
import type { Session } from '../../types.js'

/**
 * `takeScreenshot()`, and with it `browser.saveScreenshot()`: a PNG of the
 * whole screen, as base64. It shows the screen as it is, as with Appium,
 * WebDriver and Mobilewright. With the setting `stillScreenshots` it first
 * waits until the screen holds still, see `waitForStillScreenIfNeeded`
 * (decided on 2026-12-30): without it a screenshot right after a tap can
 * show a screen that still moves. The wait costs about 0.4 s on iOS, so it
 * is off by default.
 * Mobilewright: `screen.screenshot()`. mobilecli: `device.screenshot`, and
 * `device.dump.ui` for the wait
 */
export async function takeScreenshot (session: Session) {
    if (isStillScreenshot(session)) {
        await waitForStillScreenIfNeeded(session)
    }
    return captureScreen(session)
}
