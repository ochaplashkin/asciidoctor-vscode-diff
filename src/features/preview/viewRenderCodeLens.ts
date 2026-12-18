import * as vscode from 'vscode'
import { t as l10nT } from '../../core/l10n.js'

/**
 * Offers a "View Render" action above the first line of an AsciiDoc source
 * editor, mirroring the in-preview "View Source Code" action.
 *
 * The command opens or reveals the rendered preview beside the source instead
 * of replacing it, so the source editor stays visible.
 */
export class ViewRenderCodeLensProvider implements vscode.CodeLensProvider {
  public provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    return [
      new vscode.CodeLens(new vscode.Range(0, 0, 0, 0), {
        title: l10nT('preview.viewRender'),
        command: 'asciidoc.viewRender',
        arguments: [document.uri],
      }),
    ]
  }
}
