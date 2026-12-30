import { readFileSync, writeFileSync } from 'node:fs'

/**
 * Writes what the docs take from `src/support.ts`:
 * - `docs/support.json`, which webdriver.io reads for the line about the
 *   Mobilecli engine on its API pages
 * - the table of supported commands in `docs/commands.md`
 * With `--check` it writes nothing and fails when a file is out of date.
 * It reads the built `dist/support.js`: build first.
 */
const SUPPORT_JSON = new URL('../docs/support.json', import.meta.url)
const COMMANDS_PAGE = new URL('../docs/commands.md', import.meta.url)
const TABLE_START = '<!-- supported-commands:start, generated from src/support.ts with "pnpm run docs:generate" -->'
const TABLE_END = '<!-- supported-commands:end -->'

const WEBSITE = 'https://webdriver.io'
const PAGES_URL = '/docs/mobile-testing/mobilecli'
const PROTOCOL_SCOPES = ['webdriver', 'appium']

/**
 * The notes link to pages on webdriver.io. In this repo a link to a page of
 * `docs/` is a link to its file, and the other links need the host.
 */
function toRepoLinks (markdown) {
    return markdown
        .replace(new RegExp(`\\]\\(${PAGES_URL}/([\\w-]+)(#[\\w-]+)?\\)`, 'g'), (_match, page, anchor = '') => `](./${page}.md${anchor})`)
        .replace(new RegExp(`\\]\\(${PAGES_URL}(#[\\w-]+)?\\)`, 'g'), (_match, anchor = '') => `](./mobilecli.md${anchor})`)
        .replace(/\]\(\/docs\//g, `](${WEBSITE}/docs/`)
}

/**
 * a GFM table cell: a pipe is escaped, unless the note escaped it already,
 * and line breaks are not allowed
 */
const cell = (value = '') => value.replace(/\\?\|/g, '\\|').replace(/\r?\n/g, ' ').trim()

function renderTable ({ SUPPORTED_COMMANDS }) {
    const rows = SUPPORTED_COMMANDS.map(({ scope, command, usage, note }) => {
        const shown = usage ?? (scope === 'element' ? `$(selector).${command}()` : `browser.${command}()`)
        const link = PROTOCOL_SCOPES.includes(scope)
            ? `${WEBSITE}/docs/api/${scope}#${command.toLowerCase()}`
            : `${WEBSITE}/docs/api/${scope}/${command}`
        return `| [\`${shown}\`](${link}) | ${cell(toRepoLinks(note ?? ''))} |`
    })
    return ['| Command | Notes |', '|---|---|', ...rows].join('\n')
}

function renderPage (page, table) {
    const start = page.indexOf(TABLE_START)
    const end = page.indexOf(TABLE_END)
    if (start === -1 || end < start) {
        throw new Error(`docs/commands.md needs the lines "${TABLE_START}" and "${TABLE_END}"`)
    }
    return `${page.slice(0, start)}${TABLE_START}\n\n${table}\n\n${page.slice(end)}`
}

const support = await import('../dist/support.js')
const page = readFileSync(COMMANDS_PAGE, 'utf8')
const files = [
    [SUPPORT_JSON, JSON.stringify({
        SUPPORTED_PROTOCOL_COMMANDS: support.SUPPORTED_PROTOCOL_COMMANDS,
        PROTOCOL_COMMAND_NOTES: support.PROTOCOL_COMMAND_NOTES,
        SUPPORTED_COMMANDS: support.SUPPORTED_COMMANDS
    }, null, 4) + '\n'],
    [COMMANDS_PAGE, renderPage(page, renderTable(support))]
]

const isCheck = process.argv.includes('--check')
const outdated = files.filter(([file, content]) => {
    let current
    try {
        current = readFileSync(file, 'utf8')
    } catch {
        // not written yet
    }
    return current !== content
})
if (isCheck && outdated.length) {
    console.error(`Out of date with src/support.ts: ${outdated.map(([file]) => file.pathname.split('/').slice(-2).join('/')).join(', ')}. Run "pnpm run docs:generate".`)
    process.exit(1)
}
for (const [file, content] of outdated) {
    writeFileSync(file, content)
    console.log(`Wrote ${file.pathname}`)
}
