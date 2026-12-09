import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import sinon from 'sinon'
import * as vscode from 'vscode'
import { CompareByPathsCommand } from '../commands/compareByPaths.js'
import { CompareFromClipboardCommand } from '../commands/compareFromClipboard.js'
import { CompareRecentPairsCommand } from '../commands/compareRecentPairs.js'
import type { AsciidocDiffManager } from '../features/diff/diffManager.js'
import { parsePathPair } from '../features/diff/pathPair.js'
import type { PathPairInput } from '../features/diff/pathPairInput.js'
import { PathPairOpener } from '../features/diff/pathPairOpener.js'
import { resolvePathPair } from '../features/diff/pathPairResolver.js'
import type { RecentPair, RecentPairs } from '../features/diff/recentPairs.js'
import { createDirectory, createFile, removeFiles } from './workspaceHelper.js'

function parse(input: string) {
  const result = parsePathPair(input)
  if (!result.ok) {
    assert.fail(`expected "${input}" to parse, got ${result.error}`)
  }
  return result.pair
}

function createManager() {
  const opened: Array<[vscode.Uri, vscode.Uri]> = []
  const manager = {
    open: async (left: vscode.Uri, right: vscode.Uri) => {
      opened.push([left, right])
    },
  } as unknown as AsciidocDiffManager
  return { manager, opened }
}

describe('compare by paths', () => {
  let left: vscode.Uri
  let right: vscode.Uri
  let notes: vscode.Uri
  let directory: vscode.Uri

  before(async () => {
    left = await createFile('= Old\n\nold\n', 'paths-old.adoc')
    right = await createFile('= New\n\nnew\n', 'paths-new.adoc')
    notes = await createFile('notes', 'paths-notes.txt')
    directory = await createDirectory('paths-dir')
  })

  after(async () => {
    await removeFiles([left, right, notes, directory])
  })

  describe('resolvePathPair', () => {
    test('resolves workspace-relative paths', async () => {
      const result = await resolvePathPair(
        parse('paths-old.adoc:paths-new.adoc'),
      )
      assert.equal(result.ok, true)
      if (!result.ok) {
        return
      }
      assert.equal(result.left.fsPath, left.fsPath)
      assert.equal(result.right.fsPath, right.fsPath)
    })

    test('resolves absolute paths', async () => {
      const result = await resolvePathPair(
        parse(`${left.fsPath}:${right.fsPath}`),
      )
      assert.equal(result.ok, true)
      if (!result.ok) {
        return
      }
      assert.equal(result.left.fsPath, left.fsPath)
      assert.equal(result.right.fsPath, right.fsPath)
    })

    test('resolves file URIs', async () => {
      const result = await resolvePathPair(
        parse(`${left.toString()}:${right.toString()}`),
      )
      assert.equal(result.ok, true)
      if (!result.ok) {
        return
      }
      assert.equal(result.left.fsPath, left.fsPath)
      assert.equal(result.right.fsPath, right.fsPath)
    })

    test('reports a missing side', async () => {
      const result = await resolvePathPair(parse('missing.adoc:paths-new.adoc'))
      assert.equal(result.ok, false)
      if (result.ok || result.failure.kind !== 'notFound') {
        assert.fail('expected notFound')
      }
      assert.equal(result.failure.side, 'left')
      assert.deepEqual(result.failure.raw, ['missing.adoc'])
    })

    test('reports both missing sides', async () => {
      const result = await resolvePathPair(parse('missing.adoc:gone.adoc'))
      assert.equal(result.ok, false)
      if (result.ok || result.failure.kind !== 'notFound') {
        assert.fail('expected notFound')
      }
      assert.equal(result.failure.side, 'both')
      assert.deepEqual(result.failure.raw, ['missing.adoc', 'gone.adoc'])
    })

    test('reports a directory', async () => {
      const result = await resolvePathPair(parse('paths-dir:paths-new.adoc'))
      assert.equal(result.ok, false)
      if (result.ok || result.failure.kind !== 'notFile') {
        assert.fail('expected notFile')
      }
      assert.equal(result.failure.side, 'left')
    })

    test('reports the same file twice', async () => {
      const result = await resolvePathPair(
        parse('paths-old.adoc:paths-old.adoc'),
      )
      assert.equal(result.ok, false)
      if (result.ok) {
        assert.fail('expected a failure')
      }
      assert.equal(result.failure.kind, 'sameFile')
    })
  })

  describe('PathPairOpener', () => {
    test('refuses a non-AsciiDoc file without opening the panel', async () => {
      const { manager, opened } = createManager()
      const result = await new PathPairOpener(manager).open(
        'paths-notes.txt:paths-new.adoc',
      )
      assert.equal(result.ok, false)
      if (result.ok || result.failure.kind !== 'notAsciidoc') {
        assert.fail('expected notAsciidoc')
      }
      assert.equal(result.failure.side, 'left')
      assert.equal(opened.length, 0)
    })

    test('opens the pair in left/right order and records it', async () => {
      const { manager, opened } = createManager()
      const recorded: string[] = []
      const recentPairs = {
        record: async (input: string) => {
          recorded.push(input)
        },
      } as unknown as RecentPairs
      const result = await new PathPairOpener(manager, recentPairs).open(
        'paths-old.adoc:paths-new.adoc',
      )
      assert.equal(result.ok, true)
      assert.equal(opened.length, 1)
      assert.equal(opened[0][0].fsPath, left.fsPath)
      assert.equal(opened[0][1].fsPath, right.fsPath)
      assert.deepEqual(recorded, ['paths-old.adoc:paths-new.adoc'])
    })

    test('does not record a failed pair', async () => {
      const { manager, opened } = createManager()
      const recorded: string[] = []
      const recentPairs = {
        record: async (input: string) => {
          recorded.push(input)
        },
      } as unknown as RecentPairs
      const result = await new PathPairOpener(manager, recentPairs).open(
        'missing.adoc:paths-new.adoc',
      )
      assert.equal(result.ok, false)
      assert.equal(opened.length, 0)
      assert.deepEqual(recorded, [])
    })
  })

  describe('CompareByPathsCommand', () => {
    test('opens a string argument without showing the input', async () => {
      let shown = 0
      const calls: string[] = []
      const input = {
        show: async () => {
          shown++
        },
      } as unknown as PathPairInput
      const opener = {
        open: async (raw: string) => {
          calls.push(raw)
          return { ok: true, left, right }
        },
      } as unknown as PathPairOpener

      await new CompareByPathsCommand(input, opener).execute('a.adoc:b.adoc')

      assert.equal(shown, 0)
      assert.deepEqual(calls, ['a.adoc:b.adoc'])
    })

    test('normalizes a fenced string argument', async () => {
      const calls: string[] = []
      const input = { show: async () => undefined } as unknown as PathPairInput
      const opener = {
        open: async (raw: string) => {
          calls.push(raw)
          return { ok: true, left, right }
        },
      } as unknown as PathPairOpener

      await new CompareByPathsCommand(input, opener).execute(
        '```\na.adoc:b.adoc\n```',
      )

      assert.deepEqual(calls, ['a.adoc:b.adoc'])
    })

    test('opens an empty input when invoked from the context menu', async () => {
      const calls: unknown[][] = []
      const input = {
        show: async (...args: unknown[]) => {
          calls.push(args)
        },
      } as unknown as PathPairInput
      const opener = {
        open: async () => {
          assert.fail('the opener must not be called')
        },
      } as unknown as PathPairOpener

      // The Explorer passes the clicked file, but a path pair is independent of
      // it: the input must open empty instead of pre-filling that file.
      await new CompareByPathsCommand(input, opener).execute(
        vscode.Uri.file('/clicked/index.adoc'),
      )

      assert.deepEqual(calls, [[]])
    })

    test('opens the path pair selected in the preview', async () => {
      let shown = 0
      const calls: string[] = []
      const input = {
        show: async () => {
          shown++
        },
      } as unknown as PathPairInput
      const opener = {
        open: async (raw: string) => {
          calls.push(raw)
          return { ok: true, left, right }
        },
      } as unknown as PathPairOpener

      await new CompareByPathsCommand(input, opener).execute({
        webviewSection: 'asciidoc-preview',
        preventDefaultContextMenuItems: true,
        selectedText: ' paths-old.adoc:paths-new.adoc ',
      })

      assert.equal(shown, 0)
      assert.deepEqual(calls, ['paths-old.adoc:paths-new.adoc'])
    })

    test('opens the path pair targeted by a selected link', async () => {
      const calls: string[] = []
      const input = {
        show: async () => {
          assert.fail('the input must not be shown')
        },
      } as unknown as PathPairInput
      const opener = {
        open: async (raw: string) => {
          calls.push(raw)
          return { ok: true, left, right }
        },
      } as unknown as PathPairOpener

      await new CompareByPathsCommand(input, opener).execute({
        webviewSection: 'asciidoc-preview',
        selectedText: 'Compare',
        selectedHref: 'paths-old.adoc:paths-new.adoc',
      })

      assert.deepEqual(calls, ['paths-old.adoc:paths-new.adoc'])
    })

    test('opens the empty input when the preview selection is empty', async () => {
      const calls: unknown[][] = []
      const input = {
        show: async (...args: unknown[]) => {
          calls.push(args)
        },
      } as unknown as PathPairInput
      const opener = {
        open: async () => {
          assert.fail('the opener must not be called')
        },
      } as unknown as PathPairOpener

      await new CompareByPathsCommand(input, opener).execute({
        webviewSection: 'asciidoc-preview',
        selectedText: '   ',
      })

      assert.deepEqual(calls, [[]])
    })

    test('reports a failure through an error message', async () => {
      const showError = sinon
        .stub(vscode.window, 'showErrorMessage')
        .resolves(undefined)
      try {
        let shown = 0
        const input = {
          show: async () => {
            shown++
          },
        } as unknown as PathPairInput
        const opener = {
          open: async () => ({
            ok: false,
            failure: {
              kind: 'notFound',
              side: 'left',
              raw: ['a.adoc'],
            },
          }),
        } as unknown as PathPairOpener

        await new CompareByPathsCommand(input, opener).execute('a.adoc:b.adoc')

        assert.equal(showError.callCount, 1)
        assert.equal(shown, 0)
      } finally {
        showError.restore()
      }
    })
  })

  describe('CompareFromClipboardCommand', () => {
    test('opens a valid clipboard pair without showing the input', async () => {
      let shown = 0
      const calls: string[] = []
      const input = {
        show: async () => {
          shown++
        },
      } as unknown as PathPairInput
      const opener = {
        open: async (raw: string) => {
          calls.push(raw)
          return { ok: true, left, right }
        },
      } as unknown as PathPairOpener

      await new CompareFromClipboardCommand(
        input,
        opener,
        async () => 'paths-old.adoc:paths-new.adoc',
      ).execute()

      assert.equal(shown, 0)
      assert.deepEqual(calls, ['paths-old.adoc:paths-new.adoc'])
    })

    test('opens the input with the value when the pair is invalid', async () => {
      const shown: unknown[][] = []
      const input = {
        show: async (...args: unknown[]) => {
          shown.push(args)
        },
      } as unknown as PathPairInput
      const opener = {
        open: async () => ({
          ok: false,
          failure: {
            kind: 'notFound',
            side: 'right',
            raw: ['missing.adoc'],
          },
        }),
      } as unknown as PathPairOpener

      await new CompareFromClipboardCommand(
        input,
        opener,
        async () => 'paths-old.adoc:missing.adoc',
      ).execute()

      assert.equal(shown.length, 1)
      assert.deepEqual(shown[0], ['paths-old.adoc:missing.adoc', [15, 27]])
    })

    test('informs and opens the input for an empty clipboard', async () => {
      const info = sinon
        .stub(vscode.window, 'showInformationMessage')
        .resolves(undefined)
      try {
        let shown = 0
        const input = {
          show: async () => {
            shown++
          },
        } as unknown as PathPairInput
        const opener = {
          open: async () => {
            assert.fail('the opener must not be called')
          },
        } as unknown as PathPairOpener

        await new CompareFromClipboardCommand(
          input,
          opener,
          async () => '',
        ).execute()

        assert.equal(info.callCount, 1)
        assert.equal(shown, 1)
      } finally {
        info.restore()
      }
    })
  })

  describe('CompareRecentPairsCommand', () => {
    const pair: RecentPair = {
      input: 'paths-old.adoc:paths-new.adoc',
      left: 'paths-old.adoc',
      right: 'paths-new.adoc',
    }

    test('opens the picked recent pair', async () => {
      const showQuickPick = sinon.stub(
        vscode.window,
        'showQuickPick',
      ) as sinon.SinonStub
      showQuickPick.resolves({ label: '', action: 'pair', pair })
      try {
        const calls: string[] = []
        const input = {
          show: async () => undefined,
        } as unknown as PathPairInput
        const opener = {
          open: async (raw: string) => {
            calls.push(raw)
            return { ok: true, left, right }
          },
        } as unknown as PathPairOpener
        const recentPairs = {
          list: () => [pair],
        } as unknown as RecentPairs

        await new CompareRecentPairsCommand(
          input,
          opener,
          recentPairs,
        ).execute()

        assert.deepEqual(calls, [pair.input])
      } finally {
        showQuickPick.restore()
      }
    })

    test('does nothing when the QuickPick is cancelled', async () => {
      const showQuickPick = sinon.stub(
        vscode.window,
        'showQuickPick',
      ) as sinon.SinonStub
      showQuickPick.resolves(undefined)
      try {
        const opener = {
          open: async () => {
            assert.fail('the opener must not be called')
          },
        } as unknown as PathPairOpener
        const recentPairs = {
          list: () => [pair],
        } as unknown as RecentPairs

        await new CompareRecentPairsCommand(
          { show: async () => undefined } as unknown as PathPairInput,
          opener,
          recentPairs,
        ).execute()
      } finally {
        showQuickPick.restore()
      }
    })

    test('clears the history from the QuickPick', async () => {
      const showQuickPick = sinon.stub(
        vscode.window,
        'showQuickPick',
      ) as sinon.SinonStub
      showQuickPick.resolves({ label: '', action: 'clear' })
      const info = sinon
        .stub(vscode.window, 'showInformationMessage')
        .resolves(undefined)
      try {
        let cleared = 0
        const recentPairs = {
          list: () => [pair],
          clear: async () => {
            cleared++
          },
        } as unknown as RecentPairs
        const opener = {
          open: async () => {
            assert.fail('the opener must not be called')
          },
        } as unknown as PathPairOpener

        await new CompareRecentPairsCommand(
          { show: async () => undefined } as unknown as PathPairInput,
          opener,
          recentPairs,
        ).execute()

        assert.equal(cleared, 1)
        assert.equal(info.callCount, 1)
      } finally {
        showQuickPick.restore()
        info.restore()
      }
    })
  })
})
