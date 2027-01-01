import { randomUUID } from 'node:crypto'

import { getFullTree } from './fullTree.js'
import { findNodes, type Strategy, type TreeNode } from './tree.js'
import { findByXPath, isInFullTree } from './xpath.js'

/**
 * How an element was found. mobilecli has no element ids, so the driver
 * finds the element again with this in the UI tree of every command.
 */
export interface ElementQuery {
    using: Strategy
    value: string
    /**
     * the position in the elements that the selector matches
     */
    index: number
    /**
     * The id of the element that the search was in, for a chained selector
     * (`$(a).$(b)`): the selector is then only matched in that element and
     * the elements below it, and `index` is the position among those
     * matches.
     */
    parent?: string
    /**
     * The selector is matched in the full tree (`fullTree.ts`), which has
     * the elements that the UI tree leaves out. An XPath selector always
     * is, also without this.
     */
    full?: boolean
}

/**
 * a selector and where it is matched, without the place among its matches
 */
/**
 * the trees of a look at the screen, see `getTreeNeed` of the registry
 */
export type TreeNeed = 'ui' | 'full' | 'both'

export type ElementSearch = Omit<ElementQuery, 'index'>

/**
 * The same place in the UI tree and in the full tree. On iOS the two do
 * not round a frame in the same way: the full tree has the frame of whole
 * points around it, as XCUITest, and the UI tree cuts the decimals off, so
 * a side can be a point off and a size two.
 */
const sameRect = (a: TreeNode['rect'], b: TreeNode['rect']) => (
    Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1 && Math.abs(a.width - b.width) <= 2 && Math.abs(a.height - b.height) <= 2
)

/**
 * The element of the full tree that an element of the UI tree is: the first
 * one with the same type, place, label, identifier and text. Both trees are
 * of the same look at the screen.
 */
function toFullNode (node: TreeNode, full: TreeNode[]): TreeNode | undefined {
    if (isInFullTree(full, node)) {
        return node
    }
    let found: TreeNode | undefined
    const visit = (candidate: TreeNode): boolean => {
        if (
            candidate.type === node.type && sameRect(candidate.rect, node.rect) && candidate.label === node.label &&
            candidate.identifier === node.identifier && (candidate.text ?? '') === (node.text ?? '')
        ) {
            found = candidate
            return true
        }
        return Boolean(candidate.children?.some(visit))
    }
    full.some(visit)
    return found
}

/**
 * what the driver saw of an element the last time it looked at the screen
 */
export interface Observation {
    node: TreeNode
    /**
     * when, in ms
     */
    at: number
    /**
     * the element was at the same place the time before
     */
    stable: boolean
}

/**
 * an error with the name of a WebDriver error, which is what WebdriverIO
 * looks at
 */
export class ElementError extends Error {
    constructor (name: 'stale element reference' | 'no such element', message: string) {
        super(message)
        this.name = name
    }
}

/**
 * The elements of a session: the ids that the driver gave to WebdriverIO
 * and how to find each of them again.
 */
export class ElementRegistry {
    #queries = new Map<string, ElementQuery>()
    #ids = new Map<string, string>()
    #seen = new Map<string, Observation>()
    #lastSearch?: ElementSearch
    #searches = 0

    /**
     * the id of an element. The same query gets the same id, as an element
     * has one id in WebDriver no matter how often it is found.
     */
    register (query: ElementQuery): string {
        const key = JSON.stringify([query.using, query.value, query.index, query.parent ?? null, query.full ?? false])
        let id = this.#ids.get(key)
        if (!id) {
            id = randomUUID()
            this.#ids.set(key, id)
            this.#queries.set(id, query)
        }
        return id
    }

    /**
     * Remember the selector of a find, also when it found nothing.
     * WebdriverIO gives an element that is not on the screen no id, and
     * finds it again by its selector: `scrollIntoView()` swipes to such an
     * element, so it takes the selector from its first look.
     */
    rememberSearch (using: Strategy, value: string, parent?: string) {
        this.#lastSearch = { using, value, ...(parent ? { parent } : {}) }
        this.#searches++
    }

    /**
     * The selector of the find since `forgetSearch()`, see `rememberSearch`,
     * if there was only one: that is the find of the element itself. With
     * more finds, for example of a `beforeCommand` or `afterCommand` hook of
     * `isDisplayed()`, the driver can not tell which one was of the element.
     */
    get onlySearch () {
        return this.#searches === 1 ? this.#lastSearch : undefined
    }

    forgetSearch () {
        this.#lastSearch = undefined
        this.#searches = 0
    }

    /**
     * how a registered element was found
     * @throws `no such element` if the id is not of this session
     */
    getQuery (elementId: string): ElementQuery {
        const query = this.#queries.get(elementId)
        if (!query) {
            throw new ElementError('no such element', `The element with the id "${elementId}" is not known in this session`)
        }
        return query
    }

    /**
     * Remember an element as it was on the screen in a look at `at`. It is
     * stable if it was at the same place in a look before that one, at most
     * `window` ms earlier.
     */
    observe (elementId: string, node: TreeNode, window: number, at: number): Observation {
        const now = at
        const previous = this.#seen.get(elementId)
        const { x, y, width, height } = node.rect
        const stable = previous !== undefined && previous.at < now && now - previous.at <= window &&
            previous.node.rect.x === x && previous.node.rect.y === y &&
            previous.node.rect.width === width && previous.node.rect.height === height
        const observation = { node, at: now, stable }
        this.#seen.set(elementId, observation)
        return observation
    }

    /**
     * what was seen of an element at most `maxAge` ms ago
     */
    getObservation (elementId: string, maxAge: number): Observation | undefined {
        const observation = this.#seen.get(elementId)
        return observation && Date.now() - observation.at < maxAge ? observation : undefined
    }

    /**
     * Forget what was seen of one element: a newer look did not find it.
     * Without this a read right after could still use what an older look
     * saw of it.
     */
    forgetObservation (elementId: string) {
        this.#seen.delete(elementId)
    }

    /**
     * forget what was seen: the driver did something on the screen
     */
    forgetObservations () {
        this.#seen.clear()
    }

    /**
     * Find a registered element in a UI tree.
     * @throws `no such element` if the id is not of this session,
     *         `stale element reference` if the element is not on the screen
     *         anymore. WebdriverIO then finds the element again.
     */
    resolve (elementId: string, tree: TreeNode[], platform: string): TreeNode {
        const query = this.getQuery(elementId)
        const node = this.find(query, tree, platform)[query.index]
        if (!node) {
            throw new ElementError(
                'stale element reference',
                `The element with the selector "${query.value}" (${query.using}) is not on the screen anymore`
            )
        }
        return node
    }

    /**
     * Where a selector is matched in a UI tree: the whole tree, or for a
     * chained selector its parent and the elements below it. The parent
     * itself is also found when it matches, as with Appium: measured on
     * 2027-01-01 with UiAutomator2 and XCUITest, `$('~a').$('~a')` exists
     * there with one such element on the screen. The WebDriver spec only
     * takes the elements below it (decided on 2027-01-01: as Appium).
     * @throws `no such element` if the id of the parent is not of this
     *         session, `stale element reference` if the parent, or a
     *         parent of it, is not on the screen anymore
     */
    getSearchRoots (parent: string | undefined, tree: TreeNode[], platform: string): TreeNode[] {
        return parent ? [this.resolve(parent, tree, platform)] : tree
    }

    /**
     * Which trees a look at the screen for an element or a selector has to
     * take. The selector says it:
     * - `ui`: the UI tree of mobilecli, for every selector but XPath.
     * - `full`: only the full tree, for XPath, for an element of the full
     *   tree, and for what is searched in one of those. It takes as long
     *   as the UI tree, so XPath is as fast as another selector.
     * - `both`: for XPath in an element of another selector, which is
     *   found in the UI tree first. Mobilecli does not run the two at the
     *   same time, so such a look takes about twice as long.
     * @param target  the id of an element, or the selector of a find
     */
    getTreeNeed (target: string | Pick<ElementSearch, 'using' | 'parent' | 'full'>): TreeNeed {
        let query = typeof target === 'string' ? this.#queries.get(target) : target
        let some = false
        let top = false
        while (query) {
            top = query.using === 'xpath' || Boolean(query.full)
            some ||= top
            query = query.parent ? this.#queries.get(query.parent) : undefined
        }
        return !some ? 'ui' : top ? 'full' : 'both'
    }

    /**
     * The elements of a look at the screen that a selector matches, in the
     * order of the tree.
     * - XPath is matched in the full tree, from the parent of a chained
     *   selector if there is one (`$(a).$('.//b')`), as XPath says: `//b`
     *   still searches the whole screen there, as with Appium.
     * - Any other selector is matched in its parent and the elements below
     *   it, see `getSearchRoots`, else in the UI tree, or in the full tree
     *   for a query with `full`.
     * @throws `no such element` and `stale element reference` for the
     *         parent, see `getSearchRoots`. Also `stale element reference`
     *         if the look does not have the tree that the selector needs,
     *         see `getTreeNeed`: it was a look for another selector.
     *         `invalid selector` for XPath that can not be read.
     */
    find (search: ElementSearch, tree: TreeNode[], platform: string): TreeNode[] {
        if (search.using !== 'xpath') {
            if (!search.parent && !search.full && getFullTree(tree)?.full === tree) {
                throw new ElementError(
                    'stale element reference',
                    `The last look at the screen has no UI tree for the selector "${search.value}" (${search.using})`
                )
            }
            const roots = search.parent || !search.full
                ? this.getSearchRoots(search.parent, tree, platform)
                : this.#getFullTree(tree, search).full
            return findNodes(roots, platform, search.using, search.value)
        }
        const { full, screen } = this.#getFullTree(tree, search)
        if (!search.parent) {
            return findByXPath(full, platform, search.value, undefined, screen)
        }
        const parent = toFullNode(this.resolve(search.parent, tree, platform), full)
        if (!parent) {
            throw new ElementError(
                'stale element reference',
                `The element that the selector "${search.value}" (${search.using}) is searched in is not on the screen anymore`
            )
        }
        return findByXPath(full, platform, search.value, parent, screen)
    }

    #getFullTree (tree: TreeNode[], { using, value }: ElementSearch) {
        const look = getFullTree(tree)
        if (!look) {
            throw new ElementError(
                'stale element reference',
                `The last look at the screen has no full UI tree for the selector "${value}" (${using})`
            )
        }
        return look
    }

    clear () {
        this.forgetSearch()
        this.#queries.clear()
        this.#ids.clear()
        this.#seen.clear()
    }
}
