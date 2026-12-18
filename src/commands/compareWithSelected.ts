import * as vscode from 'vscode'
import { Command } from '../core/commandManager.js'
import { t } from '../core/l10n.js'
import { CompareSelection } from '../features/diff/compareSelection.js'
import { AsciidocDiffManager } from '../features/diff/diffManager.js'
import { getSelectionOrder } from '../features/diff/selectionOrder.js'
import type { SelectionOrder } from '../features/diff/selectionOrderMode.js'

function sameUri(left: vscode.Uri, right: vscode.Uri): boolean {
  return left.toString() === right.toString()
}

/**
 * Compares the single selected file with the clicked (or active) file. The
 * first selected file takes the side chosen by
 * `asciidoc.diff.selectionOrder`: `newFirst` makes it the new/right side and the
 * clicked file the old/left one, while `oldFirst` reverses that.
 *
 * When the selection is a pair kept after a previous comparison, clicking
 * either file reopens that pair instead of starting a new comparison. Clicking
 * any other file compares it with the pair's old side and replaces the pair,
 * regardless of the setting, because the pair already fixes both sides.
 *
 * Starting a comparison turns the selection into the compared pair, so both
 * files carry the Explorer badge while the panel is open. The selection is not
 * cleared here: once the comparison panel closes,
 * `asciidoc.diff.preserveSelection` decides which side(s) stay selected.
 */
export class CompareWithSelectedCommand implements Command {
  public readonly id = 'asciidoc.compareWithSelected'

  constructor(
    private readonly manager: AsciidocDiffManager,
    private readonly selection: CompareSelection,
    /** Read at call time so changing the setting needs no reload. */
    private readonly getOrder: () => SelectionOrder = getSelectionOrder,
  ) {}

  public async execute(uri?: vscode.Uri): Promise<void> {
    const target = uri ?? vscode.window.activeTextEditor?.document.uri
    if (target === undefined) {
      return
    }
    const pair = this.selection.pair
    if (pair !== undefined) {
      if (sameUri(target, pair.left) || sameUri(target, pair.right)) {
        await this.manager.open(pair.left, pair.right)
        return
      }
      // The saved pair keeps its sides; the third file becomes the new side.
      this.selection.selectPair(pair.left, target)
      await this.manager.open(pair.left, target)
      return
    }
    const selected = this.selection.selected
    if (selected === undefined) {
      vscode.window.showInformationMessage(t('diff.selection.none')).then()
      return
    }
    if (sameUri(target, selected)) {
      vscode.window.showInformationMessage(t('diff.selection.sameFile')).then()
      return
    }
    // The first selected file takes the configured side; the file Compare is
    // invoked on takes the other one.
    const [left, right] =
      this.getOrder() === 'newFirst' ? [target, selected] : [selected, target]
    // Mark both sides of the comparison as soon as it starts; the close event
    // later applies `asciidoc.diff.preserveSelection`.
    this.selection.selectPair(left, right)
    await this.manager.open(left, right)
  }
}
