import path from 'node:path'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { isElementDisplayed } from '../../../src/commands/element/isElementDisplayed.js'
import { isElementEnabled } from '../../../src/commands/element/isElementEnabled.js'
import { dumpUI, forgetScreen } from '../../../src/screen.js'
import { ANDROID_DEVICE, IOS_DEVICE, mockServer } from '../../__fixtures__/server.js'
import { IOS_TREE } from '../../__fixtures__/trees.js'
import { INPUT, createSession, findElementId, getMethods, mockScreen, passTime } from '../../__fixtures__/session.js'

vi.mock('@wdio/logger', () => import(path.join(process.cwd(), 'tests', '__mocks__', '@wdio/logger')))

afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

describe('isElementDisplayed', () => {
    it('says that an element with a size is displayed, with one look at the screen', async () => {
        const session = createSession()
        const { fetchMock } = mockScreen(IOS_TREE)
        const general = await findElementId(session, 'accessibility id', 'com.apple.settings.general')
        fetchMock.mockClear()

        expect(await isElementDisplayed(session, general)).toBe(true)
        expect(getMethods(fetchMock)).toEqual(['dump.ui'])
    })

    describe('without a look of its own where the driver just looked', () => {
        const GENERAL = 'com.apple.settings.general'

        it('uses what the find saw right before, as in waitForDisplayed() of WebdriverIO: one look for both', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE)
            const general = await findElementId(session, 'accessibility id', GENERAL, { justNow: true })

            expect(await isElementDisplayed(session, general)).toBe(true)
            expect(await isElementEnabled(session, general)).toBe(true)
            expect(getMethods(fetchMock)).toEqual(['dump.ui'])
        })

        it('looks itself once that is older than screenFreshTime, so a wait sees the screen change', async () => {
            const session = createSession()
            const { screen, fetchMock } = mockScreen(IOS_TREE)
            const general = await findElementId(session, 'accessibility id', GENERAL, { justNow: true })
            screen.tree = [IOS_TREE[0]]

            expect(await isElementDisplayed(session, general)).toBe(true)
            passTime(session.settings.screenFreshTime)
            expect(await isElementDisplayed(session, general)).toBe(false)
            expect(getMethods(fetchMock)).toEqual(['dump.ui', 'dump.ui'])
        })

        it('always looks itself with a screenFreshTime of 0', async () => {
            const session = createSession()
            session.settings = { ...session.settings, screenFreshTime: 0 }
            const { fetchMock } = mockScreen(IOS_TREE)
            const general = await findElementId(session, 'accessibility id', GENERAL, { justNow: true })

            expect(await isElementDisplayed(session, general)).toBe(true)
            expect(getMethods(fetchMock)).toEqual(['dump.ui', 'dump.ui'])
        })

        it('looks itself after an action, which forgets what the driver saw', async () => {
            const session = createSession()
            const { fetchMock } = mockScreen(IOS_TREE)
            const general = await findElementId(session, 'accessibility id', GENERAL, { justNow: true })
            forgetScreen(session)

            expect(await isElementDisplayed(session, general)).toBe(true)
            expect(getMethods(fetchMock)).toEqual(['dump.ui', 'dump.ui'])
        })

        it('finds the element in the last look, as the one at the end of a swipe, also when it is not in it', async () => {
            const session = createSession()
            const { screen, fetchMock } = mockScreen(IOS_TREE)
            const general = await findElementId(session, 'accessibility id', GENERAL)
            const accessibility = await findElementId(session, 'accessibility id', 'com.apple.settings.accessibility')
            const without = (nodes: typeof IOS_TREE): typeof IOS_TREE => nodes
                .filter(({ identifier }) => identifier !== 'com.apple.settings.accessibility')
                .map((node) => ({ ...node, ...(node.children ? { children: without(node.children) } : {}) }))
            screen.tree = without(IOS_TREE)
            fetchMock.mockClear()
            await dumpUI(session)

            expect(await isElementDisplayed(session, general)).toBe(true)
            expect(await isElementDisplayed(session, accessibility)).toBe(false)
            // and what was seen of it before is forgotten
            expect(session.elements.getObservation(accessibility, Infinity)).toBeUndefined()
            expect(getMethods(fetchMock)).toEqual(['dump.ui'])
        })

        it('fails for an id that is not of this session, also with a last look', async () => {
            const session = createSession()
            mockScreen(IOS_TREE)
            await dumpUI(session)

            await expect(isElementDisplayed(session, 'nope')).rejects.toThrow(expect.objectContaining({ name: 'no such element' }))
        })
    })

    it('says that an element without a size is not displayed', async () => {
        const session = createSession()
        const { screen } = mockScreen(IOS_TREE)
        const general = await findElementId(session, 'accessibility id', 'com.apple.settings.general')

        const tree = structuredClone(IOS_TREE)
        tree[1].children![0].rect = { x: 0, y: 0, width: 0, height: 0 }
        screen.tree = tree

        expect(await isElementDisplayed(session, general)).toBe(false)
    })

    it('takes what mobilecli says about the element over its size', async () => {
        const session = createSession()
        const { screen } = mockScreen(IOS_TREE)
        const general = await findElementId(session, 'accessibility id', 'com.apple.settings.general')

        const tree = structuredClone(IOS_TREE)
        tree[1].children![0].visible = false
        screen.tree = tree

        expect(await isElementDisplayed(session, general)).toBe(false)
    })

    it('says that an element that is gone is not displayed, and does not wait for it', async () => {
        const session = createSession()
        const { screen, fetchMock } = mockScreen(IOS_TREE)
        const general = await findElementId(session, 'accessibility id', 'com.apple.settings.general')
        fetchMock.mockClear()

        screen.tree = undefined

        expect(await isElementDisplayed(session, general)).toBe(false)
        expect(getMethods(fetchMock)).toEqual(['dump.ui'])
    })

    it('throws a no such element error for an id of another session', async () => {
        mockScreen(IOS_TREE)

        await expect(isElementDisplayed(createSession(), 'nope')).rejects.toThrow(expect.objectContaining({ name: 'no such element' }))
    })

    describe('an element that is scrolled away', () => {
        const PORTRAIT = { width: 402, height: 874, scale: 3 }
        const LANDSCAPE = { width: 874, height: 402, scale: 3 }

        /**
         * Whether a field at this place is displayed, and the calls for it.
         * The screen of the app is at the top of the UI tree, with the size
         * of the screen as the device is held: a turn shows there.
         */
        async function isDisplayedAt (rect: Partial<typeof INPUT.rect>, screenSize = PORTRAIT, device = IOS_DEVICE) {
            const session = createSession(device)
            const fetchMock = mockServer({
                'device.dump.ui': () => ({ elements: [
                    { type: 'Other', label: 'app', rect: { x: 0, y: 0, width: screenSize.width, height: screenSize.height } },
                    { ...INPUT, label: 'text-input', rect: { ...INPUT.rect, ...rect } }
                ] }),
                'device.info': () => ({ device: { ...device, screenSize } })
            })
            const input = await findElementId(session, 'accessibility id', 'text-input')
            fetchMock.mockClear()
            return { displayed: await isElementDisplayed(session, input), methods: getMethods(fetchMock), session }
        }

        it('is not displayed on iOS, where it is in the UI tree, without a call for the size of the screen', async () => {
            expect(await isDisplayedAt({ y: 1374 })).toMatchObject({ displayed: false, methods: ['dump.ui'] })
            expect(await isDisplayedAt({ y: 874 })).toMatchObject({ displayed: false, methods: ['dump.ui'] })
            expect(await isDisplayedAt({ x: -302 })).toMatchObject({ displayed: false, methods: ['dump.ui'] })
        })

        it('is displayed on iOS when a part of it is on the screen', async () => {
            expect((await isDisplayedAt({ y: 873 })).displayed).toBe(true)
        })

        it('is looked up with the size of the screen as the device is held now, read once after the UI tree shows a turn', async () => {
            const turned = await isDisplayedAt({ x: 500 }, LANDSCAPE)
            expect(turned).toMatchObject({ displayed: true, methods: ['dump.ui', 'info'] })
            expect(turned.session.device.screenSize).toEqual(LANDSCAPE)
            expect(await isElementDisplayed(turned.session, await findElementId(turned.session, 'accessibility id', 'text-input'))).toBe(true)
            expect(await isDisplayedAt({ y: 500 }, LANDSCAPE)).toMatchObject({ displayed: false, methods: ['dump.ui', 'info'] })
        })

        it('keeps the size it read after a turn, and leaves the device of the session start alone', async () => {
            const { session } = await isDisplayedAt({ x: 500 }, LANDSCAPE)
            const fetchMock = mockServer({
                'device.dump.ui': () => ({ elements: [
                    { type: 'Other', label: 'app', rect: { x: 0, y: 0, ...LANDSCAPE } },
                    { ...INPUT, label: 'text-input', rect: { ...INPUT.rect, x: 500 } }
                ] })
            })
            expect(await isElementDisplayed(session, await findElementId(session, 'accessibility id', 'text-input'))).toBe(true)
            expect(getMethods(fetchMock)).toEqual(['dump.ui'])
            expect(IOS_DEVICE.screenSize).toEqual(PORTRAIT)
        })

        it('does not ask for the size for an element that is on the screen in both orientations', async () => {
            expect(await isDisplayedAt({ y: 204 })).toMatchObject({ displayed: true, methods: ['dump.ui'] })
        })

        it('is not in the UI tree of Android, so the driver does not look at the place', async () => {
            expect(await isDisplayedAt({ y: 5000 }, PORTRAIT, ANDROID_DEVICE)).toMatchObject({ displayed: true, methods: ['dump.ui'] })
        })
    })
})
