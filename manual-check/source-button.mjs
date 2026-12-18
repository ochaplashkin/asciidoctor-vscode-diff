// Manual browser check of the preview-first chrome: renders a real preview
// with `asciidoc.preview.openInPreview` enabled, loads the real preview client
// scripts and verifies the in-page "View Source Code" action, including that it
// is aligned through `asciidoc.preview.sourceButtonPosition` and stays visible
// and clickable after scrolling.
//
// Run from the repository root after `npm run build && npm run build-test`:
//   node manual-check/source-button.mjs
import { mkdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import * as path from 'node:path'
import { chromium } from 'playwright'

const require = createRequire(import.meta.url)
const { convertForPreview, resolveWebviewResources } = require(
  '../build/src/features/preview/previewConversion.js',
)
const { previewRequest, fakeHost, fileUri } = require(
  '../build/src/test/unit/previewFixtures.js',
)

const ORIGIN = 'http://127.0.0.1:48124'
const repo = process.cwd()
await mkdir(path.join(repo, 'manual-check', 'screens'), { recursive: true })

const sections = Array.from(
  { length: 12 },
  (_, index) => `== Section ${index + 1}

Paragraph ${index + 1} gives the document enough height to scroll.`,
).join('\n\n')

const doc = `= Preview-first mode
:description: A rendered document that shows the source action

== Introduction

The document opens as a rendered page when **Open Files in Preview Mode** is on.

* The source editor is not opened.
* A **View Source Code** action is available at the top.

${sections}
`

const vscodeApiStub = `<script>window.__messages=[];window.acquireVsCodeApi=function(){return{getState:function(){return{}},setState:function(){},postMessage:function(message){window.__messages.push(message)}}};</script>
<style>
/* The webview provides the VS Code theme variables; mirror them for the
 * standalone screenshot. */
:root {
  --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe WPC", "Segoe UI", sans-serif;
  --vscode-editor-background: #ffffff;
  --vscode-button-background: #0078d4;
  --vscode-button-foreground: #ffffff;
  --vscode-button-secondaryBackground: #e5e5e5;
  --vscode-button-secondaryForeground: #3b3b3b;
  --vscode-button-secondaryHoverBackground: #cccccc;
  --vscode-panel-border: rgba(128, 128, 128, 0.35);
  --vscode-focusBorder: #0090f1;
  --vscode-textLink-foreground: #006ab1;
  --vscode-textLink-activeForeground: #005a9e;
}
body { background: var(--vscode-editor-background); }
</style>`

async function buildPage(request) {
  const result = await convertForPreview(request, fakeHost({}).host)
  return resolveWebviewResources(
    result.html,
    result.resources,
    (resource) => `${ORIGIN}${resource.path}`,
  )
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/gi, '')
    .replace('<head>', `<head>${vscodeApiStub}`)
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 900, height: 700 } })
const errors = []

await context.route(`${ORIGIN}/**`, async (route) => {
  const url = new URL(route.request().url())
  const relative = url.pathname.replace(/^\/extension/, '')
  const file = path.join(repo, decodeURIComponent(relative))
  try {
    const body = await readFile(file)
    const type = file.endsWith('.js') || file.endsWith('.mjs')
      ? 'text/javascript'
      : file.endsWith('.css')
        ? 'text/css'
        : 'application/octet-stream'
    await route.fulfill({ status: 200, contentType: type, body })
  } catch {
    await route.fulfill({ status: 404, body: '' })
  }
})

const problems = []
const results = []

async function inspect(position) {
  const base = previewRequest(doc)
  const request = {
    ...base,
    contributions: {
      previewScripts: [fileUri('/extension/dist/index.js')],
      previewStyles: [
        fileUri('/extension/media/editor-selection.css'),
        fileUri('/extension/media/preview-chrome.css'),
      ],
    },
    config: {
      ...base.config,
      openInPreview: true,
      sourceButtonPosition: position,
    },
    strings: {
      ...base.strings,
      preview: {
        ...base.strings.preview,
        viewSourceCode: 'View Source Code',
      },
    },
  }

  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(String(error)))
  await page.setContent(await buildPage(request), { waitUntil: 'load' })
  await page.waitForSelector('#preview-source-bar', { timeout: 5000 })

  const readButton = () =>
    page.evaluate(() => {
      const bar = document.getElementById('preview-source-bar')
      const button = bar?.querySelector('button')
      const barRect = bar?.getBoundingClientRect()
      const buttonRect = button?.getBoundingClientRect()
      return {
        firstChild: document.body.firstElementChild?.id,
        label: button?.textContent,
        barPosition: bar ? getComputedStyle(bar).position : undefined,
        barBackground: bar ? getComputedStyle(bar).backgroundColor : undefined,
        buttonLeft: buttonRect?.left,
        buttonRight: buttonRect?.right,
        buttonTop: buttonRect?.top,
        buttonBottom: buttonRect?.bottom,
        scrollY: window.scrollY,
        viewportHeight: window.innerHeight,
      }
    })

  const before = await readButton()
  await page.screenshot({
    path: path.join(repo, 'manual-check', 'screens', `source-button-${position}.png`),
  })

  await page.evaluate(() => window.scrollTo(0, 800))
  await page.waitForFunction(() => window.scrollY > 0)
  const afterScroll = await readButton()
  await page.screenshot({
    path: path.join(
      repo,
      'manual-check',
      'screens',
      `source-button-${position}-scrolled.png`,
    ),
  })

  await page.click('#preview-source-bar button')
  const messages = await page.evaluate(() => window.__messages)

  const prefix = `${position}: `
  if (before.firstChild !== 'preview-source-bar') {
    problems.push(`${prefix}the bar is not the first element of the page`)
  }
  if (before.label?.trim() !== 'View Source Code') {
    problems.push(`${prefix}unexpected label: ${before.label}`)
  }
  if (before.barPosition !== 'sticky') {
    problems.push(`${prefix}the bar is not sticky: ${before.barPosition}`)
  }
  if (!(before.buttonTop >= 0 && before.buttonTop < 100)) {
    problems.push(`${prefix}the bar is not at the top: ${before.buttonTop}`)
  }
  if (position === 'left' && !(before.buttonLeft < 100)) {
    problems.push(`${prefix}the action is not on the left: ${before.buttonLeft}`)
  }
  if (position === 'right' && !(before.buttonRight > 700)) {
    problems.push(`${prefix}the action is not on the right: ${before.buttonRight}`)
  }
  if (afterScroll.scrollY === 0) {
    problems.push(`${prefix}the page did not scroll`)
  }
  if (
    !(afterScroll.buttonTop >= 0 && afterScroll.buttonBottom <= afterScroll.viewportHeight)
  ) {
    problems.push(
      `${prefix}the action is not visible after scrolling: ${JSON.stringify(afterScroll)}`,
    )
  }
  if (!messages.some((message) => message.type === 'showSource')) {
    problems.push(
      `${prefix}the click after scrolling did not post a showSource message: ${JSON.stringify(messages)}`,
    )
  }
  if (pageErrors.length > 0) {
    problems.push(`${prefix}page errors: ${pageErrors.join(' | ')}`)
  }
  errors.push(...pageErrors)

  results.push({ position, before, afterScroll, messages })
  await page.close()
}

try {
  await inspect('left')
  await inspect('right')
} finally {
  await browser.close()
}

console.log(JSON.stringify({ results, errors, problems }, null, 2))
if (problems.length > 0) {
  process.exit(1)
}
