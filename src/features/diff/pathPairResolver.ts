import os from 'node:os'
import * as vscode from 'vscode'
import { isBrowserEnvironment } from '../../core/environment.js'
import {
  getWorkspaceFolder,
  getWorkspaceFolders,
} from '../../core/workspace.js'
import {
  isAbsolutePath,
  isUriLike,
  type ParsedPathPair,
  type PathPairFailure,
} from './pathPair.js'

export interface ResolvePathPairOptions {
  readonly folders?: readonly vscode.WorkspaceFolder[]
  readonly activeUri?: vscode.Uri
  readonly isWeb?: boolean
  readonly stat?: (uri: vscode.Uri) => Promise<vscode.FileStat>
  /**
   * Called when a pair or a side is found in several workspace folders.
   * When omitted, an `ambiguousFolder` failure is returned; when it resolves to
   * `undefined`, a `canceled` failure is returned.
   */
  readonly pickFolder?: (
    candidates: readonly vscode.WorkspaceFolder[],
  ) => Promise<vscode.WorkspaceFolder | undefined>
}

export type ResolvePathPairResult =
  | { readonly ok: true; readonly left: vscode.Uri; readonly right: vscode.Uri }
  | { readonly ok: false; readonly failure: PathPairFailure }

type SideStatus =
  | { readonly kind: 'file'; readonly uri: vscode.Uri }
  | { readonly kind: 'directory'; readonly uri: vscode.Uri }
  | { readonly kind: 'missing' }
  | { readonly kind: 'unreadable'; readonly detail?: string }

type SideKind = 'uri' | 'absolute' | 'home' | 'relative'

interface ClassifiedSide {
  readonly kind: SideKind
  readonly raw: string
}

interface SideCandidate {
  readonly folder: vscode.WorkspaceFolder
  readonly status: SideStatus
}

interface PairCandidate {
  readonly folder: vscode.WorkspaceFolder
  readonly left: SideStatus
  readonly right: SideStatus
}

type StatFunction = (uri: vscode.Uri) => Promise<vscode.FileStat>

type ChooseResult<T> =
  | { readonly ok: true; readonly entry: T }
  | { readonly ok: false; readonly failure: PathPairFailure }

type SideResolveResult =
  | { readonly ok: true; readonly status: SideStatus }
  | { readonly ok: false; readonly failure: PathPairFailure }

/**
 * Resolves both sides of a parsed pair to existing files.
 *
 * Paths are classified (URI, absolute, home or workspace-relative) and checked
 * with `workspace.fs.stat`, so the same code works on desktop, remote and the
 * web client. Multi-root workspaces first look for a folder that contains both
 * files, which keeps the two sides of a comparison in the same root.
 */
export async function resolvePathPair(
  pair: ParsedPathPair,
  options: ResolvePathPairOptions = {},
): Promise<ResolvePathPairResult> {
  const folders = options.folders ?? getWorkspaceFolders() ?? []
  const isWeb = options.isWeb ?? isBrowserEnvironment()
  const stat: StatFunction =
    options.stat ?? (async (uri) => vscode.workspace.fs.stat(uri))
  const activeUri =
    options.activeUri ?? vscode.window.activeTextEditor?.document.uri
  const preferred = preferFolder(activeUri, folders)

  const leftSide = classifySide(pair.left.raw)
  const rightSide = classifySide(pair.right.raw)

  const leftPolicy = browserPolicyFailure(leftSide, isWeb, 'left')
  if (leftPolicy !== undefined) {
    return { ok: false, failure: leftPolicy }
  }
  const rightPolicy = browserPolicyFailure(rightSide, isWeb, 'right')
  if (rightPolicy !== undefined) {
    return { ok: false, failure: rightPolicy }
  }

  if (
    (leftSide.kind === 'relative' || rightSide.kind === 'relative') &&
    folders.length === 0
  ) {
    return { ok: false, failure: { kind: 'noWorkspace' } }
  }

  let leftStatus: SideStatus | undefined
  let rightStatus: SideStatus | undefined

  if (leftSide.kind === 'relative' && rightSide.kind === 'relative') {
    const candidates = await findPairCandidates(
      leftSide.raw,
      rightSide.raw,
      folders,
      stat,
    )
    if (candidates.length > 0) {
      const chosen = await chooseCandidate(
        candidates,
        preferred,
        options.pickFolder,
      )
      if (!chosen.ok) {
        return { ok: false, failure: chosen.failure }
      }
      leftStatus = chosen.entry.left
      rightStatus = chosen.entry.right
    }
  }

  if (leftStatus === undefined) {
    const resolved = await resolveSide(
      leftSide,
      folders,
      preferred,
      options.pickFolder,
      stat,
    )
    if (!resolved.ok) {
      return { ok: false, failure: resolved.failure }
    }
    leftStatus = resolved.status
  }
  if (rightStatus === undefined) {
    const resolved = await resolveSide(
      rightSide,
      folders,
      preferred,
      options.pickFolder,
      stat,
    )
    if (!resolved.ok) {
      return { ok: false, failure: resolved.failure }
    }
    rightStatus = resolved.status
  }

  return mapStatuses(pair, leftStatus, rightStatus)
}

function classifySide(raw: string): ClassifiedSide {
  if (isUriLike(raw)) {
    return { kind: 'uri', raw }
  }
  if (isAbsolutePath(raw)) {
    return { kind: 'absolute', raw }
  }
  if (raw === '~' || raw.startsWith('~/') || raw.startsWith('~\\')) {
    return { kind: 'home', raw }
  }
  return { kind: 'relative', raw }
}

function browserPolicyFailure(
  side: ClassifiedSide,
  isWeb: boolean,
  name: 'left' | 'right',
): PathPairFailure | undefined {
  if (!isWeb) {
    return undefined
  }
  if (side.kind === 'absolute' || side.kind === 'home') {
    return { kind: 'absoluteInBrowser', side: name, raw: side.raw }
  }
  if (side.kind === 'uri' && /^file:/i.test(side.raw)) {
    return { kind: 'absoluteInBrowser', side: name, raw: side.raw }
  }
  return undefined
}

async function findPairCandidates(
  leftRaw: string,
  rightRaw: string,
  folders: readonly vscode.WorkspaceFolder[],
  stat: StatFunction,
): Promise<readonly PairCandidate[]> {
  const candidates: PairCandidate[] = []
  for (const folder of folders) {
    const leftUri = vscode.Uri.joinPath(folder.uri, leftRaw)
    const rightUri = vscode.Uri.joinPath(folder.uri, rightRaw)
    const [left, right] = await Promise.all([
      statSide(leftUri, stat),
      statSide(rightUri, stat),
    ])
    if (left.kind === 'file' && right.kind === 'file') {
      candidates.push({ folder, left, right })
    }
  }
  return candidates
}

async function resolveSide(
  side: ClassifiedSide,
  folders: readonly vscode.WorkspaceFolder[],
  preferred: vscode.WorkspaceFolder | undefined,
  pickFolder:
    | ((
        candidates: readonly vscode.WorkspaceFolder[],
      ) => Promise<vscode.WorkspaceFolder | undefined>)
    | undefined,
  stat: StatFunction,
): Promise<SideResolveResult> {
  if (side.kind === 'relative') {
    const found: SideCandidate[] = []
    for (const folder of folders) {
      const uri = vscode.Uri.joinPath(folder.uri, side.raw)
      const status = await statSide(uri, stat)
      if (status.kind !== 'missing') {
        found.push({ folder, status })
      }
    }
    if (found.length === 0) {
      return { ok: true, status: { kind: 'missing' } }
    }
    if (found.length === 1) {
      return { ok: true, status: found[0].status }
    }
    const chosen = await chooseCandidate(found, preferred, pickFolder)
    if (!chosen.ok) {
      return { ok: false, failure: chosen.failure }
    }
    return { ok: true, status: chosen.entry.status }
  }

  const uri = sideUri(side)
  return { ok: true, status: await statSide(uri, stat) }
}

function sideUri(side: ClassifiedSide): vscode.Uri {
  switch (side.kind) {
    case 'uri':
      return vscode.Uri.parse(side.raw)
    case 'absolute':
      return vscode.Uri.file(side.raw)
    case 'home': {
      const home = vscode.Uri.file(os.homedir())
      const rest = side.raw === '~' ? '' : side.raw.slice(2)
      return rest === ''
        ? home
        : vscode.Uri.joinPath(home, rest.replace(/\\/g, '/'))
    }
    case 'relative':
      // Handled by `resolveSide` before this point; kept for exhaustiveness.
      return vscode.Uri.file(side.raw)
  }
}

async function chooseCandidate<
  T extends { readonly folder: vscode.WorkspaceFolder },
>(
  candidates: readonly T[],
  preferred: vscode.WorkspaceFolder | undefined,
  pickFolder:
    | ((
        candidates: readonly vscode.WorkspaceFolder[],
      ) => Promise<vscode.WorkspaceFolder | undefined>)
    | undefined,
): Promise<ChooseResult<T>> {
  if (candidates.length === 1) {
    return { ok: true, entry: candidates[0] }
  }
  const preferredCandidate = candidates.find((candidate) =>
    sameFolder(candidate.folder, preferred),
  )
  if (preferredCandidate !== undefined) {
    return { ok: true, entry: preferredCandidate }
  }
  if (pickFolder !== undefined) {
    const picked = await pickFolder(
      candidates.map((candidate) => candidate.folder),
    )
    if (picked === undefined) {
      return { ok: false, failure: { kind: 'canceled' } }
    }
    const pickedCandidate = candidates.find((candidate) =>
      sameFolder(candidate.folder, picked),
    )
    return { ok: true, entry: pickedCandidate ?? candidates[0] }
  }
  return {
    ok: false,
    failure: {
      kind: 'ambiguousFolder',
      folders: candidates.map((candidate) => candidate.folder.name),
    },
  }
}

function preferFolder(
  activeUri: vscode.Uri | undefined,
  folders: readonly vscode.WorkspaceFolder[],
): vscode.WorkspaceFolder | undefined {
  if (activeUri === undefined || folders.length === 0) {
    return undefined
  }
  return getWorkspaceFolder(activeUri)
}

function sameFolder(
  left: vscode.WorkspaceFolder,
  right: vscode.WorkspaceFolder | undefined,
): boolean {
  return right !== undefined && left.uri.toString() === right.uri.toString()
}

async function statSide(
  uri: vscode.Uri,
  stat: StatFunction,
): Promise<SideStatus> {
  try {
    const result = await stat(uri)
    if ((result.type & vscode.FileType.Directory) !== 0) {
      return { kind: 'directory', uri }
    }
    if (
      (result.type & (vscode.FileType.File | vscode.FileType.SymbolicLink)) !==
      0
    ) {
      return { kind: 'file', uri }
    }
    return { kind: 'unreadable' }
  } catch (error) {
    if (
      error instanceof vscode.FileSystemError &&
      error.code === 'FileNotFound'
    ) {
      return { kind: 'missing' }
    }
    return { kind: 'unreadable', detail: String(error) }
  }
}

function mapStatuses(
  pair: ParsedPathPair,
  left: SideStatus,
  right: SideStatus,
): ResolvePathPairResult {
  if (left.kind === 'missing' && right.kind === 'missing') {
    return {
      ok: false,
      failure: {
        kind: 'notFound',
        side: 'both',
        raw: [pair.left.raw, pair.right.raw],
      },
    }
  }
  if (left.kind === 'missing') {
    return {
      ok: false,
      failure: { kind: 'notFound', side: 'left', raw: [pair.left.raw] },
    }
  }
  if (right.kind === 'missing') {
    return {
      ok: false,
      failure: { kind: 'notFound', side: 'right', raw: [pair.right.raw] },
    }
  }
  if (left.kind === 'directory') {
    return {
      ok: false,
      failure: { kind: 'notFile', side: 'left', raw: pair.left.raw },
    }
  }
  if (right.kind === 'directory') {
    return {
      ok: false,
      failure: { kind: 'notFile', side: 'right', raw: pair.right.raw },
    }
  }
  if (left.kind === 'unreadable') {
    return {
      ok: false,
      failure: {
        kind: 'unreadable',
        side: 'left',
        raw: pair.left.raw,
        detail: left.detail,
      },
    }
  }
  if (right.kind === 'unreadable') {
    return {
      ok: false,
      failure: {
        kind: 'unreadable',
        side: 'right',
        raw: pair.right.raw,
        detail: right.detail,
      },
    }
  }
  if (left.uri.toString() === right.uri.toString()) {
    return { ok: false, failure: { kind: 'sameFile' } }
  }
  return { ok: true, left: left.uri, right: right.uri }
}
