'use client'

import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  ExpenseProblem,
  ExpenseSuggestion,
  TEXT_TO_EXPENSE_MAX,
} from '@/lib/text-to-expense'
import { Loader2, Sparkles } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { extractExpenseFromText } from './text-to-expense-actions'

type Status = 'idle' | 'loading' | 'filled' | 'notUnderstood' | 'failed'

export function TextToExpense({
  groupId,
  activeUserId,
  onSuggestion,
}: {
  groupId: string
  activeUserId: string | null
  onSuggestion: (suggestion: ExpenseSuggestion) => void
}) {
  const t = useTranslations('ExpenseForm.TextToExpense')
  const [text, setText] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [problems, setProblems] = useState<ExpenseProblem[]>([])

  const fillForm = async () => {
    if (!text.trim() || status === 'loading') return
    setStatus('loading')
    setProblems([])
    try {
      const suggestion = await extractExpenseFromText(
        groupId,
        text,
        activeUserId,
      )
      if (suggestion) {
        onSuggestion(suggestion)
        setProblems(suggestion.problems)
        setStatus('filled')
      } else {
        setStatus('notUnderstood')
      }
    } catch (error) {
      console.error(error)
      setStatus('failed')
    }
  }

  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex gap-2">
          <Input
            className="text-base"
            aria-label={t('title')}
            placeholder={t('placeholder')}
            maxLength={TEXT_TO_EXPENSE_MAX}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              // Enter would otherwise save the whole expense form. While an
              // input method is composing a word, Enter only confirms it.
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              void fillForm()
            }}
          />
          <Button
            type="button"
            onClick={fillForm}
            disabled={!text.trim() || status === 'loading'}
          >
            {status === 'loading' ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 mr-2" />
            )}
            {t('button')}
          </Button>
        </div>
        <div role="status" className="text-sm mt-2 empty:mt-0">
          {status === 'filled' && <p>{t('filled')}</p>}
          {status === 'notUnderstood' && <p>{t('notUnderstood')}</p>}
          {status === 'failed' && <p>{t('failed')}</p>}
          {problems.length > 0 && (
            <ul className="list-disc pl-5 text-destructive">
              {problems.map(({ type, ...values }) => (
                <li key={type + JSON.stringify(values)}>
                  {t(`problems.${type}`, values)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
