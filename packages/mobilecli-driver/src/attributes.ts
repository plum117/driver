import { PACKAGE_NAME } from './constants.js'
import { isNodeOnScreen, type TreeNode } from './tree.js'
import type { Session } from './types.js'

/**
 * `getAttribute(name)` returns what Appium returns for the attribute: what
 * UiAutomator2 returns on Android, and what XCUITest returns on iOS. The
 * driver translates the UI tree of mobilecli (`device.dump.ui`) to it, so a
 * test that reads an attribute with Appium reads the same with the driver:
 * - a string, booleans as `'true'` and `'false'`
 * - a value that the element does not have is the string `'null'` on
 *   Android, as UiAutomator2 returns it, and `null` on iOS
 * - the names of Appium, with their aliases (`content-desc` and
 *   `contentDescription`, `value` and `wdValue`)
 *
 * Only what the UI tree has: an attribute that XCUITest reads with an extra
 * call for every element (`hittable`, `accessible`, `traits`, ...) is not in
 * it, and fails.
 */

const bool = (value: boolean | undefined) => (value === true ? 'true' : 'false')

/**
 * the first string that is not empty
 */
const firstText = (...values: (string | undefined)[]) => values.find((value) => typeof value === 'string' && value !== '')

/**
 * How the driver reads an attribute from an element of the UI tree
 */
interface Attribute {
    read (node: TreeNode, session: Session): string | null
    /**
     * the first mobilecli that has it in its UI tree, if it is newer than
     * the mobilecli that the driver works with
     */
    since?: string
}

/**
 * The first mobilecli with `checkable`, `focusable`, `longClickable`,
 * `password`, `scrollable`, `package` and `visible` in the UI tree of
 * Android. An older one leaves them out, which is the same as `false`, so
 * the driver checks the version instead of returning a wrong `'false'`.
 */
export const ANDROID_NODE_PROPERTIES_VERSION = '1.0.30'

/**
 * UiAutomator2 returns the string `'null'` for a value that an element does
 * not have
 */
const androidText = (value: string | undefined) => value ?? 'null'

const ANDROID_ATTRIBUTES: Record<string, Attribute> = {
    checkable: { read: (node) => bool(node.checkable), since: ANDROID_NODE_PROPERTIES_VERSION },
    checked: { read: (node) => bool(node.checked) },
    class: { read: (node) => node.type },
    clickable: { read: (node) => bool(node.clickable) },
    'content-desc': { read: (node) => androidText(node.label) },
    enabled: { read: (node) => bool(node.enabled !== false) },
    focusable: { read: (node) => bool(node.focusable), since: ANDROID_NODE_PROPERTIES_VERSION },
    focused: { read: (node) => bool(node.focused) },
    'long-clickable': { read: (node) => bool(node.longClickable), since: ANDROID_NODE_PROPERTIES_VERSION },
    package: { read: (node) => androidText(node.package), since: ANDROID_NODE_PROPERTIES_VERSION },
    password: { read: (node) => bool(node.password), since: ANDROID_NODE_PROPERTIES_VERSION },
    'resource-id': { read: (node) => androidText(node.identifier) },
    scrollable: { read: (node) => bool(node.scrollable), since: ANDROID_NODE_PROPERTIES_VERSION },
    selected: { read: (node) => bool(node.selected) },
    /**
     * never `'null'`: an empty text field shows its hint, and UiAutomator2
     * returns the hint as its text. mobilecli has the hint as `placeholder`.
     */
    text: { read: (node) => firstText(node.text, node.placeholder) ?? '' },
    hint: { read: (node) => androidText(node.placeholder) },
    bounds: { read: ({ rect: { x, y, width, height } }) => `[${x},${y}][${x + width},${y + height}]` },
    /**
     * mobilecli says when the element is not visible to the user.
     * UiAutomator2 leaves such an element out of the tree: with Appium a
     * test does not find it at all.
     */
    displayed: { read: (node) => bool(node.visible !== false), since: ANDROID_NODE_PROPERTIES_VERSION }
}

const ANDROID_ALIASES: Record<string, string> = {
    className: 'class',
    contentDescription: 'content-desc',
    longClickable: 'long-clickable',
    resourceId: 'resource-id',
    name: 'text'
}

/**
 * attributes of UiAutomator2 that the UI tree of mobilecli does not have
 */
const ANDROID_NOT_IN_TREE = ['selection-start', 'selection-end', 'extras', 'contentSize']

/**
 * the element types whose value is their text, which XCUITest replaces with
 * the placeholder when the field is empty
 */
const IOS_TEXT_TYPES = ['TextField', 'SecureTextField', 'SearchField', 'TextView']

/**
 * The value as XCUITest returns it (`wdValue` of WebDriverAgent): what the
 * element says, else
 * - the label for a static text
 * - `'1'` for a selected button
 * - the placeholder for an empty text field
 * and `'0'` or `'1'` for a switch. An empty value is `null`.
 */
function iosValue (node: TreeNode): string | null {
    if (node.type === 'Switch') {
        return node.value === '1' ? '1' : '0'
    }
    let value = firstText(node.value)
    if (node.type === 'StaticText') {
        value ??= firstText(node.label)
    } else if (node.type === 'Button') {
        value ??= node.selected === true ? '1' : undefined
    } else if (IOS_TEXT_TYPES.includes(node.type)) {
        value ??= firstText(node.placeholder)
    }
    return value ?? null
}

/**
 * XCUITest says that an element is visible when it is on the screen: the
 * UI tree of mobilecli also has elements that are scrolled away. The size
 * of the screen is the last one the driver knows, see `getScreenSize`.
 * Without it, an element with a size is visible.
 */
function isOnScreen (node: TreeNode, session: Session) {
    if (node.rect.width <= 0 || node.rect.height <= 0) {
        return false
    }
    const screen = session.device.screenSize
    if (!screen) {
        return true
    }
    return isNodeOnScreen(node, screen)
}

const IOS_ATTRIBUTES: Record<string, Attribute> = {
    type: { read: (node) => `XCUIElementType${node.type}` },
    /**
     * the accessibility identifier, else the label
     */
    name: { read: (node) => firstText(node.name, node.identifier, node.label) ?? null },
    /**
     * WebDriverAgent turns an empty label into `null`, except for a text field
     */
    label: { read: (node) => ['TextField', 'SecureTextField'].includes(node.type) ? node.label ?? '' : firstText(node.label) ?? null },
    value: { read: iosValue },
    placeholderValue: { read: (node) => node.placeholder ?? null },
    enabled: { read: (node) => bool(node.enabled !== false) },
    selected: { read: (node) => bool(node.selected) },
    focused: { read: (node) => bool(node.focused) },
    visible: { read: (node, session) => bool(isOnScreen(node, session)) },
    /**
     * in the order that XCUITest returns it
     */
    rect: { read: ({ rect: { x, y, width, height } }) => JSON.stringify({ y, x, width, height }) }
}

/**
 * attributes of XCUITest that the UI tree of mobilecli does not have:
 * WebDriverAgent reads them with an extra call for every element, which
 * would make every look at the screen slower
 */
const IOS_NOT_IN_TREE = [
    'UID', 'accessibilityContainer', 'accessible', 'customActions', 'frame', 'hittable',
    'index', 'maxValue', 'minValue', 'nativeFrame', 'traits'
]

/**
 * The attributes of an element in the XML of Appium, which is what an XPath
 * selector reads (`xpath.ts`): the values of `getAttribute()`, so that
 * `//*[@text="Email"]` finds the element whose `getAttribute('text')` is
 * `Email`. Measured on 2027-01-01 against the page source of UiAutomator2
 * and XCUITest for three screens of the demo app:
 * - Android: an element only has a `content-desc`, `resource-id` or `hint`
 *   if it has one. `text` is always there, empty or with the hint of an
 *   empty text field.
 * - iOS: an element only has a `name`, `label`, `value` or
 *   `placeholderValue` if it has one. A text field has an empty `label`.
 * Not there, as mobilecli does not have them: `accessible` and `traits` on
 * iOS, and on Android the attributes that UiAutomator2 adds for
 * accessibility (`a11y-important`, `drawing-order`, `window-id`, ...) and
 * for a text field (`input-type`, `multiline`, `max-text-length`).
 * @param index   the place of the element among the children of its parent
 * @param screen  the size of the screen, for `visible` on iOS
 * @return the attributes in the order of the XML, `undefined` for one that
 *         the element does not have
 */
export function getXmlAttributes (
    node: TreeNode,
    platform: string,
    index: number,
    screen?: { width: number, height: number }
): Record<string, string | undefined> {
    const session = { device: { screenSize: screen } } as Session
    const read = (attributes: Record<string, Attribute>, name: string) => attributes[name].read(node, session) ?? undefined
    if (platform === 'android') {
        const android = (name: string) => read(ANDROID_ATTRIBUTES, name)
        return {
            index: String(index),
            package: node.package ?? '',
            class: android('class'),
            text: android('text'),
            'content-desc': firstText(node.label),
            'resource-id': firstText(node.identifier),
            checkable: android('checkable'),
            checked: android('checked'),
            clickable: android('clickable'),
            enabled: android('enabled'),
            focusable: android('focusable'),
            focused: android('focused'),
            'long-clickable': android('long-clickable'),
            password: android('password'),
            scrollable: android('scrollable'),
            selected: android('selected'),
            bounds: android('bounds'),
            displayed: android('displayed'),
            // a text field always has a hint in the XML of UiAutomator2, also an empty one
            hint: firstText(node.placeholder) ?? (node.type.endsWith('EditText') ? '' : undefined)
        }
    }
    const ios = (name: string) => read(IOS_ATTRIBUTES, name)
    return {
        type: ios('type'),
        value: ios('value'),
        name: ios('name'),
        label: ios('label'),
        enabled: ios('enabled'),
        visible: ios('visible'),
        x: String(node.rect.x),
        y: String(node.rect.y),
        width: String(node.rect.width),
        height: String(node.rect.height),
        index: String(index),
        placeholderValue: ios('placeholderValue')
    }
}

/**
 * `wdValue` is `value`, `wdUID` is `UID`, as in XCUITest
 */
function iosName (name: string) {
    if (!/^wd[A-Z]/.test(name)) {
        return name
    }
    const rest = name.slice(2)
    return rest === 'UID' ? rest : rest[0].toLowerCase() + rest.slice(1)
}

function platformName (session: Session) {
    return session.device.platform === 'android' ? 'Android' : 'iOS'
}

/**
 * The attribute that a name stands for on the platform of the session.
 * @throws if the driver does not support the attribute: before the driver
 *         looks at the screen, as Appium fails before it reads the element
 */
export function getAttributeDefinition (session: Session, name: string): Attribute {
    const android = session.device.platform === 'android'
    const key = android ? ANDROID_ALIASES[name] ?? name : iosName(name)
    const attributes = android ? ANDROID_ATTRIBUTES : IOS_ATTRIBUTES
    if (Object.hasOwn(attributes, key)) {
        return attributes[key]
    }

    const supported = Object.keys(attributes).join(', ')
    const notInTree = android ? ANDROID_NOT_IN_TREE : IOS_NOT_IN_TREE
    if (notInTree.includes(key)) {
        throw new Error(
            `The attribute "${name}" is not supported by ${PACKAGE_NAME} on ${platformName(session)}: ` +
            `the UI tree of mobilecli does not have it. Supported are: ${supported}.`
        )
    }
    throw new Error(`The attribute "${name}" is not known on ${platformName(session)}. Supported are: ${supported}.`)
}

/**
 * whether version `a` is `b` or later, for versions such as `1.0.30`
 */
function isAtLeast (a: string, b: string) {
    const parts = (version: string) => version.split('.').map((part) => parseInt(part, 10))
    const [left, right] = [parts(a), parts(b)]
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
        const difference = (left[i] || 0) - (right[i] || 0)
        if (difference !== 0) {
            return difference > 0
        }
    }
    return true
}

/**
 * The version of the mobilecli server (`server.info`), asked once in a
 * session. A local build says `dev`.
 * @throws if the server does not answer. That is not remembered: the next
 *         attribute asks again.
 */
async function getMobilecliVersion (session: Session) {
    session.mobilecliVersion ??= (await session.rpc.call<{ version?: string }>('server.info'))?.version || 'unknown'
    return session.mobilecliVersion
}

/**
 * @throws if the mobilecli server is too old for the attribute
 */
export async function checkAttributeSupport (session: Session, name: string, attribute: Attribute) {
    if (!attribute.since) {
        return
    }
    const version = await getMobilecliVersion(session)
    if (version === 'dev' || (/^\d+(\.\d+)*$/.test(version) && isAtLeast(version, attribute.since))) {
        return
    }
    throw new Error(
        `The attribute "${name}" needs mobilecli ${attribute.since} or later, the mobilecli server is ${version}. ` +
        'Update the mobilecli package.'
    )
}
