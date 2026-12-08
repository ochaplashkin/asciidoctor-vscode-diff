/**
 * Human-readable names of the two compared files.
 *
 * The main scenario is comparing two versions of the same document, so both
 * sides are almost always named `index.adoc`: `OLD index.adoc` / `NEW index.adoc`
 * does not tell which version is which. When the basenames collide, the parent
 * directory is added (`v1/index.adoc`, `v2/index.adoc`); the full path stays
 * available for the tooltip.
 *
 * This module is pure, like the rest of the path helpers; it can be unit tested
 * in plain Node.
 */

import * as path from 'node:path'
import { truncateMiddle } from './pathPair.js'

/**
 * Longest label of one side shown in the editor tab.
 *
 * The tab has to stay narrow enough for its close button to remain visible, so
 * unlike the comparison header it cannot show an arbitrary path.
 */
export const DIFF_TAB_TITLE_SIDE_MAX_LENGTH = 18

export interface DiffTitles {
  /** Short label of the old side. */
  readonly left: string
  /** Short label of the new side. */
  readonly right: string
  /** Full path of the old side, for the tooltip. */
  readonly leftFullPath: string
  /** Full path of the new side, for the tooltip. */
  readonly rightFullPath: string
}

export function diffTitles(leftPath: string, rightPath: string): DiffTitles {
  const leftBase = path.basename(leftPath)
  const rightBase = path.basename(rightPath)
  if (leftBase !== rightBase) {
    return {
      left: leftBase,
      right: rightBase,
      leftFullPath: leftPath,
      rightFullPath: rightPath,
    }
  }
  const leftParent = path.basename(path.dirname(leftPath))
  const rightParent = path.basename(path.dirname(rightPath))
  if (leftParent !== rightParent) {
    return {
      left: joinLabel(leftParent, leftBase),
      right: joinLabel(rightParent, rightBase),
      leftFullPath: leftPath,
      rightFullPath: rightPath,
    }
  }
  // Same file name in directories that are named the same too: two parent names
  // cannot disambiguate them, so fall back to the full paths.
  return {
    left: leftPath,
    right: rightPath,
    leftFullPath: leftPath,
    rightFullPath: rightPath,
  }
}

export interface DiffTabTitles {
  /** Label of the old side in the editor tab. */
  readonly left: string
  /** Label of the new side in the editor tab. */
  readonly right: string
}

/**
 * Labels of the two files for the editor tab.
 *
 * `diffTitles` falls back to the full paths when the short names cannot tell the
 * two files apart, and a basename can be long on its own. A tab label has to
 * stay short, otherwise the tab grows wider than the tab bar and its close
 * button is pushed out of view. When the regular labels are too long, the tab
 * shows the shortest suffix that still distinguishes the two paths. The full
 * names remain available in the comparison header and its tooltip.
 */
export function diffTabTitles(
  leftPath: string,
  rightPath: string,
): DiffTabTitles {
  const titles = diffTitles(leftPath, rightPath)
  if (
    titles.left.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH &&
    titles.right.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH
  ) {
    return { left: titles.left, right: titles.right }
  }
  const suffixes = distinguishingSuffixes(leftPath, rightPath)
  return {
    left: compactLabel(suffixes.left),
    right: compactLabel(suffixes.right),
  }
}

/** Where a compact tab label comes from. */
type TabLabelSource =
  | {
      readonly kind: 'suffix'
      /** The distinguishing path component followed by the common tail. */
      readonly parts: readonly string[]
      /** Whether components before the distinguishing one were dropped. */
      readonly elidedStart: boolean
    }
  | { readonly kind: 'path'; readonly value: string }

/**
 * Splits a path into its components, ignoring the root so that two paths from
 * different roots can share a suffix.
 */
function pathParts(value: string): string[] {
  const { root } = path.parse(value)
  return value
    .slice(root.length)
    .split(path.sep)
    .filter((part) => part !== '')
}

/**
 * Finds the shortest pair of path suffixes that still differs.
 *
 * For `/old/release/docs/index.adoc` and `/new/release/docs/index.adoc` this is
 * `old/docs/index.adoc` and `new/docs/index.adoc`: the common
 * `release/docs/index.adoc` tail is kept once and the differing ancestor
 * replaces the long shared prefix.
 */
function distinguishingSuffixes(
  leftPath: string,
  rightPath: string,
): { readonly left: TabLabelSource; readonly right: TabLabelSource } {
  const left = pathParts(leftPath)
  const right = pathParts(rightPath)
  if (left.length === 0 || right.length === 0) {
    return {
      left: { kind: 'path', value: leftPath },
      right: { kind: 'path', value: rightPath },
    }
  }
  let common = 0
  while (
    common < left.length &&
    common < right.length &&
    left[left.length - 1 - common] === right[right.length - 1 - common]
  ) {
    common++
  }
  // One path is a suffix of the other (or the paths are equal): no suffix can
  // tell them apart, so keep the full paths and let the length cap shorten them.
  if (common === left.length || common === right.length) {
    return {
      left: { kind: 'path', value: leftPath },
      right: { kind: 'path', value: rightPath },
    }
  }
  const leftStart = left.length - common - 1
  const rightStart = right.length - common - 1
  return {
    left: {
      kind: 'suffix',
      parts: left.slice(leftStart),
      elidedStart: leftStart > 0,
    },
    right: {
      kind: 'suffix',
      parts: right.slice(rightStart),
      elidedStart: rightStart > 0,
    },
  }
}

/**
 * Fits a distinguishing suffix into the tab. When the whole suffix is too long,
 * its first (distinguishing) and last (file name) components are kept and the
 * middle is replaced by an ellipsis; if even that does not fit, the label is
 * shortened in the middle.
 */
function compactLabel(source: TabLabelSource): string {
  const prefix = source.kind === 'suffix' && source.elidedStart ? '…/' : ''
  const body = source.kind === 'path' ? source.value : source.parts.join('/')
  const value = `${prefix}${body}`
  if (value.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH) {
    return value
  }
  if (source.kind === 'suffix' && source.parts.length > 1) {
    const first = source.parts[0]
    const last = source.parts[source.parts.length - 1]
    const middle = `${prefix}${first}/…/${last}`
    if (middle.length <= DIFF_TAB_TITLE_SIDE_MAX_LENGTH) {
      return middle
    }
  }
  // Shorten the distinguishing suffix itself rather than the whole label: its
  // first component is what tells the two files apart, so it must not be
  // dropped together with the shared prefix.
  if (source.kind === 'suffix') {
    return `${prefix}${truncateMiddle(
      body,
      DIFF_TAB_TITLE_SIDE_MAX_LENGTH - prefix.length,
    )}`
  }
  return truncateMiddle(value, DIFF_TAB_TITLE_SIDE_MAX_LENGTH)
}

function joinLabel(parent: string, base: string): string {
  return parent !== '' ? `${parent}/${base}` : base
}
