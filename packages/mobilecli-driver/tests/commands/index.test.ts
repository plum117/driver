import { AsyncLocalStorage } from 'node:async_hooks'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import logger from '@wdio/logger'
import { CommandRuntimeOptions, ELEMENT_KEY } from 'webdriver'

import { getScreenshotOptions } from '../../src/commands/saveScreenshot.js'
import { addApiCommands, getLoggedResult, getProtocolCommands, getShownArgs } from '../../src/commands/index.js'
import type { Session } from '../../src/types.js'
import { ANDROID_DEVICE, IOS_DEVICE, getRequests, mockServer } from '../__fixtures__/server.js'
import { createSession, findElementId, getMethods, mockInput } from '../__fixtures__/session.js'
import { ANDROID_TREE } from '../__fixtures__/trees.js'

vi.mock('@wdio/logger', () => import(path.join(process.cwd(), 'tests', '__mocks__', '@wdio/logger')))

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

type Commands = Record<string, (...args: unknown[]) => Promise<unknown>>

describe('getProtocolCommands', () => {
    let session: Session
    let client: Commands & { emit: ReturnType<typeof vi.fn> }

    beforeEach(() => {
        session = createSession()
        client = Object.create({}, {
            ...getProtocolCommands(session),
            emit: { value: vi.fn() }
        })
    })

    it('has the browser and the element commands of the driver', () => {
        for (const name of [
            'deleteSession', 'findElement', 'findElements', 'getPageSource', 'getTimeouts', 'getWindowHandle', 'hideKeyboard',
            'isKeyboardShown', 'performActions', 'releaseActions', 'setTimeouts', 'elementClear', 'elementClick', 'elementSendKeys',
            'getElementAttribute', 'getElementProperty', 'getElementRect', 'getElementText', 'isElementDisplayed', 'isElementEnabled'
        ]) {
            expect(client[name]).toEqual(expect.any(Function))
        }
    })

    it('calls a command with the session and its parameters', async () => {
        expect(await client.setTimeouts(1000)).toBe(null)
        expect(session.timeouts).toEqual({ implicit: 1000 })
    })

    it('says that a WebDriver or Appium command is not supported', async () => {
        await expect(client.navigateTo('https://webdriver.io'))
            .rejects.toThrow('The command "navigateTo" is not supported by @wdio/mobilecli-driver')
        await expect(client.getAppiumContexts())
            .rejects.toThrow('The command "getAppiumContexts" is not supported by @wdio/mobilecli-driver')
        await expect(client.executeScript('mobile: siriCommand', [{ text: 'Hello' }]))
            .rejects.toThrow('The command "executeScript" with the script "mobile: siriCommand" is not supported by @wdio/mobilecli-driver')
    })

    it('waits as long as WebdriverIO says with waitforTimeout and waitforInterval', async () => {
        await client.getTimeouts()
        expect(session.wait).toEqual({ timeout: 5000, interval: 100 })

        Object.defineProperty(client, 'options', { value: { waitforTimeout: 10000, waitforInterval: 250 } })
        await client.getTimeouts()
        expect(session.wait).toEqual({ timeout: 10000, interval: 250 })
    })

    it('waits as long as the settings of the driver say, before what WebdriverIO says', async () => {
        Object.defineProperty(client, 'options', { value: { waitforTimeout: 10000, waitforInterval: 250 } })
        session.settings.actionTimeout = 2000
        session.settings.pollInterval = 20

        await client.getTimeouts()
        expect(session.wait).toEqual({ timeout: 2000, interval: 20 })
    })

    it('waits as long as setTimeouts said for the commands after it', async () => {
        session.settings.actionTimeout = 2000

        await client.setTimeouts(8000)
        expect(await client.getTimeouts()).toEqual({ implicit: 8000 })
        expect(session.wait).toEqual({ timeout: 8000, interval: 100 })
    })

    it('does not run a command after the session has ended', async () => {
        await client.deleteSession()
        await expect(client.setTimeouts(1)).rejects.toThrow('Can not run "setTimeouts": the session session-1 has ended')
    })

    it('emits the command and its result, as reporters and services listen to them', async () => {
        await client.setTimeouts(1000)

        const event = {
            command: 'setTimeouts',
            method: 'POST',
            endpoint: 'http://localhost:12000/rpc',
            body: { args: [1000] }
        }
        expect(client.emit.mock.calls).toEqual([
            ['command', event],
            ['result', { ...event, result: { value: null } }]
        ])
    })

    it('hides the text of addValue(text, { mask: true }) in the log and the events, and types it', async () => {
        const fetchMock = mockInput({ focused: true })
        const input = await findElementId(session, 'accessibility id', 'text-input')
        const log = logger('test')
        vi.mocked(log.info).mockClear()
        vi.mocked(log.debug).mockClear()

        await client.elementSendKeys(input, 'secret', new CommandRuntimeOptions({ mask: true }))

        expect(client.emit.mock.calls.map(([, event]) => event.body.args)).toEqual([[input, '**MASKED**'], [input, '**MASKED**']])
        const logged = JSON.stringify([...vi.mocked(log.info).mock.calls, ...vi.mocked(log.debug).mock.calls])
        expect(logged).not.toContain('secret')
        expect(logged).toContain('**MASKED**')
        expect(getRequests(fetchMock).at(-1)).toEqual({ method: 'device.io.text', params: { deviceId: IOS_DEVICE.id, text: 'secret' } })
    })

    describe('one command of a session at a time', () => {
        const wait = () => new Promise((resolve) => setTimeout(resolve, 5))
        const data = `data:image/png;base64,${Buffer.from('png').toString('base64')}`

        it('runs commands that start at the same time one after the other, also after one that failed, as an Appium server does', async () => {
            const steps: string[] = []
            mockServer({
                'device.screenshot': async () => {
                    steps.push('start')
                    await wait()
                    steps.push('end')
                    return { format: 'png', data }
                }
            })

            const results = await Promise.allSettled([client.takeScreenshot(), client.navigateTo('https://webdriver.io'), client.takeScreenshot()])

            expect(steps).toEqual(['start', 'end', 'start', 'end'])
            expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected', 'fulfilled'])
            expect(client.emit.mock.calls.map(([name, event]) => `${name} ${event.command}`)).toEqual([
                'command takeScreenshot', 'result takeScreenshot', 'command navigateTo', 'result navigateTo', 'command takeScreenshot', 'result takeScreenshot'
            ])
        })

        it('does not let a command wait for a command of another session', async () => {
            const other = Object.create({}, { ...getProtocolCommands(createSession(ANDROID_DEVICE)), emit: { value: vi.fn() } })
            const steps: string[] = []
            mockServer({
                'device.screenshot': async ({ deviceId }) => {
                    steps.push(`start ${deviceId}`)
                    await wait()
                    return { format: 'png', data }
                }
            })

            await Promise.all([client.takeScreenshot(), other.takeScreenshot()])

            expect(steps).toEqual([`start ${IOS_DEVICE.id}`, `start ${ANDROID_DEVICE.id}`])
        })

        it('runs a command that is a part of the command that runs right away, as one of a command hook of WebdriverIO, so the session does not hang', async () => {
            const steps: string[] = []
            let inside = false
            mockServer({
                'device.screenshot': async () => {
                    if (!inside) {
                        inside = true
                        steps.push('outer start')
                        await client.setTimeouts(1000)
                        await client.takeScreenshot()
                        steps.push('outer end')
                    } else {
                        steps.push('inner')
                    }
                    return { format: 'png', data }
                }
            })

            await client.takeScreenshot()
            await client.takeScreenshot()

            expect(steps).toEqual(['outer start', 'inner', 'outer end', 'inner'])
            expect(session.timeouts).toEqual({ implicit: 1000 })
        })

        it('fails a command that waited for deleteSession()', async () => {
            mockServer({})

            const [ended, late] = await Promise.allSettled([client.deleteSession(), client.getPageSource()])

            expect(ended.status).toBe('fulfilled')
            expect((late as PromiseRejectedResult).reason.message).toBe('Can not run "getPageSource": the session session-1 has ended')
        })
    })

    it('emits the error of a command', async () => {
        const error = await client.navigateTo('https://webdriver.io').catch((err) => err)

        expect(client.emit).toHaveBeenLastCalledWith('result', expect.objectContaining({
            command: 'navigateTo',
            result: { error }
        }))
    })
})

describe('getShownArgs', () => {
    it('hides the text of a command that types, with { mask: true }', () => {
        expect(getShownArgs('elementSendKeys', ['element-1', 'secret', new CommandRuntimeOptions({ mask: true })])).toEqual(['element-1', '**MASKED**'])
        expect(getShownArgs('setElementValue', ['element-1', 'secret', new CommandRuntimeOptions({ mask: true })])).toEqual(['element-1', '**MASKED**'])
    })

    it('hides the text with the options of another copy of the webdriver package', () => {
        const OtherCopy = { CommandRuntimeOptions: class { mask = true } }.CommandRuntimeOptions
        expect(getShownArgs('elementSendKeys', ['element-1', 'secret', new OtherCopy()])).toEqual(['element-1', '**MASKED**'])
    })

    it('shows the text without { mask: true }, and not the options', () => {
        expect(getShownArgs('elementSendKeys', ['element-1', 'Hello', new CommandRuntimeOptions({ mask: false })])).toEqual(['element-1', 'Hello'])
        expect(getShownArgs('elementSendKeys', ['element-1', 'Hello'])).toEqual(['element-1', 'Hello'])
    })

    it('does not hide an empty text or the parameters of other commands', () => {
        expect(getShownArgs('elementSendKeys', ['element-1', '', new CommandRuntimeOptions({ mask: true })])).toEqual(['element-1', ''])
        expect(getShownArgs('elementClick', ['element-1', new CommandRuntimeOptions({ mask: true })])).toEqual(['element-1'])
    })
})

describe('getLoggedResult', () => {
    it('cuts a screenshot in the log, as the webdriver package does', () => {
        const png = 'iVBORw0KGgo'.repeat(10)
        expect(getLoggedResult('takeScreenshot', png)).toBe(`${png.slice(0, 61)}...`)
        expect(getLoggedResult('takeElementScreenshot', png)).toBe(`${png.slice(0, 61)}...`)
    })

    it('logs other results as they are', () => {
        const text = 'a'.repeat(100)
        expect(getLoggedResult('getElementText', text)).toBe(text)
        expect(getLoggedResult('takeScreenshot', 'short')).toBe('short')
    })
})

describe('addApiCommands', () => {
    /**
     * the commands that the driver replaces, of an element or of the browser
     */
    const getReplaced = (session: Session, attachToElement: boolean) => {
        const client = { overwriteCommand: vi.fn(), swipe: vi.fn(), keys: vi.fn(), saveScreenshot: vi.fn() }
        expect(addApiCommands(client, session)).toBe(client)
        return Object.fromEntries(client.overwriteCommand.mock.calls
            .filter(([, , options]) => options.attachToElement === attachToElement)
            .map(([name, command]) => [name, command]))
    }
    const getCommands = (session = createSession()) => getReplaced(session, true)
    const getBrowserCommands = (session = createSession()) => getReplaced(session, false)

    it('changes swipe(), keys() and saveScreenshot() of the browser and no other command of the browser', () => {
        expect(Object.keys(getBrowserCommands())).toEqual(['swipe', 'keys', 'saveScreenshot'])
    })

    it('runs saveScreenshot() of WebdriverIO with stillScreenshots of its options over the setting while it runs', async () => {
        const session = createSession()
        const seen: unknown[] = []
        const original = vi.fn(async (..._args: unknown[]) => {
            seen.push(getScreenshotOptions(session))
            return 'buffer'
        })
        const saveScreenshot = getBrowserCommands(session).saveScreenshot

        expect(await saveScreenshot.call({ emit: vi.fn() }, original, './screen.png', { stillScreenshots: true })).toBe('buffer')
        await saveScreenshot.call({ emit: vi.fn() }, original, './screen.png', { stillScreenshots: false })
        await saveScreenshot.call({ emit: vi.fn() }, original, './screen.png')

        expect(seen).toEqual([{ stillScreenshots: true }, { stillScreenshots: false }, {}])
        expect(original.mock.calls).toEqual([['./screen.png'], ['./screen.png'], ['./screen.png']])
        expect(getScreenshotOptions(session)).toBeUndefined()
    })

    describe('an image that is not a plain PNG', () => {
        let folder: string
        beforeEach(async () => {
            folder = await fs.mkdtemp(path.join(os.tmpdir(), 'mobilecli-driver-'))
        })
        afterEach(() => fs.rm(folder, { recursive: true }))

        it('saves a JPEG itself, with the options of device.screenshot for the image while it runs, as WebdriverIO only saves a .png without BiDi', async () => {
            const session = createSession()
            const seen: unknown[] = []
            const browser = { emit: vi.fn(), takeScreenshot: vi.fn(async () => {
                seen.push(getScreenshotOptions(session))
                return Buffer.from('jpeg').toString('base64')
            }) }
            const original = vi.fn()
            const saveScreenshot = getBrowserCommands(session).saveScreenshot
            const clip = { x: 0, y: 100, width: 200, height: 300 }

            const file = path.join(folder, 'screen.jpg')
            const result = await saveScreenshot.call(browser, original, file, { format: 'jpeg', quality: 50, scale: 0.5, maxSize: 800, clip, stillScreenshots: true })
            await saveScreenshot.call(browser, original, path.join(folder, 'screen.jpeg'))
            await saveScreenshot.call(browser, original, path.join(folder, 'small.png'), { scale: 0.5 })

            expect(seen).toEqual([
                { stillScreenshots: true, image: { format: 'jpeg', quality: 50, scale: 0.5, maxSize: 800, clip } },
                { image: { format: 'jpeg' } },
                { image: { format: 'png', scale: 0.5 } }
            ])
            expect(result).toEqual(Buffer.from('jpeg'))
            expect(await fs.readFile(file, 'utf8')).toBe('jpeg')
            expect(original).not.toHaveBeenCalled()
            expect(getScreenshotOptions(session)).toBeUndefined()
        })

        it('gives two saveScreenshot() at the same time each its own options, also next to one that failed', async () => {
            const session = createSession()
            const changed: boolean[] = []
            const browser = { emit: vi.fn(), takeScreenshot: vi.fn(async () => {
                const options = getScreenshotOptions(session)
                await new Promise((resolve) => setTimeout(resolve, 5))
                changed.push(getScreenshotOptions(session) !== options)
                return Buffer.from(JSON.stringify(options)).toString('base64')
            }) }
            const saveScreenshot = getBrowserCommands(session).saveScreenshot
            const clip = { x: 0, y: 0, width: 10, height: 10 }
            const failing = vi.fn().mockRejectedValue(new Error('no screenshot'))

            const [failed, jpeg, part] = await Promise.allSettled([
                saveScreenshot.call(browser, failing, path.join(folder, 'plain.png')),
                saveScreenshot.call(browser, vi.fn(), path.join(folder, 'screen.jpg'), { quality: 50 }),
                saveScreenshot.call(browser, vi.fn(), path.join(folder, 'part.png'), { clip })
            ])

            expect(failed.status).toBe('rejected')
            expect(changed).toEqual([false, false])
            expect(JSON.parse(await fs.readFile(path.join(folder, 'screen.jpg'), 'utf8'))).toEqual({ image: { format: 'jpeg', quality: 50 } })
            expect(JSON.parse(await fs.readFile(path.join(folder, 'part.png'), 'utf8'))).toEqual({ image: { format: 'png', clip } })
            expect(jpeg.status).toBe('fulfilled')
            expect(part.status).toBe('fulfilled')
            expect(getScreenshotOptions(session)).toBeUndefined()
        })

        it('runs a saveScreenshot() of a command hook while another takes its screenshot, each with its own options', async () => {
            const session = createSession()
            const saveScreenshot = getBrowserCommands(session).saveScreenshot
            let inHook = false
            const browser = { emit: vi.fn(), takeScreenshot: vi.fn(async (): Promise<string> => {
                // as `beforeCommand` of WebdriverIO, which runs for takeScreenshot() and not for a command of the hook
                if (!inHook) {
                    inHook = true
                    await saveScreenshot.call(browser, vi.fn(), path.join(folder, 'hook.jpg'), { quality: 10 })
                    inHook = false
                }
                return Buffer.from(JSON.stringify(getScreenshotOptions(session))).toString('base64')
            }) }

            await saveScreenshot.call(browser, vi.fn(), path.join(folder, 'test.png'), { scale: 0.5 })
            await saveScreenshot.call(browser, vi.fn(), path.join(folder, 'next.jpg'))

            expect(JSON.parse(await fs.readFile(path.join(folder, 'hook.jpg'), 'utf8'))).toEqual({ image: { format: 'jpeg', quality: 10 } })
            expect(JSON.parse(await fs.readFile(path.join(folder, 'test.png'), 'utf8'))).toEqual({ image: { format: 'png', scale: 0.5 } })
            expect(JSON.parse(await fs.readFile(path.join(folder, 'next.jpg'), 'utf8'))).toEqual({ image: { format: 'jpeg' } })
        })

        it('keeps the options from a takeScreenshot() that is not a part of the saveScreenshot(), and from another session', async () => {
            const session = createSession()
            const other = createSession()
            const seen: unknown[] = []
            let release = () => {}
            const browser = { emit: vi.fn(), takeScreenshot: vi.fn(async () => {
                seen.push(getScreenshotOptions(other))
                await new Promise<void>((resolve) => { release = resolve })
                return ''
            }) }

            const saving = getBrowserCommands(session).saveScreenshot.call(browser, vi.fn(), path.join(folder, 'screen.jpg'))
            await vi.waitFor(() => expect(browser.takeScreenshot).toHaveBeenCalled())
            seen.push(getScreenshotOptions(session))
            release()
            await saving

            expect(seen).toEqual([undefined, undefined])
        })

        it('saves a JPEG of an element itself', async () => {
            const session = createSession()
            const seen: unknown[] = []
            const element = Object.assign(createElement('element-1'), { takeElementScreenshot: vi.fn(async (_id: string) => {
                seen.push(getScreenshotOptions(session))
                return Buffer.from('card').toString('base64')
            }) })
            const file = path.join(folder, 'card.jpg')

            await getCommands(session).saveScreenshot.call(element, vi.fn(), file, { quality: 80, scrollIntoViewScreenshots: false })

            expect(element.takeElementScreenshot).toHaveBeenCalledWith('element-1')
            expect(seen).toEqual([{ scrollIntoViewScreenshots: false, image: { format: 'jpeg', quality: 80 } }])
            expect(await fs.readFile(file, 'utf8')).toBe('card')
        })

        it('fails for a folder that is not there, as WebdriverIO', async () => {
            const browser = { emit: vi.fn(), takeScreenshot: vi.fn() }
            await expect(getBrowserCommands().saveScreenshot.call(browser, vi.fn(), path.join(folder, 'none', 'screen.jpg')))
                .rejects.toThrow(`directory (${path.join(folder, 'none')}) doesn't exist`)
            expect(browser.takeScreenshot).not.toHaveBeenCalled()
        })
    })

    it('fails on an option of saveScreenshot() that mobilecli does not take, before a screenshot', async () => {
        const original = vi.fn()
        const save = (file: string, options: object) => getBrowserCommands().saveScreenshot.call({ emit: vi.fn() }, original, file, options)

        await expect(save('./screen.png', { fullPage: true })).rejects.toThrow('The option "fullPage" of saveScreenshot() is for a browser')
        await expect(save('./screen.png', { qualty: 5 })).rejects.toThrow(
            'browser.saveScreenshot() has the unknown option "qualty". It knows: stillScreenshots, format, quality, scale, maxSize, clip.'
        )
        await expect(save('./screen.gif', { format: 'gif' })).rejects.toThrow('The option "format" of saveScreenshot() has to be "png", "jpeg" or "jpg", got: "gif"')
        await expect(save('./screen.gif', { scale: 0.5 })).rejects.toThrow('Invalid file extension, use ".png" for PNG format or ".jpg" or ".jpeg" for JPEG format')
        await expect(save('./screen.png', { format: 'jpeg' })).rejects.toThrow('Invalid file extension, use ".jpeg" or ".jpg" for JPEG format')
        await expect(save('./screen.jpg', { format: 'png' })).rejects.toThrow('Invalid file extension, use ".png" for PNG format')
        await expect(save('./screen.png', { quality: 50 })).rejects.toThrow('Invalid option "quality" for PNG format')
        for (const quality of [0, 101, 50.5, '50']) {
            await expect(save('./screen.jpg', { quality })).rejects.toThrow('The option "quality" of saveScreenshot() has to be a whole number from 1 to 100')
        }
        for (const scale of [0, 1.5, -1, '0.5']) {
            await expect(save('./screen.png', { scale })).rejects.toThrow('The option "scale" of saveScreenshot() has to be a number above 0 up to 1')
        }
        for (const maxSize of [-1, 100.5, '800']) {
            await expect(save('./screen.png', { maxSize })).rejects.toThrow('The option "maxSize" of saveScreenshot() has to be a whole number of 0 or more')
        }
        for (const clip of [null, { x: 0, y: 0, width: 100 }, { x: '0', y: 0, width: 100, height: 100 }]) {
            await expect(save('./screen.png', { clip })).rejects.toThrow('Invalid clip, use an object with x, y, width and height properties')
        }
        expect(original).not.toHaveBeenCalled()
    })

    it('fails on clip of saveScreenshot() of an element, which is the element', async () => {
        await expect(getCommands().saveScreenshot.call(createElement('element-1'), vi.fn(), './logo.png', { clip: { x: 0, y: 0, width: 1, height: 1 } }))
            .rejects.toThrow('The option "clip" is only for browser.saveScreenshot(): the screenshot of an element is the element')
    })

    it('fails on scrollIntoViewScreenshots of browser.saveScreenshot(), as a screenshot of the screen does not scroll', async () => {
        const original = vi.fn()
        await expect(getBrowserCommands().saveScreenshot.call({ emit: vi.fn() }, original, './screen.png', { scrollIntoViewScreenshots: false }))
            .rejects.toThrow('The option "scrollIntoViewScreenshots" is only for the screenshot of an element, $(selector).saveScreenshot()')
        expect(original).not.toHaveBeenCalled()
    })

    it('fails on a stillScreenshots of saveScreenshot() that is not true or false, and forgets the option after a failure', async () => {
        const session = createSession()
        const saveScreenshot = getBrowserCommands(session).saveScreenshot

        await expect(saveScreenshot.call({ emit: vi.fn() }, vi.fn(), './screen.png', { stillScreenshots: 'yes' }))
            .rejects.toThrow('The option "stillScreenshots" of saveScreenshot() has to be true or false, got: "yes"')
        await expect(saveScreenshot.call({ emit: vi.fn() }, vi.fn().mockRejectedValue(new Error('no folder')), './x/screen.png', { stillScreenshots: true }))
            .rejects.toThrow('no folder')
        expect(getScreenshotOptions(session)).toBeUndefined()
    })

    it('makes keys() of the browser device.io.text and device.io.keys, and not the key actions of WebdriverIO', async () => {
        const session = createSession(ANDROID_DEVICE)
        const fetchMock = mockServer({ 'device.io.text': () => ({ status: 'ok' }), 'device.io.keys': () => ({ status: 'ok' }) })
        const original = vi.fn()

        await getBrowserCommands(session).keys.call({ emit: vi.fn(), options: { hostname: 'example.com' } }, original, ['hi', 'Enter'])

        expect(getRequests(fetchMock)).toEqual([
            { method: 'device.io.text', params: { deviceId: ANDROID_DEVICE.id, text: 'hi' } },
            { method: 'device.io.keys', params: { deviceId: ANDROID_DEVICE.id, keys: ['return'] } }
        ])
        expect(original).not.toHaveBeenCalled()
    })

    it('does not change swipe() of a client that does not have it, as one of the webdriver package', () => {
        const client = { overwriteCommand: vi.fn() }
        addApiCommands(client, createSession())
        expect(client.overwriteCommand.mock.calls.map(([name]) => name)).toEqual(['tap', 'setValue', 'scrollIntoView', 'pinch', 'zoom', 'doubleClick', 'saveScreenshot'])
    })

    it('makes swipe() of the browser one device.io.swipe and not the actions of WebdriverIO', async () => {
        const session = createSession(ANDROID_DEVICE)
        const fetchMock = mockServer({ 'device.io.swipe': () => ({ status: 'ok' }), 'device.dump.ui': () => ({ elements: [] }) })
        const original = vi.fn()

        await getBrowserCommands(session).swipe.call({ emit: vi.fn() }, original, { from: { x: 10, y: 20 }, to: { x: 30, y: 40 } })

        expect(getRequests(fetchMock)[0]).toEqual({ method: 'device.io.swipe', params: { deviceId: ANDROID_DEVICE.id, x1: 10, y1: 20, x2: 30, y2: 40 } })
        expect(original).not.toHaveBeenCalled()
    })

    it('finds a scrollableElement of swipe() that WebdriverIO did not look for yet before the swipe has its turn, so the session does not hang', async () => {
        const session = createSession(ANDROID_DEVICE)
        const fetchMock = mockServer({ 'device.io.swipe': () => ({ status: 'ok' }), 'device.dump.ui': () => ({ elements: ANDROID_TREE }) })
        const client = Object.create({}, { ...getProtocolCommands(session), emit: { value: vi.fn() } })
        /**
         * as `$(selector)` of WebdriverIO: looked for when it is first
         * awaited, in the async context of the test that made it
         */
        const inTest = AsyncLocalStorage.snapshot()
        const scrollableElement = {
            // oxlint-disable-next-line unicorn/no-thenable -- an element of `$(selector)` is one
            then: (resolve: (element: object) => void, reject: (error: unknown) => void) => inTest(() => client.findElement('id', 'android:id/content'))
                .then((reference: Record<string, string>) => resolve({ elementId: reference[ELEMENT_KEY], waitForExist: vi.fn() }), reject)
        }

        await getBrowserCommands(session).swipe.call({ emit: vi.fn() }, vi.fn(), { scrollableElement, direction: 'up' })

        expect(getMethods(fetchMock)).toContain('io.swipe')
    })

    it('does not look for the scrollableElement of a swipe() with from and to, which does not need it', async () => {
        const session = createSession(ANDROID_DEVICE)
        const fetchMock = mockServer({ 'device.io.swipe': () => ({ status: 'ok' }), 'device.dump.ui': () => ({ elements: ANDROID_TREE }) })
        const waitForExist = vi.fn().mockRejectedValue(new Error('element wasn\'t found'))
        const then = vi.fn()

        await getBrowserCommands(session).swipe.call({ emit: vi.fn() }, vi.fn(), { scrollableElement: { waitForExist }, from: { x: 10, y: 20 }, to: { x: 30, y: 40 } })
        // oxlint-disable-next-line unicorn/no-thenable -- an element of `$(selector)` is one
        await getBrowserCommands(session).swipe.call({ emit: vi.fn() }, vi.fn(), { scrollableElement: { then }, from: { x: 10, y: 20 }, to: { x: 30, y: 40 } })

        expect(getMethods(fetchMock).filter((method) => method === 'io.swipe')).toHaveLength(2)
        expect(waitForExist).not.toHaveBeenCalled()
        expect(then).not.toHaveBeenCalled()
    })

    it('finds an element without an id before its pinch(), zoom() or doubleClick() has its turn', async () => {
        const session = createSession(ANDROID_DEVICE)
        mockServer({ 'device.io.gesture': () => ({ status: 'ok' }), 'device.io.doubletap': () => ({ status: 'ok' }), 'device.dump.ui': () => ({ elements: ANDROID_TREE }) })
        const client = Object.create({}, { ...getProtocolCommands(session), emit: { value: vi.fn() } })
        const inTest = AsyncLocalStorage.snapshot()
        const commands = getCommands(session)

        for (const name of ['pinch', 'zoom', 'doubleClick']) {
            const element: Record<string, unknown> = { emit: vi.fn(), options: {} }
            // as waitForExist() of an element of `$(selector)`, which looks in the async context of the test
            element.waitForExist = vi.fn(async () => {
                element.elementId = (await inTest(() => client.findElement('id', 'android:id/content')))[ELEMENT_KEY]
            })

            await commands[name].call(element, vi.fn())

            expect(element.waitForExist).toHaveBeenCalledTimes(1)
        }
    })

    it('runs swipe() and keys() of the browser as a command of the session: logged, with the timeout of now', async () => {
        const session = createSession(ANDROID_DEVICE)
        session.timeouts.implicit = 0
        mockServer({ 'device.io.swipe': () => ({ status: 'ok' }), 'device.dump.ui': () => ({ elements: [] }), 'device.io.text': () => ({ status: 'ok' }) })
        const browser = { emit: vi.fn(), options: { hostname: 'example.com' } }
        const commands = getBrowserCommands(session)

        await commands.swipe.call(browser, vi.fn(), { from: { x: 10, y: 20 }, to: { x: 30, y: 40 } })
        expect(session.wait.timeout).toBe(0)
        await commands.keys.call(browser, vi.fn(), 'hi')

        expect(browser.emit.mock.calls.map(([event, { command }]) => `${event} ${command}`))
            .toEqual(['command swipe', 'result swipe', 'command keys', 'result keys'])
    })

    it('does not run swipe() or keys() of the browser after the session has ended', async () => {
        const session = createSession(ANDROID_DEVICE)
        const fetchMock = mockServer({})
        session.ended = true
        const commands = getBrowserCommands(session)
        const browser = { emit: vi.fn() }

        await expect(commands.swipe.call(browser, vi.fn(), { from: { x: 10, y: 20 }, to: { x: 30, y: 40 } }))
            .rejects.toThrow('Can not run "swipe": the session session-1 has ended')
        await expect(commands.keys.call(browser, vi.fn(), 'hi')).rejects.toThrow('Can not run "keys": the session session-1 has ended')
        expect(fetchMock).not.toHaveBeenCalled()
    })

    /**
     * an element of WebdriverIO, for the commands that the driver replaces
     */
    const createElement = (elementId?: string) => ({
        elementId,
        emit: vi.fn(),
        click: vi.fn().mockResolvedValue(undefined),
        waitForExist: vi.fn()
    })

    it('changes tap(), setValue(), scrollIntoView(), pinch(), zoom(), doubleClick() and saveScreenshot() of an element and no other command', () => {
        expect(Object.keys(getCommands())).toEqual(['tap', 'setValue', 'scrollIntoView', 'pinch', 'zoom', 'doubleClick', 'saveScreenshot'])
    })

    it('runs saveScreenshot() of an element of WebdriverIO with stillScreenshots and scrollIntoViewScreenshots of its options over the settings while it runs', async () => {
        const session = createSession()
        const seen: unknown[] = []
        const original = vi.fn(async (..._args: unknown[]) => {
            seen.push(getScreenshotOptions(session))
        })
        const element = createElement('element-1')

        await getCommands(session).saveScreenshot.call(element, original, './logo.png', { stillScreenshots: true })
        await getCommands(session).saveScreenshot.call(element, original, './logo.png', { scrollIntoViewScreenshots: false })
        await getCommands(session).saveScreenshot.call(element, original, './logo.png')

        expect(seen).toEqual([{ stillScreenshots: true }, { scrollIntoViewScreenshots: false }, {}])
        expect(original.mock.calls).toEqual([['./logo.png'], ['./logo.png'], ['./logo.png']])
        expect(getScreenshotOptions(session)).toBeUndefined()
        expect(original.mock.contexts[0]).toBe(element)
        expect(element.waitForExist).not.toHaveBeenCalled()
    })

    it('fails on a scrollIntoViewScreenshots of saveScreenshot() of an element that is not true or false', async () => {
        await expect(getCommands().saveScreenshot.call(createElement('element-1'), vi.fn(), './logo.png', { scrollIntoViewScreenshots: 'no' }))
            .rejects.toThrow('The option "scrollIntoViewScreenshots" of saveScreenshot() has to be true or false, got: "no"')
    })

    it('waits for an element that WebdriverIO did not find yet before saveScreenshot()', async () => {
        const element = createElement()
        await getCommands().saveScreenshot.call(element, vi.fn(), './logo.png')
        expect(element.waitForExist).toHaveBeenCalledOnce()
    })

    it('makes pinch() and zoom() of an element one device.io.gesture, run as a command of the session', async () => {
        const session = createSession()
        const fetchMock = mockServer({
            'device.dump.ui': () => ({ elements: [{ ref: '@e1', type: 'Map', identifier: 'map', rect: { x: 0, y: 200, width: 402, height: 400 } }] }),
            'device.info': () => ({ device: IOS_DEVICE }),
            'device.io.gesture': () => ({ status: 'ok' })
        })
        const element = createElement(await findElementId(session, 'accessibility id', 'map'))
        const original = vi.fn()

        await getCommands(session).pinch.call(element, original)
        await getCommands(session).zoom.call(element, original, { scale: 1 })

        // a pinch holds the fingers still before they lift: 5 actions each, a zoom 4
        expect(getRequests(fetchMock).filter(({ method }) => method === 'device.io.gesture').map(({ params }) => (params.actions as unknown[]).length)).toEqual([10, 8])
        expect(element.emit.mock.calls.map(([name, event]) => [name, event.command])).toEqual([
            ['command', 'pinch'],
            ['result', 'pinch'],
            ['command', 'zoom'],
            ['result', 'zoom']
        ])
        expect(original).not.toHaveBeenCalled()
    })

    it('does not run pinch() or zoom() after the session has ended', async () => {
        const session = createSession()
        session.ended = true
        const element = createElement('element-1')

        await expect(getCommands(session).pinch.call(element, vi.fn())).rejects.toThrow('Can not run "pinch"')
        await expect(getCommands(session).zoom.call(element, vi.fn())).rejects.toThrow('Can not run "zoom"')
    })

    it('makes tap() of an element that WebdriverIO found the same as click()', async () => {
        const element = createElement('element-1')
        const original = vi.fn()

        await getCommands().tap.call(element, original)

        expect(element.click).toHaveBeenCalledWith()
        expect(original).not.toHaveBeenCalled()
    })

    it('makes tap() of an element that is not on the screen scroll to it first, with the options', async () => {
        const element = { ...createElement(), scrollIntoView: vi.fn() }

        await getCommands().tap.call(element, vi.fn(), { direction: 'left', maxScrolls: 2 })

        expect(element.scrollIntoView).toHaveBeenCalledWith({ direction: 'left', maxScrolls: 2 })
        expect(element.click).toHaveBeenCalledWith()
    })

    it('makes doubleClick() of an element one device.io.doubletap, run as a command of the session', async () => {
        const session = createSession()
        const fetchMock = mockServer({
            'device.dump.ui': () => ({ elements: [{ ref: '@e1', type: 'Button', identifier: 'button', rect: { x: 100, y: 200, width: 80, height: 40 } }] }),
            'device.info': () => ({ device: IOS_DEVICE }),
            'device.io.doubletap': () => ({ message: 'Double tapped' })
        })
        const element = createElement(await findElementId(session, 'accessibility id', 'button'))
        const original = vi.fn()

        await getCommands(session).doubleClick.call(element, original)

        expect(getRequests(fetchMock).filter(({ method }) => method === 'device.io.doubletap').map(({ params: { x, y } }) => ({ x, y }))).toEqual([{ x: 140, y: 220 }])
        expect(element.emit.mock.calls.map(([name, event]) => [name, event.command])).toEqual([['command', 'doubleClick'], ['result', 'doubleClick']])
        expect(original).not.toHaveBeenCalled()
    })

    it('makes setValue() of an element one fill', async () => {
        const session = createSession()
        const fetchMock = mockInput()
        const element = createElement(await findElementId(session, 'accessibility id', 'text-input'))
        const original = vi.fn()
        fetchMock.mockClear()

        await getCommands(session).setValue.call(element, original, 'Hello')
        await getCommands(session).setValue.call(element, original, 42)

        expect(getMethods(fetchMock).filter((method) => method.startsWith('io.'))).toEqual(['io.tap', 'io.fill', 'io.tap', 'io.fill'])
        expect(original).not.toHaveBeenCalled()
    })

    it('logs the fill and tells the reporters about it, as a command', async () => {
        const session = createSession()
        mockInput()
        const element = createElement(await findElementId(session, 'accessibility id', 'text-input'))

        await getCommands(session).setValue.call(element, vi.fn(), 'Hello')

        expect(element.emit.mock.calls.map(([name, event]) => [name, event.command])).toEqual([
            ['command', 'setElementValue'],
            ['result', 'setElementValue']
        ])
    })

    it('does not make the fill a command of the session', () => {
        const client = Object.create({}, getProtocolCommands(createSession()))
        expect(client.setElementValue).toBe(undefined)
        expect(client.mobilecliFill).toBe(undefined)
    })

    it('hides the text of setValue(text, { mask: true }) in the log and the events, and fills it', async () => {
        const session = createSession()
        const fetchMock = mockInput()
        const element = createElement(await findElementId(session, 'accessibility id', 'text-input'))
        const log = logger('test')
        vi.mocked(log.info).mockClear()
        vi.mocked(log.debug).mockClear()

        await getCommands(session).setValue.call(element, vi.fn(), 'secret', { mask: true })

        expect(element.emit.mock.calls.map(([, event]) => event.body.args)).toEqual([
            [element.elementId, '**MASKED**'],
            [element.elementId, '**MASKED**']
        ])
        const logged = JSON.stringify([...vi.mocked(log.info).mock.calls, ...vi.mocked(log.debug).mock.calls])
        expect(logged).not.toContain('secret')
        expect(getRequests(fetchMock).at(-1)).toEqual({ method: 'device.io.fill', params: { deviceId: IOS_DEVICE.id, text: 'secret' } })
    })

    it('waits for an element that is not on the screen yet before setValue() fills it', async () => {
        const session = createSession()
        const fetchMock = mockInput()
        const element = createElement()
        element.waitForExist.mockImplementation(async () => {
            element.elementId = await findElementId(session, 'accessibility id', 'text-input')
        })

        await getCommands(session).setValue.call(element, vi.fn(), 'Hello')

        expect(element.waitForExist).toHaveBeenCalledTimes(1)
        expect(getMethods(fetchMock).at(-1)).toBe('io.fill')
    })

    it('does not wait in setValue() for an element that was found', async () => {
        const session = createSession()
        mockInput()
        const element = createElement(await findElementId(session, 'accessibility id', 'text-input'))

        await getCommands(session).setValue.call(element, vi.fn(), 'Hello')

        expect(element.waitForExist).not.toHaveBeenCalled()
    })

    it('only takes a string or a number for setValue()', async () => {
        const fetchMock = mockInput()
        const element = createElement('element-1')

        await expect(getCommands().setValue.call(element, vi.fn(), ['a']))
            .rejects.toThrow('The setValue command only takes string or number values.')
        expect(fetchMock).not.toHaveBeenCalled()
    })
})
