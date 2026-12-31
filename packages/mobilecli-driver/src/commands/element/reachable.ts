import { MAX_SCROLLS_TO_ELEMENT, scrollToVisible } from '../mobile/scrollScripts.js'
import { getCenter, getInViewRect, isScrolledAway, waitForActionable, waitForInView } from '../../screen.js'
import type { TreeNode } from '../../tree.js'
import type { Session } from '../../types.js'

/**
 * Swipe an element that is scrolled away onto the screen, as XCTest
 * scrolls an element into view before it uses it: toward the element, in
 * its nearest parent that scrolls, at most `MAX_SCROLLS_TO_ELEMENT` times,
 * see `scrollToVisible`. Fails when the swipes do not bring it there.
 * With `fullyVisible` it swipes on until the whole element is on the screen,
 * also one that is partly on it, see `scrollToVisible`.
 * @return the swipes that were made
 */
export async function swipeOntoScreen (session: Session, elementId: string, options: Parameters<typeof scrollToVisible>[2] = {}) {
    const result = await scrollToVisible(session, elementId, options)
    if (!result.found) {
        const { using, value } = session.elements.getQuery(elementId)
        throw new Error(`Element with the selector "${value}" (${using}): element found but not on the screen, and ` + (result.outOfTime
            ? `${result.swipes} swipes did not bring it there before the test timeout of ${session.testTimeout}ms`
            : `${MAX_SCROLLS_TO_ELEMENT} swipes did not bring it there`))
    }
    return result.swipes
}

/**
 * Wait until an element can be tapped: visible, enabled and not moving, see
 * `waitForActionable`. For `click()`, `setValue()`, `addValue()` and
 * `clearValue()`.
 * - On iOS the UI tree also has the elements that are scrolled away. Such
 *   an element is swiped onto the screen first, see `swipeOntoScreen`.
 *   Without that, the tap went outside the screen. On Android such an
 *   element is not in the tree, so WebdriverIO does not find it, as with
 *   Appium (decided on 2026-12-27: the driver can not tell an element below
 *   the screen from one that is not there yet).
 * - The swipes can stop when only a part of the element is on the screen,
 *   so after them the element has that part as its `rect`, and a tap in
 *   its middle hits it.
 * - An element that is partly on the screen without swipes has that part
 *   as its `rect` too, but only when the middle of the whole element is
 *   outside the screen. Else nothing changes for it.
 * - An element on the screen costs no extra call, see `isScrolledAway`.
 */
export async function waitForReachable (session: Session, elementId: string): Promise<TreeNode> {
    const node = await waitForActionable(session, elementId)
    if (!await isScrolledAway(session, node)) {
        const inView = await getInViewRect(session, node.rect)
        const { x, y } = getCenter(node.rect)
        const isCenterInView = !inView || (x >= inView.x && x < inView.x + inView.width && y >= inView.y && y < inView.y + inView.height)
        return isCenterInView ? node : { ...node, rect: inView }
    }
    await swipeOntoScreen(session, elementId)
    const { node: scrolled, inView } = await waitForInView(session, elementId)
    return { ...scrolled, rect: inView }
}

/**
 * Wait until a gesture can go to an element, as `waitForInView`: visible,
 * enabled, not moving, and a part of it on the screen, which it gives. On
 * iOS an element that is scrolled away is swiped onto the screen first, as
 * XCTest does before a gesture on an element (`doubleTap`, `press`,
 * `pinch`, `rotate`), see `swipeOntoScreen`. For `doubleClick()`,
 * `pinch()`, `zoom()` and the gesture scripts with an element.
 * Not for pointer actions: WebDriver does not scroll for them.
 * - The second wait uses the look of the first, so an element on the
 *   screen costs the same calls as `waitForInView`.
 * - `swiped` says whether it swiped: the swipes also move the other
 *   elements in the same parent, see `mobileDragFromToWithVelocity`.
 */
export async function waitForReachableInView (session: Session, elementId: string) {
    const node = await waitForActionable(session, elementId)
    const swiped = await isScrolledAway(session, node)
    if (swiped) {
        await swipeOntoScreen(session, elementId)
    }
    return { ...await waitForInView(session, elementId), swiped }
}
