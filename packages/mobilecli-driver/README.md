WebdriverIO Mobilecli Driver
============================

> Run WebdriverIO tests on Android and iOS through mobilecli.

This package is the Mobilecli engine of WebdriverIO. It runs your tests on mobile devices through [mobilecli](https://github.com/mobile-next/mobilecli), a device automation tool. You keep writing tests with the WebdriverIO API and the testrunner. Only the `automationProtocol` in your config changes, so the same tests also run on Appium.

For the full guide, see [webdriver.io/docs/mobile-testing/mobilecli](https://webdriver.io/docs/mobile-testing/mobilecli).

**Beta:** the engine runs on local emulators, simulators and devices only, support for device clouds is in progress. It finds elements by accessibility id, id, class name, and a css selector that is only a class (such as `android.webkit.WebView`), and taps, swipes, scrolls, pinches and zooms, types, presses keys, turns iOS picker wheels, reads text and attributes, and closes the keyboard. More selectors and commands are added during the beta. See [Supported commands](https://webdriver.io/docs/mobile-testing/mobilecli/commands).

## Install

```sh
npm install --save-dev @wdio/mobilecli-driver @wdio/mobilecli-service mobilecli
```

Mobilecli is a separate tool with its own license ([FSL-1.1-ALv2](https://github.com/mobile-next/mobilecli/blob/main/LICENSE)). This package does not install it or depend on it. The [mobilecli service](https://webdriver.io/docs/wdio-mobilecli-service) starts its server for every test run, and starts your emulator or simulator when it is not running.

## Configure

```ts
// wdio.conf.ts
import path from 'node:path'

export const config: WebdriverIO.Config = {
    // ...
    automationProtocol: '@wdio/mobilecli-driver',
    services: ['mobilecli'],
    capabilities: [{
        platformName: 'Android',
        'mobilecli:app': path.resolve(import.meta.dirname, 'apps', 'my-app.apk')
    }]
}
```

With more than one device, add `'mobilecli:udid'` with an id from `mobilecli devices --include-offline`.

Without the service, start the server yourself with `mobilecli server start`, and set `hostname: 'localhost'` and `port: 12000` in your config.

### TypeScript

The types of the `mobilecli:` capabilities come with this package. Add it to the `types` of your `tsconfig.json`:

```json
{
    "compilerOptions": {
        "types": ["node", "@wdio/globals/types", "@wdio/mobilecli-driver"]
    }
}
```

## Attributes

`$(selector).getAttribute(name)` returns what Appium returns for the attribute: what UiAutomator2 returns on Android and what XCUITest returns on iOS, with the same names and aliases. Booleans are the strings `'true'` and `'false'`. A value that the element does not have is the string `'null'` on Android and `null` on iOS, as with Appium. It does not wait for the element to be visible.

| Platform | Supported | Not supported |
|---|---|---|
| Android | `checkable`, `checked`, `class` (`className`), `clickable`, `content-desc` (`contentDescription`), `displayed`, `enabled`, `focusable`, `focused`, `hint`, `long-clickable` (`longClickable`), `package`, `password`, `resource-id` (`resourceId`), `scrollable`, `selected`, `text` (`name`), `bounds` | `selection-start`, `selection-end`, `extras`, `contentSize` |
| iOS | `type`, `name`, `label`, `value`, `placeholderValue`, `enabled`, `selected`, `focused`, `visible`, `rect`, and their `wd` aliases (`wdValue`) | `accessible`, `accessibilityContainer`, `customActions`, `frame`, `hittable`, `index`, `minValue`, `maxValue`, `nativeFrame`, `traits`, `UID` |

- The attributes come from the UI tree of mobilecli (`device.dump.ui`). XCUITest reads the unsupported iOS attributes with an extra call for every element; mobilecli leaves them out of its tree so that a look at the screen stays fast. The unsupported Android attributes are not in the tree either.
- `checkable`, `focusable`, `long-clickable`, `package`, `password`, `scrollable` and `displayed` on Android need mobilecli 1.0.30 or later. With an older mobilecli they fail, instead of returning `'false'`.
- As with Appium, `text` on Android returns the hint of an empty field, and `value` on iOS returns the label of a static text, the placeholder of an empty field and `'1'` for a selected button.
- `displayed` on Android is `'false'` for an element that Android says is not visible to the user. Appium leaves such an element out of its tree, so with Appium a test does not find it at all. `visible` on iOS is `'true'` for an element that is on the screen, in the orientation the session started in.
- `rect` on iOS and `bounds` on Android are whole points or pixels. On iOS mobilecli cuts off the fraction of a size, so `rect` can be 1 or 2 points smaller than with Appium. Do not compare it to an exact value.
- Some elements that Appium finds are not in the UI tree of mobilecli: the on-screen keyboard, the status bar, iOS scroll bars and containers without an id, and Android layouts without a label, an id or a text that can not be tapped. A command for such an element fails with a message that says so.

## Open mobilecli pull requests

Some of what the engine does needs a change in mobilecli that is not in every mobilecli yet. With a mobilecli that does not have the pull request, the engine does what the last column says.

| Pull request | State | What it adds to mobilecli | Used by | Without it |
|---|---|---|---|---|
| [mobile-next/mobilecli#652](https://github.com/mobile-next/mobilecli/pull/652) | Open | iOS simulator: `passwordAutoFill` of `device.settings.apply` | The capability `mobilecli:autoFillPasswords` | The capability has no effect |
| [mobile-next/mobilecli#671](https://github.com/mobile-next/mobilecli/pull/671) | Open | iOS: text is typed about 1 s faster, and `typingFrequency` sets the typing speed | `setValue()`, `addValue()` and the setting `typingFrequency` of `mobilecli:options` | Typing is slower, and the setting has no effect |
| [mobile-next/mobilecli#676](https://github.com/mobile-next/mobilecli/pull/676) | Merged, in mobilecli 1.0.33 | iOS: `device.io.picker.set` waits for an idle app before the turn | `setValue()` and `addValue()` on a picker wheel | A turn takes about 130 ms longer |
| [mobile-next/mobilecli#679](https://github.com/mobile-next/mobilecli/pull/679) | Open | Android: more node properties in `device.dump.ui` | `getAttribute()` for `checkable`, `focusable`, `long-clickable`, `package`, `password`, `scrollable` and `displayed` | These seven attributes are not right, and hidden elements stay in the UI tree |
| [mobile-next/mobilecli#685](https://github.com/mobile-next/mobilecli/pull/685) | Merged, in mobilecli 1.0.33 | iOS: `forwarddelete` of `device.io.keys` deletes the character after the cursor | `browser.keys()` with Delete | Delete does nothing on iOS |
| [mobile-next/mobilecli#686](https://github.com/mobile-next/mobilecli/pull/686) | Merged, in mobilecli 1.0.33 | iOS: a run of text-editing keys is typed in one event | `browser.keys()` | Each pressed key takes about 0.3 s on iOS |
| [mobile-next/mobilecli#689](https://github.com/mobile-next/mobilecli/pull/689) | Open | Android: `device.io.scrollUntil` swipes until an element is on the screen, or fully on it with `fullyVisible` | `scrollIntoView()`, `tap()`, `mobile: scroll` and `mobile: scrollBackTo`, and the screenshot of an element | The engine swipes and looks in a loop, about 0.5 s slower per swipe. An element that is partly on the screen is saved as that part |
| [mobile-next/mobilecli#715](https://github.com/mobile-next/mobilecli/pull/715) | Open | iOS: `device.io.scrollUntil`, on top of #689, with `fullyVisible` | `scrollIntoView()`, `tap()`, `mobile: scroll` and `mobile: scrollToElement`, and the screenshot of an element | The engine swipes and looks in a loop, about 0.5 s slower per swipe. An element that is partly on the screen is saved as that part |
| [mobile-next/mobilecli#742](https://github.com/mobile-next/mobilecli/pull/742) | Merged, in mobilecli 1.0.33 | Android: `device.info` gives the density of the screen | The default `speed` of the Android pinch, drag, swipe, scroll and fling scripts | The density counts as 1, so the fingers move slower than with Appium |

## Docs

- [Quick start](https://webdriver.io/docs/mobile-testing/mobilecli#quick-start)
- [Configuration](https://webdriver.io/docs/mobile-testing/mobilecli/configuration): the server, capabilities, apps and settings
- [Mobilecli service](https://webdriver.io/docs/wdio-mobilecli-service): starts the mobilecli server for a test run
- [Writing tests](https://webdriver.io/docs/mobile-testing/mobilecli/writing-tests): selectors, taps, gestures, typing, keys, the keyboard and reading elements
- [Waiting and timeouts](https://webdriver.io/docs/mobile-testing/mobilecli/waiting)
- [Supported commands](https://webdriver.io/docs/mobile-testing/mobilecli/commands)
