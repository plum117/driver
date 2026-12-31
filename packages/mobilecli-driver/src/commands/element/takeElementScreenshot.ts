import { swipeOntoScreen } from './reachable.js'
import { findCutOff } from '../mobile/scrollScripts.js'
import {
    captureScreen, getInViewInLastLook, getInViewRect, isScrolledAway, isScrollIntoViewScreenshot, isStillScreenshot, waitForOnScreen,
    waitForStillScreen, waitForStillScreenIfNeeded, waitForVisible
} from '../../screen.js'
import type { TreeNode } from '../../tree.js'
import type { Session } from '../../types.js'

/**
 * `$(selector).saveScreenshot()`: a PNG of the element, as base64, as the
 * WebDriver spec says, which scrolls the element into view first and takes
 * the part of it that is in view (decided on 2026-12-30):
 * - It waits until the element is visible, as every command that reads an
 *   element.
 * - On iOS the UI tree also has the elements that are scrolled away. Such an
 *   element is swiped onto the screen first, see `swipeOntoScreen`, as
 *   WebDriver scrolls the element into view, and the driver then waits
 *   until the screen holds still, to read where the element is now. The
 *   swipes go on until the whole element is on the screen, with a short
 *   slow swipe for the part that is cut off (`fullyVisible` of
 *   `device.io.scrollUntil`). A mobilecli without that stops at the first
 *   part on the screen, so the image can be a strip of the element.
 *   XCUITest does not swipe: it returns an image of the size of the
 *   element, black where the element is not on the screen, and all black
 *   for an element that is scrolled away (checked with Appium on
 *   2026-12-30). On Android such an element is not in the tree, so
 *   WebdriverIO does not find it, as with Appium.
 * - An element that is partly on the screen is swiped until it is whole,
 *   the same way, when the last look shows that it may be cut off, see
 *   `findCutOff`: on Android that is only known on the device, so an
 *   element that touches one edge of its list costs a call that may not
 *   swipe (14 ms for the first card of the demo app, measured on
 *   2026-12-30). XCUITest and UiAutomator2 do not swipe: UiAutomator2 returns the
 *   part on the screen, XCUITest the whole element, black where it is not
 *   on the screen (decided on 2026-12-30: the WebDriver way, also where it
 *   differs from Appium).
 * - It takes the part of the element that is on the screen: all of it,
 *   unless it is larger than its list or the list can not bring in more.
 * - With the setting `stillScreenshots` it waits until the screen holds
 *   still, as `takeScreenshot`, and takes the element where it is then.
 * - With the setting or the option `scrollIntoViewScreenshots` off it does
 *   not swipe: it takes the part of the element that is on the screen, as
 *   UiAutomator2, and fails for an element that is scrolled away on iOS,
 *   right away, as no wait brings it onto the screen.
 * Mobilewright: `locator.screenshot()`, which takes the whole element and
 * does not swipe. mobilecli: `device.dump.ui`, then `device.screenshot`
 * with a `clip`
 */
export async function takeElementScreenshot (session: Session, elementId: string) {
    const node = await waitForVisible(session, elementId)
    let swipes = 0
    // the part on the screen before a call that may not swipe, read while the driver still knows the screen
    let inViewBefore: TreeNode['rect'] | undefined
    const scroll = isScrollIntoViewScreenshot(session)
    if (await isScrolledAway(session, node)) {
        if (!scroll) {
            const { using, value } = session.elements.getQuery(elementId)
            throw new Error(
                `Element with the selector "${value}" (${using}): element found but scrolled away, and the screenshot does not scroll ` +
                'with "scrollIntoViewScreenshots" off. Scroll to it first with scrollIntoView(), or turn the option on'
            )
        }
        swipes = await swipeOntoScreen(session, elementId, { fullyVisible: true })
    } else if (scroll) {
        const { cutOff, scrollParentId } = await findCutOff(session, node)
        if (cutOff) {
            inViewBefore = await getInViewRect(session, node.rect)
            swipes = await swipeOntoScreen(session, elementId, { fullyVisible: true, scrollParentId })
        }
    }

    let inView: TreeNode['rect'] | undefined
    if (swipes > 0) {
        await waitForStillScreen(session)
        inView = await getInViewInLastLook(session, elementId)
    } else if (isStillScreenshot(session)) {
        await waitForStillScreenIfNeeded(session)
        inView = await getInViewInLastLook(session, elementId)
    } else {
        inView = inViewBefore ?? await getInViewRect(session, node.rect)
    }

    if (!inView) {
        /**
         * The element left the screen while it moved: wait until it is
         * back, with a new look, as what the find saw is not true anymore.
         */
        session.elements.forgetObservation(elementId)
        inView = await getInViewRect(session, (await waitForOnScreen(session, elementId)).rect)
    }
    if (!inView) {
        const { using, value } = session.elements.getQuery(elementId)
        throw new Error(`Element with the selector "${value}" (${using}): element found but not on the screen`)
    }
    return captureScreen(session, inView)
}
