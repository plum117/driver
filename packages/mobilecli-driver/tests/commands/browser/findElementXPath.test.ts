import path from 'node:path'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { findElement } from '../../../src/commands/browser/findElement.js'
import { findElements } from '../../../src/commands/browser/findElements.js'
import { elementClick } from '../../../src/commands/element/elementClick.js'
import { findElementFromElement } from '../../../src/commands/element/findElementFromElement.js'
import { findElementsFromElement } from '../../../src/commands/element/findElementsFromElement.js'
import { getElementAttribute } from '../../../src/commands/element/getElementAttribute.js'
import { getElementRect } from '../../../src/commands/element/getElementRect.js'
import { getElementText } from '../../../src/commands/element/getElementText.js'
import { isElementDisplayed } from '../../../src/commands/element/isElementDisplayed.js'
import { mobileScrollToElement } from '../../../src/commands/mobile/scrollScripts.js'
import { scrollIntoView } from '../../../src/commands/mobile/scrollIntoView.js'
import { ElementRegistry } from '../../../src/elements.js'
import { shortenResult } from '../../../src/rpc.js'
import { dumpUI, getInViewInLastLook } from '../../../src/screen.js'
import type { TreeNode } from '../../../src/tree.js'
import { ANDROID_RAW, IOS_RAW } from '../../__fixtures__/rawTrees.js'
import { ANDROID_DEVICE, IOS_DEVICE, getRequests, mockServer } from '../../__fixtures__/server.js'
import { ELEMENT_KEY, NO_WAIT, createSession, findElementId, getTaps, mockScreen } from '../../__fixtures__/session.js'
import { ANDROID_TREE, IOS_TREE } from '../../__fixtures__/trees.js'

vi.mock('@wdio/logger', () => import(path.join(process.cwd(), 'tests', '__mocks__', '@wdio/logger')))

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

type Reference = Record<string, string>

const GENERAL = 'com.apple.settings.general'
const LIST = 'com.apple.settings.sidebar.collectionView'

/**
 * the looks at the screen that were sent to the server: `json` for the UI
 * tree and `raw` for the raw tree
 */
const getLooks = (fetchMock: ReturnType<typeof mockServer>) => getRequests(fetchMock)
    .filter(({ method }) => method === 'device.dump.ui')
    .map(({ params }) => params.format ?? 'json')

const idOf = (reference: unknown) => (reference as Reference)[ELEMENT_KEY]

const countOthers = (nodes: TreeNode[]): number => nodes.reduce((count, node) => count + (node.type === 'XCUIElementTypeOther' || node.type === 'Other' ? 1 : 0) + countOthers(node.children ?? []), 0)
const IOS_TREE_OTHERS = countOthers(IOS_TREE)

describe('XPath', () => {
    describe('the full tree', () => {
        it('does not take the raw tree for a test without XPath', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)

            await findElementId(session, 'accessibility id', GENERAL)
            await findElementId(session, 'class name', 'XCUIElementTypeButton')

            expect(getLooks(fetchMock)).toEqual(['json', 'json'])
        })

        it('takes only the raw tree in a look for XPath, without a setting: it takes as long as a look for another selector', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)

            const element = await findElement(session, 'xpath', '//XCUIElementTypeCell/XCUIElementTypeButton')

            expect(Object.keys(element as Reference)).toEqual([ELEMENT_KEY])
            expect(getLooks(fetchMock)).toEqual(['raw'])
            expect(getRequests(fetchMock)[0].params).toEqual({ deviceId: IOS_DEVICE.id, format: 'raw' })
            expect(session.lastDump!.fullOnly).toBe(true)
        })

        it('does not take the raw tree in a look for another selector, also after XPath: that selector is not slower', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            await findElementId(session, 'xpath', '//XCUIElementTypeButton')
            session.lastDump = undefined
            fetchMock.mockClear()

            const general = await findElementId(session, 'accessibility id', GENERAL)
            session.elements.forgetObservations()
            await getElementText(session, general)

            expect(getLooks(fetchMock)).toEqual(['json', 'json'])
        })

        it('takes only the raw tree in every look for an element of XPath', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            const button = await findElementId(session, 'xpath', '(//XCUIElementTypeButton)[1]')
            session.elements.forgetObservations()
            fetchMock.mockClear()

            await expect(getElementText(session, button)).resolves.toBe('General')

            expect(getLooks(fetchMock)).toEqual(['raw'])
        })

        it('takes only the raw tree for another selector in an element of XPath, and both trees for XPath in an element of another selector', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            const cell = await findElementId(session, 'xpath', '(//XCUIElementTypeCell)[1]')
            const list = await findElementId(session, 'accessibility id', LIST)
            session.lastDump = undefined
            fetchMock.mockClear()

            // the element of XPath is found in the full tree, and the button in it
            const inXPath = idOf(await findElementFromElement(session, cell, 'class name', 'XCUIElementTypeButton'))
            expect(getLooks(fetchMock)).toEqual(['raw'])

            // the list is found in the UI tree, and XPath starts at it in the full tree
            session.lastDump = undefined
            fetchMock.mockClear()
            const inList = await findElementsFromElement(session, list, 'xpath', './/XCUIElementTypeButton') as Reference[]
            expect(inList).toHaveLength(2)
            expect(getLooks(fetchMock)).toEqual(['json', 'raw'])
            expect(session.lastDump!.fullOnly).toBeUndefined()

            session.lastDump = undefined
            session.elements.forgetObservations()
            fetchMock.mockClear()
            await expect(getElementText(session, inXPath)).resolves.toBe('General')
            expect(getLooks(fetchMock)).toEqual(['raw'])

            session.elements.forgetObservations()
            fetchMock.mockClear()
            await expect(getElementText(session, idOf(inList[1]))).resolves.toBe('Accessibility')
            expect(getLooks(fetchMock)).toEqual(['json', 'raw'])
        })

        it('does not use a look for XPath for another selector: it has no UI tree', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            await findElementId(session, 'xpath', '//XCUIElementTypeCollectionView', { justNow: true })
            const all = await findElements(session, 'class name', 'XCUIElementTypeOther') as Reference[]

            // the full tree has one more XCUIElementTypeOther than the UI tree
            expect(all).toHaveLength(IOS_TREE_OTHERS)
            expect(getLooks(fetchMock)).toEqual(['raw', 'json'])
        })

        it('does not use a look for XPath for XPath in an element of another selector, and uses one with both trees for all', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            const list = await findElementId(session, 'accessibility id', LIST)
            await findElementId(session, 'xpath', '//XCUIElementTypeCollectionView', { justNow: true })
            fetchMock.mockClear()

            await expect(findElementsFromElement(session, list, 'xpath', './/XCUIElementTypeButton')).resolves.toHaveLength(2)
            expect(getLooks(fetchMock)).toEqual(['json', 'raw'])

            // the look with both trees serves every selector
            await findElement(session, 'xpath', '//XCUIElementTypeCell')
            await findElement(session, 'accessibility id', GENERAL)
            expect(getLooks(fetchMock)).toEqual(['json', 'raw'])
        })

        it('looks again for an element of XPath when the last look was for another selector', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            const button = await findElementId(session, 'xpath', '(//XCUIElementTypeButton)[1]')
            session.lastDump = undefined
            await findElementId(session, 'accessibility id', LIST)
            session.elements.forgetObservations()
            fetchMock.mockClear()

            await expect(getElementText(session, button)).resolves.toBe('General')

            expect(getLooks(fetchMock)).toEqual(['raw'])
        })

        it('reads the place of an element of XPath in a new look when the last look has no full tree', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            const button = await findElementId(session, 'xpath', '(//XCUIElementTypeButton)[1]', { justNow: true })
            fetchMock.mockClear()

            // the look of the find has the full tree
            await expect(getInViewInLastLook(session, button)).resolves.toEqual({ x: 16, y: 293, width: 371, height: 53 })
            expect(getLooks(fetchMock)).toEqual([])

            // as after a wait for a still screen, which looks without an element
            await dumpUI(session)
            fetchMock.mockClear()

            await expect(getInViewInLastLook(session, button)).resolves.toEqual({ x: 16, y: 293, width: 371, height: 53 })
            expect(getLooks(fetchMock)).toEqual(['raw'])
        })

        it('takes the size of the screen after a turn of the device for visible on iOS, with one device.info', async () => {
            const session = createSession()
            session.device = { ...session.device, screenSize: { width: 402, height: 874, scale: 3 } }
            const frame = (X: number, Y: number, Width: number, Height: number) => ({ X, Y, Width, Height })
            // held in landscape: the button is right of the width of the screen in portrait
            const rawData = { elementType: 0, frame: frame(0, 0, 0, 0), children: [
                { elementType: 2, label: 'app', frame: frame(0, 0, 874, 402), children: [
                    { elementType: 9, label: 'right', frame: frame(700, 100, 100, 44) },
                    { elementType: 9, label: 'below', frame: frame(100, 500, 100, 44) }
                ] }
            ] }
            const fetchMock = mockServer({
                'device.dump.ui': () => ({ rawData }),
                'device.info': () => ({ device: { ...IOS_DEVICE, screenSize: { width: 874, height: 402, scale: 3 } } })
            })

            const visible = await findElements(session, 'xpath', '//XCUIElementTypeButton[@visible="true"]') as Reference[]
            session.lastDump = undefined
            await findElements(session, 'xpath', '//XCUIElementTypeButton[@visible="true"]')

            expect(visible).toHaveLength(1)
            await expect(getElementAttribute(session, idOf(visible[0]), 'label')).resolves.toBe('right')
            expect(getRequests(fetchMock).map(({ method }) => method)).toEqual(['device.dump.ui', 'device.info', 'device.dump.ui'])
        })

        it('does not use a look for another selector, which has no full tree', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            await findElementId(session, 'accessibility id', GENERAL, { justNow: true })

            await findElement(session, 'xpath', '//XCUIElementTypeButton')

            expect(getLooks(fetchMock)).toEqual(['json', 'raw'])
        })

        it('shares a look between XPath finds', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)

            await findElement(session, 'xpath', '//XCUIElementTypeButton')
            await findElement(session, 'xpath', '//XCUIElementTypeCell')
            const cell = await findElementId(session, 'xpath', '(//XCUIElementTypeCell)[2]', { justNow: true })
            await findElementFromElement(session, cell, 'class name', 'XCUIElementTypeButton')

            expect(getLooks(fetchMock)).toEqual(['raw'])
        })

        it('looks again for XPath that matches nothing in the last look', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            await findElement(session, 'xpath', '//XCUIElementTypeButton')

            const missing = await findElement(session, 'xpath', '//XCUIElementTypeSwitch')

            expect(missing).toMatchObject({ error: 'no such element' })
            expect(getLooks(fetchMock)).toEqual(['raw', 'raw'])
        })

        it('knows from the selector which trees a look needs', () => {
            const elements = new ElementRegistry()
            const byId = elements.register({ using: 'accessibility id', value: 'a', index: 0 })
            const byXPath = elements.register({ using: 'xpath', value: '//*', index: 0 })
            const inFull = elements.register({ using: 'class name', value: 'XCUIElementTypeCell', index: 0, full: true })
            const inXPath = elements.register({ using: 'accessibility id', value: 'b', index: 0, parent: byXPath })
            const xpathInId = elements.register({ using: 'xpath', value: './/*', index: 0, parent: byId })

            expect(elements.getTreeNeed(byId)).toBe('ui')
            expect(elements.getTreeNeed(elements.register({ using: 'accessibility id', value: 'c', index: 0, parent: byId }))).toBe('ui')
            // found in the full tree from the top
            expect(elements.getTreeNeed(byXPath)).toBe('full')
            expect(elements.getTreeNeed(inFull)).toBe('full')
            expect(elements.getTreeNeed(inXPath)).toBe('full')
            expect(elements.getTreeNeed(elements.register({ using: 'xpath', value: './/*', index: 0, parent: inXPath }))).toBe('full')
            // the element at the top is found in the UI tree
            expect(elements.getTreeNeed(xpathInId)).toBe('both')
            expect(elements.getTreeNeed(elements.register({ using: 'accessibility id', value: 'd', index: 0, parent: xpathInId }))).toBe('both')
            // the selector of a find
            expect(elements.getTreeNeed({ using: 'xpath' })).toBe('full')
            expect(elements.getTreeNeed({ using: 'accessibility id' })).toBe('ui')
            expect(elements.getTreeNeed({ using: 'accessibility id', parent: byId })).toBe('ui')
            expect(elements.getTreeNeed({ using: 'accessibility id', parent: inFull })).toBe('full')
            expect(elements.getTreeNeed({ using: 'xpath', parent: byId })).toBe('both')
            expect(elements.getTreeNeed({ using: 'xpath', parent: byXPath })).toBe('full')
            // an id that is not of this session
            expect(elements.getTreeNeed('nope')).toBe('ui')
        })

        it('gives an element of the full tree another id than the same selector in the UI tree', () => {
            const elements = new ElementRegistry()
            const query = { using: 'class name', value: 'XCUIElementTypeOther', index: 0 } as const

            expect(elements.register({ ...query, full: true })).not.toBe(elements.register(query))
            expect(elements.register({ ...query, full: true })).toBe(elements.register({ ...query, full: true }))
        })

        it('fails with what is wrong if mobilecli has no raw tree that the driver can read', async () => {
            const session = createSession(ANDROID_DEVICE)
            mockScreen(ANDROID_TREE, '<?xml version="1.0"?><hierarchy rotation="0"></hierarchy>')

            await expect(findElement(session, 'xpath', '//android.widget.EditText')).rejects.toThrow(
                'An XPath selector needs the full UI tree of the device, and mobilecli did not return one that the driver can read. ' +
                'It does so when its agent on the Android device does not answer and it falls back to "uiautomator dump".'
            )
        })

        it('leaves the raw tree out of the debug log', () => {
            expect(shortenResult({ rawData: ANDROID_RAW })).toEqual({ rawData: `<the raw UI tree, ${ANDROID_RAW.length} characters>` })
            expect(shortenResult({ rawData: IOS_RAW })).toEqual({ rawData: `<the raw UI tree, ${JSON.stringify(IOS_RAW).length} characters>` })
            expect(shortenResult({ elements: [] })).toEqual({ elements: [] })
        })
    })

    describe('findElement and findElements', () => {
        it('finds an element that the UI tree does not have', async () => {
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)

            const cell = idOf(await findElement(session, 'xpath', '//XCUIElementTypeCell[.//*[@label="Accessibility"]]'))

            await expect(getElementAttribute(session, cell, 'type')).resolves.toBe('XCUIElementTypeCell')
            await expect(getElementRect(session, cell)).resolves.toEqual({ x: 16, y: 345, width: 370, height: 52 })
        })

        it('finds all elements in the order of the tree, each with its own id', async () => {
            const session = createSession(ANDROID_DEVICE)
            mockScreen(ANDROID_TREE, ANDROID_RAW)

            const fields = await findElements(session, 'xpath', '//android.widget.EditText') as Reference[]

            expect(fields).toHaveLength(2)
            expect(new Set(fields.map(idOf)).size).toBe(2)
            await expect(getElementAttribute(session, idOf(fields[0]), 'content-desc')).resolves.toBe('username')
            await expect(getElementAttribute(session, idOf(fields[1]), 'content-desc')).resolves.toBe('password')
        })

        it('gives the same element the same id when it is found again', async () => {
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)

            const first = await findElementId(session, 'xpath', '//XCUIElementTypeButton[@name="com.apple.settings.general"]')
            const again = await findElementId(session, 'xpath', '//XCUIElementTypeButton[@name="com.apple.settings.general"]')

            expect(again).toBe(first)
        })

        it('returns no elements and a no such element error for XPath that matches nothing', async () => {
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)

            await expect(findElements(session, 'xpath', '//XCUIElementTypeSwitch')).resolves.toEqual([])
            await expect(findElement(session, 'xpath', '//XCUIElementTypeSwitch')).resolves.toMatchObject({ error: 'no such element' })
        })

        it('throws an invalid selector error for XPath that can not be read', async () => {
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)

            await expect(findElement(session, 'xpath', '//*[')).rejects.toThrow(expect.objectContaining({
                name: 'invalid selector',
                message: expect.stringContaining('The XPath selector "//*[" is not valid')
            }))
        })

        it('reads, taps and checks an element that was found with XPath', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            const text = await findElementId(session, 'xpath', '//XCUIElementTypeButton[@label="General"]/XCUIElementTypeStaticText')

            await expect(getElementText(session, text)).resolves.toBe('General')
            await expect(isElementDisplayed(session, text)).resolves.toBe(true)
            await elementClick(session, text)

            expect(getTaps(fetchMock)).toEqual([{ deviceId: IOS_DEVICE.id, x: 81, y: 319 }])
        })

        it('does not find an element anymore that is not on the screen anymore', async () => {
            const session = createSession(undefined, NO_WAIT)
            const { screen } = mockScreen(IOS_TREE, IOS_RAW)
            const button = await findElementId(session, 'xpath', '//XCUIElementTypeButton[@label="General"]')

            screen.raw = { ...IOS_RAW, children: [] }

            // the hint does not name the elements that only the UI tree leaves out
            await expect(getElementRect(session, button)).rejects.toThrow(
                'Element with the selector "//XCUIElementTypeButton[@label="General"]" (xpath): no matching element found after 0ms. ' +
                'Mobilecli leaves the on-screen keyboard and the status bar out of its UI tree.'
            )
        })

        it('does not show an element above the screen as displayed on iOS', async () => {
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)
            const wifi = await findElementId(session, 'xpath', '//XCUIElementTypeStaticText[@label="Wi-Fi"]')

            await expect(isElementDisplayed(session, wifi)).resolves.toBe(false)
        })
    })

    describe('chained selectors', () => {
        it('finds XPath in an element of another selector, only in that element', async () => {
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)
            const general = await findElementId(session, 'accessibility id', GENERAL)

            const texts = await findElementsFromElement(session, general, 'xpath', './/XCUIElementTypeStaticText') as Reference[]

            expect(texts).toHaveLength(1)
            await expect(getElementText(session, idOf(texts[0]))).resolves.toBe('General')
        })

        it('knows the element in the full tree by its place, which may differ by the rounding of XCUITest and no more', async () => {
            // the button is 16, 293, 370, 52 in the UI tree and 16, 293, 371, 53 in the full tree
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)
            const general = await findElementId(session, 'accessibility id', GENERAL)
            await expect(findElementsFromElement(session, general, 'xpath', './*')).resolves.toHaveLength(2)

            type Raw = { identifier?: string, frame: { Width: number }, children?: Raw[] }
            const flattenRaw = (node: Raw): Raw[] => [node, ...(node.children ?? []).flatMap(flattenRaw)]
            const moved = structuredClone(IOS_RAW) as unknown as Raw
            flattenRaw(moved).find(({ identifier }) => identifier === GENERAL)!.frame.Width += 3
            mockScreen(IOS_TREE, moved)
            session.lastDump = undefined

            await expect(findElementsFromElement(session, general, 'xpath', './*')).rejects.toMatchObject({ name: 'stale element reference' })
        })

        it('searches // only in the element too, as Appium', async () => {
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)
            const general = await findElementId(session, 'accessibility id', GENERAL)

            await expect(findElementsFromElement(session, general, 'xpath', '//XCUIElementTypeStaticText')).resolves.toHaveLength(1)
            await expect(findElementsFromElement(session, general, 'xpath', '//XCUIElementTypeNavigationBar')).resolves.toEqual([])
        })

        it('finds nothing above the element with .., as Appium', async () => {
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)
            const general = await findElementId(session, 'accessibility id', GENERAL)

            await expect(findElementFromElement(session, general, 'xpath', '..')).resolves.toMatchObject({
                error: 'no such element',
                message: `No element in or below the element with the id "${general}" matches the selector ".." (xpath)`
            })
        })

        it('finds another selector in an element of XPath, also below elements that the UI tree does not have', async () => {
            const session = createSession()
            mockScreen(IOS_TREE, IOS_RAW)
            const cell = await findElementId(session, 'xpath', '(//XCUIElementTypeCell)[2]')

            const button = idOf(await findElementFromElement(session, cell, 'class name', 'XCUIElementTypeButton'))
            const images = await findElementsFromElement(session, cell, 'accessibility id', 'chevron.forward')

            await expect(getElementAttribute(session, button, 'label')).resolves.toBe('Accessibility')
            expect(images).toHaveLength(1)
        })

        it('finds XPath in an element of XPath', async () => {
            const session = createSession(ANDROID_DEVICE)
            mockScreen(ANDROID_TREE, ANDROID_RAW)
            const login = await findElementId(session, 'xpath', '//*[@content-desc="login"]')

            const text = idOf(await findElementFromElement(session, login, 'xpath', './/android.widget.TextView'))

            await expect(getElementText(session, text)).resolves.toBe('Log in')
        })

        it('starts at the document of the element on Android, as UiAutomator2', async () => {
            const session = createSession(ANDROID_DEVICE)
            mockScreen(ANDROID_TREE, ANDROID_RAW)
            const login = await findElementId(session, 'accessibility id', 'login')

            const itself = idOf(await findElementFromElement(session, login, 'xpath', './*'))

            await expect(getElementAttribute(session, itself, 'content-desc')).resolves.toBe('login')
        })

        it('shares the look of the find of the parent', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE, IOS_RAW)
            const list = await findElementId(session, 'xpath', '//XCUIElementTypeCollectionView', { justNow: true })

            await findElementsFromElement(session, list, 'xpath', './/XCUIElementTypeButton')

            expect(getLooks(fetchMock)).toEqual(['raw'])
        })

        it('says that the parent is stale when the full tree does not have it anymore', async () => {
            const session = createSession()
            const { screen } = mockScreen(IOS_TREE, IOS_RAW)
            const list = await findElementId(session, 'accessibility id', LIST)
            // the look of an XPath before this one made the driver take the full tree
            await findElementId(session, 'xpath', '//XCUIElementTypeWindow')

            screen.raw = { ...IOS_RAW, children: [] }

            await expect(findElementFromElement(session, list, 'xpath', './/XCUIElementTypeButton'))
                .rejects.toThrow(expect.objectContaining({ name: 'stale element reference' }))
        })

        it('finds the element of the full tree that an element of the UI tree is by its type, place, label, identifier and text', async () => {
            const session = createSession(ANDROID_DEVICE)
            mockScreen(ANDROID_TREE, ANDROID_RAW)
            // the second field has the same type as the first, at another place
            const password = await findElementId(session, 'accessibility id', 'password')

            const itself = idOf(await findElementFromElement(session, password, 'xpath', '/*'))

            await expect(getElementAttribute(session, itself, 'resource-id')).resolves.toBe('com.example.app:id/password')
        })
    })

    describe('scrolling', () => {
        const rows = (y: number): TreeNode[] => [{
            type: 'android.widget.ScrollView', label: 'list', scrollable: true, rect: { x: 0, y: 400, width: 1080, height: 1600 },
            children: [{ type: 'android.widget.TextView', text: 'title', label: 'title', rect: { x: 0, y, width: 500, height: 100 } }]
        }]
        const rawRows = (y: number) => JSON.stringify({
            hierarchy: [{
                class: 'android.widget.FrameLayout', rect: { x: 0, y: 0, width: 1080, height: 2424 }, visible: true,
                children: [{
                    class: 'android.widget.ScrollView', 'content-desc': 'list', scrollable: true, visible: true, rect: { x: 0, y: 400, width: 1080, height: 1600 },
                    children: [{ class: 'android.widget.TextView', text: 'title', 'content-desc': 'title', visible: true, rect: { x: 0, y, width: 500, height: 100 } }]
                }]
            }]
        })

        it('swipes one call at a time to an element of XPath: mobilecli does not know XPath', async () => {
            const session = createSession(ANDROID_DEVICE)
            const fetchMock = mockServer({
                'device.dump.ui': ({ format }) => (format === 'raw' ? { rawData: rawRows(600) } : { elements: rows(600) }),
                'device.io.scrollUntil': () => ({ found: true, scrolls: 1, endReached: false, matches: 1 }),
                'device.io.swipe': () => undefined
            })
            const browser = { swipe: vi.fn().mockResolvedValue(undefined) }
            const title = await findElementId(session, 'xpath', '//android.widget.TextView[@text="title"]')
            const element = { parent: browser, isDisplayed: vi.fn(async () => browser.swipe.mock.calls.length >= 2) }

            await scrollIntoView(session, { ...element, elementId: title })

            expect(getRequests(fetchMock).filter(({ method }) => method === 'device.io.scrollUntil')).toEqual([])
            expect(browser.swipe).toHaveBeenCalledTimes(2)
        })

        it('stops at the end of the list for an element of XPath: the looks before two swipes are the same', async () => {
            const session = createSession(ANDROID_DEVICE)
            mockServer({
                'device.dump.ui': ({ format }) => (format === 'raw' ? { rawData: rawRows(600) } : { elements: rows(600) })
            })
            const title = await findElementId(session, 'xpath', '//android.widget.TextView[@text="title"]')
            // `swipe()` looks at the screen once it stands still, which is a look of the UI tree
            const browser = { swipe: vi.fn(async () => { await dumpUI(session) }) }
            // a look of the full tree
            const element = { parent: browser, isDisplayed: vi.fn(async () => { session.elements.forgetObservations(); await getElementRect(session, title); return false }) }

            await expect(scrollIntoView(session, { ...element, elementId: title }, { stopAtEnd: true, maxScrolls: 5 })).rejects.toThrow()

            expect(browser.swipe).toHaveBeenCalledTimes(1)
        })

        it('swipes to an element of XPath without an id by its only find, one call at a time', async () => {
            const session = createSession(ANDROID_DEVICE)
            const fetchMock = mockServer({
                'device.dump.ui': ({ format }) => (format === 'raw' ? { rawData: rawRows(600) } : { elements: rows(600) }),
                'device.io.scrollUntil': () => ({ found: true, scrolls: 1, endReached: false, matches: 1 }),
                'device.io.swipe': () => undefined
            })
            const browser = { swipe: vi.fn().mockResolvedValue(undefined) }
            session.elements.forgetSearch()
            await findElement(session, 'xpath', '//android.widget.TextView[@text="missing"]')
            const element = { parent: browser, isDisplayed: vi.fn(async () => browser.swipe.mock.calls.length >= 1) }

            await scrollIntoView(session, element)

            expect(getRequests(fetchMock).filter(({ method }) => method === 'device.io.scrollUntil')).toEqual([])
            expect(browser.swipe).toHaveBeenCalledTimes(1)
        })

        it('swipes in the parent that scrolls in the full tree for "mobile: scrollToElement"', async () => {
            const session = createSession()
            let moves = 0
            const frame = (x: number, y: number, width: number, height: number) => ({ X: x, Y: y, Width: width, Height: height })
            const raw = () => ({
                elementType: 0,
                frame: frame(0, 0, 0, 0),
                children: [{
                    elementType: 2,
                    label: 'app',
                    frame: frame(0, 0, 402, 874),
                    children: [{
                        // a scroll view, which the UI tree leaves out
                        elementType: 46,
                        frame: frame(0, 100, 402, 600),
                        children: [{ elementType: 43, identifier: 'logo', frame: frame(76, moves > 0 ? 300 : 1374, 250, 250) }]
                    }]
                }]
            })
            const tree = (): TreeNode[] => [{ type: 'Image', identifier: 'logo', name: 'logo', rect: { x: 76, y: moves > 0 ? 300 : 1374, width: 250, height: 250 } }]
            const fetchMock = mockServer({
                'device.dump.ui': ({ format }) => (format === 'raw' ? { rawData: raw() } : { elements: tree() }),
                'device.info': () => ({ device: IOS_DEVICE }),
                'device.io.swipe': () => {
                    moves++
                    return { status: 'ok' }
                },
                'device.io.scrollUntil': () => ({ found: true, scrolls: 1 })
            })
            const logo = await findElementId(session, 'xpath', '//XCUIElementTypeImage[@name="logo"]')

            await expect(mobileScrollToElement(session, { elementId: logo })).resolves.toBeNull()

            const actions = getRequests(fetchMock).filter(({ method }) => method.startsWith('device.io.'))
            expect(actions.map(({ method }) => method)).toEqual(['device.io.swipe'])
            // in the scroll view, not over the whole screen
            const { y1, y2 } = actions[0].params
            expect(Math.max(y1, y2)).toBeLessThanOrEqual(700)
            expect(Math.min(y1, y2)).toBeGreaterThanOrEqual(100)
        })
    })
})
