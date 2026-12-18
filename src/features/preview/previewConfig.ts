import * as vscode from 'vscode'
import { getWorkspaceFolder } from '../../core/workspace.js'

// Single source of truth for the valid `asciidoc.preview.defaultStyle`
// values (must match the enum in package.json): the type is derived from
// this array instead of duplicated, so validating an untrusted runtime
// value (e.g. a hand-edited settings.json) only requires checking
// membership here, with no separate list to keep in sync.
const ASCIIDOC_PREVIEW_DEFAULT_STYLES = [
  'vscode',
  'asciidoctor',
  'antora',
  'github',
] as const

export type AsciidocPreviewDefaultStyle =
  (typeof ASCIIDOC_PREVIEW_DEFAULT_STYLES)[number]

function isAsciidocPreviewDefaultStyle(
  value: string,
): value is AsciidocPreviewDefaultStyle {
  return (ASCIIDOC_PREVIEW_DEFAULT_STYLES as readonly string[]).includes(value)
}

// Must match `PATH_PAIR_SEPARATORS` in `preview-src/path-pair-icons.ts` and the
// item enum of `asciidoc.preview.pathPairIcons.separators` in package.json.
const PATH_PAIR_SEPARATORS = [':', '=>'] as const

export type PathPairSeparator = (typeof PATH_PAIR_SEPARATORS)[number]

function isPathPairSeparator(value: string): value is PathPairSeparator {
  return (PATH_PAIR_SEPARATORS as readonly string[]).includes(value)
}

// Must match the enum of `asciidoc.preview.sourceButtonPosition` in
// package.json and `SourceButtonPosition` in `preview-src/settings.ts`.
const SOURCE_BUTTON_POSITIONS = ['left', 'right'] as const

export type SourceButtonPosition = (typeof SOURCE_BUTTON_POSITIONS)[number]

function isSourceButtonPosition(value: string): value is SourceButtonPosition {
  return (SOURCE_BUTTON_POSITIONS as readonly string[]).includes(value)
}

export class AsciidocPreviewConfiguration {
  public static getForResource(resource: vscode.Uri) {
    return new AsciidocPreviewConfiguration(resource)
  }

  public readonly scrollBeyondLastLine: boolean
  public readonly wordWrap: boolean
  public readonly doubleClickToSwitchToEditor: boolean
  public readonly scrollEditorWithPreview: boolean
  public readonly scrollPreviewWithEditor: boolean
  public readonly markEditorSelection: boolean
  public readonly preservePreviewWhenHidden: boolean
  // Whether AsciiDoc documents open in the rendered preview instead of the
  // source editor (see `PreviewOnOpenManager`). The preview also uses it to
  // decide whether to show its in-page "View Source Code" action.
  public readonly openInPreview: boolean
  // Which edge the preview's in-page "View Source Code" action is aligned to.
  // The action renders when `openInPreview` is on.
  public readonly sourceButtonPosition: SourceButtonPosition
  // Whether path pairs in the rendered text get a comparison icon, and which
  // separators are recognized.
  public readonly pathPairIconsEnabled: boolean
  public readonly pathPairIconSeparators: PathPairSeparator[]

  public readonly lineHeight: number
  public readonly fontSize: number
  public readonly fontFamily: string | undefined
  public readonly additionalStyles: string[]
  public readonly refreshInterval: number
  public readonly defaultStyle: AsciidocPreviewDefaultStyle
  // Whether `defaultStyle` came from an explicit `preview.defaultStyle`
  // setting, as opposed to falling back to the deprecated
  // `preview.useEditorStyle` boolean. Antora auto-detection (see
  // AsciidoctorWebViewConverter.resolveEffectiveDefaultStyle) only kicks in
  // when this is false: an explicit choice — including an explicit
  // `vscode` — always wins, but neither value of the legacy boolean should
  // block auto-detection, since neither expresses an opinion about Antora.
  public readonly defaultStyleExplicit: boolean
  public readonly previewStyle: string
  public readonly previewTemplates: string[]

  private constructor(resource: vscode.Uri) {
    const editorConfig = vscode.workspace.getConfiguration('editor', resource)
    const asciidocConfig = vscode.workspace.getConfiguration(
      'asciidoc',
      resource,
    )
    const asciidocEditorConfig = vscode.workspace.getConfiguration(
      '[asciidoc]',
      resource,
    )

    this.scrollBeyondLastLine = editorConfig.get<boolean>(
      'scrollBeyondLastLine',
      false,
    )

    this.wordWrap = editorConfig.get<string>('wordWrap', 'off') !== 'off'
    if (asciidocEditorConfig && asciidocEditorConfig['editor.wordWrap']) {
      this.wordWrap = asciidocEditorConfig['editor.wordWrap'] !== 'off'
    }

    this.scrollPreviewWithEditor = !!asciidocConfig.get<boolean>(
      'preview.scrollPreviewWithEditor',
      true,
    )
    this.scrollEditorWithPreview = !!asciidocConfig.get<boolean>(
      'preview.scrollEditorWithPreview',
      true,
    )
    this.doubleClickToSwitchToEditor = !!asciidocConfig.get<boolean>(
      'preview.doubleClickToSwitchToEditor',
      true,
    )
    this.markEditorSelection = !!asciidocConfig.get<boolean>(
      'preview.markEditorSelection',
      true,
    )
    this.preservePreviewWhenHidden = !!asciidocConfig.get<boolean>(
      'preview.preservePreviewWhenHidden',
      false,
    )
    this.openInPreview = !!asciidocConfig.get<boolean>(
      'preview.openInPreview',
      false,
    )
    const sourceButtonPosition = asciidocConfig.get<string>(
      'preview.sourceButtonPosition',
      'left',
    )
    // An unknown value can only come from a hand-edited or stale settings.json:
    // fall back to the default instead of forwarding it to the webview.
    this.sourceButtonPosition = isSourceButtonPosition(sourceButtonPosition)
      ? sourceButtonPosition
      : 'left'
    this.pathPairIconsEnabled = !!asciidocConfig.get<boolean>(
      'preview.pathPairIcons.enabled',
      false,
    )
    const pathPairSeparators = asciidocConfig.get<string[]>(
      'preview.pathPairIcons.separators',
      [...PATH_PAIR_SEPARATORS],
    )
    this.pathPairIconSeparators = Array.isArray(pathPairSeparators)
      ? Array.from(new Set(pathPairSeparators.filter(isPathPairSeparator)))
      : []

    this.fontFamily = asciidocConfig.get<string | undefined>(
      'preview.fontFamily',
      undefined,
    )
    this.fontSize = Math.max(
      8,
      +asciidocConfig.get<number>('preview.fontSize', NaN),
    )
    this.lineHeight = Math.max(
      0.6,
      +asciidocConfig.get<number>('preview.lineHeight', NaN),
    )

    this.additionalStyles = asciidocConfig.get<string[]>(
      'preview.additionalStyles',
      [],
    )
    const defaultStyleResolution = this.resolveDefaultStyle(asciidocConfig)
    this.defaultStyle = defaultStyleResolution.style
    this.defaultStyleExplicit = defaultStyleResolution.explicit
    this.previewStyle = asciidocConfig.get<string>('preview.style', '')
    this.previewTemplates = asciidocConfig.get<string[]>(
      'preview.templates',
      [],
    )
    this.refreshInterval = Math.max(
      0.6,
      +asciidocConfig.get<number>('preview.refreshInterval', NaN),
    )
  }

  // The schema default for `preview.defaultStyle` is `''` ("Automatic"),
  // distinct from every real style value (including 'vscode', which is also
  // the *effective* default via the legacy fallback below). That distinction
  // matters in the Settings UI: if 'vscode' were both the schema default and
  // a selectable value, a dropdown already showing 'vscode' as the inherited
  // default may not register a "change" — and so not persist anything — when
  // the user picks the identical-looking 'vscode' entry on purpose. With a
  // dedicated empty default, picking any real style is always a change from
  // what was already displayed.
  private resolveDefaultStyle(asciidocConfig: vscode.WorkspaceConfiguration): {
    style: AsciidocPreviewDefaultStyle
    explicit: boolean
  } {
    const defaultStyle = asciidocConfig.get<string>('preview.defaultStyle', '')
    if (isAsciidocPreviewDefaultStyle(defaultStyle)) {
      return { style: defaultStyle, explicit: true }
    }

    const useEditorStyle = asciidocConfig.get<boolean>(
      'preview.useEditorStyle',
      true,
    )
    return { style: useEditorStyle ? 'vscode' : 'asciidoctor', explicit: false }
  }

  public isEqualTo(otherConfig: AsciidocPreviewConfiguration) {
    for (const key in this) {
      if (Object.hasOwn(this, key) && !sameValue(this[key], otherConfig[key])) {
        return false
      }
    }
    return true
  }

  // eslint-disable-next-line no-undef
  [key: string]: any
}

/**
 * Compares two configuration values. Arrays (`additionalStyles`,
 * `previewTemplates`, the path-pair separators…) are rebuilt on every read, so
 * they must be compared element by element instead of by reference.
 */
function sameValue(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((value, index) => value === right[index])
    )
  }
  return left === right
}

export class AsciidocPreviewConfigurationManager {
  private readonly previewConfigurationsForWorkspaces = new Map<
    string,
    AsciidocPreviewConfiguration
  >()

  public loadAndCacheConfiguration(
    resource: vscode.Uri,
  ): AsciidocPreviewConfiguration {
    const config = AsciidocPreviewConfiguration.getForResource(resource)
    this.previewConfigurationsForWorkspaces.set(this.getKey(resource), config)
    return config
  }

  public hasConfigurationChanged(resource: vscode.Uri): boolean {
    const key = this.getKey(resource)
    const currentConfig = this.previewConfigurationsForWorkspaces.get(key)
    const newConfig = AsciidocPreviewConfiguration.getForResource(resource)
    return !currentConfig || !currentConfig.isEqualTo(newConfig)
  }

  private getKey(resource: vscode.Uri): string {
    return getWorkspaceFolder(resource)?.uri?.path || ''
  }
}
