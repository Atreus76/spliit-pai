import { Currency } from '@/lib/currency'
import { amountAsMinorUnits, formatAmountAsDecimal } from '@/lib/utils'
import { z } from 'zod'

/** Longest sentence sent to the model. Keeps each call small and cheap. */
export const TEXT_TO_EXPENSE_MAX = 300

/** Same ceiling as the `amount` field in `expenseFormSchema`. */
const AMOUNT_MAX = 10_000_000_00

/** Words the model uses instead of a name, so that code decides who they mean. */
const ME = 'me'
const EVERYONE = 'everyone'

/**
 * What we ask the model to answer with. Everything the sentence may leave out
 * is nullable: a model that has no way to say "not mentioned" makes one up.
 */
export const modelAnswerSchema = z.object({
  title: z.string(),
  amount: z.number().nullable(),
  currency: z.string().nullable(),
  paidBy: z.string().nullable(),
  splitBetween: z.array(z.string()),
  categoryId: z.number(),
  date: z.string().transform((s) => new Date(s)),
})
export type ModelAnswer = z.infer<typeof modelAnswerSchema>

/** The same shape again, in the JSON Schema format the API expects. */
export const modelAnswerJsonSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    amount: { type: ['number', 'null'] },
    currency: { type: ['string', 'null'] },
    paidBy: { type: ['string', 'null'] },
    splitBetween: { type: 'array', items: { type: 'string' } },
    categoryId: { type: 'integer' },
    date: { type: 'string', format: 'date-time' },
  },
  required: [
    'title',
    'amount',
    'currency',
    'paidBy',
    'splitBetween',
    'categoryId',
    'date',
  ],
  additionalProperties: false,
}

/** Something the user has to look at before saving. */
export type ExpenseProblem =
  | { type: 'amountMissing' }
  | { type: 'otherCurrency'; currency: string }
  | { type: 'unknownPerson'; name: string }
  | { type: 'unknownMe' }

/** Values that are safe to put in the form. `null` means "leave the field alone". */
export type ExpenseSuggestion = {
  title: string | null
  amount: string | null
  categoryId: number | null
  paidBy: string | null
  paidFor: string[] | null
  date: Date | null
  problems: ExpenseProblem[]
}

/**
 * Turns the model's answer into form values, keeping only what checks out
 * against the group. The model reads the language; this decides the facts.
 */
export function checkModelAnswer(
  answer: ModelAnswer,
  group: {
    participants: { id: string; name: string }[]
    categoryIds: number[]
    currency: Currency
    activeUserId: string | null
    date: Date
  },
): ExpenseSuggestion {
  const problems: ExpenseProblem[] = []

  const addProblem = (problem: ExpenseProblem) => {
    const isKnown = problems.some(
      (other) => JSON.stringify(other) === JSON.stringify(problem),
    )
    if (!isKnown) problems.push(problem)
  }

  const findPeople = (name: string): string[] => {
    const wanted = name.trim().toLowerCase()
    const match = group.participants.find(
      (participant) => participant.name.trim().toLowerCase() === wanted,
    )
    if (match) return [match.id]
    if (wanted === EVERYONE) return group.participants.map(({ id }) => id)
    if (wanted === ME) {
      const me = group.participants.find(({ id }) => id === group.activeUserId)
      if (me) return [me.id]
      addProblem({ type: 'unknownMe' })
      return []
    }
    addProblem({ type: 'unknownPerson', name: name.trim() })
    return []
  }

  let amount: string | null = null
  const otherCurrency = answer.currency?.trim().toUpperCase()
  if (
    otherCurrency &&
    group.currency.code &&
    otherCurrency !== group.currency.code
  ) {
    addProblem({ type: 'otherCurrency', currency: otherCurrency })
  } else {
    // Rounded to what the currency can hold: no decimals for VND, two for USD.
    const minorUnits = amountAsMinorUnits(answer.amount ?? 0, group.currency)
    if (minorUnits > 0 && (answer.amount ?? 0) <= AMOUNT_MAX) {
      amount = formatAmountAsDecimal(minorUnits, group.currency)
    } else {
      addProblem({ type: 'amountMissing' })
    }
  }
  const date = answer.date ? new Date(answer.date) : group.date
  const payers = answer.paidBy ? findPeople(answer.paidBy) : []
  // A Set drops duplicates, e.g. when the model lists both "me" and "Bang".
  const paidFor = [...new Set(answer.splitBetween.flatMap(findPeople))]

  return {
    title: answer.title.trim() || null,
    amount,
    categoryId: group.categoryIds.includes(answer.categoryId)
      ? answer.categoryId
      : null,
    date,
    // An expense has exactly one payer, so "everyone paid" is no answer.
    paidBy: payers.length === 1 ? payers[0] : null,
    paidFor: paidFor.length > 0 ? paidFor : null,
    problems,
  }
}
