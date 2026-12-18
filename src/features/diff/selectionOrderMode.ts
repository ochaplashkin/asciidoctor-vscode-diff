/**
 * Values of `asciidoc.diff.selectionOrder` (must match the enum in
 * `package.json`).
 *
 * This module is vscode-free so the validation rule can be unit-tested in
 * Node.js. The setting is read through `selectionOrder.ts`.
 */
export const SELECTION_ORDERS = ['newFirst', 'oldFirst'] as const

export type SelectionOrder = (typeof SELECTION_ORDERS)[number]

/** The order used when the setting is unset or holds an unknown value. */
export const DEFAULT_SELECTION_ORDER: SelectionOrder = 'newFirst'

/**
 * Validates an untrusted setting value (for example one coming from a
 * hand-edited `settings.json`) against the known orders.
 */
export function isSelectionOrder(value: unknown): value is SelectionOrder {
  return (
    typeof value === 'string' &&
    (SELECTION_ORDERS as readonly string[]).includes(value)
  )
}
