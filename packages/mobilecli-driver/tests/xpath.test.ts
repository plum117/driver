import { describe, it, expect } from 'vitest'

import { toFullTree } from '../src/fullTree.js'
import type { TreeNode } from '../src/tree.js'
import { findByXPath, isInFullTree } from '../src/xpath.js'
import { ANDROID_RAW, IOS_RAW } from './__fixtures__/rawTrees.js'

/**
 * What the expressions have to find was measured on 2027-01-01 with Appium
 * (UiAutomator2 and XCUITest) on the demo app, with some 130 expressions
 * on each platform: see the XPath entry of `PLAN.md`. These tests keep the
 * same behaviour on the screens of `rawTrees.ts`.
 */

const SCREEN = { width: 402, height: 874 }
const flatten = (nodes: TreeNode[]): TreeNode[] => nodes.flatMap((node) => [node, ...flatten(node.children ?? [])])

const IOS = toFullTree(IOS_RAW, 'ios')
const ANDROID = toFullTree(ANDROID_RAW, 'android')

const ios = (expression: string, context?: TreeNode) => findByXPath(IOS, 'ios', expression, context, SCREEN)
const android = (expression: string, context?: TreeNode) => findByXPath(ANDROID, 'android', expression, context)
/**
 * what says which element it is: the identifier, the label or the text,
 * else the type
 */
const names = (nodes: TreeNode[]) => nodes.map((node) => node.identifier ?? node.label ?? (node.text || node.type))

// the login screen on Android
const CONTENT = 'android:id/content'
const TITLE = 'com.example.app:id/title'
const USERNAME = 'com.example.app:id/username'
const PASSWORD = 'com.example.app:id/password'
const LOGIN = 'com.example.app:id/login'
const FRAME = 'android.widget.FrameLayout'
const LINEAR = 'android.widget.LinearLayout'

// the Settings app on iOS
const GENERAL = 'com.apple.settings.general'
const ACCESSIBILITY = 'com.apple.settings.accessibility'
const LIST = 'com.apple.settings.sidebar.collectionView'
const CHEVRON = 'chevron.forward'

const INVALID = expect.objectContaining({ name: 'invalid selector' })

describe('findByXPath', () => {
    describe('on Android, with the XML of UiAutomator2', () => {
        it('finds elements by their class', () => {
            expect(names(android('//android.widget.EditText'))).toEqual([USERNAME, PASSWORD])
            expect(android('//android.widget.Button')).toEqual([])
        })

        it('finds every element in the order of the tree, below a hierarchy that is no element', () => {
            expect(android('//*')).toEqual(flatten(ANDROID))
            expect(android('/*')).toEqual([])
            expect(android('/*[1]')).toEqual([])
            expect(android('/hierarchy/*')).toEqual(ANDROID)
            expect(android('/*/*')).toEqual(ANDROID)
            expect(names(android('/*/*/*'))).toEqual([LINEAR])
            expect(android('//node()')).toEqual(flatten(ANDROID))
        })

        it('has text, content-desc, resource-id and class', () => {
            expect(names(android('//*[@text="Log in"]'))).toEqual(['Log in'])
            expect(names(android('//*[@content-desc="login"]'))).toEqual([LOGIN])
            expect(names(android(`//*[@resource-id="${TITLE}"]`))).toEqual([TITLE])
            expect(names(android('//*[@class="android.widget.EditText"]'))).toEqual([USERNAME, PASSWORD])
        })

        it('has the hint of an empty text field as its text, as getAttribute("text")', () => {
            expect(names(android('//*[@text="Username"]'))).toEqual([USERNAME])
            expect(android('//android.widget.EditText[@text=""]')).toEqual([])
            expect(names(android('//*[@content-desc!="" and @text!=""]'))).toEqual([USERNAME, PASSWORD])
        })

        it('only has a content-desc, a resource-id or a hint on an element that has one', () => {
            expect(names(android('//*[@content-desc]'))).toEqual([USERNAME, PASSWORD, LOGIN])
            expect(android('//*[not(@content-desc)]')).toHaveLength(5)
            expect(android('//*[@content-desc=""]')).toEqual([])
            expect(names(android('//*[@resource-id]'))).toEqual([CONTENT, TITLE, USERNAME, PASSWORD, LOGIN])
            expect(names(android('//*[@hint]'))).toEqual([USERNAME, PASSWORD])
            expect(names(android('//*[@hint="Password"]'))).toEqual([PASSWORD])
            // an element without a content-desc is not skipped by not(): it has no such attribute
            expect(names(android('//*[not(@content-desc="")][1]'))).toEqual([FRAME, LINEAR, CONTENT, TITLE, 'Log in'])
        })

        it('always has a text, and a hint on a text field, also an empty one', () => {
            expect(android('//*[@text]')).toHaveLength(8)
            expect(android('//*[@text=""]')).toHaveLength(4)
            const field = toFullTree({ hierarchy: [{ class: 'android.widget.EditText' }] }, 'android')
            expect(findByXPath(field, 'android', '//*[@hint=""]')).toHaveLength(1)
        })

        it('finds the nearest parent with a content-desc', () => {
            expect(names(android('//*[@text="Log in"]/ancestor::*[@content-desc][1]'))).toEqual([LOGIN])
            expect(names(android('//*[@text="Log in"]/ancestor::*[1]'))).toEqual([LOGIN])
        })

        it('has the states as true and false', () => {
            expect(names(android('//*[@clickable="true"]'))).toEqual([USERNAME, PASSWORD, LOGIN])
            expect(names(android('//*[@password="true"]'))).toEqual([PASSWORD])
            expect(android('//*[@enabled="true" and @displayed="true" and @checked="false" and @selected="false"]')).toHaveLength(8)
            expect(names(android('//*[@focusable="true" and @focused="false" and @checkable="false" and @scrollable="false" and @long-clickable="false"]')))
                .toEqual([USERNAME, PASSWORD])
            expect(android('//*[@enabled="false"]')).toEqual([])
        })

        it('has the bounds and the package', () => {
            expect(names(android('//*[@bounds="[48,360][1032,504]"]'))).toEqual([USERNAME])
            expect(names(android('//*[@bounds="[0,0][1080,2424]"]'))).toEqual([FRAME, LINEAR, CONTENT])
            expect(android('//*[@package="com.example.app"]')).toHaveLength(8)
        })

        it('has the index among all children of the parent, also those that the user can not see', () => {
            // the second child of the content is left out: the fields are the third and fourth
            expect(names(android(`//*[@resource-id="${CONTENT}"]/*[@index="2"]`))).toEqual([USERNAME])
            expect(android(`//*[@resource-id="${CONTENT}"]/*[@index="1"]`)).toEqual([])
            expect(names(android('//*[@index=0]'))).toEqual([FRAME, LINEAR, CONTENT, TITLE, 'Log in'])
            expect(names(android('//*[@index>2]'))).toEqual([PASSWORD, LOGIN])
            expect(names(android('//*[number(@index)+1=4]'))).toEqual([PASSWORD])
        })

        it('does not find what the user can not see', () => {
            expect(android('//*[@content-desc="hidden"]')).toEqual([])
            expect(android('//*[@content-desc="footer"]')).toEqual([])
            expect(android('//*[@displayed="false"]')).toEqual([])
        })

        it('does not have the attributes that mobilecli does not know', () => {
            expect(android('//*[@a11y-important]')).toEqual([])
            expect(android('//*[@window-id]')).toEqual([])
        })

        describe('XPath 2.0, as UiAutomator2', () => {
            it('has ends-with(), matches(), lower-case() and upper-case()', () => {
                expect(names(android('//*[ends-with(@content-desc,"name")]'))).toEqual([USERNAME])
                expect(names(android('//*[matches(@content-desc,"^(user|pass)")]'))).toEqual([USERNAME, PASSWORD])
                expect(names(android('//*[lower-case(@text)="log in"]'))).toEqual(['Log in'])
                expect(names(android('//*[upper-case(@content-desc)="LOGIN"]'))).toEqual([LOGIN])
            })

            it('takes a sequence, string-join() and if', () => {
                expect(names(android('//*[@content-desc=("username","login")]'))).toEqual([USERNAME, LOGIN])
                expect(names(android('//*[string-join((@content-desc,"x"),"")="loginx"]'))).toEqual([LOGIN])
                expect(names(android('//*[if (@content-desc) then true() else false()]'))).toEqual([USERNAME, PASSWORD, LOGIN])
                expect(names(android('for $e in //android.widget.EditText return $e'))).toEqual([USERNAME, PASSWORD])
            })
        })

        it.each(['//*[', '//*[@text=]', '///', '', '//*[nope(@text)]'])(
            'throws an invalid selector error for "%s"',
            (expression) => {
                expect(() => android(expression)).toThrow(expect.objectContaining({
                    name: 'invalid selector',
                    message: expect.stringContaining(`The XPath selector "${expression}" is not valid: `)
                }))
            }
        )

        it.each(['count(//*)', 'string(//*[1]/@text)', '1 = 1'])('throws an invalid selector error for "%s", which gives no elements', (expression) => {
            expect(() => android(expression)).toThrow(INVALID)
        })
    })

    describe('on iOS, with the XML of XCUITest', () => {
        it('finds elements by their type with XCUIElementType', () => {
            expect(names(ios('//XCUIElementTypeButton'))).toEqual([GENERAL, ACCESSIBILITY])
            expect(ios('//Button')).toEqual([])
        })

        it('finds every element in the order of the tree, in a document that starts at the app', () => {
            expect(ios('//*')).toEqual(flatten(IOS))
            expect(ios('/*')).toEqual(IOS)
            expect(ios('/*[1]')).toEqual(IOS)
            expect(names(ios('/*/*'))).toEqual(['Window'])
            expect(names(ios('/XCUIElementTypeApplication/XCUIElementTypeWindow/*'))).toEqual(['Other'])
            expect(ios('//node()')).toEqual(flatten(IOS))
            // the AppiumAUT of the page source of Appium is not in the document of XCUITest
            expect(ios('/AppiumAUT/*')).toEqual([])
            expect(names(ios(`//*[@name="${GENERAL}"]/ancestor::*[last()]`))).toEqual(['Settings'])
        })

        it('puts more than one app below one element, so that the document has one start', () => {
            const frame = { X: 0, Y: 0, Width: 10, Height: 10 }
            const apps = toFullTree({ elementType: 0, children: [{ elementType: 2, label: 'app', frame }, { elementType: 2, label: 'status bar', frame }] }, 'ios')

            expect(names(findByXPath(apps, 'ios', '//XCUIElementTypeApplication'))).toEqual(['app', 'status bar'])
            expect(names(findByXPath(apps, 'ios', '/*/*'))).toEqual(['app', 'status bar'])
            expect(findByXPath(apps, 'ios', '/*')).toEqual([])
        })

        it('has the name: the identifier, or the label of an element without one', () => {
            expect(names(ios(`//*[@name="${GENERAL}"]`))).toEqual([GENERAL])
            expect(names(ios('//XCUIElementTypeStaticText[@name="General"]'))).toEqual(['General'])
            expect(ios('//XCUIElementTypeButton[@name="General"]')).toEqual([])
            expect(ios('//XCUIElementTypeCell[@name]')).toEqual([])
        })

        it('has the label, and no label on an element without one', () => {
            expect(names(ios('//XCUIElementTypeButton[@label="General"]'))).toEqual([GENERAL])
            expect(ios('//XCUIElementTypeImage[@label]')).toEqual([])
            expect(names(ios('//XCUIElementTypeImage[not(@label)]'))).toEqual([CHEVRON, CHEVRON])
        })

        it('has the value as getAttribute("value"): the label of a text, 1 for a selected button, the placeholder of an empty field', () => {
            expect(names(ios('//XCUIElementTypeStaticText[@value="General"]'))).toEqual(['General'])
            expect(ios('//XCUIElementTypeButton[@value]')).toEqual([])
            const frame = { X: 0, Y: 0, Width: 10, Height: 10 }
            const full = toFullTree({
                elementType: 1,
                frame,
                children: [
                    { elementType: 9, frame, label: 'tab', selected: true },
                    { elementType: 49, frame, identifier: 'empty', placeholderValue: 'Email' },
                    { elementType: 49, frame, identifier: 'filled', value: 'typed', placeholderValue: 'Email' },
                    { elementType: 40, frame, identifier: 'switch', value: '0' },
                    { elementType: 9, frame, label: 'off', enabled: false }
                ]
            }, 'ios')
            const find = (expression: string) => names(findByXPath(full, 'ios', expression))

            expect(find('//*[@value="1"]')).toEqual(['tab'])
            expect(find('//*[@value="Email"]')).toEqual(['empty'])
            expect(find('//*[@value="typed" and @placeholderValue="Email"]')).toEqual(['filled'])
            expect(find('//*[@value="0"]')).toEqual(['switch'])
            expect(find('//*[@enabled="false"]')).toEqual(['off'])
            expect(find('//XCUIElementTypeTextField[@label=""]')).toEqual(['empty', 'filled'])
        })

        it('has the place and the size in whole points, as XCUITest rounds them', () => {
            // the frame of the button is 16.33, 293.67, 370, 52
            expect(names(ios('//*[@x="16" and @y="293" and @width="371" and @height="53"]'))).toEqual([GENERAL])
            expect(names(ios('//*[@x="16" and @y="345" and @width="370" and @height="52"]'))).toEqual(['Cell', ACCESSIBILITY])
            expect(names(ios('//*[@width>300 and @height<60]'))).toEqual(['Cell', GENERAL, 'Cell', ACCESSIBILITY, 'Cell'])
            expect(names(ios('//*[@y<0]'))).toEqual(['Cell', 'Wi-Fi'])
        })

        it('has the type and the index among the elements next to it', () => {
            expect(names(ios('//*[@type="XCUIElementTypeNavigationBar"]'))).toEqual(['Settings'])
            expect(names(ios('//XCUIElementTypeCell[@index="1"]/*'))).toEqual([ACCESSIBILITY])
            expect(names(ios('//XCUIElementTypeImage[@index=1]'))).toEqual([CHEVRON, CHEVRON])
        })

        it('has visible: not for an element that is not on the screen', () => {
            expect(names(ios('//*[@visible="false"]'))).toEqual(['Cell', 'Wi-Fi'])
            expect(ios('//*[@visible="true"]')).toHaveLength(flatten(IOS).length - 2)

            const raw = { elementType: 9, label: 'below', frame: { X: 0, Y: 900, Width: 50, Height: 50 } }
            expect(findByXPath(toFullTree(raw, 'ios'), 'ios', '//*[@visible="true"]', undefined, SCREEN)).toEqual([])
            // without the size of the screen it only knows that the element has a size
            expect(findByXPath(toFullTree(raw, 'ios'), 'ios', '//*[@visible="true"]')).toHaveLength(1)
        })

        it('does not have what mobilecli does not know', () => {
            expect(ios('//*[@accessible]')).toEqual([])
            expect(ios('//*[@traits]')).toEqual([])
        })

        describe('the functions that WebDriverAgent adds to XPath 1.0', () => {
            it('has lower-case() and upper-case()', () => {
                expect(names(ios('//*[lower-case(@label)="general"]'))).toEqual([GENERAL, 'General'])
                expect(names(ios('//*[upper-case(@label)="WI-FI"]'))).toEqual(['Wi-Fi'])
            })

            it('has ends-with(), with a plain text', () => {
                expect(names(ios('//*[ends-with(@name,".general")]'))).toEqual([GENERAL])
                expect(ios('//*[ends-with(@name,".gener.l")]')).toEqual([])
            })

            it('has matches(), with the flags i, m, s and x', () => {
                expect(names(ios('//*[matches(@name,"^com\\.apple\\.settings\\.(general|accessibility)$")]'))).toEqual([GENERAL, ACCESSIBILITY])
                expect(ios('//*[matches(@label,"^gen")]')).toEqual([])
                expect(names(ios('//*[matches(@label,"^gen","i")]'))).toEqual([GENERAL, 'General'])
                expect(names(ios('//*[matches(@label,"^g e n","ix")]'))).toEqual([GENERAL, 'General'])
                expect(names(ios('//*[matches(@label,"Wi.Fi","s")]'))).toEqual(['Wi-Fi'])
                expect(names(ios('//*[matches(@label,"^Wi","m")]'))).toEqual(['Wi-Fi'])
            })

            it('has replace(), also with the flag q for a plain text', () => {
                expect(names(ios('//*[replace(@label,"e","3")="G3n3ral"]'))).toEqual([GENERAL, 'General'])
                expect(names(ios('//*[replace(@label,"(Gen)(eral)","$2$1")="eralGen"]'))).toEqual([GENERAL, 'General'])
                expect(names(ios('//*[replace(@name,".","-","q")="chevron-forward"]'))).toEqual([CHEVRON, CHEVRON])
                // without q the dot is any character
                expect(names(ios('//*[replace(@name,".","-")="---------------"]'))).toEqual([CHEVRON, CHEVRON])
            })

            it('has tokenize() for string-join(): on white space, or on a pattern', () => {
                expect(names(ios('//*[string-join(tokenize(@name,"\\."),"/")="chevron/forward"]'))).toEqual([CHEVRON, CHEVRON])
                const full = toFullTree({ elementType: 48, label: ' Sign up  now ', frame: { X: 0, Y: 0, Width: 10, Height: 10 } }, 'ios')
                expect(findByXPath(full, 'ios', '//*[string-join(tokenize(@label),"-")="Sign-up-now"]')).toHaveLength(1)
                // a text that is no result of tokenize() is one part
                expect(findByXPath(full, 'ios', '//*[string-join(@label,"-")=" Sign up  now "]')).toHaveLength(1)
            })

            it.each([
                ['a flag that is not known', '//*[matches(@name,"a","z")]'],
                ['the flag q for matches()', '//*[matches(@name,"a","q")]'],
                ['a pattern that can not be read', '//*[matches(@name,"(")]'],
                ['too few arguments', '//*[lower-case()="a"]'],
                ['too many arguments', '//*[ends-with(@name,"a","b")]'],
                ['too few arguments of replace()', '//*[replace(@name,"a")="b"]'],
                ['too many arguments of tokenize()', '//*[string-join(tokenize(@name,"a","b"),"")="b"]'],
                ['too few arguments of string-join()', '//*[string-join(@name)="b"]'],
                ['too many arguments of upper-case()', '//*[upper-case(@name,"a")="b"]'],
                ['too few arguments of matches()', '//*[matches(@name)]'],
                ['a function that is not there', '//*[nope(@name)]']
            ])('throws an invalid selector error for %s', (_name, expression) => {
                expect(() => ios(expression)).toThrow(INVALID)
            })
        })

        it.each([
            '//*[',
            '//*[@label=]',
            '',
            // XPath 2.0, which XCUITest does not have
            '//*[@name=("a","b")]',
            '//*[if (@name) then true() else false()]',
            'for $e in //XCUIElementTypeButton return $e'
        ])('throws an invalid selector error for "%s", where XCUITest finds nothing', (expression) => {
            expect(() => ios(expression)).toThrow(expect.objectContaining({
                name: 'invalid selector',
                message: expect.stringContaining(`The XPath selector "${expression}" is not valid: `)
            }))
        })

        it.each(['count(//*)', 'string(//*[1]/@label)', '1 = 1'])('throws an invalid selector error for "%s", which gives no elements', (expression) => {
            expect(() => ios(expression)).toThrow(expect.objectContaining({
                name: 'invalid selector',
                message: expect.stringContaining(`The XPath selector "${expression}" is not valid: `)
            }))
        })
    })

    /**
     * the same expressions on both platforms, each with its own engine
     */
    describe('what tests use XPath for', () => {
        it('takes an element by its place among the matches', () => {
            expect(names(android('(//android.widget.EditText)[2]'))).toEqual([PASSWORD])
            expect(names(android('(//android.widget.EditText)[last()]'))).toEqual([PASSWORD])
            expect(names(android('(//android.widget.TextView)[last()-1]'))).toEqual([TITLE])
            // the hierarchy is the first of all, and no element
            expect(names(android('(//*)[position()>2 and position()<5]'))).toEqual([LINEAR, CONTENT])
            expect(names(android('(//*)[position() mod 4 = 0]'))).toEqual([CONTENT, LOGIN])
            expect(names(ios('(//XCUIElementTypeStaticText)[2]'))).toEqual(['General'])
            expect(names(ios('(//XCUIElementTypeStaticText)[last()]'))).toEqual(['Wi-Fi'])
            expect(names(ios('(//XCUIElementTypeButton)[position()=1]'))).toEqual([GENERAL])
            expect(names(ios('(//*)[position() mod 8 = 0]'))).toEqual([GENERAL, 'Wi-Fi'])
        })

        it('counts a place without brackets among the children of each parent', () => {
            // both fields are the first of their class in their parent... only the first is
            expect(names(android('//android.widget.EditText[1]'))).toEqual([USERNAME])
            expect(names(android('//android.widget.TextView[1]'))).toEqual([TITLE, 'Log in'])
            expect(names(ios('//XCUIElementTypeStaticText[1]'))).toEqual(['Settings', 'General', 'Accessibility', 'Wi-Fi'])
            expect(names(ios('//XCUIElementTypeCell[2]/XCUIElementTypeButton'))).toEqual([ACCESSIBILITY])
        })

        it('goes from a text to the element above it', () => {
            expect(names(android('//*[@text="Log in"]/..'))).toEqual([LOGIN])
            expect(names(android('//*[@text="Log in"]/../..'))).toEqual([CONTENT])
            expect(names(android('//*[@text="Log in"]/parent::*/parent::*'))).toEqual([CONTENT])
            expect(names(android('//android.widget.TextView[@text="Log in"]/parent::android.view.ViewGroup'))).toEqual([LOGIN])
            expect(android('//android.widget.TextView[@text="Log in"]/parent::android.widget.FrameLayout')).toEqual([])
            expect(names(ios('//XCUIElementTypeStaticText[@label="General"]/..'))).toEqual([GENERAL])
            expect(names(ios('//XCUIElementTypeStaticText[@label="General"]/../..'))).toEqual(['Cell'])
            expect(names(ios('//XCUIElementTypeStaticText[@label="General"]/parent::XCUIElementTypeButton'))).toEqual([GENERAL])
        })

        it('goes to the parents of an element', () => {
            expect(names(android(`//*[@text="Log in"]/ancestor::*[@resource-id="${CONTENT}"]`))).toEqual([CONTENT])
            // the highest one is the hierarchy, which is no element
            expect(android('//*[@text="Log in"]/ancestor::*[last()]')).toEqual([])
            expect(names(android('//*[@text="Log in"]/ancestor::*[last()-1]'))).toEqual([FRAME])
            expect(names(android('//*[@text="Log in"]/ancestor-or-self::*[@text!=""][1]'))).toEqual(['Log in'])
            expect(names(ios('//*[@label="Accessibility"]/ancestor::XCUIElementTypeCollectionView'))).toEqual([LIST])
            expect(names(ios(`//*[@name="${CHEVRON}"]/ancestor::*[1]`))).toEqual([GENERAL, ACCESSIBILITY])
            expect(names(ios(`//*[@name="${GENERAL}"]/ancestor-or-self::*[@name][1]`))).toEqual([GENERAL])
        })

        it('goes to the elements next to an element', () => {
            expect(names(android('//*[@content-desc="username"]/following-sibling::*'))).toEqual([PASSWORD, LOGIN])
            expect(names(android('//*[@content-desc="username"]/following-sibling::*[1]'))).toEqual([PASSWORD])
            expect(names(android('//*[@content-desc="password"]/preceding-sibling::android.widget.EditText'))).toEqual([USERNAME])
            expect(names(android('//*[@content-desc="login"]/preceding-sibling::*[1]'))).toEqual([PASSWORD])
            expect(names(ios('//XCUIElementTypeStaticText[@label="General"]/following-sibling::*'))).toEqual([CHEVRON])
            expect(names(ios('//XCUIElementTypeNavigationBar/following-sibling::*'))).toEqual([LIST])
            expect(names(ios('//XCUIElementTypeCell[3]/preceding-sibling::*[1]/*'))).toEqual([ACCESSIBILITY])
        })

        it('goes to what comes after or before an element on the whole screen', () => {
            expect(names(android('//*[@content-desc="username"]/following::*[@content-desc][1]'))).toEqual([PASSWORD])
            expect(names(android('//*[@content-desc="login"]/preceding::android.widget.EditText[1]'))).toEqual([PASSWORD])
            expect(names(android('//*[@content-desc="login"]/following::*'))).toEqual([])
            expect(names(ios('//*[@label="General"]/following::XCUIElementTypeStaticText[1]'))).toEqual(['Accessibility'])
            expect(names(ios(`//*[@name="${ACCESSIBILITY}"]/preceding::XCUIElementTypeButton`))).toEqual([GENERAL])
        })

        it('goes down from an element', () => {
            expect(names(android(`//*[@resource-id="${CONTENT}"]/descendant::android.widget.TextView[1]`))).toEqual([TITLE])
            expect(names(android(`//*[@resource-id="${CONTENT}"]/child::*/child::*`))).toEqual(['Log in'])
            expect(names(android(`//*[@resource-id="${CONTENT}"]/*[2]`))).toEqual([USERNAME])
            expect(names(android('//*[@content-desc="login"]/descendant-or-self::*'))).toEqual([LOGIN, 'Log in'])
            expect(names(android('//*[@content-desc="login"]/self::android.view.ViewGroup'))).toEqual([LOGIN])
            expect(names(ios(`//*[@name="${LIST}"]//XCUIElementTypeStaticText[last()]`))).toEqual(['General', 'Accessibility', 'Wi-Fi'])
            expect(names(ios(`//*[@name="${LIST}"]/*/*[1]`))).toEqual([GENERAL, ACCESSIBILITY, 'Wi-Fi'])
            expect(names(ios(`//*[@name="${LIST}"]/descendant::XCUIElementTypeImage[2]`))).toEqual([CHEVRON])
        })

        it('finds an element by what is in it', () => {
            expect(names(android('//android.view.ViewGroup[.//android.widget.TextView[@text="Log in"]]'))).toEqual([LOGIN])
            expect(names(android('//android.view.ViewGroup[android.widget.TextView[@text="Log in"]]'))).toEqual([LOGIN])
            expect(names(android('//*[*[@content-desc="username"] and *[@content-desc="password"]]'))).toEqual([CONTENT])
            expect(names(android('//*[count(*)>3]'))).toEqual([CONTENT])
            expect(names(android('//*[not(*) and @text!=""]'))).toEqual([TITLE, USERNAME, PASSWORD, 'Log in'])
            expect(names(android('//*[android.widget.TextView and not(android.widget.EditText)]'))).toEqual([LOGIN])
            expect(names(android('//*[count(.//android.widget.TextView)=1 and not(self::android.widget.TextView)]'))).toEqual([LOGIN])
            expect(names(ios('//XCUIElementTypeCell[.//XCUIElementTypeStaticText[@label="Accessibility"]]'))).toEqual(['Cell'])
            expect(names(ios('//*[XCUIElementTypeStaticText and XCUIElementTypeImage]'))).toEqual([GENERAL, ACCESSIBILITY])
            expect(names(ios('//XCUIElementTypeCell[not(XCUIElementTypeButton)]/*'))).toEqual(['Wi-Fi'])
            expect(names(ios('//*[count(XCUIElementTypeCell)=3]'))).toEqual([LIST])
            expect(names(ios('//*[descendant::XCUIElementTypeStaticText[@label="General"]][last()]'))).toEqual(['Settings', 'Window', 'Other', LIST, 'Cell', GENERAL])
        })

        it('finds an element by a part of an attribute', () => {
            expect(names(android('//*[contains(@text, "og")]'))).toEqual([TITLE, 'Log in'])
            expect(names(android('//*[starts-with(@content-desc, "user")]'))).toEqual([USERNAME])
            expect(names(android('//*[starts-with(@resource-id,"com.example") and not(contains(@resource-id,"word"))]'))).toEqual([TITLE, USERNAME, LOGIN])
            expect(names(android('//*[substring(@content-desc,1,4)="pass"]'))).toEqual([PASSWORD])
            expect(names(android('//*[substring-after(@resource-id,":id/")="login"]'))).toEqual([LOGIN])
            expect(names(android('//*[substring-before(@resource-id,":id/")="android"]'))).toEqual([CONTENT])
            expect(names(android('//*[concat(@content-desc,"!")="login!"]'))).toEqual([LOGIN])
            expect(names(android('//*[string-length(@text)>7]'))).toEqual([USERNAME, PASSWORD])
            expect(names(android('//*[normalize-space(@text)="Log in"]'))).toEqual(['Log in'])
            expect(names(android('//*[translate(@text,"LOGIN","login")="login"]'))).toEqual([TITLE])
            expect(names(android('//*[contains(concat(" ", @text, " "), " in ")]'))).toEqual(['Log in'])
            expect(names(ios('//*[contains(@name,"settings.") and not(contains(@name,"sidebar"))]'))).toEqual([GENERAL, ACCESSIBILITY])
            expect(names(ios('//*[starts-with(@label,"Acc")]'))).toEqual([ACCESSIBILITY, 'Accessibility'])
            expect(names(ios('//*[substring-after(@name,"settings.")="general"]'))).toEqual([GENERAL])
            expect(names(ios('//*[string-length(@label)=5]'))).toEqual(['Wi-Fi'])
            expect(names(ios('//*[translate(@label,"GENRAL","genral")="general"]'))).toEqual([GENERAL, 'General'])
        })

        it('is exact about upper and lower case', () => {
            expect(names(android('//*[@text="Login"]'))).toEqual([TITLE])
            expect(android('//*[@text="login"]')).toEqual([])
            expect(ios('//*[@label="general"]')).toEqual([])
        })

        it('takes or, and, not and a comparison of numbers', () => {
            expect(names(android('//*[@content-desc="username" or @content-desc="login" or @content-desc="nope"]'))).toEqual([USERNAME, LOGIN])
            expect(names(android('//*[@clickable="true" and @password="false" and not(@content-desc="login")]'))).toEqual([USERNAME])
            expect(names(android('//*[floor(count(*) div 2)=2]'))).toEqual([CONTENT])
            expect(android('//*[true()]')).toHaveLength(8)
            expect(android('//*[false()]')).toEqual([])
            expect(names(android('//*[boolean(@content-desc) and string(@content-desc)!="login"]'))).toEqual([USERNAME, PASSWORD])
            expect(names(ios('//*[@type="XCUIElementTypeButton" and @visible="true" and not(@label="General")]'))).toEqual([ACCESSIBILITY])
            expect(names(ios('//*[@label="General" or @label="Wi-Fi"]'))).toEqual([GENERAL, 'General', 'Wi-Fi'])
            expect(ios('//*[true()]')).toHaveLength(16)
        })

        it('takes the results of a union, in the order of the tree', () => {
            expect(names(android('//*[@content-desc="login"] | //*[@content-desc="username"]'))).toEqual([USERNAME, LOGIN])
            expect(names(android('//android.widget.EditText | //android.widget.TextView[@text="Log in"]'))).toEqual([USERNAME, PASSWORD, 'Log in'])
            expect(names(android('//*[self::android.widget.EditText or self::android.view.ViewGroup]'))).toEqual([USERNAME, PASSWORD, LOGIN])
            expect(names(ios('//XCUIElementTypeImage | //XCUIElementTypeNavigationBar'))).toEqual(['Settings', CHEVRON, CHEVRON])
            expect(names(ios('//*[self::XCUIElementTypeButton or self::XCUIElementTypeNavigationBar]'))).toEqual(['Settings', GENERAL, ACCESSIBILITY])
        })

        it('compares with an attribute of another element', () => {
            expect(names(android('//*[@content-desc=//android.view.ViewGroup/@content-desc]'))).toEqual([LOGIN])
            expect(names(ios('//XCUIElementTypeStaticText[@label=//XCUIElementTypeButton/@label]'))).toEqual(['General', 'Accessibility'])
            expect(names(ios('//*[name()=name(//XCUIElementTypeImage[1])]'))).toEqual([CHEVRON, CHEVRON])
            expect(names(ios('//*[local-name()="XCUIElementTypeNavigationBar"]'))).toEqual(['Settings'])
        })

        it('reads an expression with other quotes and white space', () => {
            expect(names(android("//android.widget.TextView[@text='Log in']"))).toEqual(['Log in'])
            expect(names(android('// android.widget.TextView [ @text = "Log in" ]'))).toEqual(['Log in'])
            expect(names(android('//android.widget.TextView[@text="Log in"][1]'))).toEqual(['Log in'])
            expect(names(android('//android.widget.TextView[1][@text="Log in"]'))).toEqual(['Log in'])
            expect(names(android('.//android.widget.TextView[@text="Log in"]'))).toEqual(['Log in'])
            expect(names(ios("//XCUIElementTypeStaticText[@label='Wi-Fi']"))).toEqual(['Wi-Fi'])
            expect(names(ios('// XCUIElementTypeStaticText [ @label = "Wi-Fi" ]'))).toEqual(['Wi-Fi'])
            expect(names(ios('.//XCUIElementTypeStaticText[@label="Wi-Fi"]'))).toEqual(['Wi-Fi'])
            expect(names(ios('descendant::XCUIElementTypeStaticText[@label="Wi-Fi"]'))).toEqual(['Wi-Fi'])
        })

        it('finds nothing for an element that is not there', () => {
            expect(android('//android.widget.Button')).toEqual([])
            expect(android('//*[@nope="x"]')).toEqual([])
            expect(ios('//XCUIElementTypeSwitch')).toEqual([])
        })

        it('finds nothing for an attribute, a text or the document, which are no elements, as Appium', () => {
            expect(android('//*[@content-desc="login"]/@content-desc')).toEqual([])
            expect(android('//*[@content-desc="login"]/@*')).toEqual([])
            expect(android('//text()')).toEqual([])
            expect(android('/')).toEqual([])
            expect(android('/hierarchy')).toEqual([])
            expect(ios(`//*[@name="${GENERAL}"]/@*`)).toEqual([])
            expect(ios('//text()')).toEqual([])
            expect(ios('/')).toEqual([])
        })
    })

    describe('from an element, as Appium: the XML starts at that element', () => {
        const login = android('//*[@content-desc="login"]')[0]
        const collection = ios('//XCUIElementTypeCollectionView')[0]
        const general = ios('//XCUIElementTypeButton[@label="General"]')[0]

        it('only finds what is in the element with //', () => {
            expect(names(android('//android.widget.TextView', login))).toEqual(['Log in'])
            expect(android('//android.widget.EditText', login)).toEqual([])
            expect(names(ios('//XCUIElementTypeStaticText', general))).toEqual(['General'])
            expect(ios('//XCUIElementTypeNavigationBar', collection)).toEqual([])
        })

        it('finds the element itself with // and /*', () => {
            expect(android('//*[@content-desc="login"]', login)).toEqual([login])
            expect(android('/*', login)).toEqual([login])
            expect(ios('//*[@label="General"]', general)).toEqual([general, general.children![0]])
            expect(ios('/*', general)).toEqual([general])
        })

        it('finds nothing above or next to the element', () => {
            expect(android('..', login)).toEqual([])
            expect(ios('..', general)).toEqual([])
            expect(ios('ancestor::*', general)).toEqual([])
            expect(ios('following-sibling::*', general)).toEqual([])
            expect(android('//*[@content-desc="login"]/..', login)).toEqual([])
            expect(android('//*[@content-desc="login"]/preceding::*', login)).toEqual([])
        })

        it('starts at the element on iOS, as XCUITest', () => {
            expect(ios('.', general)).toEqual([general])
            expect(names(ios('./*', general))).toEqual(['General', CHEVRON])
            expect(names(ios('XCUIElementTypeImage', general))).toEqual([CHEVRON])
            expect(names(ios('.//*[@label="General"]', general))).toEqual(['General'])
            expect(names(ios('.//XCUIElementTypeButton', collection))).toEqual([GENERAL, ACCESSIBILITY])
            expect(names(ios('XCUIElementTypeCell[2]//XCUIElementTypeStaticText', collection))).toEqual(['Accessibility'])
        })

        it('starts at the document of the element on Android, as UiAutomator2', () => {
            expect(android('.', login)).toEqual([])
            expect(android('./*', login)).toEqual([login])
            expect(android('.//*[@content-desc="login"]', login)).toEqual([login])
            expect(names(android('.//android.widget.TextView', login))).toEqual(['Log in'])
            expect(names(android('android.view.ViewGroup/android.widget.TextView', login))).toEqual(['Log in'])
        })

        it('keeps the index that the element has in the whole screen', () => {
            expect(android('/*[@index="4"]', login)).toEqual([login])
            expect(ios('/*[@index="0"]', general)).toEqual([general])
        })

        it('finds nothing from an element that is not of this tree', () => {
            const other = toFullTree(ANDROID_RAW, 'android')[0]

            expect(android('//*', other)).toEqual([])
        })
    })
})

describe('isInFullTree', () => {
    it('knows the elements of a full tree once XPath ran on it', () => {
        const full = toFullTree(ANDROID_RAW, 'android')
        expect(isInFullTree(full, full[0])).toBe(false)

        findByXPath(full, 'android', '//*')

        expect(isInFullTree(full, full[0])).toBe(true)
        expect(isInFullTree(full, full[0].children![0].children![0])).toBe(true)
        expect(isInFullTree(full, ANDROID[0])).toBe(false)
    })
})
