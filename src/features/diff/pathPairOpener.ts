import * as vscode from 'vscode'
import { t } from '../../core/l10n.js'
import type { AsciidocDiffManager } from './diffManager.js'
import {
  type ParsedPathPair,
  type PathPairFailure,
  parsePathPair,
} from './pathPair.js'
import { resolvePathPair } from './pathPairResolver.js'
import type { RecentPairs } from './recentPairs.js'

export interface OpenPathPairOptions {
  readonly pickFolder?: (
    candidates: readonly vscode.WorkspaceFolder[],
  ) => Promise<vscode.WorkspaceFolder | undefined>
}

export type OpenPathPairResult =
  | { readonly ok: true; readonly left: vscode.Uri; readonly right: vscode.Uri }
  | { readonly ok: false; readonly failure: PathPairFailure }

/**
 * Validates a path pair end to end (parse → resolve → AsciiDoc check) and opens
 * the existing rendered diff panel. The panel is only touched after every check
 * has passed, so a bad pair never replaces the current comparison.
 */
export class PathPairOpener {
  public constructor(
    private readonly manager: AsciidocDiffManager,
    private readonly recentPairs?: RecentPairs,
  ) {}

  /** Full validation without opening the panel. */
  public async validate(
    raw: string,
    options?: OpenPathPairOptions,
  ): Promise<OpenPathPairResult> {
    const parsed = parsePathPair(raw)
    if (!parsed.ok) {
      return {
        ok: false,
        failure: { kind: 'parse', code: parsed.error, side: parsed.side },
      }
    }

    const resolved = await resolvePathPair(parsed.pair, {
      pickFolder: options?.pickFolder,
    })
    if (!resolved.ok) {
      return { ok: false, failure: resolved.failure }
    }

    let leftDocument: vscode.TextDocument
    try {
      leftDocument = await vscode.workspace.openTextDocument(resolved.left)
    } catch (error) {
      return {
        ok: false,
        failure: readFailure(error, 'left', parsed.pair),
      }
    }

    let rightDocument: vscode.TextDocument
    try {
      rightDocument = await vscode.workspace.openTextDocument(resolved.right)
    } catch (error) {
      return {
        ok: false,
        failure: readFailure(error, 'right', parsed.pair),
      }
    }

    if (leftDocument.languageId !== 'asciidoc') {
      return {
        ok: false,
        failure: {
          kind: 'notAsciidoc',
          side: 'left',
          raw: parsed.pair.left.raw,
        },
      }
    }
    if (rightDocument.languageId !== 'asciidoc') {
      return {
        ok: false,
        failure: {
          kind: 'notAsciidoc',
          side: 'right',
          raw: parsed.pair.right.raw,
        },
      }
    }

    return { ok: true, left: resolved.left, right: resolved.right }
  }

  /** Full validation then opening (or updating) the diff panel. */
  public async open(
    raw: string,
    options?: OpenPathPairOptions,
  ): Promise<OpenPathPairResult> {
    const result = await this.validate(raw, {
      ...options,
      pickFolder: options?.pickFolder ?? defaultPickFolder,
    })
    if (!result.ok) {
      return result
    }
    await this.manager.open(result.left, result.right)
    await this.record(raw)
    return result
  }

  private async record(raw: string): Promise<void> {
    try {
      await this.recentPairs?.record(raw)
    } catch {
      // History is an auxiliary feature: a storage failure must not break the
      // comparison that has already been opened.
    }
  }
}

function readFailure(
  error: unknown,
  side: 'left' | 'right',
  pair: ParsedPathPair,
): PathPairFailure {
  const raw = side === 'left' ? pair.left.raw : pair.right.raw
  if (
    error instanceof vscode.FileSystemError &&
    error.code === 'FileNotFound'
  ) {
    return { kind: 'notFound', side, raw: [raw] }
  }
  return {
    kind: 'unreadable',
    side,
    raw,
    detail: error instanceof Error ? error.message : String(error),
  }
}

async function defaultPickFolder(
  candidates: readonly vscode.WorkspaceFolder[],
): Promise<vscode.WorkspaceFolder | undefined> {
  const picked = await vscode.window.showQuickPick(
    candidates.map((folder) => ({
      label: folder.name,
      description: folder.uri.fsPath,
      folder,
    })),
    { placeHolder: t('diff.paths.chooseFolderPlaceholder') },
  )
  return picked?.folder
}
