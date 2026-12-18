import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { normalizeSourceButtonPosition } from '../../../preview-src/source-button.js'

describe('source button position', () => {
  test('uses the left edge by default', () => {
    assert.equal(normalizeSourceButtonPosition(undefined), 'left')
    assert.equal(normalizeSourceButtonPosition(''), 'left')
  })

  test('accepts the right edge', () => {
    assert.equal(normalizeSourceButtonPosition('right'), 'right')
  })

  test('falls back to the left edge for unknown values', () => {
    for (const value of ['center', 'RIGHT', 'top', 42, null, {}]) {
      assert.equal(normalizeSourceButtonPosition(value), 'left')
    }
  })
})
