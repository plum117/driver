import path from 'node:path'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { withScreenshotOptions } from '../../../src/commands/saveScreenshot.js'
import { takeElementScreenshot } from '../../../src/commands/element/takeElementScreenshot.js'
import { STILL_SCREEN_WINDOW } from '../../../src/screen.js'
import type { TreeNode } from '../../../src/tree.js'
import type { Session } from '../../../src/types.js'
import { ANDROID_DEVICE, IOS_DEVICE, getRequests, mockServer } from '../../__fixtures__/server.js'
import { NO_WAIT, createSession, findElementId, getMethods } from '../../__fixtures__/session.js'

vi.mock('@wdio/logger', () => import(path.join(process.cwd(), 'tests', '__mocks__', '@wdio/logger')))

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

/**
 * A form that scrolls, with a logo at `rect` until mobilecli scrolled it
 * onto the screen at y 600. With `found: false` the swipes do not find it.
 */
function setUp (rect: TreeNode['rect'], { device = IOS_DEVICE, wait, found = true, visible = true, stillScreenshots = false }: {
    device?: typeof IOS_DEVICE, wait?: { timeout: number, interval: number }, found?: boolean, visible?: boolean, stillScreenshots?: boolean
} = {}) {
    const state = { scrolled: false }
    const scrollUntil = vi.fn(() => {
        state.scrolled = found
        return { found, scrolls: found ? 1 : 10 }
    })
    const fetchMock = mockServer({
        'device.dump.ui': () => ({
            elements: [{
                type: 'ScrollView', identifier: 'form', label: 'form', rect: { x: 0, y: 0, width: 402, height: 784 },
                children: [{
                    type: 'Image', identifier: 'logo', label: 'logo',
                    rect: state.scrolled ? { ...rect, y: 600 } : rect,
                    ...(visible ? {} : { visible: false })
                }]
            }]
        }),
        'device.info': () => ({ device }),
        'device.io.scrollUntil': scrollUntil,
        'device.screenshot': () => ({ format: 'png', data: `data:image/png;base64,${PNG}` })
    })
    return { fetchMock, scrollUntil, session: createSession(device, wait, { stillScreenshots }) }
}

/**
 * the clip of every screenshot
 */
const getClips = (fetchMock: ReturnType<typeof mockServer>) => getRequests(fetchMock)
    .filter(({ method }) => method === 'device.screenshot')
    .map(({ params }) => params.clip)

/**
 * an element screenshot on iOS, which waits until the screen holds still
 */
async function screenshotOnIOS (session: Session, elementId: string) {
    vi.useFakeTimers()
    const taking = takeElementScreenshot(session, elementId)
    await vi.advanceTimersByTimeAsync(STILL_SCREEN_WINDOW + 200)
    return taking
}

describe('takeElementScreenshot', () => {
    it('takes the element out of a screenshot of the screen, as base64 without the data URL prefix', async () => {
        const { session, fetchMock } = setUp({ x: 76, y: 300, width: 250, height: 250 })
        const logo = await findElementId(session, 'accessibility id', 'logo')

        expect(await takeElementScreenshot(session, logo)).toBe(PNG)
        expect(getClips(fetchMock)).toEqual([{ x: 76, y: 300, width: 250, height: 250 }])
        expect(getRequests(fetchMock).find(({ method }) => method === 'device.screenshot')?.params.format).toBe('png')
    })

    it('uses what the find saw right before, and takes the screen as it is by default, as Appium does', async () => {
        const { session, fetchMock } = setUp({ x: 76, y: 300, width: 250, height: 250 })
        const logo = await findElementId(session, 'accessibility id', 'logo', { justNow: true })
        fetchMock.mockClear()

        await takeElementScreenshot(session, logo)

        expect(getMethods(fetchMock)).toEqual(['screenshot'])
    })

    it('waits on iOS until the screen holds still with the setting stillScreenshots', async () => {
        const { session, fetchMock } = setUp({ x: 76, y: 300, width: 250, height: 250 }, { stillScreenshots: true })
        const logo = await findElementId(session, 'accessibility id', 'logo', { justNow: true })
        fetchMock.mockClear()

        await screenshotOnIOS(session, logo)

        expect(getMethods(fetchMock)).toEqual([...Array(STILL_SCREEN_WINDOW / 50 + 1).fill('dump.ui'), 'screenshot'])
    })

    it('takes stillScreenshots of saveScreenshot() over the setting', async () => {
        const { session, fetchMock } = setUp({ x: 76, y: 300, width: 250, height: 250 }, { device: ANDROID_DEVICE })
        const card = await findElementId(session, 'accessibility id', 'logo', { justNow: true })
        fetchMock.mockClear()

        await withScreenshotOptions(session, { stillScreenshots: true }, () => takeElementScreenshot(session, card))

        expect(getMethods(fetchMock)).toEqual(['dump.ui', 'screenshot'])
    })

    it('looks once on Android with the setting stillScreenshots, and takes the place in pixels', async () => {
        const { session, fetchMock } = setUp({ x: 76.5, y: 300, width: 250, height: 250 }, { device: ANDROID_DEVICE, stillScreenshots: true })
        const card = await findElementId(session, 'accessibility id', 'logo', { justNow: true })
        fetchMock.mockClear()

        await takeElementScreenshot(session, card)

        expect(getMethods(fetchMock)).toEqual(['dump.ui', 'screenshot'])
        expect(getClips(fetchMock)).toEqual([{ x: 76, y: 300, width: 251, height: 250 }])
    })

    describe('an element that is partly on the screen', () => {
        const LIST = { x: 0, y: 367, width: 402, height: 306 }

        /**
         * A carousel with a card at `rect`, where mobilecli moves it to
         * `after`. `swipes` is what `device.io.scrollUntil` says it made.
         */
        function setUpCarousel (rect: TreeNode['rect'], { device = IOS_DEVICE, after = rect, swipes = 1, list = LIST, scrollIntoViewScreenshots = true }: {
            device?: typeof IOS_DEVICE, after?: TreeNode['rect'], swipes?: number, list?: TreeNode['rect'], scrollIntoViewScreenshots?: boolean
        } = {}) {
            const state = { scrolled: false }
            const scrollUntil = vi.fn(() => {
                state.scrolled = true
                return { found: true, scrolls: swipes, endReached: false, matches: 1, fullyVisible: true }
            })
            const fetchMock = mockServer({
                'device.dump.ui': () => ({
                    elements: [{
                        type: 'ScrollView', identifier: 'carousel', label: 'carousel', rect: list,
                        children: [{ type: 'Other', identifier: 'card', label: 'card', rect: state.scrolled ? after : rect }]
                    }]
                }),
                'device.info': () => ({ device }),
                'device.io.scrollUntil': scrollUntil,
                'device.screenshot': () => ({ format: 'png', data: `data:image/png;base64,${PNG}` })
            })
            return { fetchMock, scrollUntil, session: createSession(device, undefined, { scrollIntoViewScreenshots }) }
        }

        const scrollUntilParams = (fetchMock: ReturnType<typeof mockServer>) => getRequests(fetchMock)
            .filter(({ method }) => method === 'device.io.scrollUntil')
            .map(({ params }) => params)

        it('scrolls it fully into view in its list first, as the WebDriver spec, where XCUITest and UiAutomator2 do not scroll', async () => {
            const { session, fetchMock } = setUpCarousel({ x: 342, y: 367, width: 342, height: 306 }, { after: { x: 8, y: 367, width: 342, height: 306 } })
            const card = await findElementId(session, 'accessibility id', 'card')

            await screenshotOnIOS(session, card)

            expect(scrollUntilParams(fetchMock)).toEqual([expect.objectContaining({ strategy: 'accessibility id', value: 'card', fullyVisible: true, area: LIST })])
            expect(getClips(fetchMock)).toEqual([{ x: 8, y: 367, width: 342, height: 306 }])
        })

        it('does not scroll an element that is whole on the screen, nor one that is larger than its list and covers it', async () => {
            for (const rect of [{ x: 30, y: 400, width: 300, height: 200 }, { x: -100, y: 367, width: 700, height: 306 }]) {
                const { session, fetchMock } = setUpCarousel(rect)
                const card = await findElementId(session, 'accessibility id', 'card')

                await takeElementScreenshot(session, card)

                expect(scrollUntilParams(fetchMock)).toEqual([])
            }
        })

        it('asks mobilecli on Android for an element that touches one edge of its list, as the UI tree of Android has only the part that is visible', async () => {
            const list = { x: 0, y: 1112, width: 1080, height: 848 }
            const { session, fetchMock } = setUpCarousel({ x: 919, y: 1112, width: 161, height: 848 }, {
                device: ANDROID_DEVICE, list, after: { x: 0, y: 1112, width: 919, height: 848 }
            })
            const card = await findElementId(session, 'accessibility id', 'card')

            await takeElementScreenshot(session, card)

            expect(scrollUntilParams(fetchMock)).toEqual([expect.objectContaining({ fullyVisible: true, area: list })])
            expect(getClips(fetchMock)).toEqual([{ x: 0, y: 1112, width: 919, height: 848 }])
        })

        it('takes the part on the screen, without a wait, when mobilecli made no swipe: it was whole, or a mobilecli without fullyVisible', async () => {
            const { session, fetchMock } = setUpCarousel({ x: 919, y: 1112, width: 161, height: 848 }, {
                device: ANDROID_DEVICE, list: { x: 0, y: 1112, width: 1080, height: 848 }, swipes: 0
            })
            const card = await findElementId(session, 'accessibility id', 'card', { justNow: true })
            fetchMock.mockClear()

            await takeElementScreenshot(session, card)

            expect(getMethods(fetchMock)).toEqual(['io.scrollUntil', 'screenshot'])
            expect(getClips(fetchMock)).toEqual([{ x: 919, y: 1112, width: 161, height: 848 }])
        })

        it('takes the part on the screen without a swipe with the setting scrollIntoViewScreenshots off, as UiAutomator2', async () => {
            const cases = [
                { device: IOS_DEVICE, rect: { x: 342, y: 367, width: 342, height: 306 }, list: LIST, clip: { x: 342, y: 367, width: 60, height: 306 } },
                {
                    device: ANDROID_DEVICE, rect: { x: 919, y: 1112, width: 161, height: 848 }, list: { x: 0, y: 1112, width: 1080, height: 848 },
                    clip: { x: 919, y: 1112, width: 161, height: 848 }
                }
            ]
            for (const { device, rect, list, clip } of cases) {
                const { session, fetchMock } = setUpCarousel(rect, { device, list, scrollIntoViewScreenshots: false })
                const card = await findElementId(session, 'accessibility id', 'card', { justNow: true })
                fetchMock.mockClear()

                await takeElementScreenshot(session, card)

                expect(getMethods(fetchMock)).toEqual(['screenshot'])
                expect(getClips(fetchMock)).toEqual([clip])
            }
        })

        it('takes scrollIntoViewScreenshots of saveScreenshot() over the setting', async () => {
            const notScrolling = setUpCarousel({ x: 342, y: 367, width: 342, height: 306 })
            const hidden = await findElementId(notScrolling.session, 'accessibility id', 'card')
            await withScreenshotOptions(notScrolling.session, { scrollIntoViewScreenshots: false }, () => takeElementScreenshot(notScrolling.session, hidden))
            expect(scrollUntilParams(notScrolling.fetchMock)).toEqual([])

            const scrolling = setUpCarousel({ x: 342, y: 367, width: 342, height: 306 }, {
                after: { x: 8, y: 367, width: 342, height: 306 }, scrollIntoViewScreenshots: false
            })
            const card = await findElementId(scrolling.session, 'accessibility id', 'card')
            await withScreenshotOptions(scrolling.session, { scrollIntoViewScreenshots: true }, () => screenshotOnIOS(scrolling.session, card))
            expect(scrollUntilParams(scrolling.fetchMock)).toEqual([expect.objectContaining({ fullyVisible: true })])
        })

        it('does not ask mobilecli on Android for an element that touches both edges of its list, or none', async () => {
            for (const rect of [{ x: 0, y: 1200, width: 1080, height: 300 }, { x: 40, y: 1200, width: 1000, height: 300 }]) {
                const { session, fetchMock } = setUpCarousel(rect, { device: ANDROID_DEVICE, list: { x: 0, y: 1112, width: 1080, height: 848 } })
                const card = await findElementId(session, 'accessibility id', 'card')

                await takeElementScreenshot(session, card)

                expect(scrollUntilParams(fetchMock)).toEqual([])
            }
        })
    })

    it('rounds a place in parts of a point out to whole points, as mobilecli only takes whole numbers', async () => {
        const { session, fetchMock } = setUp({ x: 10.5, y: 20.25, width: 100, height: 50.5 })
        const logo = await findElementId(session, 'accessibility id', 'logo')

        await takeElementScreenshot(session, logo)

        expect(getClips(fetchMock)).toEqual([{ x: 10, y: 20, width: 101, height: 51 }])
    })

    it('swipes an element that is scrolled away on iOS onto the screen first, as WebDriver scrolls it into view, and reads its place once the screen holds still', async () => {
        const { session, fetchMock, scrollUntil } = setUp({ x: 76, y: 1374, width: 250, height: 250 })
        const logo = await findElementId(session, 'accessibility id', 'logo')
        fetchMock.mockClear()

        await screenshotOnIOS(session, logo)

        expect(scrollUntil).toHaveBeenCalledOnce()
        expect(getMethods(fetchMock).slice(-3)).toEqual(['dump.ui', 'dump.ui', 'screenshot'])
        expect(getClips(fetchMock)).toEqual([{ x: 76, y: 600, width: 250, height: 250 }])
    })

    it('asks mobilecli to swipe on until the whole element is on the screen, in the list it is in, not only a strip of it', async () => {
        const { session, fetchMock } = setUp({ x: 76, y: 1374, width: 250, height: 250 })
        const logo = await findElementId(session, 'accessibility id', 'logo')

        await screenshotOnIOS(session, logo)

        const [swipes] = getRequests(fetchMock).filter(({ method }) => method === 'device.io.scrollUntil')
        expect(swipes.params).toMatchObject({
            strategy: 'accessibility id', value: 'logo', fullyVisible: true,
            area: { x: 0, y: 0, width: 402, height: 784 }
        })
    })

    it('fails right away for an element that is scrolled away on iOS with the setting scrollIntoViewScreenshots off, as no wait brings it onto the screen', async () => {
        const { session, fetchMock, scrollUntil } = setUp({ x: 76, y: 1374, width: 250, height: 250 })
        session.settings.scrollIntoViewScreenshots = false
        const logo = await findElementId(session, 'accessibility id', 'logo', { justNow: true })
        fetchMock.mockClear()

        await expect(takeElementScreenshot(session, logo)).rejects.toThrow(
            'Element with the selector "logo" (accessibility id): element found but scrolled away, and the screenshot does not scroll ' +
            'with "scrollIntoViewScreenshots" off. Scroll to it first with scrollIntoView(), or turn the option on'
        )
        expect(scrollUntil).not.toHaveBeenCalled()
        expect(getClips(fetchMock)).toEqual([])
    })

    it('fails without a screenshot when the swipes do not bring the element onto the screen', async () => {
        const { session, fetchMock } = setUp({ x: 76, y: 1374, width: 250, height: 250 }, { found: false })
        const logo = await findElementId(session, 'accessibility id', 'logo')

        await expect(takeElementScreenshot(session, logo)).rejects.toThrow('element found but not on the screen')
        expect(getClips(fetchMock)).toEqual([])
    })

    it('waits until an element that left the screen while the screen moved is back', async () => {
        let looks = 0
        const logo = (y: number): TreeNode[] => [{ type: 'Image', identifier: 'logo', label: 'logo', rect: { x: 76, y, width: 250, height: 250 } }]
        const fetchMock = mockServer({
            /**
             * 1: the find, 2: the wait until it is visible, 3 to 9: the
             * wait until the screen holds still, with the logo scrolled
             * away, 10: the logo is back
             */
            'device.dump.ui': () => ({ elements: logo(++looks >= 3 && looks <= 9 ? 1374 : 300) }),
            'device.info': () => ({ device: IOS_DEVICE }),
            'device.screenshot': () => ({ format: 'png', data: `data:image/png;base64,${PNG}` })
        })
        const session = createSession(undefined, undefined, { stillScreenshots: true })
        const elementId = await findElementId(session, 'accessibility id', 'logo')

        await screenshotOnIOS(session, elementId)

        expect(looks).toBe(10)
        expect(getClips(fetchMock)).toEqual([{ x: 76, y: 300, width: 250, height: 250 }])
    })

    it('fails without a screenshot for an element outside the screen on Android', async () => {
        const { session, fetchMock } = setUp({ x: 2000, y: 300, width: 250, height: 250 }, { device: ANDROID_DEVICE, wait: NO_WAIT })
        const logo = await findElementId(session, 'accessibility id', 'logo')

        await expect(takeElementScreenshot(session, logo)).rejects.toThrow('Element with the selector "logo" (accessibility id): element found but not on the screen')
        expect(getClips(fetchMock)).toEqual([])
    })

    it('does not take a screenshot of an element that is not visible, and fails when the time is up', async () => {
        const { session, fetchMock } = setUp({ x: 76, y: 300, width: 250, height: 250 }, { wait: NO_WAIT, visible: false })
        const logo = await findElementId(session, 'accessibility id', 'logo')

        await expect(takeElementScreenshot(session, logo)).rejects.toThrow('element found but not visible')
        expect(getClips(fetchMock)).toEqual([])
    })
})
