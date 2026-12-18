import * as vscode from 'vscode'
import { Command } from '../core/commandManager.js'
import { AsciidocPreviewManager } from '../features/preview/previewManager.js'

/**
 * Opens the rendered preview of the source document beside its editor, or
 * reveals the preview when it is already open.
 *
 * This is the source-editor counterpart to `asciidoc.viewSource`: it keeps the
 * source visible, whereas `asciidoc.showSource` reveals the source in the
 * preview's own group.
 */
export class ViewRenderCommand implements Command {
  public readonly id = 'asciidoc.viewRender'

  public constructor(private readonly previewManager: AsciidocPreviewManager) {}

  public async execute(resource?: vscode.Uri) {
    const target = resource ?? vscode.window.activeTextEditor?.document.uri
    if (!target) {
      return
    }

    // A preview of this document may already be open (for example after using
    // "View Source Code"): focus it instead of opening a duplicate.
    if (this.previewManager.hasPreviewFor(target)) {
      this.previewManager.revealPreviewFor(target)
      return
    }

    await vscode.commands.executeCommand('asciidoc.showPreviewToSide', target)
  }
}
