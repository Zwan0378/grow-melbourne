import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Mail, MailCheck, Send } from 'lucide-react'

import { AuthCard } from '@/components/auth/AuthCard'
import { AuthField } from '@/components/auth/AuthField'
import { AuthFooterNote } from '@/components/auth/AuthFooterNote'
import { AuthLink } from '@/components/auth/AuthLink'
import { AuthShell } from '@/components/auth/AuthShell'
import { AuthSubmit } from '@/components/auth/AuthSubmit'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [resent, setResent] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)

  const error = useMemo(
    () =>
      /^\S+@\S+\.\S+$/.test(email.trim()) ? undefined : 'Enter the email address on your account.',
    [email],
  )

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (error) {
      emailRef.current?.focus()
      return
    }
    setSentTo(email.trim())
  }

  if (sentTo) {
    return (
      <AuthShell note="Prototype account pages for iteration 1. No email is actually sent.">
        <AuthCard className="!py-12 text-center">
          <span className="tick-in mx-auto grid h-[72px] w-[72px] place-items-center rounded-full bg-[var(--leaf-soft)] text-[var(--leaf)]">
            <MailCheck size={30} strokeWidth={2} />
          </span>

          <h1 className="mt-7 text-[30px] font-semibold leading-[1.1] tracking-[-0.035em]">
            Check your inbox
          </h1>
          <p className="mx-auto mt-4 max-w-[40ch] text-[15px] leading-relaxed text-[var(--ink-2)]">
            If <span className="font-tech text-[13.5px] text-[var(--ink)]">{sentTo}</span> has an
            account, a reset link is on its way. The link works once and expires in 30 minutes.
          </p>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a
              href="#/login"
              className="rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.02]"
            >
              Back to sign in
            </a>
            <button
              type="button"
              onClick={() => setResent(true)}
              disabled={resent}
              className="rounded-full border border-[var(--line)] bg-[var(--card)] px-6 py-3 text-[15px] text-[var(--ink-2)] transition-colors enabled:hover:border-[var(--leaf-line)] enabled:hover:text-[var(--leaf)] disabled:opacity-45"
            >
              {resent ? 'Link sent again' : 'Send it again'}
            </button>
          </div>

          <p className="mt-6 text-[12.5px] leading-relaxed text-[var(--ink-3)]">
            Nothing in your inbox? Check the spam folder, or{' '}
            <button
              type="button"
              onClick={() => {
                setSentTo(null)
                setResent(false)
              }}
              className="font-medium text-[var(--leaf)] underline-offset-4 hover:underline"
            >
              try another address
            </button>
            .
          </p>
        </AuthCard>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <AuthCard>
        <a
          href="#/login"
          className="inline-flex items-center gap-2 text-[13.5px] text-[var(--ink-3)] transition-colors hover:text-[var(--leaf)]"
        >
          <ArrowLeft size={14} strokeWidth={1.9} />
          Back to sign in
        </a>

        <h1 className="mt-5 text-[34px] font-semibold leading-[1.06] tracking-[-0.038em]">
          Reset your password
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[var(--ink-2)]">
          Give us the email address on your account and we will send a link to set a new password.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
          <AuthField
            id="email"
            label="Email"
            icon={Mail}
            error={submitted ? error : undefined}
            hint="The same address works whether you are a resident or the site coordinator."
          >
            <input
              ref={emailRef}
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              autoFocus
              aria-invalid={submitted && !!error}
              className="w-full bg-transparent text-[15.5px] outline-none placeholder:text-[var(--ink-3)]"
            />
          </AuthField>

          <AuthSubmit>
            Send the reset link
            <Send size={16} strokeWidth={2} />
          </AuthSubmit>
        </form>

        <AuthFooterNote>
          Remembered it? <AuthLink href="#/login">Sign in</AuthLink>
        </AuthFooterNote>
      </AuthCard>
    </AuthShell>
  )
}
