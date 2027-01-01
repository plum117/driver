import { findElementReferences } from '../../screen.js'
import type { Session } from '../../types.js'

/**
 * `$(a).$(b)`: the first element that the selector matches in an element
 * and below it. The element itself is also found when it matches, as with
 * Appium, see `getSearchRoots` of the element registry.
 * mobilecli: `device.dump.ui`, the driver matches the selector in that part
 * of the UI tree.
 * @return the `no such element` error if there is none. It is not thrown,
 *         see `findElement`.
 * @throws `no such element` if the id is not of this session, also when
 *         there is none, and `stale element reference` if the element to
 *         search in is not on the screen anymore, so that WebdriverIO finds
 *         it again
 */
export async function findElementFromElement (session: Session, elementId: string, using: string, value: string) {
    // without an id the search would be on the whole screen: fail as every element command does
    session.elements.getQuery(elementId)
    const [element] = await findElementReferences(session, using, value, elementId)
    return element || {
        error: 'no such element',
        message: `No element in or below the element with the id "${elementId}" matches the selector "${value}" (${using})`,
        stacktrace: ''
    }
}
