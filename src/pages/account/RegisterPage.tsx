import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Check, Eye, EyeOff, Lock, Mail, User } from 'lucide-react'

import { AuthCard } from '@/components/auth/AuthCard'
import { AuthField } from '@/components/auth/AuthField'
import { AuthFooterNote } from '@/components/auth/AuthFooterNote'
import { AuthLink } from '@/components/auth/AuthLink'
import { AuthShell } from '@/components/auth/AuthShell'
import { AuthSubmit } from '@/components/auth/AuthSubmit'
import { ADMIN_EMAIL } from '@/data/account'

export function RegisterPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [reveal, setReveal] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [account, setAccount] = useState<{ name: string; email: string } | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  const rules = useMemo(
    () => [
      { label: 'At least 8 characters', ok: password.length >= 8 },
      { label: 'A number or a symbol', ok: /[\d\W_]/.test(password) },
    ],
    [password],
  )

  const errors = useMemo(() => {
    const next: { name?: string; email?: string; password?: string; agreed?: string } = {}

    if (name.trim().length < 2) next.name = 'Tell us what to call you.'

    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      next.email = 'Enter a valid email address.'
    } else if (email.trim().toLowerCase() === ADMIN_EMAIL) {
      next.email = 'That address is reserved for the site coordinator.'
    }

    if (!rules.every((rule) => rule.ok)) {
      next.password = 'Your password does not meet both rules yet.'
    }

    if (!agreed) next.agreed = 'Please accept the terms to continue.'

    return next
  }, [name, email, agreed, rules])

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)

    if (Object.keys(errors).length) {
      if (errors.name) nameRef.current?.focus()
      else if (errors.email) emailRef.current?.focus()
      return
    }

    setAccount({ name: name.trim().split(' ')[0], email: email.trim() })
  }

  if (account) {
    return (
      <AuthShell note="Prototype account pages for iteration 1. No account is created and no email is sent.">
        <AuthCard className="!py-12 text-center">
          <span className="tick-in mx-auto grid h-[72px] w-[72px] place-items-center rounded-full bg-[var(--leaf-soft)] text-[var(--leaf)]">
            <Check size={30} strokeWidth={2.5} />
          </span>
          <h1 className="mt-7 text-[30px] font-semibold leading-[1.1] tracking-[-0.035em]">
            Welcome, {account.name}
          </h1>
          <p className="mx-auto mt-4 max-w-[40ch] text-[15px] leading-relaxed text-[var(--ink-2)]">
            We sent a confirmation to{' '}
            <span className="font-tech text-[13.5px] text-[var(--ink)]">{account.email}</span>. You
            can report a location, support a neighbour&apos;s request and join a planting day
            straight away.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a
              href="#/report"
              className="rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.02]"
            >
              Report a location
            </a>
            <a
              href="#/explore"
              className="rounded-full border border-[var(--line)] bg-[var(--card)] px-6 py-3 text-[15px] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
            >
              Open the map
            </a>
          </div>
        </AuthCard>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <AuthCard>
        <h1 className="text-[34px] font-semibold leading-[1.06] tracking-[-0.038em]">
          Create your account
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[var(--ink-2)]">
          Browsing needs no account. You need one to submit a request, support a neighbour&apos;s, or
          hold a place at a planting day.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
          <AuthField
            id="name"
            label="Your name"
            icon={User}
            error={submitted ? errors.name : undefined}
          >
            <input
              ref={nameRef}
              id="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="First and last name"
              autoComplete="name"
              autoFocus
              aria-invalid={submitted && !!errors.name}
              className="w-full bg-transparent text-[15.5px] outline-none placeholder:text-[var(--ink-3)]"
            />
          </AuthField>

          <AuthField
            id="email"
            label="Email"
            icon={Mail}
            error={submitted ? errors.email : undefined}
          >
            <input
              ref={emailRef}
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              aria-invalid={submitted && !!errors.email}
              className="w-full bg-transparent text-[15.5px] outline-none placeholder:text-[var(--ink-3)]"
            />
          </AuthField>

          <div>
            <AuthField
              id="password"
              label="Password"
              icon={Lock}
              error={submitted ? errors.password : undefined}
              action={
                <button
                  type="button"
                  onClick={() => setReveal((on) => !on)}
                  aria-label={reveal ? 'Hide password' : 'Show password'}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[var(--ink-3)] transition-colors hover:bg-[var(--sunk)] hover:text-[var(--ink)]"
                >
                  {reveal ? (
                    <EyeOff size={16} strokeWidth={1.75} />
                  ) : (
                    <Eye size={16} strokeWidth={1.75} />
                  )}
                </button>
              }
            >
              <input
                id="password"
                type={reveal ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Choose a password"
                autoComplete="new-password"
                aria-invalid={submitted && !!errors.password}
                className="w-full bg-transparent text-[15.5px] outline-none placeholder:text-[var(--ink-3)]"
              />
            </AuthField>

            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
              {rules.map((rule) => (
                <li key={rule.label} className="flex items-center gap-2 text-[12.5px]">
                  <span
                    aria-hidden="true"
                    className="grid h-[15px] w-[15px] place-items-center rounded-full transition-colors"
                    style={{
                      background: rule.ok ? 'var(--leaf)' : 'var(--sunk)',
                      color: 'var(--on-leaf)',
                    }}
                  >
                    {rule.ok && <Check size={9} strokeWidth={3.5} />}
                  </span>
                  <span style={{ color: rule.ok ? 'var(--leaf)' : 'var(--ink-3)' }}>
                    {rule.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-1">
            <button
              type="button"
              role="checkbox"
              aria-checked={agreed}
              onClick={() => setAgreed((on) => !on)}
              className="flex items-start gap-3 text-left text-[13.5px] leading-relaxed text-[var(--ink-2)]"
            >
              <span
                aria-hidden="true"
                className="mt-0.5 grid h-[19px] w-[19px] shrink-0 place-items-center rounded-[6px] border transition-colors"
                style={{
                  background: agreed ? 'var(--leaf)' : 'transparent',
                  borderColor: agreed
                    ? 'var(--leaf)'
                    : errors.agreed && submitted
                      ? 'rgba(192,90,52,.5)'
                      : 'var(--line)',
                  color: 'var(--on-leaf)',
                }}
              >
                {agreed && <Check size={12} strokeWidth={3} />}
              </span>
              <span>
                I accept the terms of use and the privacy notice. My name appears on requests I
                submit; my email never does.
              </span>
            </button>
            {submitted && errors.agreed && (
              <p role="alert" className="mt-2 text-[12.5px] text-[var(--heat)]">
                {errors.agreed}
              </p>
            )}
          </div>

          <AuthSubmit>
            Create account
            <ArrowRight size={17} strokeWidth={2} />
          </AuthSubmit>
        </form>

        <AuthFooterNote>
          Already have an account? <AuthLink href="#/login">Sign in</AuthLink>
        </AuthFooterNote>
      </AuthCard>
    </AuthShell>
  )
}
