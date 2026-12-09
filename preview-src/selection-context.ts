/**
 * Feeds the text selected in the rendered preview into the VS Code
 * `webview/context` menu.
 *
 * VS Code reads the `data-vscode-context` attribute of the right-clicked
 * element (or its closest ancestor) when the native context menu opens and
 * passes that JSON to the command. The preview sets the attribute on `<body>`
 * for its own menu section; this module keeps two extra fields in sync with the
 * current selection, so the "Compare Files by Paths…" command can use what the
 * user has selected instead of the (unreliable) active text editor.
 *
 * Keeping the attribute up to date on `selectionchange` as well as right before
 * the menu opens means the data is already current when VS Code reads it, even
 * if the browser clears the selection as part of the right-click.
 */

/** The part of `HTMLElement` used here; makes the module testable in plain Node. */
export interface SelectionContextContainer {
  getAttribute(name: string): string | null
  setAttribute(name: string, value: string): void
}

export interface PreviewSelectionInfo {
  readonly text: string
  /** Target of a link the selection is inside, if any. */
  readonly href?: string
}

/** Structural view of the DOM `Selection`; avoids DOM globals in tests. */
export interface PreviewSelectionSource {
  readonly rangeCount: number
  toString(): string
  readonly anchorNode: Node | null
}

interface AnchorLike {
  getAttribute(name: string): string | null
}

interface NodeLike {
  closest?(selector: string): AnchorLike | null
  parentElement?: NodeLike | null
}

const CONTEXT_ATTRIBUTE = 'data-vscode-context'
const PREVIEW_WEBVIEW_SECTION = 'asciidoc-preview'
// `pathPair.ts` rejects longer inputs anyway, and a huge attribute would be
// sent with every command invocation.
const MAX_SELECTED_TEXT_LENGTH = 4096
const ANCHOR_SELECTOR = 'a[data-href], a[href]'
const PAIR_SELECTOR = '[data-compare-pair]'

/**
 * Returns the text selected in the preview, plus the target of the link (or the
 * pair of the compare icon) the selection belongs to. Returns `undefined` when
 * nothing usable is selected.
 */
export function previewSelectionInfo(
  selection: PreviewSelectionSource | null,
): PreviewSelectionInfo | undefined {
  if (selection === null || selection.rangeCount === 0) {
    return undefined
  }
  const text = selection.toString()
  if (text.trim() === '' || text.length > MAX_SELECTED_TEXT_LENGTH) {
    return undefined
  }
  const href = selectedHref(selection)
  return href === undefined ? { text } : { text, href }
}

/**
 * Writes the current selection into the preview's `data-vscode-context`
 * attribute, preserving the keys contributed by the converter (the webview
 * section and `preventDefaultContextMenuItems`).
 */
export function syncSelectionContext(
  container: SelectionContextContainer,
  selection: PreviewSelectionSource | null,
): void {
  const context: Record<string, unknown> = {
    ...readContext(container),
    webviewSection: PREVIEW_WEBVIEW_SECTION,
    preventDefaultContextMenuItems: true,
  }
  const selected = previewSelectionInfo(selection)
  if (selected === undefined) {
    delete context.selectedText
    delete context.selectedHref
  } else {
    context.selectedText = selected.text
    if (selected.href === undefined) {
      delete context.selectedHref
    } else {
      context.selectedHref = selected.href
    }
  }
  const next = JSON.stringify(context)
  if (container.getAttribute(CONTEXT_ATTRIBUTE) !== next) {
    container.setAttribute(CONTEXT_ATTRIBUTE, next)
  }
}

/**
 * Starts tracking the selection of the preview document.
 *
 * The `contextmenu` listener runs in the capture phase on the document, before
 * VS Code's own listener on the webview window reads the attribute.
 */
export function installSelectionContext(
  container: HTMLElement = document.body,
): void {
  const sync = () => {
    syncSelectionContext(container, document.getSelection())
  }
  document.addEventListener('selectionchange', sync)
  document.addEventListener('contextmenu', sync, true)
  sync()
}

function selectedHref(selection: PreviewSelectionSource): string | undefined {
  let node = selection.anchorNode as NodeLike | null
  while (node) {
    // A recognized path pair carries its value directly, both on the wrapper
    // and on the icon button.
    const pairElement = node.closest?.(PAIR_SELECTOR)
    if (pairElement !== undefined && pairElement !== null) {
      const pair = pairElement.getAttribute('data-compare-pair')
      const value = pair?.trim()
      return value === undefined ||
        value === '' ||
        value.length > MAX_SELECTED_TEXT_LENGTH
        ? undefined
        : value
    }
    const anchor = node.closest?.(ANCHOR_SELECTOR)
    if (anchor !== undefined && anchor !== null) {
      const href =
        anchor.getAttribute('data-href') ?? anchor.getAttribute('href')
      const value = href?.trim()
      return value === undefined ||
        value === '' ||
        value.length > MAX_SELECTED_TEXT_LENGTH
        ? undefined
        : value
    }
    node = node.parentElement ?? null
  }
  return undefined
}

function readContext(
  container: SelectionContextContainer,
): Record<string, unknown> {
  const raw = container.getAttribute(CONTEXT_ATTRIBUTE)
  if (raw === null || raw === '') {
    return {}
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}
