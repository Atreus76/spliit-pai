import { getCurrency } from './currency'
import { checkModelAnswer, ModelAnswer } from './text-to-expense'

const group = {
  participants: [
    { id: 'p-bang', name: 'Bang' },
    { id: 'p-jane', name: 'Jane' },
    { id: 'p-jack', name: 'Jack' },
  ],
  categoryIds: [0, 8],
  currency: getCurrency('VND'),
  activeUserId: 'p-bang' as string | null,
}

const answer: ModelAnswer = {
  title: 'Dinner',
  amount: 600000,
  currency: null,
  paidBy: 'me',
  splitBetween: ['me', 'Jane', 'Jack'],
  categoryId: 8,
}

describe('checkModelAnswer', () => {
  it('turns names into participant ids', () => {
    expect(checkModelAnswer(answer, group)).toEqual({
      title: 'Dinner',
      amount: '600000',
      categoryId: 8,
      paidBy: 'p-bang',
      paidFor: ['p-bang', 'p-jane', 'p-jack'],
      problems: [],
    })
  })

  it('ignores case and counts nobody twice', () => {
    const result = checkModelAnswer(
      { ...answer, splitBetween: ['me', 'BANG', ' jane '] },
      group,
    )
    expect(result.paidFor).toEqual(['p-bang', 'p-jane'])
  })

  it('expands "everyone", but not as the payer', () => {
    const result = checkModelAnswer(
      { ...answer, paidBy: 'everyone', splitBetween: ['everyone'] },
      group,
    )
    expect(result.paidFor).toEqual(['p-bang', 'p-jane', 'p-jack'])
    expect(result.paidBy).toBeNull()
  })

  it('reports a person who is not in the group', () => {
    const result = checkModelAnswer(
      { ...answer, splitBetween: ['me', 'Zoe'] },
      group,
    )
    expect(result.paidFor).toEqual(['p-bang'])
    expect(result.problems).toEqual([{ type: 'unknownPerson', name: 'Zoe' }])
  })

  it('reports "me" once when the active user is not known', () => {
    for (const activeUserId of [null, 'None', 'someone-else']) {
      const result = checkModelAnswer(answer, { ...group, activeUserId })
      expect(result.paidBy).toBeNull()
      expect(result.problems).toEqual([{ type: 'unknownMe' }])
    }
  })

  it.each([null, 0, -5, 1e15])('rejects the amount %s', (amount) => {
    const result = checkModelAnswer({ ...answer, amount }, group)
    expect(result.amount).toBeNull()
    expect(result.problems).toEqual([{ type: 'amountMissing' }])
  })

  it('rounds the amount to what the currency can hold', () => {
    const amountIn = (code: 'USD' | 'VND') =>
      checkModelAnswer(
        { ...answer, amount: 12.345 },
        { ...group, currency: getCurrency(code) },
      ).amount
    expect(amountIn('USD')).toBe('12.35')
    expect(amountIn('VND')).toBe('12')
  })

  it('does not fill in an amount in another currency', () => {
    const result = checkModelAnswer({ ...answer, currency: 'usd' }, group)
    expect(result.amount).toBeNull()
    expect(result.problems).toEqual([
      { type: 'otherCurrency', currency: 'USD' },
    ])
  })

  it('leaves out what the sentence did not say', () => {
    const result = checkModelAnswer(
      { ...answer, title: ' ', paidBy: null, splitBetween: [], categoryId: 99 },
      group,
    )
    expect(result).toMatchObject({
      title: null,
      paidBy: null,
      paidFor: null,
      categoryId: null,
    })
  })
})
