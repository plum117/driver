import { AsyncLocalStorage } from 'node:async_hooks'
import fs from 'node:fs/promises'
import path from 'node:path'

import type { ScreenshotImage, ScreenshotRun, Session } from '../types.js'

const SWITCHES = ['stillScreenshots', 'scrollIntoViewScreenshots'] as const
const KNOWN = [...SWITCHES, 'format', 'quality', 'scale', 'maxSize', 'clip']

const CLIP_SIDES = ['x', 'y', 'width', 'height'] as const

function getFormat (filepath: string, format: unknown): 'png' | 'jpeg' {
    const extension = path.extname(filepath).slice(1).toLowerCase()
    const given = format ?? extension
    if (given !== 'png' && given !== 'jpeg' && given !== 'jpg') {
        throw new Error(format === undefined
            ? `Invalid file extension, use ".png" for PNG format or ".jpg" or ".jpeg" for JPEG format, got: ${JSON.stringify(filepath)}`
            : `The option "format" of saveScreenshot() has to be "png", "jpeg" or "jpg", got: ${JSON.stringify(format)}`)
    }
    // the same errors as WebdriverIO has for a browser
    if (given === 'png' && extension !== 'png') {
        throw new Error('Invalid file extension, use ".png" for PNG format')
    }
    if (given !== 'png' && extension !== 'jpg' && extension !== 'jpeg') {
        throw new Error('Invalid file extension, use ".jpeg" or ".jpg" for JPEG format')
    }
    return given === 'png' ? 'png' : 'jpeg'
}

/**
 * The options of `saveScreenshot()`, checked: the switches of the driver
 * (`stillScreenshots`, and for an element `scrollIntoViewScreenshots`) and
 * what `device.screenshot` of mobilecli takes for the image (`format`,
 * `quality`, `scale`, `maxSize`, and for the screen `clip`). Without
 * `format` the file extension says which image it is, as in WebdriverIO
 * with BiDi.
 * @param forElement  whether it is `$(selector).saveScreenshot()`
 * @return `image` is `undefined` for a plain PNG, which the command of
 *         WebdriverIO saves
 * @throws for an option that the driver does not know (`fullPage` is for
 *         browsers), a value that mobilecli does not take, and a file
 *         extension that is not the one of the format
 */
export function parseScreenshotOptions (filepath: unknown, options: unknown, forElement = false): ScreenshotRun {
    if (options === undefined || options === null || typeof filepath !== 'string') {
        // a path that is not a string, or not a .png: the error of WebdriverIO
        return typeof filepath === 'string' && /\.jpe?g$/i.test(filepath) ? { image: { format: 'jpeg' } } : {}
    }
    if (typeof options !== 'object' || Array.isArray(options)) {
        throw new Error(`The options of saveScreenshot() have to be an object, got: ${JSON.stringify(options)}`)
    }
    const given = options as Record<string, unknown>
    const command = forElement ? '$(selector).saveScreenshot()' : 'browser.saveScreenshot()'
    for (const name of Object.keys(given)) {
        if (name === 'fullPage') {
            throw new Error('The option "fullPage" of saveScreenshot() is for a browser: a screenshot of a device is the screen')
        }
        if (name === 'scrollIntoViewScreenshots' && !forElement) {
            throw new Error('The option "scrollIntoViewScreenshots" is only for the screenshot of an element, $(selector).saveScreenshot(): browser.saveScreenshot() does not scroll')
        }
        if (name === 'clip' && forElement) {
            throw new Error('The option "clip" is only for browser.saveScreenshot(): the screenshot of an element is the element')
        }
        if (!KNOWN.includes(name)) {
            throw new Error(`${command} has the unknown option "${name}". It knows: ${KNOWN.filter((known) => known !== (forElement ? 'clip' : 'scrollIntoViewScreenshots')).join(', ')}.`)
        }
    }

    const run: ScreenshotRun = {}
    for (const name of SWITCHES) {
        if (given[name] === undefined) {
            continue
        }
        if (typeof given[name] !== 'boolean') {
            throw new Error(`The option "${name}" of saveScreenshot() has to be true or false, got: ${JSON.stringify(given[name])}`)
        }
        run[name] = given[name]
    }

    const { quality, scale, maxSize, clip } = given
    const image: ScreenshotImage = { format: getFormat(filepath, given.format) }
    if (quality !== undefined) {
        if (!Number.isInteger(quality) || (quality as number) < 1 || (quality as number) > 100) {
            throw new Error(`The option "quality" of saveScreenshot() has to be a whole number from 1 to 100, got: ${JSON.stringify(quality)}`)
        }
        if (image.format !== 'jpeg') {
            throw new Error('Invalid option "quality" for PNG format')
        }
        image.quality = quality as number
    }
    if (scale !== undefined) {
        if (typeof scale !== 'number' || !(scale > 0 && scale <= 1)) {
            throw new Error(`The option "scale" of saveScreenshot() has to be a number above 0 up to 1, got: ${JSON.stringify(scale)}`)
        }
        image.scale = scale
    }
    if (maxSize !== undefined) {
        if (!Number.isInteger(maxSize) || (maxSize as number) < 0) {
            throw new Error(`The option "maxSize" of saveScreenshot() has to be a whole number of 0 or more, got: ${JSON.stringify(maxSize)}`)
        }
        image.maxSize = maxSize as number
    }
    if (clip !== undefined) {
        const rect = clip as Record<string, unknown> | null
        if (typeof rect !== 'object' || rect === null || CLIP_SIDES.some((side) => typeof rect[side] !== 'number' || !Number.isFinite(rect[side]))) {
            throw new Error('Invalid clip, use an object with x, y, width and height properties')
        }
        image.clip = { x: rect.x, y: rect.y, width: rect.width, height: rect.height } as ScreenshotImage['clip']
    }
    const plain = image.format === 'png' && Object.keys(image).length === 1
    return plain ? run : { ...run, image }
}

/**
 * The options of the `saveScreenshot()` that the code that runs now is a
 * part of. In the async context and not on the session, so that every call
 * has its own: two at the same time (`Promise.all`), and one in a command
 * hook of WebdriverIO that runs while another takes its screenshot.
 */
const running = new AsyncLocalStorage<{ session: Session, run: ScreenshotRun }>()

/**
 * The options of the `saveScreenshot()` of this session that runs now, which
 * win over the settings, see `isStillScreenshot`,
 * `isScrollIntoViewScreenshot` and `captureScreen`
 */
export function getScreenshotOptions (session: Session): ScreenshotRun | undefined {
    const store = running.getStore()
    return store?.session === session ? store.run : undefined
}

/**
 * Run a screenshot command with the options of `saveScreenshot()`. The
 * commands `takeScreenshot` and `takeElementScreenshot` take no options, so
 * they read them with `getScreenshotOptions`. A `takeScreenshot()` that is
 * not a part of this call does not get them.
 */
export function withScreenshotOptions<T> (session: Session, run: ScreenshotRun, command: () => Promise<T>): Promise<T> {
    return running.run({ session, run }, command)
}

/**
 * Save an image that is not a plain PNG, as WebdriverIO only saves that
 * without BiDi: the same checks, file and result as its `saveScreenshot()`.
 * @param take  `takeScreenshot` or `takeElementScreenshot` of the client
 */
export async function saveImage (filepath: string, take: () => Promise<string>) {
    const absoluteFilepath = path.resolve(filepath)
    const directory = path.dirname(absoluteFilepath)
    if (!await fs.access(directory).then(() => true, () => false)) {
        throw new Error(`directory (${directory}) doesn't exist`)
    }
    const screenshot = Buffer.from(await take(), 'base64')
    await fs.writeFile(absoluteFilepath, screenshot)
    return screenshot
}
