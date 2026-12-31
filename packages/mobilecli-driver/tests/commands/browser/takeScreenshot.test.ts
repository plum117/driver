import path from 'node:path'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { withScreenshotOptions } from '../../../src/commands/saveScreenshot.js'
import { takeScreenshot } from '../../../src/commands/browser/takeScreenshot.js'
import { swipe } from '../../../src/commands/mobile/swipe.js'
import { STILL_SCREEN_TIMEOUT, STILL_SCREEN_WINDOW } from '../../../src/screen.js'
import type { TreeNode } from '../../../src/tree.js'
import type { Session } from '../../../src/types.js'
import { IOS_TREE } from '../../__fixtures__/trees.js'
import { ANDROID_DEVICE, IOS_DEVICE, ServerError, getRequests, mockServer } from '../../__fixtures__/server.js'
import { createSession, getMethods } from '../../__fixtures__/session.js'

vi.mock('@wdio/logger', () => import(path.join(process.cwd(), 'tests', '__mocks__', '@wdio/logger')))

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

/**
 * a screen with the tree that `tree` gives for every look
 */
function mockScreenshots (tree: () => TreeNode[] = () => IOS_TREE) {
    return mockServer({
        'device.dump.ui': () => ({ elements: tree() }),
        'device.io.swipe': () => undefined,
        'device.screenshot': () => ({ format: 'png', data: `data:image/png;base64,${PNG}` })
    })
}

/**
 * the screenshot calls, without the device id
 */
const getScreenshots = (fetchMock: ReturnType<typeof mockServer>) => getRequests(fetchMock)
    .filter(({ method }) => method === 'device.screenshot')
    .map(({ params: { deviceId: _deviceId, ...params } }) => params)

/**
 * a session with the setting `stillScreenshots` on
 */
const stillSession = (device = IOS_DEVICE) => createSession(device, undefined, { stillScreenshots: true })

/**
 * a command on iOS that waits until the screen holds still
 */
async function onIOS<T> (command: () => Promise<T>, time = STILL_SCREEN_WINDOW + 200) {
    vi.useFakeTimers()
    const running = command()
    await vi.advanceTimersByTimeAsync(time)
    return running
}

describe('takeScreenshot', () => {
    it('returns the PNG as base64, without the data URL prefix of mobilecli', async () => {
        const session = createSession(ANDROID_DEVICE)
        const fetchMock = mockScreenshots()

        expect(await takeScreenshot(session)).toBe(PNG)
        expect(getScreenshots(fetchMock)).toEqual([{ format: 'png' }])
        expect(getRequests(fetchMock).at(-1)?.params.deviceId).toBe(ANDROID_DEVICE.id)
    })

    it('takes the screen as it is by default, as Appium does', async () => {
        for (const device of [IOS_DEVICE, ANDROID_DEVICE]) {
            const fetchMock = mockScreenshots()

            await takeScreenshot(createSession(device))

            expect(getMethods(fetchMock)).toEqual(['screenshot'])
        }
    })

    it('keeps what the driver saw of the screen, as a screenshot does not change it', async () => {
        const session = createSession(ANDROID_DEVICE)
        mockScreenshots()
        session.lastDump = { tree: IOS_TREE, at: Date.now(), served: new Map() }

        await takeScreenshot(session)

        expect(session.lastDump?.tree).toEqual(IOS_TREE)
    })

    describe('with the setting stillScreenshots', () => {
        it('looks once on Android before it takes the screenshot, as that look waits until the UI is quiet', async () => {
            const fetchMock = mockScreenshots()

            await takeScreenshot(stillSession(ANDROID_DEVICE))

            expect(getMethods(fetchMock)).toEqual(['dump.ui', 'screenshot'])
        })

        it('waits on iOS until the screen holds still before it takes the screenshot', async () => {
            let looks = 0
            const moving = structuredClone(IOS_TREE)
            const fetchMock = mockScreenshots(() => {
                looks++
                moving[1].rect = { ...moving[1].rect, y: looks < 3 ? 100 + looks : 103 }
                return moving
            })

            await onIOS(() => takeScreenshot(stillSession()))

            const methods = getMethods(fetchMock)
            expect(methods.at(-1)).toBe('screenshot')
            expect(methods.filter((method) => method === 'dump.ui').length).toBeGreaterThan(STILL_SCREEN_WINDOW / 50)
        })

        it('takes the screenshot of a screen that never holds still once the time is up', async () => {
            let looks = 0
            const moving = structuredClone(IOS_TREE)
            const fetchMock = mockScreenshots(() => {
                moving[1].rect = { ...moving[1].rect, y: looks++ }
                return moving
            })

            expect(await onIOS(() => takeScreenshot(stillSession()), STILL_SCREEN_TIMEOUT + 100)).toBe(PNG)
            expect(getMethods(fetchMock).at(-1)).toBe('screenshot')
        })

        it('does not wait again when the last look showed a screen that holds still, as after swipe()', async () => {
            const session = stillSession()
            const fetchMock = mockScreenshots()
            await onIOS(() => swipe(session, { from: { x: 200, y: 600 }, to: { x: 200, y: 200 } }))
            fetchMock.mockClear()

            await takeScreenshot(session)
            await takeScreenshot(session)

            expect(getMethods(fetchMock)).toEqual(['screenshot', 'screenshot'])
        })

        it('waits again after the driver did something on the screen, or a new look replaced the still one', async () => {
            const session: Session = stillSession(ANDROID_DEVICE)
            const fetchMock = mockScreenshots()
            await takeScreenshot(session)
            session.lastDump = { tree: IOS_TREE, at: Date.now(), served: new Map() }
            fetchMock.mockClear()

            await takeScreenshot(session)

            expect(getMethods(fetchMock)).toEqual(['dump.ui', 'screenshot'])
        })

        it('waits again after a screen that did not hold still in the time', async () => {
            const session = stillSession()
            let looks = 0
            const moving = structuredClone(IOS_TREE)
            const fetchMock = mockScreenshots(() => {
                moving[1].rect = { ...moving[1].rect, y: looks++ }
                return moving
            })
            await onIOS(() => takeScreenshot(session), STILL_SCREEN_TIMEOUT + 100)
            fetchMock.mockClear()

            await onIOS(() => takeScreenshot(session), STILL_SCREEN_TIMEOUT + 100)

            expect(getMethods(fetchMock)[0]).toBe('dump.ui')
        })
    })

    it('asks mobilecli for the image of the options of saveScreenshot(): a JPEG, smaller, a part of the screen', async () => {
        const fetchMock = mockScreenshots()
        const session = createSession()
        const image = { format: 'jpeg' as const, quality: 50, scale: 0.5, maxSize: 800, clip: { x: 0.5, y: 100, width: 200, height: 300 } }

        await withScreenshotOptions(session, { image }, () => takeScreenshot(session))

        expect(getRequests(fetchMock).filter(({ method }) => method === 'device.screenshot').map(({ params }) => params)).toEqual([{
            deviceId: session.device.id, format: 'jpeg', quality: 50, scale: 0.5, maxSize: 800, clip: { x: 0, y: 100, width: 201, height: 300 }
        }])
    })

    it('takes stillScreenshots of saveScreenshot() over the setting', async () => {
        const fetchMock = mockScreenshots()
        const waiting = createSession(ANDROID_DEVICE)
        const notWaiting = stillSession(ANDROID_DEVICE)

        await withScreenshotOptions(waiting, { stillScreenshots: true }, () => takeScreenshot(waiting))
        await withScreenshotOptions(notWaiting, { stillScreenshots: false }, () => takeScreenshot(notWaiting))

        expect(getMethods(fetchMock)).toEqual(['dump.ui', 'screenshot', 'screenshot'])
    })

    it('fails with the error of mobilecli', async () => {
        const session = createSession(ANDROID_DEVICE)
        mockServer({
            'device.screenshot': () => {
                throw new ServerError('error taking screenshot: device offline')
            }
        })

        await expect(takeScreenshot(session)).rejects.toThrow('device offline')
    })
})
