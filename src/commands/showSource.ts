import * as vscode from 'vscode'
import { Command } from '../core/commandManager.js'
import { PreviewOnOpenManager } from '../features/preview/openInPreview.js'
import { AsciidocPreviewManager } from '../features/preview/previewManager.js'

export class ShowSourceCommand implements Command {
  public readonly id = 'asciidoc.showSource'

  constructor(
    private readonly previewManager: AsciidocPreviewManager,
    private readonly previewOnOpen: PreviewOnOpenManager,
  ) {}

  public execute() {
    const resource = this.previewManager.activePreviewResource
    if (!resource) {
      return undefined
    }
    return vscode.workspace.openTextDocument(resource).then((document) => {
      // The title-bar toggle explicitly asks for source, so preview-first
      // mode must not redirect the editor back to the preview.
      this.previewOnOpen.allowSourceEditorFor(resource)
      return vscode.window.showTextDocument(
        document,
        this.previewManager.activePreviewResourceColumn,
      )
    })
  }
}
