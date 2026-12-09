/**
 * Smart recognition of `old:new` path pairs in the rendered preview.
 *
 * A pair that looks like two AsciiDoc files (both sides end with `.adoc`, `.ad`,
 * `.asciidoc` or `.asc`) keeps its text untouched and gets a small comparison
 * icon before it. Clicking the icon sends the pair to the extension host, which
 * validates it and opens the rendered comparison.
 *
 * Detection is intentionally conservative: both sides must look like AsciiDoc
 * files, only the configured separators are recognized, and candidates inside
 * code, links, math or already decorated pairs are ignored. The extension host
 * still does the authoritative validation (the files must exist and be
 * AsciiDoc), so a false positive only shows the usual error instead of opening
 * a comparison.
 */

/** The separators the feature understands; the setting uses the same values. */
export const PATH_PAIR_SEPARATORS = [':', '=>'] as const
export type PathPairSeparator = (typeof PATH_PAIR_SEPARATORS)[number]

/** A path pair found in a text node. */
export interface PathPairMatch {
  readonly start: number
  readonly end: number
  /** The text as rendered, kept as the visible label. */
  readonly text: string
  /** The pair sent to the command, with a rendered `⇒` normalized to `=>`. */
  readonly pair: string
}

const ASCIIDOC_EXTENSION = /\.(?:adoc|ad|asciidoc|asc)$/i
// `pathPair.ts` rejects longer input, so a longer match cannot be opened.
const MAX_PAIR_LENGTH = 4096
// Characters that end a path token. A colon is not a boundary: it is the pair
// separator, a Windows drive colon, or part of a URI scheme.
const BOUNDARY = /[\s()[\]{}<>"'`,;!?|]/
const TRAILING_PUNCTUATION = /[.,;:!?]/
const SPACE = /\s/

const COMPARE_ICON = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true" focusable="false"><path d="M3 5.5h8M8.5 3 11 5.5 8.5 8M13 10.5H5M7.5 8 5 10.5 7.5 13" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`

const SKIP_SELECTOR = [
  'a',
  'button',
  'code',
  'pre',
  'script',
  'style',
  'textarea',
  'svg',
  'canvas',
  'template',
  'math',
  'mjx-container',
  '.MathJax',
  '.stem',
  '.stemblock',
  '.math',
  '.preview-compare-pair',
].join(', ')

/**
 * Finds the path pairs in a plain text string, in document order.
 *
 * Only `separators` are recognized (`:` and/or `=>`). The matcher supports
 * optional spaces around the separator, relative paths, absolute paths, `~` and
 * Windows drive paths. Quoted paths (for a colon or a space inside a path) are
 * not recognized automatically; they remain editable through **Compare Files by
 * Paths…**.
 */
export function findPathPairs(
  text: string,
  separators: readonly string[] = PATH_PAIR_SEPARATORS,
): PathPairMatch[] {
  const matches: PathPairMatch[] = []
  let index = 0
  while (index < text.length) {
    const separator = separatorAt(text, index, separators)
    if (separator === undefined) {
      index++
      continue
    }

    const start = tokenStart(text, separator.start)
    const end = tokenEnd(text, separator.end)
    if (start < separator.start && end > separator.end) {
      const left = text.slice(start, separator.start).trim()
      const right = text.slice(separator.end, end).trim()
      const rendered = text.slice(start, end)
      // Asciidoctor renders `=>` as `⇒`; the command only understands `=>`.
      const pair = `${text.slice(start, separator.start)}${separator.value}${text.slice(separator.end, end)}`
      if (
        pair.length <= MAX_PAIR_LENGTH &&
        isAsciidocPath(left) &&
        isAsciidocPath(right)
      ) {
        matches.push({ start, end, text: rendered, pair })
        index = end
        continue
      }
    }
    index = separator.end
  }
  return matches
}

/**
 * Wraps every recognized pair in `root` in a neutral inline span that keeps the
 * original text and adds a comparison icon before it. Idempotent: text already
 * wrapped in `.preview-compare-pair` is skipped.
 */
export function addPathPairIcons(
  root: ParentNode,
  separators: readonly string[],
  title: string,
): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (node.data.trim() === '') {
      continue
    }
    if (node.parentElement?.closest(SKIP_SELECTOR)) {
      continue
    }
    if (findPathPairs(node.data, separators).length > 0) {
      nodes.push(node)
    }
  }
  for (const node of nodes) {
    replaceMatches(node, separators, title)
  }
}

/**
 * Removes the icons while keeping their text before the next render (used when
 * the feature is disabled). The text is preserved; a new pass can decorate it
 * again if the setting is re-enabled.
 */
export function removePathPairIcons(root: ParentNode): void {
  for (const pairElement of Array.from(
    root.querySelectorAll('.preview-compare-pair'),
  )) {
    const text =
      pairTextNode(pairElement)?.textContent ??
      pairElement.getAttribute('data-compare-pair') ??
      ''
    pairElement.replaceWith(document.createTextNode(text))
  }
}

/**
 * Refreshes the pairs left over from a previous render before the next
 * decoration pass. Morphdom may reuse a wrapper while replacing its text, so a
 * wrapper whose label is no longer the same pair (or whose icon disappeared) is
 * unwrapped instead of keeping a stale action.
 */
export function refreshPathPairIcons(
  root: ParentNode,
  separators: readonly string[],
): void {
  for (const pairElement of Array.from(
    root.querySelectorAll('.preview-compare-pair'),
  )) {
    const pair = pairElement.getAttribute('data-compare-pair') ?? ''
    const textNode = pairTextNode(pairElement)
    const text = textNode?.textContent ?? ''
    const hasIcon = pairElement.querySelector('.preview-compare-icon') !== null
    const matches = findPathPairs(text, separators)
    const valid =
      matches.length === 1 &&
      matches[0].start === 0 &&
      matches[0].end === text.length &&
      matches[0].pair === pair
    if (valid && hasIcon) {
      continue
    }
    pairElement.replaceWith(document.createTextNode(textNode ? text : pair))
  }
}

/** The plain-text part of a pair wrapper, wherever the icon sits around it. */
function pairTextNode(element: Element): Text | null {
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === 3) {
      return child as Text
    }
  }
  return null
}

function replaceMatches(
  node: Text,
  separators: readonly string[],
  title: string,
): void {
  const matches = findPathPairs(node.data, separators)
  if (matches.length === 0) {
    return
  }
  const fragment = document.createDocumentFragment()
  let last = 0
  for (const match of matches) {
    if (match.start > last) {
      fragment.append(
        document.createTextNode(node.data.slice(last, match.start)),
      )
    }
    fragment.append(createPathPairElement(match.text, match.pair, title))
    last = match.end
  }
  if (last < node.data.length) {
    fragment.append(document.createTextNode(node.data.slice(last)))
  }
  node.replaceWith(fragment)
}

function createPathPairElement(
  text: string,
  pair: string,
  title: string,
): HTMLSpanElement {
  const wrapper = document.createElement('span')
  wrapper.className = 'preview-compare-pair'
  wrapper.dataset.comparePair = pair

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'preview-compare-icon'
  button.dataset.comparePair = pair
  if (title) {
    button.title = title
    button.setAttribute('aria-label', title)
  }
  button.innerHTML = COMPARE_ICON
  wrapper.append(button)

  // The text stays plain text: selecting and copying it still yields the pair.
  wrapper.append(document.createTextNode(text))
  return wrapper
}

interface Separator {
  readonly start: number
  readonly end: number
  readonly value: ':' | '=>'
}

function separatorAt(
  text: string,
  index: number,
  separators: readonly string[],
): Separator | undefined {
  if (separators.includes('=>')) {
    if (text[index] === '=' && text[index + 1] === '>') {
      return { start: index, end: index + 2, value: '=>' }
    }
    // Asciidoctor's default replacements turn `=>` into the `⇒` character.
    if (text[index] === '⇒') {
      return { start: index, end: index + 1, value: '=>' }
    }
  }
  if (!separators.includes(':') || text[index] !== ':') {
    return undefined
  }
  if (isDriveColon(text, index) || isUriSchemeColon(text, index)) {
    return undefined
  }
  return { start: index, end: index + 1, value: ':' }
}

function tokenStart(text: string, separatorStart: number): number {
  let end = separatorStart
  while (end > 0 && SPACE.test(text[end - 1])) {
    end--
  }
  let start = end
  while (start > 0 && !BOUNDARY.test(text[start - 1])) {
    start--
  }
  return start
}

function tokenEnd(text: string, separatorEnd: number): number {
  let start = separatorEnd
  while (start < text.length && SPACE.test(text[start])) {
    start++
  }
  let end = start
  while (end < text.length && !BOUNDARY.test(text[end])) {
    end++
  }
  while (end > start && TRAILING_PUNCTUATION.test(text[end - 1])) {
    end--
  }
  return end
}

/** A Windows drive colon (`C:\`) is part of the path, not a pair separator. */
function isDriveColon(text: string, index: number): boolean {
  if (index < 1 || !/[A-Za-z]/.test(text[index - 1])) {
    return false
  }
  if (text[index + 1] !== '\\' && text[index + 1] !== '/') {
    return false
  }
  return (
    index === 1 || text[index - 2] === ':' || BOUNDARY.test(text[index - 2])
  )
}

/** The colon of a URI scheme (`https://`, `file:/`) is not a pair separator. */
function isUriSchemeColon(text: string, index: number): boolean {
  if (text[index + 1] === '/' && text[index + 2] === '/') {
    return true
  }
  let schemeStart = index - 1
  while (schemeStart >= 0 && /[A-Za-z0-9+.-]/.test(text[schemeStart])) {
    schemeStart--
  }
  const scheme = text.slice(schemeStart + 1, index).toLowerCase()
  return scheme === 'file' && text[index + 1] === '/'
}

function isAsciidocPath(side: string): boolean {
  if (side === '' || !ASCIIDOC_EXTENSION.test(side)) {
    return false
  }
  if (side.includes('://')) {
    return false
  }
  // A side may contain only a Windows drive colon; any other colon means this
  // is not a plain path (a URI, a third path, a quoted path...).
  for (let index = 0; index < side.length; index++) {
    if (side[index] === ':' && !isDriveColon(side, index)) {
      return false
    }
  }
  return true
}
