import { findElementReferences } from '../../screen.js'
import type { Session } from '../../types.js'

/**
 * `$(a).$$(b)`: all elements that the selector matches in an element and
 * below it, the element itself first when it matches, as with Appium.
 * mobilecli: `device.dump.ui`, the driver matches the selector in that part
 * of the UI tree.
 * @throws `no such element` if the id is not of this session, also when
 *         there is none, and `stale element reference` if the element to
 *         search in is not on the screen anymore, so that WebdriverIO finds
 *         it again
 */
export async function findElementsFromElement (session: Session, elementId: string, using: string, value: string) {
    // without an id the search would be on the whole screen: fail as every element command does
    session.elements.getQuery(elementId)
    return findElementReferences(session, using, value, elementId)
}
