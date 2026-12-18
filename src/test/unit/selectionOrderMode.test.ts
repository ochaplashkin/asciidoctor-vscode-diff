import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  DEFAULT_SELECTION_ORDER,
  isSelectionOrder,
  SELECTION_ORDERS,
} from '../../features/diff/selectionOrderMode.js'

describe('isSelectionOrder', () => {
  test('accepts every order declared for the setting', () => {
    for (const order of SELECTION_ORDERS) {
      assert.equal(isSelectionOrder(order), true)
    }
  })

  test('uses newFirst as the default order', () => {
    assert.equal(DEFAULT_SELECTION_ORDER, 'newFirst')
  })

  test('rejects unknown, empty and non-string values', () => {
    assert.equal(isSelectionOrder('leftFirst'), false)
    assert.equal(isSelectionOrder(''), false)
    assert.equal(isSelectionOrder(undefined), false)
    assert.equal(isSelectionOrder(true), false)
    assert.equal(isSelectionOrder(1), false)
  })
})
