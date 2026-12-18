import * as vscode from 'vscode'
import {
  DEFAULT_SELECTION_ORDER,
  isSelectionOrder,
  type SelectionOrder,
} from './selectionOrderMode.js'

/**
 * Reads `asciidoc.diff.selectionOrder`, falling back to `newFirst` when the
 * setting is unset or holds an unknown value.
 */
export function getSelectionOrder(): SelectionOrder {
  const value = vscode.workspace
    .getConfiguration('asciidoc.diff')
    .get<string>('selectionOrder')
  return isSelectionOrder(value) ? value : DEFAULT_SELECTION_ORDER
}
