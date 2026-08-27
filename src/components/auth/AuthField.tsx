import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

interface AuthFieldProps {
  id: string
  label: string
  icon: LucideIcon
  error?: string
  hint?: string
  action?: ReactNode
  children: ReactNode
}

export function AuthField({ id, label, icon: Icon, error, hint, action, children }: AuthFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13.5px] font-medium text-[var(--ink-2)]">
        {label}
      </label>
      <div
        className="mt-2 flex items-center gap-3 rounded-[var(--r-sm)] border bg-[var(--field)] px-4 py-3 transition-colors focus-within:border-[var(--leaf-line)] focus-within:shadow-[0_0_0_4px_var(--leaf-soft)]"
        style={{ borderColor: error ? 'rgba(192,90,52,.5)' : 'var(--line)' }}
      >
        <Icon size={17} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
        {children}
        {action}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[12.5px] text-[var(--heat)]">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-2 text-[12.5px] text-[var(--ink-3)]">{hint}</p>
      ) : null}
    </div>
  )
}
