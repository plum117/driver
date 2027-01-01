import { expectTypeOf, test } from 'vitest'

import type { MobilecliCapabilities, MobilecliOptions } from '../src/index.js'

test('adds the capabilities of the driver to WebdriverIO.Capabilities', () => {
    expectTypeOf<WebdriverIO.Capabilities['mobilecli:udid']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<WebdriverIO.Capabilities['mobilecli:app']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<WebdriverIO.Capabilities['mobilecli:autoFillPasswords']>().toEqualTypeOf<boolean | undefined>()
    expectTypeOf<WebdriverIO.Capabilities['mobilecli:options']>().toEqualTypeOf<MobilecliOptions | undefined>()
    expectTypeOf<MobilecliOptions['actionTimeout']>().toEqualTypeOf<number | undefined>()
    expectTypeOf<MobilecliCapabilities>().toExtend<WebdriverIO.Capabilities>()

    const capabilities: WebdriverIO.Capabilities = {
        platformName: 'iOS',
        'mobilecli:udid': '00008030-000000000000002E'
    }
    expectTypeOf(capabilities['mobilecli:udid']).toEqualTypeOf<string | undefined>()
})
