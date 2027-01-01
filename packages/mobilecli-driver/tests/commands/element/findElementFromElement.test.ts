import path from 'node:path'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { findElement } from '../../../src/commands/browser/findElement.js'
import { findElements } from '../../../src/commands/browser/findElements.js'
import { findElementFromElement } from '../../../src/commands/element/findElementFromElement.js'
import { findElementsFromElement } from '../../../src/commands/element/findElementsFromElement.js'
import { getElementText } from '../../../src/commands/element/getElementText.js'
import { ANDROID_DEVICE, getRequests } from '../../__fixtures__/server.js'
import { ANDROID_TREE, IOS_TREE } from '../../__fixtures__/trees.js'
import { ELEMENT_KEY, createSession, findElementId, mockScreen } from '../../__fixtures__/session.js'
import type { TreeNode } from '../../../src/tree.js'

vi.mock('@wdio/logger', () => import(path.join(process.cwd(), 'tests', '__mocks__', '@wdio/logger')))

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

type Reference = Record<string, string>

const GENERAL = 'com.apple.settings.general'
const ACCESSIBILITY = 'com.apple.settings.accessibility'
const LIST = 'com.apple.settings.sidebar.collectionView'

const refs = (session: ReturnType<typeof createSession>, elements: Reference[], tree = IOS_TREE, platform = 'ios') => (
    elements.map((element) => session.elements.resolve(element[ELEMENT_KEY], tree, platform).ref)
)

describe('findElementFromElement', () => {
    it('finds the first element below the element, not the first on the screen', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', ACCESSIBILITY)

        const element = await findElementFromElement(session, parentId, 'class name', 'XCUIElementTypeStaticText') as Reference

        expect(Object.keys(element)).toEqual([ELEMENT_KEY])
        // @e2 and @e5 are static texts that come before it on the screen
        expect(refs(session, [element])).toEqual(['@e8'])
    })

    it('uses the look of the find of the parent when it comes right after', async () => {
        const session = createSession()
        const { fetchMock } = mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', ACCESSIBILITY, { justNow: true })

        await findElementFromElement(session, parentId, 'class name', 'XCUIElementTypeImage')

        expect(getRequests(fetchMock)).toHaveLength(1)
    })

    it('looks at the screen again when the last look does not have the parent anymore', async () => {
        const session = createSession()
        const { screen, fetchMock } = mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL, { justNow: true })
        // another find looked at a screen without the parent, and the parent came back since
        screen.tree = [IOS_TREE[0]]
        session.lastDump = undefined
        await findElement(session, 'accessibility id', 'Settings')
        screen.tree = IOS_TREE

        const element = await findElementFromElement(session, parentId, 'class name', 'XCUIElementTypeImage') as Reference

        expect(refs(session, [element])).toEqual(['@e6'])
        expect(getRequests(fetchMock)).toHaveLength(3)
    })

    it('finds the element itself when it matches, as Appium does', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)

        const element = await findElementFromElement(session, parentId, 'accessibility id', GENERAL) as Reference

        expect(refs(session, [element])).toEqual(['@e4'])
        // another id than the element it was found in: it was found in another way
        expect(element[ELEMENT_KEY]).not.toBe(parentId)
    })

    it('returns the no such element error, and does not throw it', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)

        expect(await findElementFromElement(session, parentId, 'accessibility id', 'nope')).toEqual({
            error: 'no such element',
            message: `No element in or below the element with the id "${parentId}" matches the selector "nope" (accessibility id)`,
            stacktrace: ''
        })
    })

    it('does not find an element that is on the screen but not below the element', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)

        expect(await findElementFromElement(session, parentId, 'accessibility id', 'Accessibility'))
            .toEqual(expect.objectContaining({ error: 'no such element' }))
    })

    it('finds nothing below an element without children', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', 'General')

        expect(await findElementFromElement(session, parentId, 'class name', 'XCUIElementTypeImage'))
            .toEqual(expect.objectContaining({ error: 'no such element' }))
    })

    it('finds an element more than one level below the element', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', LIST)

        const element = await findElementFromElement(session, parentId, 'accessibility id', 'Accessibility') as Reference

        expect(refs(session, [element])).toEqual(['@e8'])
    })

    it('chains more than two selectors', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const listId = await findElementId(session, 'accessibility id', LIST)
        const button = await findElementFromElement(session, listId, 'accessibility id', ACCESSIBILITY) as Reference

        const image = await findElementFromElement(session, button[ELEMENT_KEY], 'accessibility id', 'chevron.forward') as Reference

        expect(refs(session, [image])).toEqual(['@e9'])
    })

    it('matches with the platform of the device', async () => {
        const session = createSession(ANDROID_DEVICE)
        mockScreen(ANDROID_TREE)
        const parentId = await findElementId(session, 'id', 'login')

        const element = await findElementFromElement(session, parentId, 'class name', 'android.widget.TextView') as Reference

        // @e2 is a text view that comes before it on the screen
        expect(refs(session, [element], ANDROID_TREE, 'android')).toEqual(['@e6'])
    })

    it('gives the same element another id than the one found on the whole screen, and the same id when found again', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)

        const chained = await findElementFromElement(session, parentId, 'accessibility id', 'General') as Reference
        const again = await findElementFromElement(session, parentId, 'accessibility id', 'General') as Reference
        const onScreen = await findElement(session, 'accessibility id', 'General') as Reference

        expect(chained).toEqual(again)
        expect(chained).not.toEqual(onScreen)
        expect(refs(session, [chained, onScreen])).toEqual(['@e5', '@e5'])
    })

    it('keeps the element below its parent when the screen changes', async () => {
        const session = createSession()
        const { screen } = mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', ACCESSIBILITY)
        const element = await findElementFromElement(session, parentId, 'class name', 'XCUIElementTypeStaticText') as Reference
        session.lastDump = undefined
        session.elements.forgetObservations()

        // the rows change places: the parent is now the first row
        const [bar, list] = IOS_TREE
        screen.tree = [bar, { ...list, children: [...list.children!].reverse() }]

        expect(await getElementText(session, element[ELEMENT_KEY])).toBe('Accessibility')
    })

    it('is stale when its parent left the screen, also when the selector still matches elsewhere', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)
        const element = await findElementFromElement(session, parentId, 'accessibility id', 'chevron.forward') as Reference

        const [bar, list] = IOS_TREE
        const withoutGeneral: TreeNode[] = [bar, { ...list, children: [list.children![1]] }]

        expect(() => session.elements.resolve(element[ELEMENT_KEY], withoutGeneral, 'ios'))
            .toThrow(expect.objectContaining({ name: 'stale element reference' }))
    })

    it('throws stale element reference when the element to search in is not on the screen anymore', async () => {
        const session = createSession()
        const { screen } = mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)
        screen.tree = [IOS_TREE[0]]

        await expect(findElementFromElement(session, parentId, 'class name', 'XCUIElementTypeImage'))
            .rejects.toThrow(expect.objectContaining({
                name: 'stale element reference',
                message: `The element with the selector "${GENERAL}" (accessibility id) is not on the screen anymore`
            }))
    })

    it('throws no such element for an id that is not of this session, without a look at the screen', async () => {
        const session = createSession()
        const { fetchMock } = mockScreen(IOS_TREE)

        await expect(findElementFromElement(session, 'nope', 'class name', 'XCUIElementTypeImage'))
            .rejects.toThrow(expect.objectContaining({
                name: 'no such element',
                message: 'The element with the id "nope" is not known in this session'
            }))
        expect(fetchMock).not.toHaveBeenCalled()
        expect(session.elements.onlySearch).toBe(undefined)
    })

    it('throws no such element without an id, and does not search the whole screen', async () => {
        const session = createSession()
        const { fetchMock } = mockScreen(IOS_TREE)

        await expect(findElementFromElement(session, undefined as unknown as string, 'accessibility id', GENERAL))
            .rejects.toThrow(expect.objectContaining({ name: 'no such element' }))
        await expect(findElementsFromElement(session, undefined as unknown as string, 'accessibility id', GENERAL))
            .rejects.toThrow(expect.objectContaining({ name: 'no such element' }))
        await expect(findElementFromElement(session, '', 'accessibility id', GENERAL))
            .rejects.toThrow(expect.objectContaining({ name: 'no such element' }))
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('throws an invalid selector error for a strategy that is not supported, without a look at the screen', async () => {
        const session = createSession()
        const { fetchMock } = mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)
        fetchMock.mockClear()

        await expect(findElementFromElement(session, parentId, '-ios predicate string', 'label == "General"')).rejects.toThrow(expect.objectContaining({
            name: 'invalid selector',
            message: 'The selector "label == "General"" uses the strategy "-ios predicate string", which @wdio/mobilecli-driver does not support. ' +
                'Supported are: accessibility id, id, class name, xpath, and a css selector that is only a class, such as "android.webkit.WebView".'
        }))
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('finds a class that WebdriverIO sends as css selector', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', ACCESSIBILITY)

        const element = await findElementFromElement(session, parentId, 'css selector', 'image') as Reference

        expect(refs(session, [element])).toEqual(['@e9'])
    })

    it('remembers the search with its parent, so that a scroll does not take it for a selector of the whole screen', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)
        session.elements.forgetSearch()

        await findElementFromElement(session, parentId, 'accessibility id', 'nope')

        expect(session.elements.onlySearch).toEqual({ using: 'accessibility id', value: 'nope', parent: parentId })
    })
})

describe('findElementsFromElement', () => {
    it('finds all elements below the element, in the order of the UI tree', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', LIST)

        const elements = await findElementsFromElement(session, parentId, 'class name', 'XCUIElementTypeStaticText') as Reference[]

        // without @e2, the static text of the navigation bar
        expect(refs(session, elements)).toEqual(['@e5', '@e8'])
    })

    it('gives each element its own place below the parent', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', LIST)
        const onScreen = await findElements(session, 'accessibility id', 'chevron.forward') as Reference[]

        const elements = await findElementsFromElement(session, parentId, 'accessibility id', 'chevron.forward') as Reference[]

        expect(refs(session, elements)).toEqual(['@e6', '@e9'])
        expect(elements.map((element) => session.elements.getQuery(element[ELEMENT_KEY]))).toEqual([
            { using: 'accessibility id', value: 'chevron.forward', index: 0, parent: parentId },
            { using: 'accessibility id', value: 'chevron.forward', index: 1, parent: parentId }
        ])
        expect(new Set([...elements, ...onScreen].map((element) => element[ELEMENT_KEY])).size).toBe(4)
    })

    it('returns an empty list when nothing below the element matches', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)

        expect(await findElementsFromElement(session, parentId, 'class name', 'XCUIElementTypeCollectionView')).toEqual([])
    })

    it('has the element itself first when it matches, as Appium does', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', LIST)
        const buttonId = await findElementId(session, 'accessibility id', GENERAL)

        const lists = await findElementsFromElement(session, parentId, 'css selector', 'collectionView') as Reference[]
        const buttons = await findElementsFromElement(session, buttonId, 'class name', 'XCUIElementTypeButton') as Reference[]

        expect(refs(session, lists)).toEqual(['@e3'])
        expect(refs(session, buttons)).toEqual(['@e4'])
    })

    it('throws stale element reference when the element to search in is not on the screen anymore', async () => {
        const session = createSession()
        const { screen } = mockScreen(IOS_TREE)
        const parentId = await findElementId(session, 'accessibility id', GENERAL)
        screen.tree = [IOS_TREE[0]]

        await expect(findElementsFromElement(session, parentId, 'class name', 'XCUIElementTypeImage'))
            .rejects.toThrow(expect.objectContaining({ name: 'stale element reference' }))
    })

    it('throws no such element for an id that is not of this session', async () => {
        const session = createSession()
        mockScreen(IOS_TREE)

        await expect(findElementsFromElement(session, 'nope', 'class name', 'XCUIElementTypeImage'))
            .rejects.toThrow(expect.objectContaining({ name: 'no such element' }))
    })
})
