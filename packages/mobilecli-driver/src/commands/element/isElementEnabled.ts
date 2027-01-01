import { peekNode } from '../../screen.js'
import { isNodeEnabled } from '../../tree.js'
import type { Session } from '../../types.js'

/**
 * `isEnabled()`, and with it `waitForEnabled()` and `toBeEnabled()`: the
 * element is enabled now. It does not wait, and an element that is not on
 * the screen is not enabled.
 * Mobilewright: `locator.isEnabled()`, and `waitFor()` with the state
 * `enabled` or `disabled`. mobilecli: `device.dump.ui`, unless the driver
 * looked at the screen at most `screenFreshTime` ago, see `peekNode`
 */
export async function isElementEnabled (session: Session, elementId: string) {
    const node = await peekNode(session, elementId)
    return node !== null && isNodeEnabled(node)
}
