/**
 * Parsing of the `old:new` path pair typed in the input box (or passed as a
 * command argument / read from the clipboard).
 *
 * This module is pure: it does not import `vscode`, so it can be unit tested in
 * plain Node. Path resolution lives in `pathPairResolver.ts`.
 */

/** Why a path pair could not be parsed. */
export type PathPairErrorCode =
  | 'empty'
  | 'missingSeparator'
  | 'emptySide'
  | 'ambiguous'
  | 'tooLong'
  | 'unterminatedQuote'
  | 'unexpectedCharacters'

export interface PathPairSide {
  /** The path without quotes or surrounding spaces; this is what the resolver uses. */
  readonly raw: string
  /** Offset of the start of the side in the original input (including the opening quote). */
  readonly start: number
  /** Offset of the end of the side (exclusive, after the closing quote). */
  readonly end: number
}

export interface ParsedPathPair {
  readonly input: string
  readonly left: PathPairSide
  readonly right: PathPairSide
  readonly separator: ':' | '=>'
}

export type ParsePathPairResult =
  | { readonly ok: true; readonly pair: ParsedPathPair }
  | {
      readonly ok: false
      readonly error: PathPairErrorCode
      readonly side?: 'left' | 'right'
    }

/**
 * A failure of the pair feature after parsing, or a parse failure wrapped in the
 * same shape so the UI can show every error through one code path.
 */
export type PathPairFailure =
  | {
      readonly kind: 'parse'
      readonly code: PathPairErrorCode
      readonly side?: 'left' | 'right'
    }
  | {
      readonly kind: 'notFound'
      readonly side: 'left' | 'right' | 'both'
      readonly raw: readonly string[]
    }
  | {
      readonly kind: 'notFile'
      readonly side: 'left' | 'right'
      readonly raw: string
    }
  | {
      readonly kind: 'unreadable'
      readonly side: 'left' | 'right'
      readonly raw: string
      readonly detail?: string
    }
  | { readonly kind: 'sameFile' }
  | {
      readonly kind: 'notAsciidoc'
      readonly side: 'left' | 'right'
      readonly raw: string
    }
  | { readonly kind: 'noWorkspace' }
  | {
      readonly kind: 'absoluteInBrowser'
      readonly side: 'left' | 'right'
      readonly raw: string
    }
  | { readonly kind: 'ambiguousFolder'; readonly folders: readonly string[] }
  | { readonly kind: 'canceled' }

export interface FailureMessage {
  readonly key: string
  readonly args: readonly (string | number)[]
  readonly severity: 'error' | 'info'
}

const MAX_LENGTH = 4096

export function parsePathPair(input: string): ParsePathPairResult {
  if (input.length > MAX_LENGTH) {
    return { ok: false, error: 'tooLong' }
  }
  const trimmed = input.trim()
  // `""` and `''` are what is left when the user clears a quoted pair.
  if (trimmed === '' || trimmed === '""' || trimmed === "''") {
    return { ok: false, error: 'empty' }
  }

  let cursor = skipSpaces(input, 0)
  if (cursor >= input.length) {
    return { ok: false, error: 'empty' }
  }

  let left: PathPairSide
  let separator: ':' | '=>'

  if (isQuote(input[cursor])) {
    const quoted = readQuotedSide(input, cursor)
    if ('error' in quoted) {
      return { ok: false, error: quoted.error, side: 'left' }
    }
    left = quoted.side
    cursor = skipSpaces(input, left.end)
    const found = separatorAt(input, cursor)
    if (found === undefined) {
      return cursor >= input.length
        ? { ok: false, error: 'missingSeparator', side: 'left' }
        : { ok: false, error: 'unexpectedCharacters', side: 'left' }
    }
    separator = found.separator
    cursor += found.separator.length
  } else {
    const found = findSeparator(input, cursor)
    if (found === undefined) {
      return { ok: false, error: 'missingSeparator', side: 'left' }
    }
    left = trimSide(input, cursor, found.index)
    separator = found.separator
    cursor = found.index + found.separator.length
  }

  cursor = skipSpaces(input, cursor)
  if (cursor >= input.length) {
    return { ok: false, error: 'emptySide', side: 'right' }
  }

  let right: PathPairSide
  if (isQuote(input[cursor])) {
    const quoted = readQuotedSide(input, cursor)
    if ('error' in quoted) {
      return { ok: false, error: quoted.error, side: 'right' }
    }
    right = quoted.side
    if (skipSpaces(input, right.end) < input.length) {
      return { ok: false, error: 'unexpectedCharacters', side: 'right' }
    }
  } else {
    if (findSeparator(input, cursor) !== undefined) {
      return { ok: false, error: 'ambiguous', side: 'right' }
    }
    right = trimSide(input, cursor, input.length)
  }

  if (left.raw === '') {
    return { ok: false, error: 'emptySide', side: 'left' }
  }
  if (right.raw === '') {
    return { ok: false, error: 'emptySide', side: 'right' }
  }

  return { ok: true, pair: { input, left, right, separator } }
}

/**
 * Normalizes text coming from the clipboard (or a string command argument):
 * strips a Markdown code fence or inline backticks, joins two lines with `:`,
 * and drops a trailing list bullet. A single path without a separator gets a
 * trailing `:` so the input box opens with the cursor after it.
 */
export function normalizeClipboardText(text: string): string {
  let value = text.trim()
  if (value === '') {
    return ''
  }

  let lines = value.split(/\r?\n/)
  if (lines.length >= 2) {
    const first = lines[0].trim()
    const last = lines[lines.length - 1].trim()
    const fence = fenceCharacter(first)
    if (fence !== undefined && isClosingFence(last, fence)) {
      lines = lines.slice(1, -1)
      value = lines.join('\n').trim()
    }
  }

  if (value.length >= 2 && value.startsWith('`') && value.endsWith('`')) {
    value = value.slice(1, -1).trim()
  }
  if (value === '') {
    return ''
  }

  lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')

  if (lines.length === 2) {
    return `${stripBullet(lines[0])}:${stripBullet(lines[1])}`
  }
  if (lines.length === 1) {
    const line = stripBullet(lines[0])
    if (parsePathPair(line).ok) {
      return line
    }
    if (findSeparator(line, 0) === undefined) {
      return `${line}:`
    }
    return line
  }
  return value
}

/**
 * Quotes a path for the input box when it would otherwise be split in the wrong
 * place (a colon, a leading/trailing space). Windows drive colons and URIs are
 * left alone.
 */
export function quotePathForInput(value: string): string {
  if (value === '') {
    return value
  }
  const needsQuote =
    value !== value.trim() || findSeparator(value, 0) !== undefined
  if (!needsQuote) {
    return value
  }
  if (!value.includes('"')) {
    return `"${value}"`
  }
  if (!value.includes("'")) {
    return `'${value}'`
  }
  // A path with both quote characters cannot be represented in P0.
  return value
}

/** Whether the value is a Windows drive/UNC path or a POSIX absolute path. */
export function isAbsolutePath(value: string): boolean {
  return (
    /^[A-Za-z]:[\\/]/.test(value) ||
    /^\\\\/.test(value) ||
    value.startsWith('/')
  )
}

/** Whether the value carries a scheme, e.g. `file:` or `vscode-vfs://`. */
export function isUriLike(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(value) || /^file:/i.test(value)
}

/** Shortens a path in the middle so both its start and end stay visible. */
export function truncateMiddle(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value
  }
  if (maxLength <= 1) {
    return '…'
  }
  const keep = maxLength - 1
  const head = Math.ceil(keep / 2)
  const tail = Math.floor(keep / 2)
  return `${value.slice(0, head)}…${tail > 0 ? value.slice(-tail) : ''}`
}

export function failureMessage(
  failure: PathPairFailure,
): FailureMessage | undefined {
  switch (failure.kind) {
    case 'parse':
      switch (failure.code) {
        case 'empty':
        case 'missingSeparator':
          return {
            key: 'diff.paths.missingSeparator',
            args: [],
            severity: 'error',
          }
        case 'emptySide':
          return { key: 'diff.paths.emptySide', args: [], severity: 'error' }
        case 'ambiguous':
          return { key: 'diff.paths.ambiguous', args: [], severity: 'error' }
        case 'tooLong':
          return { key: 'diff.paths.tooLong', args: [], severity: 'error' }
        case 'unterminatedQuote':
          return {
            key: 'diff.paths.unterminatedQuote',
            args: [],
            severity: 'error',
          }
        case 'unexpectedCharacters':
          return { key: 'diff.paths.invalidPair', args: [], severity: 'error' }
      }
      return undefined
    case 'notFound':
      if (failure.side === 'both') {
        return {
          key: 'diff.paths.notFoundBoth',
          args: [failure.raw[0] ?? '', failure.raw[1] ?? ''],
          severity: 'error',
        }
      }
      return {
        key: 'diff.paths.notFound',
        args: [failure.raw[0] ?? ''],
        severity: 'error',
      }
    case 'notFile':
      return {
        key: 'diff.paths.notFile',
        args: [failure.raw],
        severity: 'error',
      }
    case 'unreadable':
      return {
        key: 'diff.paths.unreadable',
        args: [failure.raw, failure.detail ?? ''],
        severity: 'error',
      }
    case 'sameFile':
      return { key: 'diff.sameFile', args: [], severity: 'error' }
    case 'notAsciidoc':
      return {
        key: 'diff.paths.notAsciidoc',
        args: [failure.raw],
        severity: 'error',
      }
    case 'noWorkspace':
      return { key: 'diff.paths.noWorkspace', args: [], severity: 'error' }
    case 'absoluteInBrowser':
      return {
        key: 'diff.paths.absoluteInBrowser',
        args: [],
        severity: 'error',
      }
    case 'ambiguousFolder':
      return { key: 'diff.paths.chooseFolder', args: [], severity: 'info' }
    case 'canceled':
      return undefined
  }
}

/**
 * Range (in the input box) to select when the pair is reopened from a failure:
 * the offending side when it is known, otherwise the whole value.
 */
export function selectionForFailure(
  failure: PathPairFailure,
  input: string,
): readonly [number, number] | undefined {
  switch (failure.kind) {
    case 'canceled':
    case 'ambiguousFolder':
      return undefined
    case 'sameFile':
      return [0, input.length]
    case 'notFound':
      if (failure.side === 'both') {
        return [0, input.length]
      }
      return sideSelection(input, failure.side)
    case 'notFile':
    case 'unreadable':
    case 'notAsciidoc':
    case 'absoluteInBrowser':
      return sideSelection(input, failure.side)
    case 'noWorkspace':
      return [0, input.length]
    case 'parse':
      if (failure.code === 'emptySide') {
        return [input.length, input.length]
      }
      return [0, input.length]
  }
}

function sideSelection(
  input: string,
  side: 'left' | 'right',
): readonly [number, number] {
  const parsed = parsePathPair(input)
  if (!parsed.ok) {
    return [0, input.length]
  }
  const value = side === 'left' ? parsed.pair.left : parsed.pair.right
  return [value.start, value.end]
}

function readQuotedSide(
  text: string,
  start: number,
): { readonly side: PathPairSide } | { readonly error: PathPairErrorCode } {
  const quote = text[start]
  const closing = text.indexOf(quote, start + 1)
  if (closing === -1) {
    return { error: 'unterminatedQuote' }
  }
  return {
    side: {
      raw: text.slice(start + 1, closing),
      start,
      end: closing + 1,
    },
  }
}

function trimSide(text: string, start: number, end: number): PathPairSide {
  let first = start
  while (first < end && isSpace(text[first])) {
    first++
  }
  let last = end
  while (last > first && isSpace(text[last - 1])) {
    last--
  }
  return { raw: text.slice(first, last), start: first, end: last }
}

/**
 * Finds the first separator in the unquoted side starting at `sideStart`,
 * skipping Windows drive colons (`C:\`) and URI scheme colons (`file://`).
 */
function findSeparator(
  text: string,
  sideStart: number,
): { readonly index: number; readonly separator: ':' | '=>' } | undefined {
  for (let i = sideStart; i < text.length; i++) {
    const char = text[i]
    if (char === '=' && text[i + 1] === '>') {
      return { index: i, separator: '=>' }
    }
    if (char !== ':') {
      continue
    }
    if (isWindowsDriveColon(text, sideStart, i)) {
      continue
    }
    if (isUriSchemeColon(text, sideStart, i)) {
      continue
    }
    return { index: i, separator: ':' }
  }
  return undefined
}

function separatorAt(
  text: string,
  index: number,
): { readonly separator: ':' | '=>' } | undefined {
  if (text.startsWith('=>', index)) {
    return { separator: '=>' }
  }
  if (text[index] === ':') {
    return { separator: ':' }
  }
  return undefined
}

function isWindowsDriveColon(
  text: string,
  sideStart: number,
  index: number,
): boolean {
  return (
    index === sideStart + 1 &&
    /[A-Za-z]/.test(text[sideStart]) &&
    (text[index + 1] === '\\' || text[index + 1] === '/')
  )
}

function isUriSchemeColon(
  text: string,
  sideStart: number,
  index: number,
): boolean {
  const scheme = text.slice(sideStart, index)
  if (!/^[A-Za-z][A-Za-z0-9+.-]*$/.test(scheme)) {
    return false
  }
  if (text[index + 1] === '/' && text[index + 2] === '/') {
    return true
  }
  return scheme.toLowerCase() === 'file' && text[index + 1] === '/'
}

function skipSpaces(text: string, start: number): number {
  let index = start
  while (index < text.length && isSpace(text[index])) {
    index++
  }
  return index
}

function isSpace(char: string | undefined): boolean {
  return char !== undefined && /\s/.test(char)
}

function isQuote(char: string): boolean {
  return char === '"' || char === "'"
}

function fenceCharacter(line: string): '`' | '~' | undefined {
  if (line.startsWith('```')) {
    return '`'
  }
  if (line.startsWith('~~~')) {
    return '~'
  }
  return undefined
}

function isClosingFence(line: string, fence: '`' | '~'): boolean {
  return fence === '`' ? /^`{3,}$/.test(line) : /^~{3,}$/.test(line)
}

function stripBullet(line: string): string {
  return line.replace(/^[-*]\s+/, '')
}
