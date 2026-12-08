import { type Command } from '../core/commandManager.js'
import { selectionForFailure } from '../features/diff/pathPair.js'
import type { PathPairInput } from '../features/diff/pathPairInput.js'
import type { PathPairOpener } from '../features/diff/pathPairOpener.js'
import type { RecentPairs } from '../features/diff/recentPairs.js'
import { pickRecentPair } from '../features/diff/recentPairsQuickPick.js'

/**
 * Command: reopen one of the last five comparisons from the QuickPick. A pair
 * whose files have since disappeared reopens the input box with `Not found`
 * instead of an empty panel.
 */
export class CompareRecentPairsCommand implements Command {
  public readonly id = 'asciidoc.compareRecentPairs'

  public constructor(
    private readonly input: PathPairInput,
    private readonly opener: PathPairOpener,
    private readonly recentPairs: RecentPairs,
  ) {}

  public async execute(): Promise<void> {
    const picked = await pickRecentPair(this.recentPairs)
    if (picked === undefined || picked === 'clear') {
      return
    }

    const result = await this.opener.open(picked.input)
    if (!result.ok && result.failure.kind !== 'canceled') {
      await this.input.show(
        picked.input,
        selectionForFailure(result.failure, picked.input),
      )
    }
  }
}
