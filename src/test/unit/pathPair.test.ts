import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  failureMessage,
  normalizeClipboardText,
  type PathPairFailure,
  parsePathPair,
  quotePathForInput,
  selectionForFailure,
  truncateMiddle,
} from '../../features/diff/pathPair.js'

function parseOk(input: string) {
  const result = parsePathPair(input)
  if (!result.ok) {
    assert.fail(`expected "${input}" to parse, got ${result.error}`)
  }
  return result.pair
}

describe('parsePathPair', () => {
  test('splits a plain pair on the first colon', () => {
    const pair = parseOk('a.adoc:b.adoc')
    assert.equal(pair.left.raw, 'a.adoc')
    assert.equal(pair.right.raw, 'b.adoc')
    assert.equal(pair.separator, ':')
  })

  test('accepts => as a separator', () => {
    const pair = parseOk('a.adoc => b.adoc')
    assert.equal(pair.left.raw, 'a.adoc')
    assert.equal(pair.right.raw, 'b.adoc')
    assert.equal(pair.separator, '=>')
  })

  test('trims spaces around the separator', () => {
    const pair = parseOk('docs/v1/index.adoc : docs/v2/index.adoc')
    assert.equal(pair.left.raw, 'docs/v1/index.adoc')
    assert.equal(pair.right.raw, 'docs/v2/index.adoc')
  })

  test('keeps spaces inside a path', () => {
    const pair = parseOk('my file.adoc:other file.adoc')
    assert.equal(pair.left.raw, 'my file.adoc')
    assert.equal(pair.right.raw, 'other file.adoc')
  })

  test('does not split after a Windows drive colon', () => {
    for (const input of [
      'C:\\v1\\index.adoc:D:\\v2\\index.adoc',
      'C:/v1/index.adoc:D:/v2/index.adoc',
    ]) {
      const pair = parseOk(input)
      assert.equal(pair.separator, ':')
      assert.match(pair.left.raw, /^C:[/\\]v1/)
      assert.match(pair.right.raw, /^D:[/\\]v2/)
    }
  })

  test('does not split a UNC path', () => {
    const pair = parseOk('\\\\server\\share\\a.adoc:\\\\server\\share\\b.adoc')
    assert.equal(pair.left.raw, '\\\\server\\share\\a.adoc')
    assert.equal(pair.right.raw, '\\\\server\\share\\b.adoc')
  })

  test('does not split a URI scheme', () => {
    const file = parseOk('file:///a.adoc:file:///b.adoc')
    assert.equal(file.left.raw, 'file:///a.adoc')
    assert.equal(file.right.raw, 'file:///b.adoc')

    const vfs = parseOk('vscode-vfs://x/a.adoc:vscode-vfs://x/b.adoc')
    assert.equal(vfs.left.raw, 'vscode-vfs://x/a.adoc')
    assert.equal(vfs.right.raw, 'vscode-vfs://x/b.adoc')
  })

  test('supports home-relative paths', () => {
    const pair = parseOk('~/a.adoc:~/b.adoc')
    assert.equal(pair.left.raw, '~/a.adoc')
    assert.equal(pair.right.raw, '~/b.adoc')
  })

  test('honors quoted sides containing separators', () => {
    const pair = parseOk('"notes:2024.adoc":"notes:2025.adoc"')
    assert.equal(pair.left.raw, 'notes:2024.adoc')
    assert.equal(pair.right.raw, 'notes:2025.adoc')

    const mixed = parseOk('"a => b":c')
    assert.equal(mixed.left.raw, 'a => b')
    assert.equal(mixed.right.raw, 'c')
  })

  test('reports an unterminated quote', () => {
    assert.deepEqual(parsePathPair('"a.adoc'), {
      ok: false,
      error: 'unterminatedQuote',
      side: 'left',
    })
  })

  test('reports an ambiguous unquoted right side', () => {
    assert.deepEqual(parsePathPair('a:b:c'), {
      ok: false,
      error: 'ambiguous',
      side: 'right',
    })
  })

  test('reports empty sides', () => {
    assert.deepEqual(parsePathPair('a.adoc:'), {
      ok: false,
      error: 'emptySide',
      side: 'right',
    })
    assert.deepEqual(parsePathPair(':b'), {
      ok: false,
      error: 'emptySide',
      side: 'left',
    })
  })

  test('reports a missing separator', () => {
    assert.deepEqual(parsePathPair('a.adoc'), {
      ok: false,
      error: 'missingSeparator',
      side: 'left',
    })
  })

  test('reports empty input', () => {
    assert.deepEqual(parsePathPair(''), { ok: false, error: 'empty' })
    assert.deepEqual(parsePathPair('   '), { ok: false, error: 'empty' })
    assert.deepEqual(parsePathPair('""'), { ok: false, error: 'empty' })
  })

  test('reports overly long input', () => {
    assert.deepEqual(parsePathPair('a'.repeat(4097)), {
      ok: false,
      error: 'tooLong',
    })
  })

  test('computes side offsets including quotes', () => {
    const plain = parseOk('docs/a.adoc : docs/b.adoc')
    assert.deepEqual([plain.left.start, plain.left.end], [0, 11])
    assert.deepEqual([plain.right.start, plain.right.end], [14, 25])

    const quoted = parseOk('"a:b":"c:d"')
    assert.deepEqual([quoted.left.start, quoted.left.end], [0, 5])
    assert.deepEqual([quoted.right.start, quoted.right.end], [6, 11])
  })
})

describe('normalizeClipboardText', () => {
  test('keeps a single valid pair', () => {
    assert.equal(normalizeClipboardText('a:b'), 'a:b')
  })

  test('appends a colon to a single path', () => {
    assert.equal(normalizeClipboardText('a'), 'a:')
  })

  test('joins two lines', () => {
    assert.equal(normalizeClipboardText('a\nb'), 'a:b')
    assert.equal(normalizeClipboardText('a\r\nb'), 'a:b')
  })

  test('strips list bullets from two lines', () => {
    assert.equal(normalizeClipboardText('- a\n* b'), 'a:b')
  })

  test('strips a fenced code block', () => {
    assert.equal(normalizeClipboardText('```\na:b\n```'), 'a:b')
    assert.equal(normalizeClipboardText('~~~\na:b\n~~~'), 'a:b')
  })

  test('strips inline backticks', () => {
    assert.equal(normalizeClipboardText('`a:b`'), 'a:b')
  })

  test('returns an empty string for empty input', () => {
    assert.equal(normalizeClipboardText(''), '')
    assert.equal(normalizeClipboardText('   '), '')
  })
})

describe('failureMessage', () => {
  const cases: Array<
    [PathPairFailure, string, readonly (string | number)[], 'error' | 'info']
  > = [
    [
      { kind: 'parse', code: 'empty' },
      'diff.paths.missingSeparator',
      [],
      'error',
    ],
    [
      { kind: 'parse', code: 'missingSeparator' },
      'diff.paths.missingSeparator',
      [],
      'error',
    ],
    [{ kind: 'parse', code: 'emptySide' }, 'diff.paths.emptySide', [], 'error'],
    [{ kind: 'parse', code: 'ambiguous' }, 'diff.paths.ambiguous', [], 'error'],
    [{ kind: 'parse', code: 'tooLong' }, 'diff.paths.tooLong', [], 'error'],
    [
      { kind: 'parse', code: 'unterminatedQuote' },
      'diff.paths.unterminatedQuote',
      [],
      'error',
    ],
    [
      { kind: 'parse', code: 'unexpectedCharacters' },
      'diff.paths.invalidPair',
      [],
      'error',
    ],
    [
      { kind: 'notFound', side: 'left', raw: ['x.adoc'] },
      'diff.paths.notFound',
      ['x.adoc'],
      'error',
    ],
    [
      { kind: 'notFound', side: 'both', raw: ['x.adoc', 'y.adoc'] },
      'diff.paths.notFoundBoth',
      ['x.adoc', 'y.adoc'],
      'error',
    ],
    [
      { kind: 'notFile', side: 'left', raw: 'dir' },
      'diff.paths.notFile',
      ['dir'],
      'error',
    ],
    [
      { kind: 'unreadable', side: 'left', raw: 'x.adoc', detail: 'boom' },
      'diff.paths.unreadable',
      ['x.adoc', 'boom'],
      'error',
    ],
    [{ kind: 'sameFile' }, 'diff.sameFile', [], 'error'],
    [
      { kind: 'notAsciidoc', side: 'right', raw: 'x.txt' },
      'diff.paths.notAsciidoc',
      ['x.txt'],
      'error',
    ],
    [{ kind: 'noWorkspace' }, 'diff.paths.noWorkspace', [], 'error'],
    [
      { kind: 'absoluteInBrowser', side: 'left', raw: '/a' },
      'diff.paths.absoluteInBrowser',
      [],
      'error',
    ],
    [
      { kind: 'ambiguousFolder', folders: ['a', 'b'] },
      'diff.paths.chooseFolder',
      [],
      'info',
    ],
  ]

  for (const [failure, key, args, severity] of cases) {
    test(`${failure.kind} maps to ${key}`, () => {
      const message = failureMessage(failure)
      assert.ok(message)
      assert.equal(message.key, key)
      assert.deepEqual(message.args, args)
      assert.equal(message.severity, severity)
    })
  }

  test('canceled has no message', () => {
    assert.equal(failureMessage({ kind: 'canceled' }), undefined)
  })
})

describe('quotePathForInput', () => {
  test('leaves Windows drives unquoted', () => {
    assert.equal(quotePathForInput('C:\\a'), 'C:\\a')
  })

  test('leaves URIs unquoted', () => {
    assert.equal(quotePathForInput('file:///a'), 'file:///a')
  })

  test('leaves paths with internal spaces unquoted', () => {
    assert.equal(quotePathForInput('my file.adoc'), 'my file.adoc')
  })

  test('quotes a path containing a separator', () => {
    assert.equal(quotePathForInput('a:b'), '"a:b"')
  })

  test('quotes a path with leading whitespace', () => {
    assert.equal(quotePathForInput(' a.adoc'), '" a.adoc"')
  })
})

describe('truncateMiddle', () => {
  test('leaves short values unchanged', () => {
    assert.equal(truncateMiddle('a.adoc', 80), 'a.adoc')
  })

  test('keeps the result within the limit', () => {
    const value = truncateMiddle('x'.repeat(100), 20)
    assert.ok(value.includes('…'))
    assert.ok(value.length <= 20)
  })
})

describe('selectionForFailure', () => {
  test('selects the failing side', () => {
    assert.deepEqual(
      selectionForFailure(
        { kind: 'notFound', side: 'left', raw: ['missing.adoc'] },
        'missing.adoc:a.adoc',
      ),
      [0, 12],
    )
    assert.deepEqual(
      selectionForFailure(
        { kind: 'notAsciidoc', side: 'right', raw: 'b.txt' },
        'a.adoc:b.txt',
      ),
      [7, 12],
    )
  })

  test('puts the cursor at the end for an empty side', () => {
    assert.deepEqual(
      selectionForFailure(
        { kind: 'parse', code: 'emptySide', side: 'right' },
        'a.adoc:',
      ),
      [7, 7],
    )
  })

  test('selects everything for whole-pair failures', () => {
    assert.deepEqual(
      selectionForFailure({ kind: 'sameFile' }, 'a.adoc:a.adoc'),
      [0, 13],
    )
    assert.deepEqual(
      selectionForFailure(
        { kind: 'notFound', side: 'both', raw: ['a', 'b'] },
        'a:b',
      ),
      [0, 3],
    )
    assert.deepEqual(
      selectionForFailure({ kind: 'parse', code: 'ambiguous' }, 'a:b:c'),
      [0, 5],
    )
  })

  test('has no selection for canceled and ambiguous folder', () => {
    assert.equal(selectionForFailure({ kind: 'canceled' }, 'a:b'), undefined)
    assert.equal(
      selectionForFailure({ kind: 'ambiguousFolder', folders: ['a'] }, 'a:b'),
      undefined,
    )
  })
})
