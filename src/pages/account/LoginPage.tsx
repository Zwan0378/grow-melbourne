import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Check, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react'

import { AuthCard } from '@/components/auth/AuthCard'
import { AuthField } from '@/components/auth/AuthField'
import { AuthFooterNote } from '@/components/auth/AuthFooterNote'
import { AuthLink } from '@/components/auth/AuthLink'
import { AuthShell } from '@/components/auth/AuthShell'
import { AuthSubmit } from '@/components/auth/AuthSubmit'
import { ADMIN_EMAIL } from '@/data/account'

interface Session {
  email: string
  admin: boolean
}

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [reveal, setReveal] = useState(false)
  const [keepSignedIn, setKeepSignedIn] = useState(true)
  const [submitted, setSubmitted] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  const errors = useMemo(() => {
    const next: { email?: string; password?: string } = {}
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      next.email = 'Enter the email address on your account.'
    }
    if (password.length < 8) {
      next.password = 'Your password is at least 8 characters.'
    }
    return next
  }, [email, password])

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)

    if (errors.email || errors.password) {
      if (errors.email) emailRef.current?.focus()
      return
    }

    setSession({ email: email.trim(), admin: email.trim().toLowerCase() === ADMIN_EMAIL })
  }

  return (
    <AuthShell>
      {session ? (
        <SignedIn {...session} onBack={() => setSession(null)} />
      ) : (
        <AuthCard>
          <h1 className="text-[38px] font-semibold leading-[1.05] tracking-[-0.042em]">Sign in</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--ink-2)]">
            One sign-in for residents and for the site coordinator. Use the email address on your
            account.
          </p>

          <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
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
                autoFocus
                aria-invalid={submitted && !!errors.email}
                className="w-full bg-transparent text-[15.5px] outline-none placeholder:text-[var(--ink-3)]"
              />
            </AuthField>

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
                placeholder="At least 8 characters"
                autoComplete="current-password"
                aria-invalid={submitted && !!errors.password}
                className="w-full bg-transparent text-[15.5px] outline-none placeholder:text-[var(--ink-3)]"
              />
            </AuthField>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                role="switch"
                aria-checked={keepSignedIn}
                onClick={() => setKeepSignedIn((on) => !on)}
                className="flex items-center gap-2.5 text-[14px] text-[var(--ink-2)]"
              >
                <span
                  aria-hidden="true"
                  className="grid h-[19px] w-[19px] place-items-center rounded-[6px] border transition-colors"
                  style={{
                    background: keepSignedIn ? 'var(--leaf)' : 'transparent',
                    borderColor: keepSignedIn ? 'var(--leaf)' : 'var(--line)',
                    color: 'var(--on-leaf)',
                  }}
                >
                  {keepSignedIn && <Check size={12} strokeWidth={3} />}
                </span>
                Keep me signed in
              </button>

              <a
                href="#/forgot"
                className="text-[14px] text-[var(--ink-2)] underline-offset-4 transition-colors hover:text-[var(--leaf)] hover:underline"
              >
                Forgot your password?
              </a>
            </div>

            <AuthSubmit>
              Sign in
              <ArrowRight size={17} strokeWidth={2} />
            </AuthSubmit>
          </form>

          <AuthFooterNote>
            New to Grow Melbourne? <AuthLink href="#/register">Create an account</AuthLink>
          </AuthFooterNote>
        </AuthCard>
      )}
    </AuthShell>
  )
}

function SignedIn({ email, admin, onBack }: Session & { onBack: () => void }) {
  return (
    <AuthCard className="!py-12 text-center">
      <span className="tick-in mx-auto grid h-[72px] w-[72px] place-items-center rounded-full bg-[var(--leaf-soft)] text-[var(--leaf)]">
        {admin ? <ShieldCheck size={30} strokeWidth={2} /> : <Check size={30} strokeWidth={2.5} />}
      </span>

      <h1 className="mt-7 text-[30px] font-semibold leading-[1.1] tracking-[-0.035em]">
        You are signed in
      </h1>

      <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-2">
        <span
          className="rounded-full px-3.5 py-1.5 text-[12px] font-medium uppercase tracking-[.1em]"
          style={
            admin
              ? { background: 'rgba(42,112,71,.12)', color: 'var(--leaf)' }
              : { background: 'var(--sunk)', color: 'var(--ink-2)' }
          }
        >
          {admin ? 'Site coordinator' : 'Resident'}
        </span>
        <span className="font-tech text-[13px] text-[var(--ink-3)]">{email}</span>
      </div>

      <p className="mx-auto mt-5 max-w-[40ch] text-[15px] leading-relaxed text-[var(--ink-2)]">
        {admin
          ? 'This address is the administrator account, so the same form opens the coordinator console. That console is scheduled for a later iteration.'
          : 'Your requests, the activities you have joined and your contribution record are kept against this address.'}
      </p>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <a
          href="#/"
          className="rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.02]"
        >
          Continue
        </a>
        <button
          type="button"
          onClick={onBack}
          className="rounded-full border border-[var(--line)] bg-[var(--card)] px-6 py-3 text-[15px] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
        >
          Use a different account
        </button>
      </div>
    </AuthCard>
  )
}
