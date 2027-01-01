/**
 * Capabilities of the mobilecli automation protocol driver
 * (`automationProtocol: '@wdio/mobilecli-driver'`). They use the same names
 * as the Appium capabilities, with the `mobilecli:` prefix.
 */
export interface MobilecliCapabilities {
    /**
     * The id of the device to run on, as listed by `mobilecli devices`.
     * It can be left out when exactly one device is online.
     */
    'mobilecli:udid'?: string
    /**
     * The app to install and start when the session starts: an `.apk` for
     * Android, an `.app` folder or a `.zip` with one for an iOS simulator,
     * an `.ipa` for an iOS device. It is a path on the machine where the
     * mobilecli server runs. Without it the session starts with what is on
     * the screen of the device.
     */
    'mobilecli:app'?: string
    /**
     * Turns AutoFill Passwords of an iOS simulator on or off when the
     * session starts, before the app of `mobilecli:app` starts. It is
     * `appium:autoFillPasswords` of Appium. With AutoFill on, which a new
     * simulator has, a password field of a sign up form shows "Use Strong
     * Password?" and the text of `setValue` does not land in it: set it to
     * `false` for such a form. The simulator keeps the setting after the
     * session, until it is erased. Without it nothing changes. Android and
     * real iOS devices ignore it.
     */
    'mobilecli:autoFillPasswords'?: boolean
    /**
     * Settings of the driver: how long it waits and how it reads the
     * screen. All of them are optional and in milliseconds, unless said
     * otherwise.
     */
    'mobilecli:options'?: MobilecliOptions
}

/**
 * The settings of the mobilecli automation protocol driver, see the
 * capability `mobilecli:options`.
 */
export interface MobilecliOptions {
    /**
     * How long a command of an element (`click`, `setValue`, `getText`, ...)
     * waits until it can use the element. A command has no timeout of its
     * own: to change it from a line of a test on, use
     * `browser.setTimeout({ implicit })`, and to give one command more
     * time, use a wait command before it, for example
     * `waitForEnabled({ timeout })`.
     *
     * @default the `waitforTimeout` of WebdriverIO, which is 5000
     */
    actionTimeout?: number
    /**
     * How long a command waits between two reads of the screen while it
     * waits for its element.
     *
     * @default the `waitforInterval` of WebdriverIO, which is 100
     */
    pollInterval?: number
    /**
     * An element is tapped when two reads of the screen show it at the
     * same place. This is the time between these two reads.
     *
     * @default 50
     */
    stabilityDelay?: number
    /**
     * How long a read of the screen counts as the first of the two reads
     * that have to show an element at the same place.
     *
     * @default 1000
     */
    stabilityWindow?: number
    /**
     * How long a read of the screen is used again in place of a new one,
     * as long as the driver did nothing on the screen. Several finds and
     * reads in a row then share one read of the screen, which makes a test
     * faster. With `0` every find and every command reads the screen
     * itself.
     *
     * @default 100
     */
    screenFreshTime?: number
    /**
     * How often a find can search the same selector in one read of the
     * screen, a count. WebdriverIO searches a second time right after it
     * waited for an element.
     *
     * @default 2
     */
    maxSearchesPerScreen?: number
    /**
     * How long `addValue` waits until the element that it tapped has the
     * focus, before it types.
     *
     * @default 3000
     */
    focusTimeout?: number
    /**
     * How fast `setValue` and `addValue` type on iOS, in characters per
     * second: a whole number of 1 or more, not a time. It is
     * `appium:maxTypingFrequency` of Appium. Faster than 60 can lose
     * characters, depending on how the app is built: a React Native text
     * field can lose the characters after the first one right after the
     * app started ("Hello" becomes "Hlo"). Only type faster when your tests
     * show that the app keeps up. Type slower for an app that loses
     * characters. Android sets the text without typing and ignores it, and
     * so does a mobilecli that does not have it.
     *
     * @default what mobilecli picks: 60 when the keyboard is up
     */
    typingFrequency?: number
    /**
     * How long `hideKeyboard` can take.
     *
     * @default 60000
     */
    keyboardTimeout?: number
    /**
     * How long the install of the app of `mobilecli:app` can take.
     *
     * @default 190000
     */
    installTimeout?: number
    /**
     * How long the driver waits until the app of `mobilecli:app` is in the
     * foreground after it was started. The session does not start if it is
     * not. A real device can need more than a simulator.
     *
     * @default 20000
     */
    appLaunchTimeout?: number
    /**
     * Whether `takeScreenshot`, `saveScreenshot` and the screenshot of an
     * element first wait until the screen holds still: on iOS until every
     * element stays at its place for 300 ms, on Android until the UI is
     * quiet, 2 seconds at most. Off, a screenshot shows the screen as it
     * is, as with Appium, and can catch a screen that still moves after a
     * tap. Turn it on when screenshots show such a screen. It is skipped
     * when the last read of the screen already showed it holding still,
     * as after `swipe()`. `true` or `false`, not a time. The option
     * `stillScreenshots` of `saveScreenshot()` wins over it.
     *
     * @default false
     */
    stillScreenshots?: boolean
    /**
     * Whether the screenshot of an element (`$(selector).saveScreenshot()`,
     * `browser.takeElementScreenshot()`) first scrolls the element fully
     * into view, as the WebDriver spec says: the driver swipes in the list
     * of the element until the whole element is on the screen, also when a
     * part of it is on the screen already. That can take 1 to 3 seconds.
     * Off, it takes the part of the element that is on the screen, as
     * UiAutomator2, and fails for an element that is scrolled away on iOS.
     * `true` or `false`, not a time. The option `scrollIntoViewScreenshots`
     * of `$(selector).saveScreenshot()` wins over it.
     *
     * @default true
     */
    scrollIntoViewScreenshots?: boolean
}

/**
 * The options of `browser.saveScreenshot()` and `$(selector).saveScreenshot()`
 * that the mobilecli driver adds
 */
export interface MobilecliScreenshotOptions {
    /**
     * Whether this screenshot first waits until the screen holds still. It
     * wins over the setting `stillScreenshots` of `mobilecli:options`.
     * Other drivers ignore it.
     *
     * @default the setting `stillScreenshots`, which is `false`
     */
    stillScreenshots?: boolean
    /**
     * Whether this screenshot of an element first scrolls the element fully
     * into view. It wins over the setting `scrollIntoViewScreenshots` of
     * `mobilecli:options`. Only for `$(selector).saveScreenshot()`. Other
     * drivers ignore it.
     *
     * @default the setting `scrollIntoViewScreenshots`, which is `true`
     */
    scrollIntoViewScreenshots?: boolean
    /**
     * The image format. Without it the file extension says so: `.png`, or
     * `.jpg` or `.jpeg` for a JPEG. The extension has to be the one of the
     * format.
     *
     * @default 'png'
     */
    format?: 'png' | 'jpeg' | 'jpg'
    /**
     * The quality of a JPEG, a whole number from 1 to 100. Not for a PNG.
     *
     * @default 90
     */
    quality?: number
    /**
     * How much smaller the image is than the screen, above 0 up to 1:
     * `0.5` is half the width and half the height.
     *
     * @default 1
     */
    scale?: number
    /**
     * The longest side of the image in pixels, with the same shape. It
     * wins over `scale`. `0` is no limit.
     *
     * @default 0
     */
    maxSize?: number
    /**
     * The part of the screen to take, in points on iOS and in pixels on
     * Android, as `getLocation()` and `getSize()` of an element. Only for
     * `browser.saveScreenshot()`.
     */
    clip?: { x: number, y: number, width: number, height: number }
}

declare global {
    namespace WebdriverIO {
        interface Capabilities extends MobilecliCapabilities {}
        interface Browser {
            saveScreenshot (filepath: string, options?: Omit<MobilecliScreenshotOptions, 'scrollIntoViewScreenshots'>): Promise<Buffer<ArrayBuffer>>
        }
        interface Element {
            saveScreenshot (filepath: string, options?: Omit<MobilecliScreenshotOptions, 'clip'>): Promise<Buffer<ArrayBuffer>>
        }
    }
}
