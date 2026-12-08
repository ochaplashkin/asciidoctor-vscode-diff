import * as vscode from 'vscode'
import { t } from '../../core/l10n.js'
import { diffTitles } from './diffTitle.js'
import type { RecentPair, RecentPairs } from './recentPairs.js'

export type RecentPairsPick = RecentPair | 'clear' | undefined

type RecentItem =
  | (vscode.QuickPickItem & {
      readonly action: 'pair'
      readonly pair: RecentPair
    })
  | (vscode.QuickPickItem & { readonly action: 'clear' })
  | (vscode.QuickPickItem & { readonly action: 'separator' })

/**
 * QuickPick of the last comparisons. Shows a hint when the history is empty and
 * clears the history from its own **Clear Recent Pairs** item.
 */
export async function pickRecentPair(
  recentPairs: RecentPairs,
): Promise<RecentPairsPick> {
  const pairs = recentPairs.list()
  if (pairs.length === 0) {
    vscode.window.showInformationMessage(t('diff.recent.empty')).then()
    return undefined
  }

  const items: RecentItem[] = [
    ...pairs.map((pair) => {
      const titles = diffTitles(pair.left, pair.right)
      return {
        label: `${titles.left} ↔ ${titles.right}`,
        detail: pair.input,
        action: 'pair' as const,
        pair,
      }
    }),
    {
      label: '',
      kind: vscode.QuickPickItemKind.Separator,
      action: 'separator' as const,
    },
    { label: `$(trash) ${t('diff.recent.clear')}`, action: 'clear' as const },
  ]

  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: t('diff.recent.placeholder'),
    matchOnDescription: true,
    matchOnDetail: true,
  })
  if (picked === undefined || picked.action === 'separator') {
    return undefined
  }
  if (picked.action === 'clear') {
    try {
      await recentPairs.clear()
      vscode.window.showInformationMessage(t('diff.recent.cleared')).then()
    } catch {
      // History is an auxiliary feature: a storage failure must not break the UI.
    }
    return 'clear'
  }
  return picked.pair
}
