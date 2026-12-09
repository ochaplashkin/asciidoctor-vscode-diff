import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  type PreviewSelectionSource,
  previewSelectionInfo,
  syncSelectionContext,
} from '../../../preview-src/selection-context.js'

const ATTRIBUTE = 'data-vscode-context'
const BASE_CONTEXT = JSON.stringify({
  webviewSection: 'asciidoc-preview',
  preventDefaultContextMenuItems: true,
})

function fakeContainer(initial = BASE_CONTEXT) {
  let value: string | null = initial
  return {
    getAttribute: (name: string) => (name === ATTRIBUTE ? value : null),
    setAttribute: (name: string, next: string) => {
      if (name === ATTRIBUTE) {
        value = next
      }
    },
    context: () => JSON.parse(value ?? '{}') as Record<string, unknown>,
  }
}

function fakeSelection(
  text: string,
  anchorNode: PreviewSelectionSource['anchorNode'] = null,
): PreviewSelectionSource {
  return { rangeCount: 1, toString: () => text, anchorNode }
}

function fakeLinkSelection(
  text: string,
  href: string,
  pair: string | null = null,
): PreviewSelectionSource {
  const anchor = {
    closest: (selector: string) =>
      selector === '[data-compare-pair]'
        ? pair === null
          ? null
          : anchor
        : anchor,
    getAttribute: (name: string) =>
      name === 'data-compare-pair' ? pair : name === 'data-href' ? href : null,
  }
  // A text node inside the link: it has a parent, but no `closest` of its own.
  return fakeSelection(text, { parentElement: anchor } as any)
}

describe('preview selection context', () => {
  test('passes the selected text to the context menu', () => {
    const container = fakeContainer()
    syncSelectionContext(
      container,
      fakeSelection('docs/old.adoc:docs/new.adoc'),
    )
    assert.deepEqual(container.context(), {
      webviewSection: 'asciidoc-preview',
      preventDefaultContextMenuItems: true,
      selectedText: 'docs/old.adoc:docs/new.adoc',
    })
  })

  test('offers the target of a link the selection belongs to', () => {
    const container = fakeContainer()
    syncSelectionContext(
      container,
      fakeLinkSelection('Compare', 'docs/old.adoc:docs/new.adoc'),
    )
    assert.deepEqual(container.context(), {
      webviewSection: 'asciidoc-preview',
      preventDefaultContextMenuItems: true,
      selectedText: 'Compare',
      selectedHref: 'docs/old.adoc:docs/new.adoc',
    })
  })

  test('uses the pair carried by a compare icon', () => {
    const container = fakeContainer()
    syncSelectionContext(
      container,
      fakeLinkSelection('old', '#', 'docs/old.adoc:docs/new.adoc'),
    )
    assert.deepEqual(container.context(), {
      webviewSection: 'asciidoc-preview',
      preventDefaultContextMenuItems: true,
      selectedText: 'old',
      selectedHref: 'docs/old.adoc:docs/new.adoc',
    })
  })

  test('clears a stale selection when nothing is selected anymore', () => {
    const container = fakeContainer()
    syncSelectionContext(container, fakeSelection('a.adoc:b.adoc'))
    syncSelectionContext(container, fakeSelection(''))
    assert.deepEqual(container.context(), {
      webviewSection: 'asciidoc-preview',
      preventDefaultContextMenuItems: true,
    })
  })

  test('keeps the selection fields out of an oversized selection', () => {
    const container = fakeContainer()
    syncSelectionContext(container, fakeSelection('a'.repeat(4097)))
    assert.deepEqual(container.context(), {
      webviewSection: 'asciidoc-preview',
      preventDefaultContextMenuItems: true,
    })
  })

  test('reports no selection for an empty selection or no ranges', () => {
    assert.equal(previewSelectionInfo(fakeSelection('')), undefined)
    assert.equal(
      previewSelectionInfo({
        ...fakeSelection('a.adoc:b.adoc'),
        rangeCount: 0,
      }),
      undefined,
    )
  })
})
