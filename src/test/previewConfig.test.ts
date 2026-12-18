import assert from 'node:assert/strict'
import { afterEach, describe, test } from 'node:test'
import * as vscode from 'vscode'
import { AsciidocPreviewConfiguration } from '../features/preview/previewConfig.js'
import { createFile, removeFiles } from './workspaceHelper.js'

describe('asciidoc.preview configuration', () => {
  let createdFiles: vscode.Uri[] = []

  afterEach(async () => {
    await removeFiles(createdFiles)
    createdFiles = []
    const asciidocConfig = vscode.workspace.getConfiguration('asciidoc', null)
    await asciidocConfig.update('preview.defaultStyle', undefined)
    await asciidocConfig.update('preview.useEditorStyle', undefined)
    await asciidocConfig.update('preview.pathPairIcons.enabled', undefined)
    await asciidocConfig.update('preview.pathPairIcons.separators', undefined)
    await asciidocConfig.update('preview.sourceButtonPosition', undefined)
  })

  test('falls back to the vscode style when nothing is configured', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'default-style-unset.adoc',
    )
    createdFiles.push(file)
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.defaultStyle, 'vscode')
    assert.equal(config.defaultStyleExplicit, false)
  })

  test('disables path-pair icons and accepts both separators by default', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'path-pair-icons-default.adoc',
    )
    createdFiles.push(file)
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.pathPairIconsEnabled, false)
    assert.deepEqual(config.pathPairIconSeparators, [':', '=>'])
  })

  test('honors the path-pair icon settings', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'path-pair-icons-configured.adoc',
    )
    createdFiles.push(file)
    const asciidocConfig = vscode.workspace.getConfiguration('asciidoc', null)
    await asciidocConfig.update('preview.pathPairIcons.enabled', true)
    await asciidocConfig.update('preview.pathPairIcons.separators', ['=>'])
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.pathPairIconsEnabled, true)
    assert.deepEqual(config.pathPairIconSeparators, ['=>'])
  })

  test('aligns the source action to the left by default', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'source-button-position-default.adoc',
    )
    createdFiles.push(file)
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.sourceButtonPosition, 'left')
  })

  test('honors the source action position', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'source-button-position-configured.adoc',
    )
    createdFiles.push(file)
    await vscode.workspace
      .getConfiguration('asciidoc', null)
      .update('preview.sourceButtonPosition', 'right')
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.sourceButtonPosition, 'right')
  })

  test('falls back to the left edge when the source action position is invalid', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'source-button-position-invalid.adoc',
    )
    createdFiles.push(file)
    await vscode.workspace
      .getConfiguration('asciidoc', null)
      .update('preview.sourceButtonPosition', 'center')
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.sourceButtonPosition, 'left')
  })

  test('honors an explicit preview.defaultStyle', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'default-style-explicit.adoc',
    )
    createdFiles.push(file)
    await vscode.workspace
      .getConfiguration('asciidoc', null)
      .update('preview.defaultStyle', 'github')
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.defaultStyle, 'github')
    assert.equal(config.defaultStyleExplicit, true)
  })

  test('falls back to the deprecated preview.useEditorStyle when defaultStyle is unset', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'default-style-legacy-fallback.adoc',
    )
    createdFiles.push(file)
    await vscode.workspace
      .getConfiguration('asciidoc', null)
      .update('preview.useEditorStyle', false)
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.defaultStyle, 'asciidoctor')
    // Neither value of the legacy boolean expresses an opinion about
    // Antora, unlike an explicit `defaultStyle` — see
    // AsciidoctorWebViewConverter.resolveEffectiveDefaultStyle.
    assert.equal(config.defaultStyleExplicit, false)
  })

  test('prefers an explicit preview.defaultStyle over the deprecated preview.useEditorStyle', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'default-style-precedence.adoc',
    )
    createdFiles.push(file)
    const asciidocConfig = vscode.workspace.getConfiguration('asciidoc', null)
    await asciidocConfig.update('preview.useEditorStyle', false)
    await asciidocConfig.update('preview.defaultStyle', 'antora')
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.defaultStyle, 'antora')
    assert.equal(config.defaultStyleExplicit, true)
  })

  test('honors an explicit preview.defaultStyle of "vscode" even when the deprecated useEditorStyle is false', async () => {
    // The trickiest case: 'vscode' is both the schema default (returned by
    // `.get()` whether or not the user touched the setting) and a value the
    // user can pick on purpose. Only `hasExplicitValue()` (via `.inspect()`)
    // tells them apart — asserting `defaultStyleExplicit` here guards
    // against a regression that would make this look like the user never
    // configured a style, silently falling back to useEditorStyle.
    const file = await createFile(
      '= Title\n\nSome content',
      'default-style-explicit-vscode-over-legacy.adoc',
    )
    createdFiles.push(file)
    const asciidocConfig = vscode.workspace.getConfiguration('asciidoc', null)
    await asciidocConfig.update('preview.useEditorStyle', false)
    await asciidocConfig.update('preview.defaultStyle', 'vscode')
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.defaultStyle, 'vscode')
    assert.equal(config.defaultStyleExplicit, true)
  })

  test('falls back to the legacy setting when preview.defaultStyle holds an invalid value', async () => {
    const file = await createFile(
      '= Title\n\nSome content',
      'default-style-invalid-value.adoc',
    )
    createdFiles.push(file)
    const asciidocConfig = vscode.workspace.getConfiguration('asciidoc', null)
    // Simulates a hand-edited or stale settings.json holding a value outside
    // the current enum (e.g. after a style was renamed or removed).
    await asciidocConfig.update('preview.defaultStyle', 'not-a-real-style')
    await asciidocConfig.update('preview.useEditorStyle', false)
    const config = AsciidocPreviewConfiguration.getForResource(file)
    assert.equal(config.defaultStyle, 'asciidoctor')
  })
})
