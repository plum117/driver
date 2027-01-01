/**
 * `rawData` of `device.dump.ui` with `format: "raw"`: the screens of
 * `trees.ts` as the device gives them, with the elements that mobilecli
 * leaves out of its UI tree.
 */

const ios = (elementType: number, frame: [number, number, number, number], fields: Record<string, unknown> = {}, children: unknown[] = []) => ({
    displayID: 1,
    elementType,
    enabled: true,
    frame: { X: frame[0], Y: frame[1], Width: frame[2], Height: frame[3] },
    hasFocus: false,
    horizontalSizeClass: 0,
    identifier: '',
    label: '',
    selected: false,
    title: '',
    verticalSizeClass: 0,
    windowContextID: 1,
    ...fields,
    ...(children.length > 0 ? { children } : {})
})

const SCREEN: [number, number, number, number] = [0, 0, 402, 874]

/**
 * The Settings app of `IOS_TREE`. The types are numbers: 2 is the app, 4 a
 * window, 1 `Other`, 21 a navigation bar, 32 a collection view, 75 a cell,
 * 9 a button, 48 a static text and 43 an image.
 */
export const IOS_RAW = {
    ...ios(0, [0, 0, 0, 0]),
    children: [
        ios(2, SCREEN, { label: 'Settings' }, [
            ios(4, SCREEN, {}, [
                ios(1, SCREEN, {}, [
                    ios(21, [0, 62, 402, 106], { identifier: 'Settings' }, [
                        ios(48, [16, 119, 133, 40], { label: 'Settings' })
                    ]),
                    ios(32, SCREEN, { identifier: 'com.apple.settings.sidebar.collectionView' }, [
                        ios(75, [16, 293, 370, 52], {}, [
                            // frames are not always whole points
                            ios(9, [16.333334, 293.66666, 370, 52], { identifier: 'com.apple.settings.general', label: 'General' }, [
                                ios(48, [30, 305, 101, 28], { label: 'General' }),
                                ios(43, [360, 313, 7, 12], { identifier: 'chevron.forward' })
                            ])
                        ]),
                        ios(75, [16, 345, 370, 52], {}, [
                            ios(9, [16, 345, 370, 52], { identifier: 'com.apple.settings.accessibility', label: 'Accessibility' }, [
                                ios(48, [30, 357, 136, 28], { label: 'Accessibility' }),
                                ios(43, [360, 365, 7, 12], { identifier: 'chevron.forward' })
                            ])
                        ]),
                        // scrolled away above the screen
                        ios(75, [16, -60, 370, 52], {}, [
                            ios(48, [30, -48, 90, 28], { label: 'Wi-Fi' })
                        ])
                    ])
                ])
            ])
        ]),
        // the status bar, which was not asked for
        ios(0, [0, 0, 0, 0])
    ]
}

const android = (className: string, rect: [number, number, number, number], fields: Record<string, unknown> = {}, children: unknown[] = []) => ({
    class: className,
    text: '',
    hint: '',
    'content-desc': '',
    'resource-id': '',
    focused: false,
    enabled: true,
    checked: false,
    checkable: false,
    clickable: false,
    selected: false,
    focusable: false,
    'long-clickable': false,
    password: false,
    scrollable: false,
    package: 'com.example.app',
    visible: true,
    rect: { x: rect[0], y: rect[1], width: rect[2], height: rect[3] },
    range: null,
    editable: false,
    'pane-title': '',
    ...fields,
    children
})

const WINDOW: [number, number, number, number] = [0, 0, 1080, 2424]

/**
 * the login screen of `ANDROID_TREE`, as an object. mobilecli sends it as a
 * JSON text, see `ANDROID_RAW`.
 */
export const ANDROID_RAW_HIERARCHY = {
    hierarchy: [
        android('android.widget.FrameLayout', WINDOW, {}, [
            android('android.widget.LinearLayout', WINDOW, {}, [
                android('android.widget.FrameLayout', WINDOW, { 'resource-id': 'android:id/content' }, [
                    android('android.widget.TextView', [48, 200, 984, 96], { text: 'Login', 'resource-id': 'com.example.app:id/title' }),
                    // covered by the title: the user can not see it, and it still counts for the index of the fields
                    android('android.view.View', [48, 200, 984, 96], { 'content-desc': 'hidden', visible: false }),
                    android('android.widget.EditText', [48, 360, 984, 144], {
                        'content-desc': 'username', hint: 'Username', 'resource-id': 'com.example.app:id/username',
                        clickable: true, focusable: true, editable: true
                    }),
                    android('android.widget.EditText', [48, 540, 984, 144], {
                        'content-desc': 'password', hint: 'Password', 'resource-id': 'com.example.app:id/password',
                        clickable: true, focusable: true, editable: true, password: true
                    }),
                    android('android.view.ViewGroup', [48, 760, 984, 144], {
                        'content-desc': 'login', 'resource-id': 'com.example.app:id/login', clickable: true
                    }, [
                        android('android.widget.TextView', [420, 800, 240, 64], { text: 'Log in' })
                    ]),
                    // below the screen: the user can not see it
                    android('android.view.ViewGroup', [48, 2424, 984, 0], { 'content-desc': 'footer', visible: false }, [
                        android('android.widget.TextView', [48, 2424, 984, 0], { text: 'Version 1.0', visible: false })
                    ])
                ])
            ])
        ])
    ]
}

export const ANDROID_RAW = JSON.stringify(ANDROID_RAW_HIERARCHY)
