import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'

interface MenuContribution {
  readonly command: string
  readonly when?: string
  readonly group?: string
}

interface Manifest {
  readonly contributes: {
    readonly menus: Readonly<Record<string, readonly MenuContribution[]>>
  }
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as Manifest
const entries = manifest.contributes.menus['webview/context'] ?? []

function entry(id: string): MenuContribution {
  const found = entries.find((candidate) => candidate.command === id)
  assert.ok(found, `missing webview context menu entry: ${id}`)
  return found
}

describe('preview context menu', () => {
  test('offers Compare Files by Paths in the rendered preview', () => {
    const compare = entry('asciidoc.compareByPaths')
    assert.equal(compare.when, "webviewId == 'asciidoc.preview'")
    assert.equal(compare.group, '1_asciidoc_export@4')
  })

  test('lists the comparison right after Save to DocBook', () => {
    const exportEntries = entries.filter((candidate) =>
      candidate.group?.startsWith('1_asciidoc_export@'),
    )
    assert.deepEqual(
      exportEntries.map((candidate) => [candidate.command, candidate.group]),
      [
        ['asciidoc.saveHTML', '1_asciidoc_export@1'],
        ['asciidoc.exportAsPDF', '1_asciidoc_export@2'],
        ['asciidoc.saveDocbook', '1_asciidoc_export@3'],
        ['asciidoc.compareByPaths', '1_asciidoc_export@4'],
      ],
    )
  })
})
