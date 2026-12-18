import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as path from 'node:path'
import { describe, test } from 'node:test'

const chromeCss = readFileSync(
  path.join(process.cwd(), 'media', 'preview-chrome.css'),
  'utf8',
)

function sourceBarRule(): string {
  const match = chromeCss.match(/\.preview-source-bar\s*\{([^}]*)\}/s)
  assert.ok(match, 'no .preview-source-bar rule in preview-chrome.css')
  return match[1]
}

describe('preview chrome stylesheet', () => {
  test('keeps the source action visible while scrolling', () => {
    const rule = sourceBarRule()
    assert.match(rule, /position:\s*sticky/)
    assert.match(rule, /top:\s*0/)
    assert.match(rule, /z-index:\s*\d+/)
    // Text scrolling under the bar must not show through the action.
    assert.match(rule, /background-color:/)
  })

  test('aligns the source action left by default and right when configured', () => {
    assert.match(sourceBarRule(), /justify-content:\s*flex-start/)
    assert.match(
      chromeCss,
      /\.preview-source-bar\[data-position="right"\]\s*\{[^}]*justify-content:\s*flex-end/s,
    )
  })
})
