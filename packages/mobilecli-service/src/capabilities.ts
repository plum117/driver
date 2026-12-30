import { isCloudCapability } from '@wdio/config'
import type { Capabilities } from '@wdio/types'

const MOBILECLI_PREFIX = 'mobilecli:'
const APPIUM_PREFIX = 'appium:'

/**
 * a session of the run that runs on mobilecli
 */
export interface Target {
    /**
     * what the session asks for: `mobilecli:udid`, `platformName`
     */
    capabilities: WebdriverIO.Capabilities
    /**
     * With `firstMatch`: `alwaysMatch` with each of its entries, in their
     * order. The driver takes the first whose device mobilecli knows, and
     * so does the service, see `prepareDevices`. `capabilities` is the
     * first of them.
     */
    candidates?: WebdriverIO.Capabilities[]
    /**
     * Where the connection options of the session go: the capabilities of a
     * single session (the testrunner reads `hostname` and `port` from them),
     * or the options of a multi-remote instance.
     */
    options: Record<string, unknown>
    /**
     * the `automationProtocol` of the session: of the multi-remote
     * instance, else of the config
     */
    automationProtocol?: string
    /**
     * whether this is an instance of a multi-remote session, which takes its
     * own `automationProtocol`
     */
    isMultiRemoteInstance: boolean
}

type MultiRemoteInstance = { capabilities: Capabilities.RequestedStandaloneCapabilities } & Record<string, unknown>

type Session = WebdriverIO.Capabilities & Record<string, unknown>

/**
 * The capabilities of a session without the W3C wrapper: `options` is
 * `alwaysMatch`, where the testrunner reads the connection options, and
 * with `firstMatch` there is a candidate for each of its entries.
 */
function unwrap (capabilities: Capabilities.RequestedStandaloneCapabilities): Pick<Target, 'capabilities' | 'candidates' | 'options'> {
    if (!('alwaysMatch' in capabilities) && !('firstMatch' in capabilities)) {
        return { capabilities: capabilities as Session, options: capabilities as Session }
    }
    const w3c = capabilities as Capabilities.W3CCapabilities
    /**
     * the connection options go in `alwaysMatch`, so capabilities with only
     * `firstMatch` get one: an object that is not theirs would not reach
     * the workers
     */
    w3c.alwaysMatch ??= {}
    const { alwaysMatch, firstMatch = [] } = w3c
    if (firstMatch.length === 0) {
        return { capabilities: alwaysMatch as Session, options: alwaysMatch as Session }
    }
    const candidates = firstMatch.map((entry) => ({ ...alwaysMatch, ...entry }) as Session)
    return { capabilities: candidates[0], candidates, options: alwaysMatch as Session }
}

function isMultiRemoteObject (value: unknown): value is Record<string, MultiRemoteInstance> {
    return Boolean(value) && typeof value === 'object' && Object.values(value as object).length > 0 &&
        Object.values(value as object).every((instance) => instance && typeof instance === 'object' && 'capabilities' in instance)
}

/**
 * Every session of the run with its capabilities and its
 * `automationProtocol`, for single sessions, multi-remote and parallel
 * multi-remote.
 */
export function listSessions (capabilities: Capabilities.TestrunnerCapabilities, configProtocol?: string): Target[] {
    const fromInstances = (instances: Record<string, MultiRemoteInstance>): Target[] => Object.values(instances).map((instance) => ({
        ...unwrap(instance.capabilities),
        options: instance,
        automationProtocol: (instance.automationProtocol as string | undefined) ?? configProtocol,
        isMultiRemoteInstance: true
    }))

    if (!Array.isArray(capabilities)) {
        return fromInstances(capabilities as unknown as Record<string, MultiRemoteInstance>)
    }

    return (capabilities as unknown[]).flatMap((entry): Target[] => {
        if (isMultiRemoteObject(entry)) {
            return fromInstances(entry)
        }
        return [{
            ...unwrap(entry as Capabilities.RequestedStandaloneCapabilities),
            automationProtocol: configProtocol,
            isMultiRemoteInstance: false
        }]
    })
}

function hasKeyWithPrefix (capabilities: object, prefix: string) {
    return Object.keys(capabilities).some((key) => key.startsWith(prefix))
}

/**
 * Whether a session is meant for mobilecli while its `automationProtocol`
 * does not say so: it has a `mobilecli:` capability, or no protocol is set
 * and it is neither a browser nor an Appium session.
 */
export function isMobilecliCapability (capabilities: WebdriverIO.Capabilities, automationProtocol?: string) {
    if (hasKeyWithPrefix(capabilities, MOBILECLI_PREFIX)) {
        return true
    }
    return !automationProtocol && !capabilities.browserName && !hasKeyWithPrefix(capabilities, APPIUM_PREFIX)
}

/**
 * The sessions that run on mobilecli, or would with the right
 * `automationProtocol`. A session on a device cloud never does.
 */
export function findTargets (sessions: Target[], isDriver: (protocol?: string) => boolean) {
    return sessions.filter((session) => (
        !isCloudCapability(session.capabilities) &&
        (isDriver(session.automationProtocol) || isMobilecliCapability(session.capabilities, session.automationProtocol))
    ))
}

/**
 * Point a session to the server of the service. Connection options that the
 * user set win, as with the Appium service.
 */
export function setConnection (target: Target, hostname: string, port: number) {
    const userOptions = { ...target.options }
    Object.assign(target.options, { protocol: 'http', hostname, port, path: '/' }, userOptions)
}
