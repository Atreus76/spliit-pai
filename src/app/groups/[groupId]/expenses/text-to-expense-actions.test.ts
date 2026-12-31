import { extractExpenseFromText } from './text-to-expense-actions'

// See the note in src/components/expense-form-actions.test.ts on why these are
// `var`s reached through an arrow.
var mockCreate = jest.fn()
var mockEnabled = true

jest.mock('openai', () => ({
  __esModule: true,
  default: class {
    chat = {
      completions: { create: (...args: unknown[]) => mockCreate(...args) },
    }
  },
}))
jest.mock('../../../../lib/env', () => ({
  env: {
    OPENAI_API_KEY: 'sk-test',
    OPENAI_MODEL_TEXT_TO_EXPENSE: 'test-model',
  },
}))
jest.mock('../../../../lib/featureFlags', () => ({
  getRuntimeFeatureFlags: async () => ({ enableTextToExpense: mockEnabled }),
}))
jest.mock('../../../../lib/api', () => ({
  getCategories: async () => [
    { id: 0, grouping: 'General', name: 'General' },
    { id: 8, grouping: 'Food and Drink', name: 'Dining Out' },
  ],
  getGroup: async (id: string) =>
    id === 'g1'
      ? {
          currency: '₫',
          currencyCode: 'VND',
          participants: [
            { id: 'p-bang', name: 'Bang' },
            { id: 'p-jane', name: 'Jane' },
          ],
        }
      : null,
}))

const SENTENCE = 'Dinner 600k, paid by me, split with Jane'

function respondWith(content: string | null) {
  mockCreate.mockResolvedValue({ choices: [{ message: { content } }] })
}

describe('extractExpenseFromText', () => {
  beforeEach(() => {
    mockEnabled = true
    mockCreate.mockReset()
    respondWith(
      JSON.stringify({
        title: 'Dinner',
        amount: 600000,
        currency: null,
        paidBy: 'me',
        splitBetween: ['me', 'Jane'],
        categoryId: 8,
      }),
    )
  })

  it('returns values for the form', async () => {
    expect(await extractExpenseFromText('g1', SENTENCE, 'p-bang')).toEqual({
      title: 'Dinner',
      amount: '600000',
      categoryId: 8,
      paidBy: 'p-bang',
      paidFor: ['p-bang', 'p-jane'],
      problems: [],
    })
  })

  it('sends the group and the sentence, with a strict schema', async () => {
    await extractExpenseFromText('g1', SENTENCE, 'p-bang')
    const request = mockCreate.mock.calls[0][0]
    expect(request.model).toBe('test-model')
    expect(request.response_format.json_schema.strict).toBe(true)
    expect(request.messages[0].content).toContain('["Bang","Jane"]')
    expect(request.messages[0].content).toContain('Group currency: VND')
    expect(request.messages[1]).toEqual({ role: 'user', content: SENTENCE })
  })

  it('cuts off a very long sentence', async () => {
    await extractExpenseFromText('g1', 'x'.repeat(5000), null)
    const request = mockCreate.mock.calls[0][0]
    expect(request.messages[1].content).toHaveLength(300)
  })

  it.each([null, 'Sure! Here you go', '{"title":"Dinner"}'])(
    'returns null for the unusable answer %s',
    async (content) => {
      respondWith(content)
      expect(await extractExpenseFromText('g1', SENTENCE, null)).toBeNull()
    },
  )

  it('refuses without calling the model when turned off or given a bad group', async () => {
    await expect(
      extractExpenseFromText('nope', SENTENCE, null),
    ).rejects.toThrow('Invalid group ID')
    mockEnabled = false
    await expect(extractExpenseFromText('g1', SENTENCE, null)).rejects.toThrow(
      'not enabled',
    )
    expect(mockCreate).not.toHaveBeenCalled()
  })
})
