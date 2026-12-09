import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { findPathPairs } from '../../../preview-src/path-pair-icons.js'

function pairs(text: string): string[] {
  return findPathPairs(text).map((match) => match.pair)
}

describe('findPathPairs', () => {
  test('finds a relative AsciiDoc pair in a sentence', () => {
    const text = 'See docs/v1/index.adoc:docs/v2/index.adoc for details'
    assert.deepEqual(pairs(text), ['docs/v1/index.adoc:docs/v2/index.adoc'])
    const [match] = findPathPairs(text)
    assert.equal(
      text.slice(match.start, match.end),
      'docs/v1/index.adoc:docs/v2/index.adoc',
    )
  })

  test('finds Windows drive paths without splitting on the drive colon', () => {
    assert.deepEqual(
      pairs('C:\\docs\\v1\\index.adoc:D:\\docs\\v2\\index.adoc'),
      ['C:\\docs\\v1\\index.adoc:D:\\docs\\v2\\index.adoc'],
    )
  })

  test('finds absolute and home-relative paths', () => {
    assert.deepEqual(pairs('/docs/old.adoc:~/docs/new.adoc'), [
      '/docs/old.adoc:~/docs/new.adoc',
    ])
  })

  test('accepts spaces around the separator and the => alias', () => {
    assert.deepEqual(pairs('old.adoc : new.adoc'), ['old.adoc : new.adoc'])
    assert.deepEqual(pairs('old.adoc => new.adoc'), ['old.adoc => new.adoc'])
  })

  test('finds several pairs in one text', () => {
    assert.deepEqual(pairs('a.adoc:b.adoc and c.adoc:d.adoc'), [
      'a.adoc:b.adoc',
      'c.adoc:d.adoc',
    ])
  })

  test('stops at trailing sentence punctuation', () => {
    assert.deepEqual(pairs('Compare a.adoc:b.adoc.'), ['a.adoc:b.adoc'])
  })

  test('keeps a pair separated by parentheses', () => {
    assert.deepEqual(pairs('(a.adoc:b.adoc)'), ['a.adoc:b.adoc'])
  })

  test('is case-insensitive about the AsciiDoc extension', () => {
    assert.deepEqual(pairs('OLD.ADOC:NEW.Adoc'), ['OLD.ADOC:NEW.Adoc'])
  })

  test('ignores URLs, times and non-AsciiDoc files', () => {
    assert.deepEqual(pairs('https://example.com/a.adoc:b.adoc'), [])
    assert.deepEqual(pairs('file:///a.adoc:b.adoc'), [])
    assert.deepEqual(pairs('time 12:30 and ratio 1:2'), [])
    assert.deepEqual(pairs('a.txt:b.txt'), [])
    assert.deepEqual(pairs('foo:bar.adoc'), [])
  })

  test('ignores a third path side', () => {
    assert.deepEqual(pairs('a.adoc:b.adoc:c.adoc'), [])
  })

  test('only recognizes the configured separators', () => {
    assert.deepEqual(pairs('a.adoc:b.adoc'), ['a.adoc:b.adoc'])
    assert.deepEqual(findPathPairs('a.adoc=>b.adoc', [':']), [])
    assert.deepEqual(findPathPairs('a.adoc:b.adoc', ['=>']), [])
    assert.deepEqual(pairs('a.adoc=>b.adoc'), ['a.adoc=>b.adoc'])
    assert.deepEqual(findPathPairs('a.adoc=>b.adoc', ['=>']), [
      {
        start: 0,
        end: 14,
        text: 'a.adoc=>b.adoc',
        pair: 'a.adoc=>b.adoc',
      },
    ])
    assert.deepEqual(findPathPairs('a.adoc:b.adoc', []), [])
  })

  test('normalizes the rendered arrow for the command', () => {
    const [match] = findPathPairs('a.adoc⇒b.adoc', ['=>'])
    assert.equal(match.text, 'a.adoc⇒b.adoc')
    assert.equal(match.pair, 'a.adoc=>b.adoc')
    assert.deepEqual(findPathPairs('a.adoc⇒b.adoc', [':']), [])
  })
})
