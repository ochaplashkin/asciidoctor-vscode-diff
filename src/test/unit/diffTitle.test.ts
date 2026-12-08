import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  DIFF_TAB_TITLE_SIDE_MAX_LENGTH,
  diffTabTitles,
  diffTitles,
} from '../../features/diff/diffTitle.js'

describe('diffTitles', () => {
  test('uses the basenames when they differ', () => {
    const titles = diffTitles('/docs/guide.adoc', '/docs/reference.adoc')
    assert.equal(titles.left, 'guide.adoc')
    assert.equal(titles.right, 'reference.adoc')
    assert.equal(titles.leftFullPath, '/docs/guide.adoc')
    assert.equal(titles.rightFullPath, '/docs/reference.adoc')
  })

  test('adds the parent directory when the basenames collide', () => {
    const titles = diffTitles(
      '/workspace/v1/index.adoc',
      '/workspace/v2/index.adoc',
    )
    assert.equal(titles.left, 'v1/index.adoc')
    assert.equal(titles.right, 'v2/index.adoc')
  })

  test('falls back to the full paths when the parents are named the same', () => {
    const titles = diffTitles(
      '/workspace/a/docs/index.adoc',
      '/workspace/b/docs/index.adoc',
    )
    assert.equal(titles.left, '/workspace/a/docs/index.adoc')
    assert.equal(titles.right, '/workspace/b/docs/index.adoc')
  })
})

describe('diffTabTitles', () => {
  test('keeps short labels unchanged', () => {
    const titles = diffTabTitles(
      '/workspace/v1/index.adoc',
      '/workspace/v2/index.adoc',
    )
    assert.equal(titles.left, 'v1/index.adoc')
    assert.equal(titles.right, 'v2/index.adoc')
  })

  test('uses the distinguishing suffix for long paths instead of the full path', () => {
    const titles = diffTabTitles(
      '/very/long/prefix/a/docs/index.adoc',
      '/very/long/prefix/b/docs/index.adoc',
    )
    assert.equal(titles.left, '…/a/…/index.adoc')
    assert.equal(titles.right, '…/b/…/index.adoc')
    assert.ok(titles.left.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH)
    assert.ok(titles.right.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH)
  })

  test('shortens long basenames while keeping them distinct', () => {
    const titles = diffTabTitles(
      '/docs/old-document-with-a-very-long-name.adoc',
      '/docs/new-document-with-a-very-long-name.adoc',
    )
    assert.ok(titles.left.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH)
    assert.ok(titles.right.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH)
    assert.ok(titles.left.includes('…'))
    assert.notEqual(titles.left, titles.right)
  })

  test('keeps the distinguishing part of a directory with a long common prefix', () => {
    const titles = diffTabTitles(
      '/home/user/projects/client-alpha/docs/guides/versions/2026-01-01/index.adoc',
      '/home/user/projects/client-beta/docs/guides/versions/2026-01-01/index.adoc',
    )
    assert.ok(titles.left.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH)
    assert.ok(titles.right.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH)
    assert.notEqual(titles.left, titles.right)
  })

  test('bounds both labels when one path is a suffix of the other', () => {
    const titles = diffTabTitles(
      '/workspace/docs/index.adoc',
      '/docs/index.adoc',
    )
    assert.ok(titles.left.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH)
    assert.ok(titles.right.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH)
    assert.notEqual(titles.left, titles.right)
  })
})
