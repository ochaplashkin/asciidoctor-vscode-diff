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
import {
  ASCIIDOC_PREVIEW_WEBVIEW_SECTION,
  type WebviewContext,
} from './resolveAsciidocDocument.js'

/**
 * Command: compare two AsciiDoc files by entering their paths as `old:new`.
 *
 * When called with a string (another extension, a keybinding, a test), the pair
 * is opened without showing the input box; on failure the error message offers
 * **Edit Paths…** to fix it. A `Uri` argument means the command was invoked from
 * the Explorer context menu: the clicked file is irrelevant to a path pair, so
 * an empty input box opens instead of pre-filling one side.
 *
 * In the rendered preview, the command receives the webview context of the
 * `webview/context` menu, including the selected text (see
 * `preview-src/selection-context.ts`). When that selection is an `old:new` pair
 * — or a link whose target is one — the comparison opens immediately, exactly
 * like a string argument. A selected value that is not a pair goes through the
 * usual error message with **Edit Paths…**; with no selection at all, the input
 * box opens empty.
 */
export class CompareByPathsCommand implements Command {
  public readonly id = 'asciidoc.compareByPaths'

  public constructor(
    private readonly input: PathPairInput,
    private readonly opener: PathPairOpener,
  ) {}

  public async execute(arg?: unknown): Promise<void> {
    if (typeof arg === 'string') {
      await this.openValue(normalizeClipboardText(arg))
      return
    }

    if (arg instanceof vscode.Uri) {
      await this.input.show()
      return
    }

    const webviewContext = asPreviewWebviewContext(arg)
    if (webviewContext !== undefined) {
      const value = previewSelection(webviewContext)
      if (value === undefined) {
        await this.input.show()
        return
      }
      await this.openValue(normalizeClipboardText(value))
      return
    }

    const seed = selectedPathPair(vscode.window.activeTextEditor)
    await this.input.show(
      seed,
      seed === undefined ? undefined : [0, seed.length],
    )
  }

  private async openValue(value: string): Promise<void> {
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

/** Narrows a command argument to the context of the preview's context menu. */
function asPreviewWebviewContext(arg: unknown): WebviewContext | undefined {
  if (typeof arg !== 'object' || arg === null) {
    return undefined
  }
  const context = arg as WebviewContext
  return context.webviewSection === ASCIIDOC_PREVIEW_WEBVIEW_SECTION
    ? context
    : undefined
}

/**
 * Picks the pair from the current preview selection. A plain selection is used
 * as is; when it is the label of a link, the link target is tried as well, so
 * `link:old.adoc:new.adoc[Compare]` works by selecting the word “Compare”.
 */
function previewSelection(context: WebviewContext): string | undefined {
  const text = stringValue(context.selectedText)
  const href = stringValue(context.selectedHref)
  if (text !== undefined && parsePathPair(text).ok) {
    return text
  }
  if (href !== undefined && parsePathPair(href).ok) {
    return href
  }
  return text ?? href
}

function stringValue(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}
