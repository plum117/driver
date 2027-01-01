import { AsyncLocalStorage } from 'node:async_hooks'

import logger, { SENSITIVE_DATA_REPLACER } from '@wdio/logger'
import { commandCallStructure } from '@wdio/utils'
import { CommandRuntimeOptions } from 'webdriver'
import { WebDriverProtocol, AppiumProtocol, type Protocol } from '@wdio/protocols'

import { PACKAGE_NAME } from '../constants.js'
import { getWaitOptions } from '../settings.js'
import type { Session } from '../types.js'

import { deleteSession } from './browser/deleteSession.js'
import { executeScript } from './browser/executeScript.js'
import { findElement } from './browser/findElement.js'
import { findElements } from './browser/findElements.js'
import { getPageSource } from './browser/getPageSource.js'
import { getTimeouts } from './browser/getTimeouts.js'
import { hideKeyboard } from './browser/hideKeyboard.js'
import { isKeyboardShown } from './browser/isKeyboardShown.js'
import { getWindowHandle } from './browser/getWindowHandle.js'
import { performActions } from './browser/performActions.js'
import { releaseActions } from './browser/releaseActions.js'
import { setTimeouts } from './browser/setTimeouts.js'
import { takeScreenshot } from './browser/takeScreenshot.js'
import { elementClear } from './element/elementClear.js'
import { elementClick } from './element/elementClick.js'
import { elementSendKeys } from './element/elementSendKeys.js'
import { findElementFromElement } from './element/findElementFromElement.js'
import { findElementsFromElement } from './element/findElementsFromElement.js'
import { getElementAttribute } from './element/getElementAttribute.js'
import { getElementProperty } from './element/getElementProperty.js'
import { getElementRect } from './element/getElementRect.js'
import { getElementText } from './element/getElementText.js'
import { isElementDisplayed } from './element/isElementDisplayed.js'
import { isElementEnabled } from './element/isElementEnabled.js'
import { setElementValue } from './element/setElementValue.js'
import { takeElementScreenshot } from './element/takeElementScreenshot.js'
import { keys } from './mobile/keys.js'
import { pinch, zoom, type PinchAndZoomOptions } from './mobile/pinch.js'
import { scrollIntoView, type ScrollIntoViewOptions } from './mobile/scrollIntoView.js'
import { swipe, type SwipeOptions } from './mobile/swipe.js'
import { doubleClickElement, tapElement, type TapOptions } from './mobile/tap.js'
import { parseScreenshotOptions, saveImage, withScreenshotOptions } from './saveScreenshot.js'

const log = logger(PACKAGE_NAME)

/**
 * what a protocol command of the driver is called with as `this`
 */
interface Client {
    emit (event: string, payload: unknown): void
    options?: object
}

/**
 * an element of WebdriverIO
 */
interface ApiElement extends Client {
    elementId: string
    takeElementScreenshot (elementId: string): Promise<string>
    click (): Promise<void>
    waitForExist (): Promise<unknown>
    isDisplayed (): Promise<boolean>
}

type ApiCommand = (this: ApiElement, original: unknown, ...args: unknown[]) => Promise<unknown>

/**
 * the command of WebdriverIO that a replaced command can call
 */
type Original = (...args: unknown[]) => Promise<unknown>

type BrowserApiCommand = (this: Client, original: unknown, ...args: never[]) => Promise<unknown>

/**
 * a client that WebdriverIO commands can be changed on
 */
interface CommandClient {
    overwriteCommand (name: string, func: ApiCommand | BrowserApiCommand, options: { attachToElement: boolean }): void
}

/**
 * Commands of an element of the WebdriverIO API that the driver gives its own meaning,
 * because WebdriverIO sends them in a way that is made for Appium, or
 * slower than it needs to. Only these: a command that is replaced
 * does not get the wait of WebdriverIO for an element that is not on the
 * screen yet, so every other command stays the one of WebdriverIO.
 * - `$(selector).tap()` scrolls to an element that is not on the screen,
 *   as WebdriverIO does, and then is `$(selector).click()`, see
 *   `tapElement`. WebdriverIO sends its own `tap()` as an Appium script
 *   (`mobile: tap`, `mobile: clickGesture`). `browser.tap({ x, y })`
 *   stays the one of WebdriverIO: its script runs with mobilecli, see
 *   `executeScript`.
 * - `$(selector).setValue(text)` is one `setElementValue`, in place of
 *   `elementClear` and `elementSendKeys`. It is not a command of the
 *   session, so a test can not call it on its own.
 * - `$(selector).scrollIntoView()` swipes until the element is displayed,
 *   as WebdriverIO does in a native app, without its pause of 1000 ms at
 *   the end, and on iOS in the direction of the element, see
 *   `scrollIntoView`. WebdriverIO does not wait for a missing
 *   element before this command either.
 * - `$(selector).doubleClick()` is one `device.io.doubletap`, see
 *   `doubleClickElement`. WebdriverIO sends it as pointer actions.
 * - `$(selector).pinch()` and `$(selector).zoom()` are one two-finger
 *   `device.io.gesture`, see `pinchElement`. WebdriverIO sends them as an
 *   Appium script (`mobile: pinch`, `mobile: pinchCloseGesture`,
 *   `mobile: pinchOpenGesture`).
 * - `$(selector).saveScreenshot(filepath, options)` is the one of
 *   WebdriverIO, with the options `stillScreenshots` and
 *   `scrollIntoViewScreenshots`, which win over the settings, and the
 *   options of `device.screenshot` for the image (`format`, `quality`,
 *   `scale`, `maxSize`), see `parseScreenshotOptions`. An image that is
 *   not a plain PNG is saved by the driver, see `saveImage`: WebdriverIO
 *   only saves a `.png` there.
 */
export function getApiCommands (session: Session): Record<string, ApiCommand> {
    const fill = wrapCommand(session, 'setElementValue', setElementValue)
    /**
     * through `wrapCommand`, as the commands of the session: it takes the
     * timeout that `browser.setTimeout()` set, fails once the session has
     * ended, and logs the command
     */
    const pinchCommand = wrapCommand(session, 'pinch', function (this: Client, session: Session, options?: PinchAndZoomOptions) {
        return pinch(session, this as unknown as ApiElement, options)
    })
    const zoomCommand = wrapCommand(session, 'zoom', function (this: Client, session: Session, options?: PinchAndZoomOptions) {
        return zoom(session, this as unknown as ApiElement, options)
    })
    const doubleClickCommand = wrapCommand(session, 'doubleClick', function (this: Client, session: Session) {
        return doubleClickElement(session, this as unknown as ApiElement)
    })

    return {
        tap (_original, options?: TapOptions) {
            return tapElement(session, this as unknown as Parameters<typeof tapElement>[1], options)
        },
        async setValue (_original, value, options?: { mask?: boolean }) {
            if (typeof value !== 'string' && typeof value !== 'number') {
                throw new Error('The setValue command only takes string or number values.')
            }
            /**
             * A replaced command does not get the wait of WebdriverIO for an
             * element that is not on the screen yet. The wait command finds
             * it and gives the element its id.
             */
            if (!this.elementId) {
                await this.waitForExist()
            }
            /**
             * `{ mask: true }` hides the text in the log and the events, as
             * `addValue()` of WebdriverIO does it
             */
            const args: unknown[] = [this.elementId, String(value)]
            if (options) {
                args.push(new CommandRuntimeOptions(options))
            }
            return fill.apply(this, args)
        },
        scrollIntoView (_original, options?: ScrollIntoViewOptions | boolean) {
            return scrollIntoView(session, this, options)
        },
        async pinch (_original, options?: PinchAndZoomOptions) {
            await findFirst(this)
            return pinchCommand.call(this, options)
        },
        async zoom (_original, options?: PinchAndZoomOptions) {
            await findFirst(this)
            return zoomCommand.call(this, options)
        },
        async doubleClick () {
            await findFirst(this)
            return doubleClickCommand.call(this)
        },
        async saveScreenshot (original, filepath, options) {
            const run = parseScreenshotOptions(filepath, options, true)
            // a replaced command does not get the wait of WebdriverIO for an element that is not there yet
            if (!this.elementId) {
                await this.waitForExist()
            }
            return withScreenshotOptions(session, run, () => run.image
                ? saveImage(filepath as string, () => this.takeElementScreenshot(this.elementId))
                : (original as Original).call(this, filepath))
        }
    }
}

/**
 * Commands of the browser of the WebdriverIO API that the driver does with
 * a command of mobilecli, in place of the actions of the WebDriver protocol
 * that WebdriverIO sends. `performActions` stays for `browser.action()`.
 * - `browser.swipe()`, and with it `scrollIntoView()`, is one
 *   `device.io.swipe`, see `swipe`.
 * - `browser.saveScreenshot(filepath, options)` is the one of WebdriverIO,
 *   with the option `stillScreenshots`, which wins over the setting, and
 *   the options of `device.screenshot` for the image (`format`, `quality`,
 *   `scale`, `maxSize`, `clip`), see `parseScreenshotOptions`. WebdriverIO
 *   takes no options without BiDi, and neither does Appium, so the driver
 *   saves an image that is not a plain PNG itself, see `saveImage`
 *   (decided on 2026-12-31). `fullPage` fails: it is for browsers.
 */
export function getBrowserApiCommands (session: Session): Record<string, BrowserApiCommand> {
    /**
     * through `wrapCommand`, as the commands of the session: it takes the
     * timeout that `browser.setTimeout()` set, fails once the session has
     * ended, and logs the command
     */
    const swipeCommand = wrapCommand(session, 'swipe', swipe)
    const keysCommand = wrapCommand(session, 'keys', function (this: Client, session: Session, value: unknown) {
        return keys(session, value, this)
    })

    return {
        async swipe (_original, options?: SwipeOptions) {
            /**
             * found before the swipe has its turn, see `findFirst`. Not
             * with `from` and `to`, which win over the element: such a
             * swipe does not need it, so it does not wait for it either
             */
            const needsElement = !(options?.from && options?.to)
            const scrollableElement = needsElement ? await options?.scrollableElement : undefined
            if (scrollableElement) {
                await findFirst(scrollableElement)
                return swipeCommand.call(this, { ...options, scrollableElement })
            }
            return swipeCommand.call(this, options)
        },
        keys (_original, value?: unknown) {
            return keysCommand.call(this, value)
        },
        async saveScreenshot (original, filepath: never, options?: never) {
            const run = parseScreenshotOptions(filepath, options)
            return withScreenshotOptions(session, run, () => run.image
                ? saveImage(filepath, () => (this as unknown as { takeScreenshot: () => Promise<string> }).takeScreenshot())
                : (original as Original).call(this, filepath))
        }
    }
}

export function addApiCommands<T> (client: T, session: Session): T {
    for (const [name, command] of Object.entries(getApiCommands(session))) {
        (client as CommandClient).overwriteCommand(name, command, { attachToElement: true })
    }
    /**
     * Only where WebdriverIO gave the client the command: a client of the
     * `webdriver` package has no `swipe()`, and `overwriteCommand` fails for
     * a command of the browser that is not there.
     */
    for (const [name, command] of Object.entries(getBrowserApiCommands(session))) {
        if (typeof (client as Record<string, unknown>)[name] === 'function') {
            (client as CommandClient).overwriteCommand(name, command, { attachToElement: false })
        }
    }
    return client
}

/**
 * A command of the driver: it gets the session, and then the parameters of
 * the WebDriver or Appium command it has the name of. That is what the
 * WebdriverIO commands (`$`, `click`, ...) call.
 */
type Command = (session: Session, ...args: never[]) => Promise<unknown>

/**
 * The commands that the driver implements, split the way WebdriverIO splits
 * its own commands.
 * - browser commands are about the device and its screen
 * - element commands get the id of an element as their first parameter
 */
export const BROWSER_COMMANDS: Record<string, Command> = {
    deleteSession,
    executeScript,
    findElement,
    findElements,
    getPageSource,
    getTimeouts,
    getWindowHandle,
    hideKeyboard,
    isKeyboardShown,
    performActions,
    releaseActions,
    setTimeouts,
    takeScreenshot
}

export const ELEMENT_COMMANDS: Record<string, Command> = {
    elementClear,
    elementClick,
    elementSendKeys,
    findElementFromElement,
    findElementsFromElement,
    getElementAttribute,
    getElementProperty,
    getElementRect,
    getElementText,
    isElementDisplayed,
    isElementEnabled,
    takeElementScreenshot
}

/**
 * the names of all WebDriver and Appium commands
 */
function getProtocolCommandNames () {
    const names = new Set<string>()
    for (const protocol of [WebDriverProtocol, AppiumProtocol] as Protocol[]) {
        for (const methods of Object.values(protocol)) {
            for (const endpoint of Object.values(methods)) {
                names.add(endpoint.command)
            }
        }
    }
    return names
}

/**
 * The prototype of a session: the commands of the driver, and for every
 * other WebDriver or Appium command a function that says that the driver
 * does not support it. Without it WebdriverIO fails with
 * "this.<command> is not a function".
 */
export function getProtocolCommands (session: Session): PropertyDescriptorMap {
    const prototype: PropertyDescriptorMap = {}

    for (const name of getProtocolCommandNames()) {
        prototype[name] = {
            value: wrapCommand(session, name, async () => {
                throw new Error(`The command "${name}" is not supported by ${PACKAGE_NAME}`)
            })
        }
    }
    for (const [name, command] of Object.entries({ ...BROWSER_COMMANDS, ...ELEMENT_COMMANDS })) {
        prototype[name] = { value: wrapCommand(session, name, command) }
    }

    return prototype
}

/**
 * the commands with a text that `{ mask: true }` hides, and where it is in
 * their parameters
 */
const TEXT_PARAMETERS: Record<string, number> = {
    elementSendKeys: 1,
    setElementValue: 1
}

/**
 * By name as well: a project can have a second copy of `webdriver`, whose
 * options are not an instance of the class that the driver imports.
 */
function isRuntimeOptions (value: unknown): value is CommandRuntimeOptions {
    return value instanceof CommandRuntimeOptions ||
        (typeof value === 'object' && value !== null && value.constructor.name === CommandRuntimeOptions.name)
}

/**
 * The parameters of a command as the log and the events show them. With
 * `{ mask: true }` (the `CommandRuntimeOptions` that WebdriverIO passes as
 * the last parameter) the text is replaced, the same as the `webdriver`
 * package does it. The options themselves are not shown.
 */
export function getShownArgs (name: string, args: unknown[]) {
    const options = args.at(-1)
    if (!isRuntimeOptions(options)) {
        return args
    }

    const shown = args.slice(0, -1)
    const index = TEXT_PARAMETERS[name]
    if (options.mask && index !== undefined && typeof shown[index] === 'string' && shown[index] !== '') {
        shown[index] = SENSITIVE_DATA_REPLACER
    }
    return shown
}

/**
 * The result of a command as the log shows it: a screenshot is cut to its
 * first 61 characters, the same as the `webdriver` package does it. The
 * listeners of the client get the whole result.
 */
export function getLoggedResult (name: string, value: unknown) {
    return /screenshot|recording/i.test(name) && typeof value === 'string' && value.length > 64
        ? `${value.slice(0, 61)}...`
        : value
}

/**
 * Find an element that WebdriverIO did not look for yet, before the command
 * of the driver that needs it has its turn, see `runAlone`. An element of
 * `$(selector)` is looked for when it is first awaited, in the async context
 * of the test that made it: inside the command that runs, that look would
 * wait for its turn behind that command, and the session would hang.
 */
async function findFirst (element: { elementId?: string, waitForExist: () => Promise<unknown> }) {
    if (!element.elementId) {
        await element.waitForExist()
    }
}

/**
 * the sessions that the code that runs now has a command of, see `runAlone`
 */
const running = new AsyncLocalStorage<Set<Session>>()

/**
 * Run a command of a session when the ones before it are done, as an Appium
 * server does it. A command looks at the screen, moves it and looks again,
 * so two at the same time (`Promise.all`) would cross: the screenshot of an
 * element would be cut out at the place from before the swipe of the other.
 * A command that is a part of the one that runs (a command of the client in
 * a replaced command, or in a command hook of WebdriverIO that runs for
 * it) does not wait for it, as that would hang the session.
 */
function runAlone<T> (session: Session, command: () => Promise<T>): Promise<T> {
    const held = running.getStore()
    if (held?.has(session)) {
        return command()
    }
    const result = (session.commandQueue ?? Promise.resolve())
        .then(() => running.run(new Set(held).add(session), command))
    // the next one also runs after one that failed
    session.commandQueue = result.then(() => {}, () => {})
    return result
}

/**
 * Run a command alone, see `runAlone`, log it and tell the listeners of the
 * client about it, the way the `webdriver` package does. Reporters and
 * services listen to these events.
 */
function wrapCommand (session: Session, name: string, command: Command) {
    return function (this: Client, ...args: unknown[]) {
        return runAlone(session, async () => {
            const shownArgs = getShownArgs(name, args)
            const event = { command: name, method: 'POST', endpoint: session.rpc.url, body: { args: shownArgs } }

            try {
                if (session.ended) {
                    throw new Error(`Can not run "${name}": the session ${session.id} has ended`)
                }

                session.wait = getWaitOptions(session, this.options)
                log.info('COMMAND', commandCallStructure(name, shownArgs))
                this.emit('command', event)
                const value = await command.call(this, session, ...args as never[])
                log.info('RESULT', getLoggedResult(name, value))
                this.emit('result', { ...event, result: { value } })
                return value
            } catch (error) {
                this.emit('result', { ...event, result: { error } })
                throw error
            }
        })
    }
}
