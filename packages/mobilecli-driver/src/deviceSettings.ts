import logger from '@wdio/logger'

import type { RpcClient } from './rpc.js'
import type { ResolvedDevice } from './types.js'

const log = logger('@wdio/mobilecli-driver')

/**
 * Apply the capabilities that change a setting of the device, before the
 * app starts. mobilecli: `device.settings.apply`
 * - `mobilecli:autoFillPasswords`: AutoFill Passwords of an iOS simulator,
 *   as `appium:autoFillPasswords` of XCUITest. Only a simulator has it: on
 *   Android and on a real iOS device nothing is sent, as Appium does. A
 *   mobilecli that does not know the setting answers OK and changes
 *   nothing.
 */
export async function applyDeviceSettings (rpc: RpcClient, device: ResolvedDevice, capabilities: WebdriverIO.Capabilities) {
    const autoFillPasswords = capabilities['mobilecli:autoFillPasswords']
    if (autoFillPasswords === undefined) {
        return
    }
    if (typeof autoFillPasswords !== 'boolean') {
        throw new Error(`The capability "mobilecli:autoFillPasswords" has to be true or false, got: ${JSON.stringify(autoFillPasswords)}`)
    }
    if (device.platform !== 'ios' || device.type !== 'simulator') {
        log.info(`"mobilecli:autoFillPasswords" is only for an iOS simulator, ${device.id} is ${device.platform} (${device.type}): nothing changed`)
        return
    }
    log.info(`Turn AutoFill Passwords ${autoFillPasswords ? 'on' : 'off'} on ${device.id}`)
    await rpc.call('device.settings.apply', { deviceId: device.id, passwordAutoFill: autoFillPasswords ? 'on' : 'off' })
}
