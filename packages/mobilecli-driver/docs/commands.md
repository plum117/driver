---
id: commands
title: Supported Commands
description: "See which WebdriverIO commands and selectors the Mobilecli engine supports today, which are not supported yet, and the error you get for the rest."
---

The Mobilecli engine is in beta and supports a part of the WebdriverIO API. This page lists what works today. A command that is not listed fails with:

```
The command "<name>" is not supported by @wdio/mobilecli-driver
```

The name in that message is the protocol command that WebdriverIO sent, which can differ from the command in your test. For example `$(selector).isSelected()` reports `isElementSelected`.

## Supported

<!-- supported-commands:start, generated from src/support.ts with "pnpm run docs:generate" -->

| Command | Notes |
|---|---|
| [`$(selector)`](https://webdriver.io/docs/api/browser/$) | Accessibility id (`~`), id (`id=`), class name (`android.widget.Button`) and a class sent as a css selector (`android.webkit.WebView`), see [Selectors](./writing-tests.md#selectors). |
| [`$$(selector)`](https://webdriver.io/docs/api/browser/$$) | Accessibility id (`~`), id (`id=`), class name (`android.widget.Button`) and a class sent as a css selector (`android.webkit.WebView`), see [Selectors](./writing-tests.md#selectors). |
| [`$(selector).click()`](https://webdriver.io/docs/api/element/click) | A tap in the middle of the element, or at another place with `{ x, y }`. `{ duration }` holds the finger down. On iOS an element that is scrolled away is swiped onto the screen first, without options. The option `button` is not supported. |
| [`$(selector).longPress()`](https://webdriver.io/docs/api/mobile/longPress) |  |
| [`browser.tap()`](https://webdriver.io/docs/api/mobile/tap) | A tap in the middle of the element, after a scroll to an element that WebdriverIO did not find, or on iOS one that is scrolled away, with the options `direction`, `maxScrolls` and `scrollableElement`. `browser.tap({ x, y })` taps that place on the screen. See [Tap](./writing-tests.md#tap). |
| [`$(selector).doubleClick()`](https://webdriver.io/docs/api/element/doubleClick) | One `device.io.doubletap` in the middle of the element (mobilecli 1.0.24 or later). On iOS an element that is scrolled away is swiped onto the screen first, see [Tap](./writing-tests.md#tap). |
| [`browser.swipe()`](https://webdriver.io/docs/api/mobile/swipe) | One `device.io.swipe`. Without a `duration` the finger moves at the speed of mobilecli, see [Swipe and scroll](./writing-tests.md#swipe-and-scroll). |
| [`$(selector).scrollIntoView()`](https://webdriver.io/docs/api/element/scrollIntoView) | Swipes until the element is displayed, without the pause of 1000 ms at the end: in one `device.io.scrollUntil` on Android and iOS, on iOS toward the element. See [Swipe and scroll](./writing-tests.md#swipe-and-scroll). |
| [`$(selector).dragAndDrop()`](https://webdriver.io/docs/api/element/dragAndDrop) |  |
| [`$(selector).pinch()`](https://webdriver.io/docs/api/mobile/pinch) | One two-finger `device.io.gesture` on the diagonal of the element, as UiAutomator2, also on iOS. `scale` is the size of the pinch as a part of the element, also on iOS, and `duration` is how long the fingers move, see [Pinch and zoom](./writing-tests.md#pinch-and-zoom). |
| [`$(selector).zoom()`](https://webdriver.io/docs/api/mobile/zoom) | One two-finger `device.io.gesture` on the diagonal of the element, as UiAutomator2, also on iOS. `scale` is the size of the zoom as a part of the element, also on iOS, and `duration` is how long the fingers move, see [Pinch and zoom](./writing-tests.md#pinch-and-zoom). |
| [`browser.execute('mobile: pinch', params)`](https://webdriver.io/docs/api/browser/execute) | Only the gesture scripts of Appium, with their params: `mobile: tap`, `mobile: doubleTap`, `mobile: twoFingerTap`, `mobile: tapWithNumberOfTaps`, `mobile: touchAndHold`, `mobile: pinch`, `mobile: rotateElement`, `mobile: dragFromToWithVelocity`, `mobile: dragFromToForDuration`, `mobile: swipe`, `mobile: scroll` and `mobile: scrollToElement` on iOS, and `mobile: clickGesture`, `mobile: doubleClickGesture`, `mobile: longClickGesture`, `mobile: pinchOpenGesture`, `mobile: pinchCloseGesture`, `mobile: dragGesture`, `mobile: swipeGesture`, `mobile: flingGesture`, `mobile: scrollGesture`, `mobile: scroll` and `mobile: scrollBackTo` on Android, see [Gesture scripts](./writing-tests.md#gesture-scripts). JavaScript can not run in a native app. |
| [`browser.action('pointer')`](https://webdriver.io/docs/api/browser/action) | Only `pointer`, played as a finger on the screen. No `key` or `wheel` actions, no mouse buttons, and the finger has to go `up()` at the end, see [Not supported](./commands.md#not-supported). |
| [`browser.keys()`](https://webdriver.io/docs/api/browser/keys) | Text and keys, also with Shift, Control, Alt and Command, see [Press keys](./writing-tests.md#press-keys). Not every key of WebDriver. |
| [`$(selector).setValue()`](https://webdriver.io/docs/api/element/setValue) | `string` and `number` values. `{ mask: true }` works. On an iOS picker wheel it turns the wheel to the value, see [iOS picker wheels](./writing-tests.md#ios-picker-wheels). |
| [`$(selector).addValue()`](https://webdriver.io/docs/api/element/addValue) | `string` and `number` values. `{ mask: true }` works. On an iOS picker wheel it turns the wheel to the value, see [iOS picker wheels](./writing-tests.md#ios-picker-wheels). |
| [`$(selector).clearValue()`](https://webdriver.io/docs/api/element/clearValue) |  |
| [`$(selector).getText()`](https://webdriver.io/docs/api/element/getText) | The text, else the label, else the value, see [Read an element](./writing-tests.md#read-an-element). |
| [`$(selector).getValue()`](https://webdriver.io/docs/api/element/getValue) | See [Read an element](./writing-tests.md#read-an-element). |
| [`$(selector).getAttribute()`](https://webdriver.io/docs/api/element/getAttribute) | Returns what Appium returns, and does not wait. Not every attribute of Appium, see [Read an attribute](./writing-tests.md#read-an-attribute). |
| [`$(selector).getLocation()`](https://webdriver.io/docs/api/element/getLocation) | In points on iOS and in pixels on Android, as with Appium. Waits until the element is visible and on the screen. |
| [`$(selector).isDisplayed()`](https://webdriver.io/docs/api/element/isDisplayed) | Does not wait. |
| [`$(selector).isEnabled()`](https://webdriver.io/docs/api/element/isEnabled) | Does not wait. |
| [`$(selector).waitForExist()`](https://webdriver.io/docs/api/element/waitForExist) | Also with `reverse: true`. |
| [`$(selector).waitForDisplayed()`](https://webdriver.io/docs/api/element/waitForDisplayed) | Also with `reverse: true`. |
| [`$(selector).waitForEnabled()`](https://webdriver.io/docs/api/element/waitForEnabled) | Also with `reverse: true`. |
| [`browser.hideKeyboard()`](https://webdriver.io/docs/api/appium#hidekeyboard) | Takes no strategy. |
| [`browser.isKeyboardShown()`](https://webdriver.io/docs/api/appium#iskeyboardshown) |  |
| [`browser.getPageSource()`](https://webdriver.io/docs/api/webdriver#getpagesource) | Returns JSON, not XML. |
| [`browser.saveScreenshot()`](https://webdriver.io/docs/api/browser/saveScreenshot) | A PNG of the whole screen. With the option or the setting `stillScreenshots` it first waits until the screen holds still, see [Screenshots](./writing-tests.md#screenshots). The options `format`, `quality`, `scale`, `maxSize` and `clip` make it a JPEG, a smaller image or a part of the screen, which Appium does not have. |
| [`$(selector).saveScreenshot()`](https://webdriver.io/docs/api/element/saveScreenshot) | A PNG of the element, which is first scrolled fully into view, as the WebDriver protocol says, also where Appium does not scroll. It waits until the element is visible, and with the option or the setting `stillScreenshots` until the screen holds still. With the option or the setting `scrollIntoViewScreenshots` off it takes the part on the screen without a swipe, see [Screenshots](./writing-tests.md#screenshots). The options `format`, `quality`, `scale` and `maxSize` make it a JPEG or a smaller image. |
| [`browser.takeScreenshot()`](https://webdriver.io/docs/api/webdriver#takescreenshot) | The PNG of `browser.saveScreenshot()` as base64, see [Screenshots](./writing-tests.md#screenshots). |
| [`browser.takeElementScreenshot(elementId)`](https://webdriver.io/docs/api/webdriver#takeelementscreenshot) | The PNG of `$(selector).saveScreenshot()` as base64, see [Screenshots](./writing-tests.md#screenshots). |
| [`browser.setTimeout()`](https://webdriver.io/docs/api/browser/setTimeout) | Only `implicit`, which sets the timeout of the engine, see [Timeouts](./waiting.md#timeouts). |

<!-- supported-commands:end -->

The `expect` matchers that use these commands work as well, such as `toHaveText()`, `toBeDisplayed()` and `toBeEnabled()`.

## Not supported

These need a keyboard or a mouse, or keep a finger on the screen from one command to the next. mobilecli plays a gesture as one movement of the fingers, and lifts all of them at the end, so the engine does not support them:

| What | Use instead |
|---|---|
| Key actions: `browser.action('key')` | [`browser.keys()`](./writing-tests.md#press-keys), or `setValue()` and `addValue()` to type into a field |
| Wheel actions: `browser.action('wheel')` | `swipe()` or `scrollIntoView()` |
| A finger that stays on the screen after `perform()`: `perform(true)`, and `releaseActions()` after it | One `browser.action('pointer')` with the whole movement, which ends with `up()` |
| Mouse buttons: `click({ button: 'right' })`, `down({ button: 1 })` | `click()`, or `longPress()`, which opens a context menu on a touch screen |
| A press with pressure: `mobile: forcePress` | `longPress()`, or `mobile: touchAndHold` |

They fail with an error that names what is not supported.

## Not supported yet

These work with [Appium](https://webdriver.io/docs/appium) and are not built for the Mobilecli engine yet:

| Area | Examples |
|---|---|
| Selectors | XPath, `-ios predicate string`, `-ios class chain`, chained `$('~list').$('~item')` |
| Screen | Orientation, screen recording |
| Apps during a test | `launchApp()`, `closeApp()`, installing or stopping an app. To start an app, use [`mobilecli:app`](./configuration.md#apps). |
| Hybrid apps | `getContexts()`, `switchContext()`, webviews |
| Sessions | `browser.reloadSession()`, attaching to a running session |
| Device clouds | Only local devices are supported. Support for device clouds is in progress. |
| Other mobile commands | The other [mobile commands](https://webdriver.io/docs/api/mobile) and the `mobile:` scripts with `browser.execute()` other than the [gesture scripts](./writing-tests.md#gesture-scripts) |

`-android uiautomator` (`android=new UiSelector()...`) and, for native apps, CSS that is more than a class (`#login`, `[text="Login"]`) are not in this list: the engine does not support them, and there are no plans to add them. See [Selectors](./writing-tests.md#selectors) for what to use instead.

More commands and selectors are added during the beta. To run a test that needs one of them today, run it with Appium: see [Run the same tests with Appium](./mobilecli.md#run-the-same-tests-with-appium).
