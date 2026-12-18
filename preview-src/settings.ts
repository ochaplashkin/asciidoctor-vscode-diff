// Must match `SOURCE_BUTTON_POSITIONS` in
// `src/features/preview/previewConfig.ts` and the enum of
// `asciidoc.preview.sourceButtonPosition` in package.json.
export type SourceButtonPosition = 'left' | 'right'

export interface PreviewSettings {
  source: string
  line: number
  // Anchor id to scroll to on load when following an interdocument link.
  fragment?: string
  lineCount: number
  scrollPreviewWithEditor?: boolean
  scrollEditorWithPreview: boolean
  disableSecurityWarnings: boolean
  doubleClickToSwitchToEditor: boolean
  preservePreviewWhenHidden: boolean
  // Whether to render the in-page "View Source Code" action and which edge it
  // is aligned to. The action stays visible while the preview is scrolled.
  showSourceButton?: boolean
  sourceButtonPosition?: SourceButtonPosition
  // Whether path pairs in the rendered text get a comparison icon, and which
  // separators are recognized.
  pathPairIcons?: {
    enabled: boolean
    separators: string[]
  }
  debug: boolean
}

let cachedSettings: PreviewSettings | undefined

export function getData<T = {}>(key: string): T {
  const element = document.getElementById('vscode-asciidoc-preview-data')
  if (element) {
    const data = element.getAttribute(key)
    if (data) {
      return JSON.parse(data)
    }
  }

  throw new Error(`Could not load data for ${key}`)
}

export function getSettings(): PreviewSettings {
  if (cachedSettings) {
    return cachedSettings
  }

  cachedSettings = getData('data-settings')
  if (cachedSettings) {
    return cachedSettings
  }

  throw new Error('Could not load settings')
}
