import * as vscode from 'vscode'
import { t } from '../../core/l10n.js'
import { logger } from '../../core/logger.js'
import {
  getDefaultWorkspaceFolderUri,
  getWorkspaceFolder,
} from '../../core/workspace.js'
import {
  failureMessage,
  type PathPairFailure,
  parsePathPair,
  quotePathForInput,
  truncateMiddle,
} from './pathPair.js'
import {
  type OpenPathPairResult,
  type PathPairOpener,
} from './pathPairOpener.js'
import type { RecentPairs } from './recentPairs.js'
import { pickRecentPair } from './recentPairsQuickPick.js'

/**
 * The `old:new` input box: live validation, a file-picker button, a history
 * button and inline errors. It never opens the panel itself; `PathPairOpener`
 * does that after every check has passed.
 */
export class PathPairInput {
  private input: vscode.InputBox | undefined
  private generation = 0
  private modalOpen = false
  private restoring = false
  private finished = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private resolveShow: (() => void) | undefined

  public constructor(
    private readonly opener: PathPairOpener,
    private readonly recentPairs: RecentPairs,
  ) {}

  /**
   * Shows the input box. The returned promise resolves once the box is closed
   * (successful open, Escape or cancel).
   */
  public async show(
    initialValue?: string,
    selection?: readonly [number, number],
  ): Promise<void> {
    this.finished = false
    this.modalOpen = false
    this.restoring = false
    this.generation = 0
    this.timer = undefined

    const input = vscode.window.createInputBox()
    this.input = input
    input.title = t('diff.paths.title')
    input.prompt = t('diff.paths.prompt')
    input.placeholder = t('diff.paths.placeholder')
    input.value = initialValue ?? ''
    if (selection !== undefined) {
      input.valueSelection = [selection[0], selection[1]]
    }
    input.ignoreFocusOut = true

    const pickButton: vscode.QuickInputButton = {
      iconPath: new vscode.ThemeIcon('folder-opened'),
      tooltip: t('diff.paths.pick'),
    }
    const historyButton: vscode.QuickInputButton = {
      iconPath: new vscode.ThemeIcon('history'),
      tooltip: t('diff.recent.button'),
    }
    input.buttons = [pickButton, historyButton]

    const done = new Promise<void>((resolve) => {
      this.resolveShow = resolve
    })

    input.onDidChangeValue((value) => {
      if (this.input !== input) {
        return
      }
      this.scheduleValidation(input, value)
    })
    input.onDidAccept(() => {
      this.accept().then()
    })
    input.onDidTriggerButton((button) => {
      this.onTriggerButton(button, pickButton, historyButton).then()
    })
    input.onDidHide(() => {
      if (this.modalOpen || this.restoring) {
        return
      }
      this.finish()
    })

    input.show()
    if (input.value !== '') {
      this.scheduleValidation(input, input.value)
    }
    await done
  }

  private onTriggerButton(
    button: vscode.QuickInputButton,
    pickButton: vscode.QuickInputButton,
    historyButton: vscode.QuickInputButton,
  ): Promise<void> {
    if (button === pickButton) {
      return this.pickFiles()
    }
    if (button === historyButton) {
      return this.pickHistory()
    }
    return Promise.resolve()
  }

  private scheduleValidation(input: vscode.InputBox, value: string): void {
    const generation = ++this.generation
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }

    const parsed = parsePathPair(value)
    if (!parsed.ok) {
      input.busy = false
      input.prompt = t('diff.paths.prompt')
      if (parsed.error === 'empty' || parsed.error === 'missingSeparator') {
        // Do not nag while the user is still typing the first path.
        input.validationMessage = undefined
      } else {
        this.applyFailure(input, {
          kind: 'parse',
          code: parsed.error,
          side: parsed.side,
        })
      }
      return
    }

    input.prompt = t(
      'diff.paths.summary',
      truncateMiddle(parsed.pair.left.raw, 80),
      truncateMiddle(parsed.pair.right.raw, 80),
    )
    input.validationMessage = undefined
    input.busy = true

    this.timer = setTimeout(() => {
      this.timer = undefined
      this.validate(generation, input, value).then()
    }, 250)
  }

  private async validate(
    generation: number,
    input: vscode.InputBox,
    value: string,
  ): Promise<void> {
    let result: OpenPathPairResult
    try {
      result = await this.opener.validate(value)
    } catch (error) {
      if (this.finished || generation !== this.generation) {
        return
      }
      input.busy = false
      input.validationMessage = t('diff.paths.invalidPair')
      logger.error(error instanceof Error ? error : String(error))
      return
    }

    if (this.finished || generation !== this.generation) {
      return
    }
    input.busy = false
    if (result.ok) {
      input.validationMessage = undefined
      return
    }
    this.applyFailure(input, result.failure)
  }

  private async accept(): Promise<void> {
    if (this.modalOpen || this.finished) {
      return
    }
    const input = this.input
    if (input === undefined) {
      return
    }

    const value = input.value
    this.generation++
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }

    if (value.trim() === '') {
      input.busy = false
      input.validationMessage = t('diff.paths.missingSeparator')
      return
    }

    input.busy = true
    let result: OpenPathPairResult
    try {
      result = await this.opener.open(value, {
        pickFolder: (candidates) => this.pickFolder(candidates),
      })
    } catch (error) {
      if (this.finished) {
        return
      }
      input.busy = false
      this.restoreInput()
      input.validationMessage = t('diff.paths.invalidPair')
      logger.error(error instanceof Error ? error : String(error))
      return
    }

    if (this.finished) {
      return
    }
    input.busy = false

    if (result.ok) {
      this.finish()
      return
    }
    if (result.failure.kind === 'canceled') {
      this.restoreInput()
      return
    }

    this.restoreInput()
    if (
      result.failure.kind === 'parse' &&
      (result.failure.code === 'empty' ||
        result.failure.code === 'missingSeparator')
    ) {
      input.valueSelection = [value.length, value.length]
    }
    this.applyFailure(input, result.failure)
  }

  private async pickFiles(): Promise<void> {
    const input = this.input
    if (input === undefined || this.modalOpen || this.finished) {
      return
    }

    this.modalOpen = true
    let uris: vscode.Uri[] | undefined
    try {
      uris = await vscode.window.showOpenDialog({
        canSelectMany: true,
        canSelectFiles: true,
        canSelectFolders: false,
        defaultUri: defaultDialogUri(),
        filters: {
          [t('diff.paths.filterAsciidoc')]: ['adoc', 'ad', 'asciidoc', 'asc'],
          [t('diff.paths.filterAll')]: ['*'],
        },
        title: t('diff.paths.pickTitle'),
      })
    } catch (error) {
      this.modalOpen = false
      this.restoreInput()
      logger.error(error instanceof Error ? error : String(error))
      return
    } finally {
      this.modalOpen = false
    }

    if (this.finished || this.input !== input) {
      return
    }
    if (uris === undefined) {
      this.restoreInput()
      return
    }
    if (uris.length === 2) {
      input.value = `${formatPathForInput(uris[0])}:${formatPathForInput(uris[1])}`
      this.restoreInput()
      await this.accept()
      return
    }
    if (uris.length === 1) {
      input.value = `${formatPathForInput(uris[0])}:`
      input.valueSelection = [input.value.length, input.value.length]
      this.restoreInput()
      this.scheduleValidation(input, input.value)
      return
    }
    this.restoreInput()
    input.validationMessage = t('diff.selectExactlyTwo')
  }

  private async pickHistory(): Promise<void> {
    const input = this.input
    if (input === undefined || this.modalOpen || this.finished) {
      return
    }

    this.modalOpen = true
    let picked: Awaited<ReturnType<typeof pickRecentPair>>
    try {
      picked = await pickRecentPair(this.recentPairs)
    } finally {
      this.modalOpen = false
    }
    if (this.finished || this.input !== input) {
      return
    }
    if (picked === undefined || picked === 'clear') {
      this.restoreInput()
      return
    }

    input.value = picked.input
    input.valueSelection = [input.value.length, input.value.length]
    this.restoreInput()
    await this.accept()
  }

  private async pickFolder(
    candidates: readonly vscode.WorkspaceFolder[],
  ): Promise<vscode.WorkspaceFolder | undefined> {
    if (this.finished) {
      return undefined
    }
    this.modalOpen = true
    try {
      const picked = await vscode.window.showQuickPick(
        candidates.map((folder) => ({
          label: folder.name,
          description: folder.uri.fsPath,
          folder,
        })),
        { placeHolder: t('diff.paths.chooseFolderPlaceholder') },
      )
      return picked?.folder
    } finally {
      this.modalOpen = false
    }
  }

  private restoreInput(): void {
    const input = this.input
    if (input === undefined || this.finished) {
      return
    }
    this.restoring = true
    input.show()
    // A late `onDidHide` from the dialog/QuickPick may arrive after `show()`.
    setTimeout(() => {
      this.restoring = false
    }, 0)
  }

  private applyFailure(input: vscode.InputBox, failure: PathPairFailure): void {
    const message = failureMessage(failure)
    if (message === undefined) {
      return
    }
    const text = t(message.key, ...message.args)
    if (message.severity === 'info') {
      input.validationMessage = {
        message: text,
        severity: vscode.InputBoxValidationSeverity.Info,
      }
      return
    }
    input.validationMessage = text
  }

  private finish(): void {
    if (this.finished) {
      return
    }
    this.finished = true
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    const input = this.input
    this.input = undefined
    input?.dispose()
    const resolve = this.resolveShow
    this.resolveShow = undefined
    resolve?.()
  }
}

/**
 * Formats a URI for the input box: workspace-relative when possible, otherwise
 * the filesystem path (desktop) or the URI string (other schemes).
 */
export function formatPathForInput(uri: vscode.Uri): string {
  const folder = getWorkspaceFolder(uri)
  const raw = folder
    ? vscode.workspace.asRelativePath(uri, false)
    : uri.scheme === 'file'
      ? uri.fsPath
      : uri.toString()
  return quotePathForInput(raw)
}

function defaultDialogUri(): vscode.Uri | undefined {
  return (
    vscode.window.activeTextEditor?.document.uri ??
    getDefaultWorkspaceFolderUri()
  )
}
