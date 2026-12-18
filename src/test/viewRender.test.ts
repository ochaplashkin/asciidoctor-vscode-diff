import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import * as vscode from 'vscode'
import { t as l10nT } from '../core/l10n.js'
import { ViewRenderCodeLensProvider } from '../features/preview/viewRenderCodeLens.js'
import { createFile, removeFiles } from './workspaceHelper.js'

function tick(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor<T>(
  predicate: () => T | undefined,
  message: string,
  timeout = 4000,
): Promise<T> {
  const deadline = Date.now() + timeout
  for (;;) {
    const value = predicate()
    if (value !== undefined) {
      return value
    }
    if (Date.now() > deadline) {
      throw new Error(message)
    }
    await tick(50)
  }
}

function allTabs(): vscode.Tab[] {
  return vscode.window.tabGroups.all.flatMap((group) => group.tabs)
}

function findTextTab(resource: vscode.Uri): vscode.Tab | undefined {
  return allTabs().find(
    (tab) =>
      tab.input instanceof vscode.TabInputText &&
      tab.input.uri.toString() === resource.toString(),
  )
}

function findPreviewTabs(label: string): vscode.Tab[] {
  return allTabs().filter(
    (tab) =>
      tab.input instanceof vscode.TabInputWebview &&
      tab.input.viewType.endsWith('asciidoc.preview') &&
      tab.label.includes(label),
  )
}

function findPreviewTab(label: string): vscode.Tab | undefined {
  return findPreviewTabs(label)[0]
}

async function closeTabs(tabs: (vscode.Tab | undefined)[]) {
  for (const tab of tabs) {
    if (tab) {
      await vscode.window.tabGroups.close(tab)
    }
  }
}

async function registeredCodeLenses(resource: vscode.Uri) {
  const lenses = await vscode.commands.executeCommand<any[]>(
    '_executeCodeLensProvider',
    resource,
  )
  return lenses ?? []
}

describe('View Render source action', () => {
  let resource: vscode.Uri
  let name: string
  let previousOpenInPreview: boolean | undefined

  before(async () => {
    // The source action is meaningful in both modes; pin normal mode so the
    // preview-first redirect does not open the preview before the test does.
    const configuration = vscode.workspace.getConfiguration('asciidoc')
    previousOpenInPreview = configuration.inspect<boolean>(
      'preview.openInPreview',
    )?.workspaceValue
    await configuration.update(
      'preview.openInPreview',
      false,
      vscode.ConfigurationTarget.Workspace,
    )
    name = `view-render-${Date.now()}.adoc`
    resource = await createFile('= Title\n\nbody\n', name)
  })

  after(async () => {
    await closeTabs([...findPreviewTabs(name), findTextTab(resource)])
    await removeFiles([resource])
    await vscode.workspace
      .getConfiguration('asciidoc')
      .update(
        'preview.openInPreview',
        previousOpenInPreview,
        vscode.ConfigurationTarget.Workspace,
      )
  })

  test('the source editor offers a View Render code lens above the first line', async () => {
    const document = await vscode.workspace.openTextDocument(resource)
    // The internal command proves the provider is registered for AsciiDoc.
    const registered = await registeredCodeLenses(resource)
    assert.ok(
      registered.some((lens) => lens.command?.title === 'View Render'),
      'the View Render code lens is not registered',
    )

    const lenses = new ViewRenderCodeLensProvider().provideCodeLenses(document)
    assert.equal(lenses.length, 1, 'expected one View Render code lens')
    const [lens] = lenses
    assert.equal(lens.range.start.line, 0)
    assert.equal(lens.range.start.character, 0)
    assert.equal(lens.command?.title, l10nT('preview.viewRender'))
    assert.equal(lens.command?.command, 'asciidoc.viewRender')
    assert.equal(
      lens.command?.arguments?.[0]?.toString(),
      document.uri.toString(),
    )
  })

  test('executing the code lens opens the preview beside the source', async () => {
    await closeTabs(findPreviewTabs(name))
    await vscode.window.showTextDocument(
      await vscode.workspace.openTextDocument(resource),
      { viewColumn: vscode.ViewColumn.One },
    )

    await vscode.commands.executeCommand('asciidoc.viewRender', resource)
    const preview = await waitFor(
      () => findPreviewTab(name),
      'the rendered preview was not opened',
    )
    const source = findTextTab(resource)
    assert.ok(source, 'the source editor must stay open')
    assert.ok(
      preview.group.viewColumn > source.group.viewColumn,
      'the preview must open beside the source',
    )
  })

  test('reveals an existing preview instead of opening a second one', async () => {
    await vscode.commands.executeCommand('asciidoc.viewRender', resource)
    const count = findPreviewTabs(name).length
    await vscode.window.showTextDocument(
      await vscode.workspace.openTextDocument(resource),
      { viewColumn: vscode.ViewColumn.One },
    )

    await vscode.commands.executeCommand('asciidoc.viewRender', resource)
    await waitFor(
      () => (findPreviewTab(name)?.isActive ? true : undefined),
      'the existing preview was not revealed',
    )
    assert.equal(
      findPreviewTabs(name).length,
      count,
      'View Render must not open a second preview',
    )
  })
})
