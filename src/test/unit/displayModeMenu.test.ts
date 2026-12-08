import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'

interface CommandContribution {
  readonly command: string
  readonly title: string
  readonly enablement?: string
}

interface MenuContribution {
  readonly command: string
  readonly when?: string
  readonly group?: string
}

interface Manifest {
  readonly contributes: {
    readonly commands: readonly CommandContribution[]
    readonly menus: Readonly<Record<string, readonly MenuContribution[]>>
  }
}

interface ManifestStrings {
  readonly [key: string]: string
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as Manifest
const strings = JSON.parse(
  readFileSync('package.nls.json', 'utf8'),
) as ManifestStrings

const STATUS_COMMANDS = [
  'asciidoc.displayMode.source',
  'asciidoc.displayMode.preview',
] as const

function command(id: string): CommandContribution {
  const contribution = manifest.contributes.commands.find(
    (entry) => entry.command === id,
  )
  assert.ok(contribution, `missing command contribution: ${id}`)
  return contribution
}

function menuEntry(id: string): MenuContribution {
  const entries = manifest.contributes.menus['asciidoc.compareSubmenu'] ?? []
  const entry = entries.find((item) => item.command === id)
  assert.ok(entry, `missing AsciiDoc submenu entry: ${id}`)
  return entry
}

describe('display mode context menu', () => {
  test('shows a checked, non-interactive status for each mode', () => {
    for (const id of STATUS_COMMANDS) {
      const contribution = command(id)
      assert.equal(
        contribution.enablement,
        'false',
        `${id} must not be executable`,
      )
      assert.match(contribution.title, /^%.+%$/)
      const key = contribution.title.slice(1, -1)
      assert.match(
        strings[key] ?? '',
        /^✓/,
        `${id} must be marked as the current mode`,
      )
    }
  })

  test('shows the status that matches the current mode', () => {
    assert.equal(
      menuEntry('asciidoc.displayMode.source').when,
      'resourceLangId == asciidoc && !asciidoc.preview.openInPreview',
    )
    assert.equal(
      menuEntry('asciidoc.displayMode.preview').when,
      'resourceLangId == asciidoc && asciidoc.preview.openInPreview',
    )
    assert.equal(menuEntry('asciidoc.displayMode.source').group, '3_preview@0')
    assert.equal(menuEntry('asciidoc.displayMode.preview').group, '3_preview@0')
  })

  test('keeps the switch action below the status', () => {
    assert.equal(menuEntry('asciidoc.enableOpenInPreview').group, '3_preview@1')
    assert.equal(
      menuEntry('asciidoc.disableOpenInPreview').group,
      '3_preview@1',
    )
  })

  test('does not offer the status entries in the Command Palette', () => {
    const palette = manifest.contributes.menus.commandPalette ?? []
    for (const id of STATUS_COMMANDS) {
      const entry = palette.find((item) => item.command === id)
      assert.ok(entry, `missing commandPalette entry: ${id}`)
      assert.equal(entry.when, 'false')
    }
  })

  test('localizes the status in every supported language', () => {
    for (const locale of ['de', 'fr', 'ja']) {
      const localized = JSON.parse(
        readFileSync(`package.nls.${locale}.json`, 'utf8'),
      ) as ManifestStrings
      for (const id of STATUS_COMMANDS) {
        const key = command(id).title.slice(1, -1)
        assert.ok(
          localized[key] !== undefined,
          `missing ${key} in package.nls.${locale}.json`,
        )
        assert.match(localized[key], /^✓/)
      }
    }
  })
})
