import * as vscode from 'vscode'
import { type Command } from '../core/commandManager.js'
import { t } from '../core/l10n.js'
import {
  failureMessage,
  normalizeClipboardText,
  type PathPairFailure,
  parsePathPair,
  selectionForFailure,
} from '../features/diff/pathPair.js'
import { PathPairInput } from '../features/diff/pathPairInput.js'
import type { PathPairOpener } from '../features/diff/pathPairOpener.js'

/**
 * Command: compare two AsciiDoc files by entering their paths as `old:new`.
 *
 * When called with a string (another extension, a keybinding, a test), the pair
 * is opened without showing the input box; on failure the error message offers
 * **Edit Paths…** to fix it. A `Uri` argument means the command was invoked from
 * the Explorer context menu: the clicked file is irrelevant to a path pair, so
 * an empty input box opens instead of pre-filling one side.
 */
export class CompareByPathsCommand implements Command {
  public readonly id = 'asciidoc.compareByPaths'

  public constructor(
    private readonly input: PathPairInput,
    private readonly opener: PathPairOpener,
  ) {}

  public async execute(arg?: unknown): Promise<void> {
    if (typeof arg === 'string') {
      const value = normalizeClipboardText(arg)
      let result: Awaited<ReturnType<PathPairOpener['open']>>
      try {
        result = await this.opener.open(value)
      } catch (error) {
        vscode.window
          .showErrorMessage(
            error instanceof Error ? error.message : String(error),
          )
          .then()
        return
      }
      if (!result.ok) {
        await this.showFailure(result.failure, value)
      }
      return
    }

    if (arg instanceof vscode.Uri) {
      await this.input.show()
      return
    }

    const seed = selectedPathPair(vscode.window.activeTextEditor)
    await this.input.show(
      seed,
      seed === undefined ? undefined : [0, seed.length],
    )
  }

  private async showFailure(
    failure: PathPairFailure,
    raw: string,
  ): Promise<void> {
    if (failure.kind === 'canceled') {
      return
    }
    const message = failureMessage(failure)
    if (message === undefined) {
      return
    }
    const text = t(message.key, ...message.args)
    if (message.severity === 'info') {
      vscode.window.showInformationMessage(text).then()
      return
    }
    const edit = t('diff.paths.edit')
    const choice = await vscode.window.showErrorMessage(text, edit)
    if (choice === edit) {
      await this.input.show(raw, selectionForFailure(failure, raw))
    }
  }
}

function selectedPathPair(
  editor: vscode.TextEditor | undefined,
): string | undefined {
  if (editor === undefined || editor.selection.isEmpty) {
    return undefined
  }
  const value = editor.document.getText(editor.selection).trim()
  return parsePathPair(value).ok ? value : undefined
}
