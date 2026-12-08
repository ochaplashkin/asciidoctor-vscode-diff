import { parsePathPair } from './pathPair.js'

export interface RecentPair {
  readonly input: string
  readonly left: string
  readonly right: string
}

/**
 * The small subset of `vscode.Memento` used by `RecentPairs`. Keeping it
 * minimal keeps this module free of `vscode`, so it can be unit tested in plain
 * Node with a fake state.
 */
export interface RecentPairsState {
  get<T>(key: string, defaultValue: T): T
  update(key: string, value: unknown): PromiseLike<void>
}

/**
 * The last successful path pairs, newest first, persisted in `workspaceState`.
 *
 * Only pairs opened through `PathPairOpener` are recorded; the Explorer-based
 * commands are intentionally left untouched.
 */
export class RecentPairs {
  public static readonly KEY = 'asciidoc.diff.recentPairs'
  public static readonly LIMIT = 5

  public constructor(private readonly state: RecentPairsState) {}

  public list(): readonly RecentPair[] {
    const stored = this.state.get<unknown>(RecentPairs.KEY, [])
    if (!Array.isArray(stored)) {
      return []
    }
    return stored
      .filter(isRecentPair)
      .slice(0, RecentPairs.LIMIT)
      .map((pair) => ({
        input: pair.input,
        left: pair.left,
        right: pair.right,
      }))
  }

  public async record(input: string): Promise<void> {
    const parsed = parsePathPair(input)
    if (!parsed.ok) {
      return
    }
    const left = parsed.pair.left.raw
    const right = parsed.pair.right.raw
    const next = [
      { input, left, right },
      ...this.list().filter(
        (pair) => pair.left !== left || pair.right !== right,
      ),
    ].slice(0, RecentPairs.LIMIT)
    await this.state.update(RecentPairs.KEY, next)
  }

  public async clear(): Promise<void> {
    await this.state.update(RecentPairs.KEY, [])
  }
}

function isRecentPair(value: unknown): value is RecentPair {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const pair = value as Record<string, unknown>
  return (
    isNonEmptyString(pair.input) &&
    isNonEmptyString(pair.left) &&
    isNonEmptyString(pair.right) &&
    parsePathPair(pair.input).ok
  )
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== ''
}
