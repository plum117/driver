import { describe, it, expect } from 'vitest'

import { getFullTree, getSiblingIndex, setFullTree, toFullTree } from '../src/fullTree.js'
import type { TreeNode } from '../src/tree.js'
import { ANDROID_RAW, ANDROID_RAW_HIERARCHY, IOS_RAW } from './__fixtures__/rawTrees.js'

const flatten = (nodes: TreeNode[]): TreeNode[] => nodes.flatMap((node) => [node, ...flatten(node.children ?? [])])

describe('toFullTree', () => {
    describe('on iOS', () => {
        const full = toFullTree(IOS_RAW, 'ios')
        const all = flatten(full)

        it('starts at the app, without the elements that the agent wraps it in', () => {
            expect(full).toHaveLength(1)
            expect(full[0]).toMatchObject({ type: 'Application', label: 'Settings', name: 'Settings' })
            expect(all.map(({ type }) => type)).not.toContain('Any')
        })

        it('keeps the elements that the UI tree leaves out', () => {
            expect(all.map(({ type }) => type)).toEqual([
                'Application', 'Window', 'Other', 'NavigationBar', 'StaticText', 'CollectionView',
                'Cell', 'Button', 'StaticText', 'Image', 'Cell', 'Button', 'StaticText', 'Image', 'Cell', 'StaticText'
            ])
        })

        it('translates an element as mobilecli does for its UI tree', () => {
            const general = all.find(({ identifier }) => identifier === 'com.apple.settings.general')

            expect(general).toEqual({
                type: 'Button',
                label: 'General',
                name: 'com.apple.settings.general',
                identifier: 'com.apple.settings.general',
                // the frame of whole points around 16.33, 293.67, 370, 52, as XCUITest
                rect: { x: 16, y: 293, width: 371, height: 53 },
                children: expect.any(Array)
            })
        })

        it('takes the label as the name of an element without an identifier', () => {
            expect(all[4]).toEqual({ type: 'StaticText', label: 'Settings', name: 'Settings', rect: { x: 16, y: 119, width: 133, height: 40 } })
        })

        it('leaves out what an element does not have', () => {
            const window = all[1]

            expect(Object.keys(window).sort()).toEqual(['children', 'rect', 'type'])
        })

        it('says that an element above or left of the screen, or without a size, is not visible', () => {
            expect(all.find(({ label }) => label === 'Wi-Fi')).toMatchObject({ visible: false })
            expect(toFullTree({ elementType: 9, frame: { X: -10, Y: 20, Width: 50, Height: 50 } }, 'ios')[0].visible).toBe(false)
            expect(toFullTree({ elementType: 9, frame: { X: 10, Y: 20, Width: 0, Height: 50 } }, 'ios')[0].visible).toBe(false)
            expect(toFullTree({ elementType: 9, frame: { X: 10, Y: 20, Width: 50, Height: 50 } }, 'ios')[0]).not.toHaveProperty('visible')
        })

        it('has the states only when they are not the default', () => {
            const [node] = toFullTree({
                elementType: 49, enabled: false, selected: true, hasFocus: true, value: 'hello', placeholderValue: 'Email',
                frame: { X: 0, Y: 0, Width: 10, Height: 10 }
            }, 'ios')

            expect(node).toEqual({
                type: 'TextField', value: 'hello', placeholder: 'Email', enabled: false, selected: true, focused: true,
                rect: { x: 0, y: 0, width: 10, height: 10 }
            })
        })

        it('reports a switch that is on as checked', () => {
            const frame = { X: 0, Y: 0, Width: 10, Height: 10 }

            expect(toFullTree({ elementType: 40, value: '1', frame }, 'ios')[0].checked).toBe(true)
            expect(toFullTree({ elementType: 40, value: '0', frame }, 'ios')[0]).not.toHaveProperty('checked')
        })

        it('calls a type that it does not know Unknown, as the agent does', () => {
            expect(toFullTree({ elementType: 999, frame: { X: 0, Y: 0, Width: 1, Height: 1 } }, 'ios')[0].type).toBe('Unknown')
        })

        it('takes a tree that does not start with a wrapper as it is', () => {
            expect(toFullTree({ elementType: 2, label: 'App', frame: { X: 0, Y: 0, Width: 1, Height: 1 } }, 'ios')).toEqual([
                { type: 'Application', label: 'App', name: 'App', rect: { x: 0, y: 0, width: 1, height: 1 } }
            ])
        })

        it.each([undefined, null, 'text', []])('throws for a raw tree that is %j', (raw) => {
            expect(() => toFullTree(raw, 'ios')).toThrow('An XPath selector needs the full UI tree of the device')
        })
    })

    describe('on Android', () => {
        const full = toFullTree(ANDROID_RAW, 'android')
        const all = flatten(full)

        it('reads the JSON text that mobilecli sends, and the same as an object', () => {
            expect(toFullTree(ANDROID_RAW_HIERARCHY, 'android')).toEqual(full)
        })

        it('keeps the layouts that the UI tree leaves out', () => {
            expect(all.map(({ type }) => type)).toEqual([
                'android.widget.FrameLayout', 'android.widget.LinearLayout', 'android.widget.FrameLayout',
                'android.widget.TextView', 'android.widget.EditText', 'android.widget.EditText',
                'android.view.ViewGroup', 'android.widget.TextView'
            ])
        })

        it('leaves out what the user can not see, with everything below it, as UiAutomator2 does', () => {
            expect(all.some(({ label }) => label === 'footer')).toBe(false)
            expect(all.some(({ label }) => label === 'hidden')).toBe(false)
            expect(all.some(({ text }) => text === 'Version 1.0')).toBe(false)
            expect(toFullTree({ hierarchy: [{ class: 'a', visible: false }] }, 'android')).toEqual([])
        })

        it('keeps the place of an element among all children of its parent, also those that the user can not see', () => {
            const content = all[2]

            // the element that is left out was the second child
            expect(content.children!.map(getSiblingIndex)).toEqual([0, 2, 3, 4])
            expect(getSiblingIndex(full[0])).toBe(0)
        })

        it('has no such place for an element on iOS, where nothing is left out', () => {
            expect(getSiblingIndex(toFullTree(IOS_RAW, 'ios')[0])).toBeUndefined()
        })

        it('translates an element as mobilecli does for its UI tree', () => {
            expect(all.find(({ label }) => label === 'password')).toEqual({
                type: 'android.widget.EditText',
                text: '',
                placeholder: 'Password',
                label: 'password',
                identifier: 'com.example.app:id/password',
                rect: { x: 48, y: 540, width: 984, height: 144 },
                clickable: true,
                focusable: true,
                password: true,
                package: 'com.example.app'
            })
        })

        it('has the text of a field that can be edited as its value, and the place of a slider', () => {
            const rect = { x: 0, y: 0, width: 10, height: 10 }

            expect(toFullTree({ hierarchy: [{ class: 'a', text: 'typed', editable: true, rect }] }, 'android')[0].value).toBe('typed')
            expect(toFullTree({ hierarchy: [{ class: 'a', text: 'shown', rect }] }, 'android')[0]).not.toHaveProperty('value')
            expect(toFullTree({ hierarchy: [{ class: 'a', range: { min: 0, max: 100, current: 50 }, rect }] }, 'android')[0].value).toBe('50')
            expect(toFullTree({ hierarchy: [{ class: 'a', range: { min: 0, max: 1, current: 0.75 }, rect }] }, 'android')[0].value).toBe('0.75')
        })

        it('has the states only when they are not the default', () => {
            const [node] = toFullTree({
                hierarchy: [{
                    class: '', enabled: false, focused: true, checked: true, checkable: true, selected: true,
                    'long-clickable': true, scrollable: true
                }]
            }, 'android')

            expect(node).toEqual({
                // mobilecli calls an element without a class "text"
                type: 'text', text: '', rect: { x: 0, y: 0, width: 0, height: 0 },
                enabled: false, focused: true, checked: true, checkable: true, selected: true, longClickable: true, scrollable: true
            })
        })

        it.each([
            ['the XML of uiautomator dump', '<?xml version="1.0"?><hierarchy rotation="0"></hierarchy>'],
            ['nothing', undefined],
            ['an object without a hierarchy', { elements: [] }]
        ])('throws for %s', (_name, raw) => {
            expect(() => toFullTree(raw, 'android')).toThrow('It does so when its agent on the Android device does not answer and it falls back to "uiautomator dump".')
        })
    })
})

describe('getFullTree', () => {
    it('gives the full tree that was kept with a UI tree', () => {
        const tree: TreeNode[] = []
        const look = { full: toFullTree(IOS_RAW, 'ios'), screen: { width: 402, height: 874 } }

        setFullTree(tree, look)

        expect(getFullTree(tree)).toBe(look)
        expect(getFullTree([])).toBeUndefined()
    })
})
