import type { TreeNode } from './tree.js'

/**
 * The full tree: every element that the device reports, in the shape of
 * the UI tree (`TreeNode`).
 *
 * The UI tree of `device.dump.ui` leaves elements out: on iOS everything
 * that is not a control or a text and has no identifier, on Android every
 * layout without a text, a description or an id. That is what a test needs
 * for a selector that names one element, and it keeps a look at the screen
 * small. XPath is different: it walks from one element to another
 * (`//android.view.ViewGroup[2]/android.widget.TextView`, `/..`), and the
 * elements in between are the ones that are left out.
 *
 * So for XPath the driver asks mobilecli for the tree as the device gave
 * it (`format: "raw"` of `device.dump.ui`) and translates it here, the way
 * mobilecli does it for its own UI tree, without leaving elements out:
 * - Android: `toScreenElement` in `mobilecli/internal/devices/android.go`
 * - iOS: `SourceTreeElement` in `AXElement.swift` of the agent, and
 *   `filterSourceElements` in `mobilecli/internal/devices/devicekit/source.go`
 */

/**
 * an element of the raw dump of Android, see `uiNode` in
 * `mobilecli/internal/devices/android.go`
 */
interface AndroidRawNode {
    class?: string
    text?: string
    hint?: string
    'content-desc'?: string
    'resource-id'?: string
    focused?: boolean
    enabled?: boolean
    checked?: boolean
    checkable?: boolean
    clickable?: boolean
    selected?: boolean
    focusable?: boolean
    'long-clickable'?: boolean
    password?: boolean
    scrollable?: boolean
    package?: string
    visible?: boolean
    editable?: boolean
    range?: { current?: number } | null
    rect?: Partial<TreeNode['rect']>
    children?: AndroidRawNode[] | null
}

/**
 * an element of the raw dump of iOS, see `AXElement` in `AXElement.swift`
 * of the agent
 */
interface IOSRawNode {
    elementType?: number
    identifier?: string
    label?: string
    value?: string | null
    placeholderValue?: string | null
    enabled?: boolean
    selected?: boolean
    hasFocus?: boolean
    frame?: { X?: number, Y?: number, Width?: number, Height?: number }
    children?: IOSRawNode[] | null
}

/**
 * the names of `XCUIElement.ElementType`, as the agent has them
 * (`elementTypeNames` in `AXElement.swift`)
 */
const IOS_ELEMENT_TYPES = [
    'Any', 'Other', 'Application', 'Group', 'Window', 'Sheet', 'Drawer', 'Alert', 'Dialog', 'Button',
    'RadioButton', 'RadioGroup', 'CheckBox', 'DisclosureTriangle', 'PopUpButton', 'ComboBox', 'MenuButton',
    'ToolbarButton', 'Popover', 'Keyboard', 'Key', 'NavigationBar', 'TabBar', 'TabGroup', 'Toolbar', 'StatusBar',
    'Table', 'TableRow', 'TableColumn', 'Outline', 'OutlineRow', 'Browser', 'CollectionView', 'Slider',
    'PageIndicator', 'ProgressIndicator', 'ActivityIndicator', 'SegmentedControl', 'Picker', 'PickerWheel',
    'Switch', 'Toggle', 'Link', 'Image', 'Icon', 'SearchField', 'ScrollView', 'ScrollBar', 'StaticText',
    'TextField', 'SecureTextField', 'DatePicker', 'TextView', 'Menu', 'MenuItem', 'MenuBar', 'MenuBarItem', 'Map',
    'WebView', 'IncrementArrow', 'DecrementArrow', 'Timeline', 'RatingIndicator', 'ValueIndicator', 'SplitGroup',
    'Splitter', 'RelevanceIndicator', 'ColorWell', 'HelpTag', 'Matte', 'DockItem', 'Ruler', 'RulerMarker', 'Grid',
    'LevelIndicator', 'Cell', 'LayoutArea', 'LayoutItem', 'Handle', 'Stepper', 'Tab', 'TouchBar', 'StatusItem'
]

const hasText = (value: unknown): value is string => typeof value === 'string' && value !== ''

const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/**
 * the text of a place on a slider: `50`, not `50.0`, as `rangeValue` of
 * mobilecli
 */
function getAndroidValue (raw: AndroidRawNode) {
    if (raw.range && typeof raw.range.current === 'number') {
        return String(raw.range.current)
    }
    return raw.editable ? raw.text : undefined
}

/**
 * UiAutomator2 leaves an element that the user can not see out of its XML,
 * with everything below it (its setting `allowInvisibleElements` is off by
 * default). Measured on 2027-01-01: `//*` finds the same number of elements
 * as `//*[@displayed="true"]` with Appium. mobilecli keeps such an element
 * in its UI tree, as not visible.
 */
const isAndroidVisible = (raw: AndroidRawNode) => raw.visible !== false

/**
 * The place of an element among the children of its parent on the device,
 * where that is not its place in the full tree: UiAutomator2 counts the
 * children that the user can not see too, so its `index` has gaps.
 */
const siblingIndexes = new WeakMap<TreeNode, number>()

export function getSiblingIndex (node: TreeNode) {
    return siblingIndexes.get(node)
}

/**
 * the elements that the user can see, each with its place among all of them
 */
function toAndroidNodes (nodes: AndroidRawNode[]) {
    return nodes.flatMap((raw, index) => {
        if (!isAndroidVisible(raw)) {
            return []
        }
        const node = toAndroidNode(raw)
        siblingIndexes.set(node, index)
        return [node]
    })
}

function toAndroidNode (raw: AndroidRawNode): TreeNode {
    const value = getAndroidValue(raw)
    const children = toAndroidNodes(raw.children ?? [])
    return {
        type: raw.class || 'text',
        text: raw.text ?? '',
        ...(hasText(raw.hint) ? { placeholder: raw.hint } : {}),
        ...(hasText(raw['content-desc']) ? { label: raw['content-desc'] } : {}),
        ...(hasText(raw['resource-id']) ? { identifier: raw['resource-id'] } : {}),
        ...(hasText(value) ? { value } : {}),
        rect: { x: number(raw.rect?.x), y: number(raw.rect?.y), width: number(raw.rect?.width), height: number(raw.rect?.height) },
        // a state is only there when it is not the default, as in the UI tree
        ...(raw.focused ? { focused: true } : {}),
        ...(raw.enabled === false ? { enabled: false } : {}),
        ...(raw.checked ? { checked: true } : {}),
        ...(raw.selected ? { selected: true } : {}),
        ...(raw.clickable ? { clickable: true } : {}),
        ...(raw.checkable ? { checkable: true } : {}),
        ...(raw.focusable ? { focusable: true } : {}),
        ...(raw['long-clickable'] ? { longClickable: true } : {}),
        ...(raw.password ? { password: true } : {}),
        ...(raw.scrollable ? { scrollable: true } : {}),
        ...(hasText(raw.package) ? { package: raw.package } : {}),
        ...(children.length > 0 ? { children } : {})
    }
}

function toIOSNode (raw: IOSRawNode): TreeNode {
    const type = IOS_ELEMENT_TYPES[raw.elementType ?? -1] ?? 'Unknown'
    const identifier = hasText(raw.identifier) ? raw.identifier : undefined
    const label = hasText(raw.label) ? raw.label : undefined
    const name = identifier ?? label
    /**
     * Whole points, as XCUITest has them: the smallest frame of whole
     * points around the frame of the element (`CGRectIntegral`). Measured
     * on 2027-01-01 against the page source of XCUITest: a frame of
     * `118.33, 155.67, 57.33, 28.67` is `118, 155, 58, 30` there. mobilecli
     * cuts the decimals off each number in its UI tree (`118, 155, 57, 28`).
     */
    const left = Math.floor(number(raw.frame?.X))
    const top = Math.floor(number(raw.frame?.Y))
    const rect = {
        x: left,
        y: top,
        width: Math.ceil(number(raw.frame?.X) + number(raw.frame?.Width)) - left,
        height: Math.ceil(number(raw.frame?.Y) + number(raw.frame?.Height)) - top
    }
    const children = (raw.children ?? []).map(toIOSNode)
    return {
        type,
        ...(label !== undefined ? { label } : {}),
        ...(name !== undefined ? { name } : {}),
        ...(typeof raw.value === 'string' ? { value: raw.value } : {}),
        ...(typeof raw.placeholderValue === 'string' ? { placeholder: raw.placeholderValue } : {}),
        ...(identifier !== undefined ? { identifier } : {}),
        rect,
        /**
         * mobilecli leaves an element without a size, or one that starts
         * left of or above the screen, out of its UI tree
         * (`isVisible` in `source.go`). Here it stays, as not visible.
         */
        ...(rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0 ? {} : { visible: false }),
        ...(raw.hasFocus ? { focused: true } : {}),
        ...(raw.enabled === false ? { enabled: false } : {}),
        ...(raw.selected ? { selected: true } : {}),
        // a switch only has its state as the value "1" or "0"
        ...(type === 'Switch' && raw.value === '1' ? { checked: true } : {}),
        ...(children.length > 0 ? { children } : {})
    }
}

/**
 * The raw dump of mobilecli as a full tree.
 * @param rawData   `rawData` of `device.dump.ui` with `format: "raw"`
 * @param platform  the platform of the device, as mobilecli names it
 * @throws if the raw dump is not one that the driver can read. On Android
 *         that is the XML of `uiautomator dump`, which mobilecli falls back
 *         to when its agent on the device does not answer.
 */
export function toFullTree (rawData: unknown, platform: string): TreeNode[] {
    if (platform === 'android') {
        let data = rawData
        if (typeof data === 'string') {
            try {
                data = JSON.parse(data)
            } catch {
                data = undefined
            }
        }
        const hierarchy = (data as { hierarchy?: AndroidRawNode[] } | undefined)?.hierarchy
        if (!Array.isArray(hierarchy)) {
            throw new Error(
                'An XPath selector needs the full UI tree of the device, and mobilecli did not return one that the driver can read. ' +
                'It does so when its agent on the Android device does not answer and it falls back to "uiautomator dump".'
            )
        }
        return toAndroidNodes(hierarchy)
    }

    if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
        throw new Error('An XPath selector needs the full UI tree of the device, and mobilecli did not return one that the driver can read.')
    }
    const root = rawData as IOSRawNode
    /**
     * The agent wraps the app in an element without a type, with a second
     * one for the status bar, which is empty if it was not asked for.
     * Neither is in the XML of XCUITest.
     */
    const isAny = (node: IOSRawNode) => (node.elementType ?? 0) === 0
    return (isAny(root) ? (root.children ?? []).filter((child) => !isAny(child)) : [root]).map(toIOSNode)
}

/**
 * the full tree of a look at the screen, and the size of the screen then
 */
export interface FullLook {
    full: TreeNode[]
    screen?: { width: number, height: number }
}

const fullLooks = new WeakMap<TreeNode[], FullLook>()

/**
 * keep the full tree of a look at the screen with its UI tree
 */
export function setFullTree (tree: TreeNode[], look: FullLook) {
    fullLooks.set(tree, look)
}

/**
 * the full tree of the look at the screen that a UI tree is of, `undefined`
 * if that look did not take it
 */
export function getFullTree (tree: TreeNode[]) {
    return fullLooks.get(tree)
}
