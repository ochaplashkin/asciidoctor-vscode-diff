# AsciiDoc Diff for Visual Studio Code

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.97-007ACC?logo=visualstudiocode&logoColor=white)
![Maintained with AI assistance](https://img.shields.io/badge/maintained%20with-AI%20assistance-blueviolet)

> **This is a fork.** AsciiDoc Diff is a community fork of the
> [AsciiDoc extension for Visual Studio Code](https://github.com/asciidoctor/asciidoctor-vscode)
> by the Asciidoctor project. It is **not** the official extension and is not affiliated with
> the Asciidoctor project.

**Only the rendered diff and the optional preview-first mode are developed in this
fork.** Everything else — syntax highlighting, preview, editing helpers, export, diagrams,
Antora support, and so on — comes from the upstream project and is maintained there. If you
only need the base AsciiDoc features, use the official extension instead.

The fork adds a side-by-side comparison of the **rendered output** of two AsciiDoc files:
old document on the left, new document on the right, with changes highlighted in the
result rather than in the source text.

![Side-by-side comparison of two rendered AsciiDoc documents](images/diff.gif)

## What this fork adds

- Rendered comparison with word-, block-, table-, and code-level highlighting.
- Aligned panes, synchronized scrolling, collapsible deletions, and a change navigator: the header shows `3 / 12`, click goes to the next change, Shift+click to the previous one.
- Honest summaries: formatting-only, link-target and anchor-id changes are reported as "No visual text differences" with a small badge instead of being silently ignored.
- Reading position and expanded deletions survive live updates; saving without changes does not reload the panes.
- A **Swap** button to reverse the two sides.
- Live updates while either document is edited or saved.
- A small set of `asciidoc.diff.*` settings.
- An optional preview-first mode: set `asciidoc.preview.openInPreview` to open `.adoc`
  files as rendered pages, each in its own tab of the same editor group, with a
  **View Source Code** action at the top of the preview that opens the source to its left.
  When the source is open, a **View Render** action above its first line opens or reveals
  the rendered preview beside it.
  Opening a file that already has a preview reveals that preview instead of opening the
  source again; set `asciidoc.preview.openSourceOnFileDoubleClick` to keep a source tab
  open beside the preview instead (disabled by default).
  Toggle it from the Explorer context menu (**AsciiDoc**), where the checked
  **Display Mode** entry shows the current mode and the action below switches it, or
  from the Settings UI.

Everything else is inherited from upstream. See the
[upstream documentation](https://docs.asciidoctor.org/vscode-extension/) for the full
AsciiDoc feature set.

## Installation

From the VS Code Marketplace:

```text
ext install adoc-diff.asciidoc-vscode-diff
```

Or install a `.vsix` file through **Extensions → `…` → Install from VSIX…**.

Marketplace page:
[adoc-diff.asciidoc-vscode-diff](https://marketplace.visualstudio.com/items?itemName=adoc-diff.asciidoc-vscode-diff)

> Do not enable this extension together with the official
> `asciidoctor.asciidoctor-vscode`: both register the same `asciidoc.*` commands and
> settings. Disable or uninstall one of them.

## Comparing two documents

1. In the Explorer, right-click the **new** file and choose
   **AsciiDoc → Select for Comparison**.
2. Right-click the **old** file and choose **AsciiDoc → Compare**.
3. Use **Swap** in the comparison header to reverse the sides.

By default the file selected first becomes the NEW (right) side and the file you run
**Compare** on becomes the OLD (left) side. Set `asciidoc.diff.selectionOrder` to
`oldFirst` to reverse this (first selected OLD, Compare target NEW). A pair kept with
`asciidoc.diff.preserveSelection` set to `both` reopens with its sides unchanged; a
single file kept with `first` or `second` acts as the first selected file in the next
comparison, so this setting applies to it.

You can also open an AsciiDoc file and run **AsciiDoc: Compare AsciiDoc Files** from the
Command Palette, then pick the second file. The selected file is marked with a blue
`⇄` badge in the Explorer and mirrored in a highlighted status bar entry. Starting a
comparison marks the second file too, so both compared files carry the badge while the
panel is open. To clear a selection, click the status bar entry or choose
**AsciiDoc → Clear Comparison Selection**.

By default the selection is cleared when the comparison panel closes. Set
`asciidoc.diff.preserveSelection` to `both` to keep both compared files selected: both
keep their `⇄` badge, and running **Compare** on either of them reopens the same pair.
Use `first` or `second` to keep only the old (left) or the new (right) file.

### Comparing by paths

Run **AsciiDoc: Compare Files by Paths…** from the Command Palette, or
**AsciiDoc → Compare Files by Paths…** in the Explorer context menu of any file
(the clicked file is not pre-filled), and enter the pair as `old:new`:

```text
examples/diff-complex/v1/index.adoc:examples/diff-complex/v2/index.adoc
```

`old` is the left/OLD side and `new` is the right/NEW side. Relative paths are
resolved from the workspace root. Wrap a path that contains a colon in quotes
(`"notes:2024.adoc":"notes:2025.adoc"`); `=>` is also accepted as a separator.
On Windows, `C:\...:D:\...` works as expected. If a file does not exist, the
input stays open and shows `Not found: <path>`. The **Pick Files…** button
fills the pair from the file picker.

**Compare Files from Clipboard** opens the `old:new` pair currently in the
clipboard, so a path pair generated by an AI assistant can be compared in one
step. Absolute paths are not supported in the browser; use workspace-relative
paths there.

In the rendered preview, select an `old:new` pair (or the label of a link whose
target is the pair), right-click, and choose **Compare Files by Paths…** — it is
listed right after **Save to DocBook**. When the selection is a valid pair and
both files exist, the comparison opens immediately. With no selection, the path
input opens; an invalid pair or a missing file produces the usual error with
**Edit Paths…**. The order is the same as everywhere else: old/left first,
new/right second.

The preview can also decorate path pairs with a small comparison icon. It is
disabled by default: enable `asciidoc.preview.pathPairIcons.enabled` to show the
icon before plain text such as `old.adoc:new.adoc` (both sides ending in an
AsciiDoc extension). Clicking the icon opens the comparison; the pair itself
stays plain text and is still selectable. Use
`asciidoc.preview.pathPairIcons.separators` to choose the recognized separators
(`:` and `=>` by default). Recognition supports relative, absolute, `~` and
Windows drive paths, with spaces around the separator, and skips code blocks,
existing links and math. Quoted paths are still available through the path
input.

The last five pairs opened through these commands are kept per workspace. Use
the history button in the input or **AsciiDoc: Compare Recent Pairs…** to reopen
one, and **Clear Recent Pairs** in that list to remove them.

For an AI assistant, ask it to return exactly one line, relative to the
workspace root, without markdown:

```text
docs/v1/index.adoc:docs/v2/index.adoc
```

The repository contains a complex pair for manual testing,
[`examples/diff-complex/v1/index.adoc`](examples/diff-complex/v1/index.adoc) and
[`examples/diff-complex/v2/index.adoc`](examples/diff-complex/v2/index.adoc): the same file
name in two directories, with a changed table column, an inserted row, a changed cell, code
edits, an image change, a removed long section and formatting/link/anchor differences.

## Settings

| Setting | Default | Purpose |
| --- | --- | --- |
| `asciidoc.diff.align` | `true` | Reserve space for added/removed blocks so the panes stay aligned. |
| `asciidoc.diff.deletedBlocks` | `collapse` | Collapse long deleted blocks into a `−N` strip, or keep them expanded. |
| `asciidoc.diff.codeBlocks` | `line` | Compare code blocks line by line or as a whole block. |
| `asciidoc.diff.collapseLines` | `5` | Threshold for collapsing a deleted block. |
| `asciidoc.diff.preserveSelection` | `none` | Which compared files stay selected after the panel closes: `none`, `both`, `first` (old/left) or `second` (new/right). |
| `asciidoc.diff.selectionOrder` | `newFirst` | Side taken by the first selected file in the next **Compare**: `newFirst` (NEW/right, with the Compare target OLD/left) or `oldFirst` (OLD/left, with the Compare target NEW/right). |
| `asciidoc.diff.showStats` | `true` | Show the color legend. The change navigator is always available, and the detailed `+added −removed ~changed` numbers are in its tooltip. |
| `asciidoc.preview.pathPairIcons.enabled` | `false` | Show a small comparison icon next to path pairs in the preview. The pair text stays plain text. |
| `asciidoc.preview.pathPairIcons.separators` | `[":", "=>"]` | Separators recognized between the two paths when the path-pair icons are enabled. |
| `asciidoc.preview.sourceButtonPosition` | `left` | Edge of the preview where the **View Source Code** action is aligned (`left` or `right`). The action stays visible while scrolling. |

Preview-first mode is controlled by `asciidoc.preview.openInPreview` (default `false`);
it is not a diff setting. In that mode, opening an AsciiDoc file that already has a
preview reveals the preview instead of opening its source; set
`asciidoc.preview.openSourceOnFileDoubleClick` to `true` to keep the source tab open
beside the preview (default `false`). The preview's **View Source Code** action always
opens the source on purpose; it is aligned to the left edge and stays visible while you
scroll, and `asciidoc.preview.sourceButtonPosition` can align it to the right instead.
The source editor offers the opposite **View Render** action above its first line: it
opens the rendered preview beside the source, or reveals the existing preview.

## What comes from upstream

All non-diff functionality — preview, syntax highlighting, outline, completion,
diagnostics, snippets, PDF/HTML/DocBook export, diagrams, Antora, `.asciidoctorconfig`,
and the rest — is inherited from the upstream
[AsciiDoc extension](https://github.com/asciidoctor/asciidoctor-vscode) and is documented
[upstream](https://docs.asciidoctor.org/vscode-extension/). This fork does not change it.

Please report diff-related issues here:
<https://github.com/ochaplashkin/asciidoctor-vscode-diff/issues>

Report issues in upstream features to the
[upstream issue tracker](https://github.com/asciidoctor/asciidoctor-vscode/issues).

## Requirements

- Visual Studio Code **1.97** or newer.
- Desktop or VS Code for the Web.
- Requirements of non-diff features (for example a PDF engine) are described in the
  [upstream documentation](https://docs.asciidoctor.org/vscode-extension/).

## Development

```bash
npm ci --foreground-scripts
npm run build
npm run package
```

Press `F5` in VS Code to start an Extension Development Host. See
[CONTRIBUTING.adoc](CONTRIBUTING.adoc) for details.

## License

MIT. AsciiDoc Diff is based on the
[AsciiDoc extension for VS Code](https://github.com/asciidoctor/asciidoctor-vscode) by
João Pinto, Guillaume Grossetie, and the Asciidoctor contributors. See [LICENSE](LICENSE).
