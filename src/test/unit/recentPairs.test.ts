import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  RecentPairs,
  type RecentPairsState,
} from '../../features/diff/recentPairs.js'

class FakeState implements RecentPairsState {
  private readonly data = new Map<string, unknown>()

  public get<T>(key: string, defaultValue: T): T {
    return (this.data.has(key) ? this.data.get(key) : defaultValue) as T
  }

  public async update(key: string, value: unknown): Promise<void> {
    this.data.set(key, value)
  }
}

describe('RecentPairs', () => {
  test('records a parsed pair', async () => {
    const pairs = new RecentPairs(new FakeState())
    await pairs.record('a.adoc:b.adoc')
    assert.deepEqual(pairs.list(), [
      { input: 'a.adoc:b.adoc', left: 'a.adoc', right: 'b.adoc' },
    ])
  })

  test('dedupes a repeated pair and moves it to the top', async () => {
    const pairs = new RecentPairs(new FakeState())
    await pairs.record('a.adoc:b.adoc')
    await pairs.record('c.adoc:d.adoc')
    await pairs.record('a.adoc:b.adoc')
    assert.deepEqual(
      pairs.list().map((pair) => pair.input),
      ['a.adoc:b.adoc', 'c.adoc:d.adoc'],
    )
  })

  test('keeps only the last five pairs, newest first', async () => {
    const pairs = new RecentPairs(new FakeState())
    for (let index = 0; index < 6; index++) {
      await pairs.record(`a${index}.adoc:b${index}.adoc`)
    }
    const inputs = pairs.list().map((pair) => pair.input)
    assert.equal(inputs.length, 5)
    assert.equal(inputs[0], 'a5.adoc:b5.adoc')
    assert.ok(!inputs.includes('a0.adoc:b0.adoc'))
  })

  test('ignores text that is not a pair', async () => {
    const pairs = new RecentPairs(new FakeState())
    await pairs.record('not a pair')
    assert.deepEqual(pairs.list(), [])
  })

  test('sanitizes garbage state without throwing', async () => {
    const state = new FakeState()
    const pairs = new RecentPairs(state)
    await state.update(RecentPairs.KEY, null)
    assert.deepEqual(pairs.list(), [])
    await state.update(RecentPairs.KEY, 'nope')
    assert.deepEqual(pairs.list(), [])
    await state.update(RecentPairs.KEY, [
      { input: 'a.adoc:b.adoc', left: 'a.adoc', right: 'b.adoc' },
      { input: 'bad', left: 'bad', right: '' },
      { input: 42, left: 'a', right: 'b' },
      null,
    ])
    assert.deepEqual(pairs.list(), [
      { input: 'a.adoc:b.adoc', left: 'a.adoc', right: 'b.adoc' },
    ])
  })

  test('clear empties the history', async () => {
    const pairs = new RecentPairs(new FakeState())
    await pairs.record('a.adoc:b.adoc')
    await pairs.clear()
    assert.deepEqual(pairs.list(), [])
  })

  test('keeps a quoted pair exactly as entered', async () => {
    const pairs = new RecentPairs(new FakeState())
    await pairs.record('"notes:2024.adoc":"notes:2025.adoc"')
    assert.deepEqual(pairs.list(), [
      {
        input: '"notes:2024.adoc":"notes:2025.adoc"',
        left: 'notes:2024.adoc',
        right: 'notes:2025.adoc',
      },
    ])
  })
})
