import fontoxpath from 'fontoxpath'
import xpath from 'xpath'

import { getXmlAttributes } from './attributes.js'
import { getSiblingIndex } from './fullTree.js'
import type { TreeNode } from './tree.js'

/**
 * XPath on the full tree of mobilecli (`fullTree.ts`).
 *
 * The driver makes no XML. The XPath engine reads elements and attributes
 * through the fields of a DOM node, so the driver gives it objects with
 * those fields that point at the elements of the tree: one pass over the
 * tree, no text to write and parse.
 *
 * A test that comes from Appium must find the same elements, so the names
 * are those of the XML of Appium, not the fields of mobilecli:
 * - Android, as UiAutomator2: the tag is the class
 *   (`//android.widget.TextView`), below a `hierarchy`, with `text`,
 *   `content-desc`, `resource-id`, `bounds`, `displayed`, ...
 * - iOS, as XCUITest: the tag is the type with `XCUIElementType`
 *   (`//XCUIElementTypeButton`), below an `AppiumAUT`, with `name`, `label`,
 *   `value`, `visible`, `x`, `y`, `width`, `height`, ...
 * Not there, as mobilecli does not have them: `accessible` and `traits` on
 * iOS, and on Android the attributes that UiAutomator2 adds for
 * accessibility (`a11y-important`, `drawing-order`, ...).
 *
 * Each platform has the XPath of its Appium driver, measured on 2027-01-01
 * with some 130 expressions on both devices:
 * - iOS: XPath 1.0, as XCUITest (libxml2), with the seven functions that
 *   WebDriverAgent adds to it: `lower-case`, `upper-case`, `ends-with`,
 *   `matches`, `replace`, `tokenize` and `string-join`. See
 *   https://appium.github.io/appium-xcuitest-driver/latest/reference/xpath-extensions/
 * - Android: XPath 2.0, as UiAutomator2, which also takes `ends-with()`,
 *   `matches()`, `lower-case()`, a sequence (`@text=("a","b")`) and
 *   `if () then else`. The engine is of XPath 3.1, which has all of 2.0.
 */

const ELEMENT_NODE = 1
const ATTRIBUTE_NODE = 2
const DOCUMENT_NODE = 9

interface DomNode {
    nodeType: number
    nodeName: string
    localName: string
    prefix: null
    namespaceURI: null
    ownerDocument: DomNode | null
    parentNode: DomNode | null
    childNodes: NodeList<DomNode>
    firstChild: DomNode | null
    lastChild: DomNode | null
    previousSibling: DomNode | null
    nextSibling: DomNode | null
    attributes: NodeList<DomAttribute>
    /**
     * the element of the tree, not there for the document and its root
     */
    treeNode?: TreeNode
    tagName?: string
    documentElement?: DomNode
}

/**
 * a list as the DOM has it: the engine reads an entry with `item()`
 */
type NodeList<T> = T[] & { item (index: number): T | null }

function toNodeList<T> (entries: T[]): NodeList<T> {
    return Object.assign(entries, { item: (index: number) => entries[index] ?? null })
}

interface DomAttribute {
    nodeType: number
    nodeName: string
    localName: string
    name: string
    prefix: null
    namespaceURI: null
    value: string
    nodeValue: string
    ownerElement: DomNode
    ownerDocument: DomNode
}

interface Dom {
    document: DomNode
    elements: Map<TreeNode, DomNode>
}

export interface Screen {
    width: number
    height: number
}

function createNode (nodeType: number, nodeName: string, ownerDocument: DomNode | null, parentNode: DomNode | null): DomNode {
    return {
        nodeType,
        nodeName,
        localName: nodeName,
        prefix: null,
        namespaceURI: null,
        ownerDocument,
        parentNode,
        childNodes: toNodeList<DomNode>([]),
        firstChild: null,
        lastChild: null,
        previousSibling: null,
        nextSibling: null,
        attributes: toNodeList<DomAttribute>([])
    }
}

function setChildren (parent: DomNode, children: DomNode[]) {
    parent.childNodes = toNodeList(children)
    parent.firstChild = children[0] ?? null
    parent.lastChild = children[children.length - 1] ?? null
    children.forEach((child, index) => {
        child.previousSibling = children[index - 1] ?? null
        child.nextSibling = children[index + 1] ?? null
    })
}

/**
 * @param roots    the elements at the top of the document
 * @param wrapped  below the element that the XML of Appium starts with
 */
function buildDom (roots: TreeNode[], platform: string, screen: Screen | undefined, wrapped: boolean): Dom {
    const android = platform === 'android'
    const document = createNode(DOCUMENT_NODE, '#document', null, null)
    const elements = new Map<TreeNode, DomNode>()

    const build = (treeNode: TreeNode, parent: DomNode, index: number): DomNode => {
        const tag = android ? treeNode.type : `XCUIElementType${treeNode.type}`
        const element = createNode(ELEMENT_NODE, tag, document, parent)
        element.tagName = tag
        element.treeNode = treeNode
        const attributes = getXmlAttributes(treeNode, platform, getSiblingIndex(treeNode) ?? index, screen)
        for (const [name, value] of Object.entries(attributes)) {
            if (value !== undefined) {
                element.attributes.push({
                    nodeType: ATTRIBUTE_NODE, nodeName: name, localName: name, name, prefix: null, namespaceURI: null,
                    value, nodeValue: value, ownerElement: element, ownerDocument: document
                })
            }
        }
        setChildren(element, (treeNode.children ?? []).map((child, childIndex) => build(child, element, childIndex)))
        elements.set(treeNode, element)
        return element
    }

    if (!wrapped) {
        setChildren(document, roots.map((treeNode, index) => build(treeNode, document, index)))
        document.documentElement = document.childNodes[0]
        return { document, elements }
    }
    // the element that the XML of Appium starts with, which is no element of the screen
    const root = createNode(ELEMENT_NODE, android ? 'hierarchy' : 'AppiumAUT', document, document)
    root.tagName = root.nodeName
    setChildren(root, roots.map((treeNode, index) => build(treeNode, root, index)))
    setChildren(document, [root])
    document.documentElement = root
    return { document, elements }
}

/**
 * the document of a full tree, and the documents that start at one of its
 * elements, see `findByXPath`
 */
const doms = new WeakMap<TreeNode[], Dom>()
const elementDoms = new WeakMap<TreeNode, Dom>()

function getDom (full: TreeNode[], platform: string, screen?: Screen) {
    let dom = doms.get(full)
    if (!dom) {
        /**
         * The XML of UiAutomator2 starts with a `hierarchy`. XCUITest
         * matches XPath in a document that starts at the app: `/*` is the
         * app there, and the `AppiumAUT` of its page source is not in it.
         * Only a tree with more than one app needs an element around them.
         */
        dom = buildDom(full, platform, screen, platform === 'android' || full.length !== 1)
        doms.set(full, dom)
    }
    return dom
}

function getElementDom (element: TreeNode, platform: string, screen?: Screen) {
    let dom = elementDoms.get(element)
    if (!dom) {
        dom = buildDom([element], platform, screen, false)
        elementDoms.set(element, dom)
    }
    return dom
}

type XPathValue = { stringValue (): string, tokens?: string[] }

/**
 * a text of the XPath 1.0 engine, which its types leave out
 */
const { XString } = xpath as unknown as { XString: new (value: string) => XPathValue }

/**
 * a regular expression of an extension function of WebDriverAgent, with
 * its flags: `i`, `m`, `s`, `x` (white space in the pattern does not count)
 * and for `replace` also `q` (the pattern is a plain text)
 */
function toRegExp (pattern: string, flags: string, allowed: string, global = false) {
    for (const flag of flags) {
        if (!allowed.includes(flag)) {
            throw new Error(`the flag "${flag}" is not known, use ${allowed.split('').join(', ')}`)
        }
    }
    let source = pattern
    if (flags.includes('q')) {
        source = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    } else if (flags.includes('x')) {
        source = source.replace(/\\.|\s+/g, (match) => (match.startsWith('\\') ? match : ''))
    }
    return new RegExp(source, [...new Set(flags.replace(/[xq]/g, '') + (global ? 'g' : ''))].join(''))
}

const text = (value?: XPathValue) => value?.stringValue() ?? ''

function checkArguments (name: string, given: unknown[], least: number, most: number) {
    if (given.length < least || given.length > most) {
        throw new Error(`${name}() takes ${least === most ? least : `${least} to ${most}`} arguments, got ${given.length}`)
    }
}

/**
 * the functions that WebDriverAgent adds to XPath 1.0
 */
const IOS_FUNCTIONS: Record<string, (context: unknown, ...values: XPathValue[]) => string | boolean | XPathValue> = {
    'lower-case': (_context, ...values) => {
        checkArguments('lower-case', values, 1, 1)
        return text(values[0]).toLowerCase()
    },
    'upper-case': (_context, ...values) => {
        checkArguments('upper-case', values, 1, 1)
        return text(values[0]).toUpperCase()
    },
    'ends-with': (_context, ...values) => {
        checkArguments('ends-with', values, 2, 2)
        return text(values[0]).endsWith(text(values[1]))
    },
    matches: (_context, ...values) => {
        checkArguments('matches', values, 2, 3)
        return toRegExp(text(values[1]), text(values[2]), 'imsx').test(text(values[0]))
    },
    replace: (_context, ...values) => {
        checkArguments('replace', values, 3, 4)
        return text(values[0]).replace(toRegExp(text(values[1]), text(values[3]), 'imsxq', true), text(values[2]))
    },
    /**
     * the parts of a text, for `string-join` only: XPath 1.0 has no
     * sequence, so it is a text that remembers its parts
     */
    tokenize: (_context, ...values) => {
        checkArguments('tokenize', values, 1, 2)
        const input = text(values[0])
        const tokens = values[1] ? input.split(toRegExp(text(values[1]), '', '')) : input.trim().split(/\s+/).filter(Boolean)
        return Object.assign(new XString(tokens.join(' ')), { tokens })
    },
    'string-join': (_context, ...values) => {
        checkArguments('string-join', values, 2, 2)
        return (values[0].tokens ?? [text(values[0])]).join(text(values[1]))
    }
}

function selectOnIOS (expression: string, start: DomNode): unknown {
    return xpath.parse(expression).select({
        node: start as unknown as Node,
        functions: (name: string) => IOS_FUNCTIONS[name] as never
    })
}

/**
 * how the XPath engine of Android reads the document
 */
const DOM_FACADE = {
    getAllAttributes: (node: DomNode) => node.attributes ?? [],
    getAttribute: (node: DomNode, name: string) => node.attributes?.find((attribute) => attribute.name === name)?.value ?? null,
    getChildNodes: (node: DomNode) => node.childNodes ?? [],
    getData: (node: DomNode | DomAttribute) => ('value' in node ? node.value : ''),
    getFirstChild: (node: DomNode) => node.firstChild ?? null,
    getLastChild: (node: DomNode) => node.lastChild ?? null,
    getNextSibling: (node: DomNode) => node.nextSibling ?? null,
    getParentNode: (node: DomNode | DomAttribute) => ('ownerElement' in node ? node.ownerElement : node.parentNode) ?? null,
    getPreviousSibling: (node: DomNode) => node.previousSibling ?? null
}

function selectOnAndroid (expression: string, start: DomNode): unknown {
    return fontoxpath.evaluateXPathToNodes(expression, start, DOM_FACADE as never, null, {
        language: fontoxpath.evaluateXPath.XPATH_3_1_LANGUAGE
    })
}

function invalidSelector (expression: string, reason: string) {
    const error = new Error(`The XPath selector "${expression}" is not valid: ${reason}`)
    error.name = 'invalid selector'
    return error
}

/**
 * whether an element is one of a full tree that XPath ran on before
 */
export function isInFullTree (full: TreeNode[], node: TreeNode) {
    return Boolean(doms.get(full)?.elements.has(node))
}

/**
 * Find the elements that an XPath expression selects, in the order of the
 * tree.
 * @param full        the full tree of a look at the screen
 * @param platform    the platform of the device, as mobilecli names it
 * @param expression  XPath 1.0 with the functions of WebDriverAgent on iOS,
 *                    XPath 2.0 on Android
 * @param context     The element that the expression starts at, for a
 *                    chained selector (`$(a).$('.//b')`). It has to be an
 *                    element of `full`. Without it the expression starts at
 *                    the top of the tree.
 *
 *                    The document then starts at that element, as with
 *                    Appium, which makes the XML of the element only.
 *                    Measured on 2027-01-01 with UiAutomator2 and XCUITest:
 *                    `$(a).$('//b')` only finds a `b` in `a`, `/*` is `a`
 *                    itself, `//*[...]` can find `a` itself, and `..` finds
 *                    nothing. Where the expression starts is not the same:
 *                    - XCUITest starts at `a`: `.` is `a`, `./*` are its
 *                      children and `.//*[...]` does not find `a` itself
 *                    - UiAutomator2 starts at the document: `.` is no
 *                      element, `./*` is `a` and `.//*[...]` can find `a`
 *                      itself
 * @param screen      the size of the screen, for `visible` on iOS
 * @return the elements. Anything else that the expression selects, such as
 *         an attribute (`//a/@text`), is no element: Appium finds nothing
 *         for it either.
 * @throws `invalid selector` if the expression can not be read, or gives a
 *         number, a text or a boolean (`count(//a)`)
 */
export function findByXPath (full: TreeNode[], platform: string, expression: string, context?: TreeNode, screen?: Screen): TreeNode[] {
    // the document of the tree is made first: it says which elements are of this tree
    const dom = getDom(full, platform, screen)
    if (context && !dom.elements.has(context)) {
        return []
    }
    let start = dom.document
    if (context) {
        const elementDom = getElementDom(context, platform, screen)
        start = platform === 'android' ? elementDom.document : elementDom.elements.get(context)!
    }

    let selected: unknown
    try {
        selected = platform === 'android' ? selectOnAndroid(expression, start) : selectOnIOS(expression, start)
    } catch (error) {
        throw invalidSelector(expression, error instanceof Error ? error.message : String(error))
    }
    if (!Array.isArray(selected)) {
        throw invalidSelector(expression, 'it has to select elements')
    }

    // an attribute, the document (`/`) and the element that the XML starts with are no elements of the screen
    return (selected as DomNode[]).flatMap((node) => (node.nodeType === ELEMENT_NODE && node.treeNode ? [node.treeNode] : []))
}
