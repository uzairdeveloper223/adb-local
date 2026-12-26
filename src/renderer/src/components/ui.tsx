import { confirmationMatches, describeDestructiveAction } from '@shared/confirm'
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { IconCheck, IconCopy, IconX } from './Icons'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

/* ---------------------------------------------------------------- button */

type ButtonVariant = 'primary' | 'default' | 'ghost' | 'quiet'
type ButtonSize = 'sm' | 'md' | 'lg'

const BUTTON_SIZE: Record<ButtonSize, string> = {
  sm: 'h-7 px-2 text-[12px] gap-1.5',
  md: 'h-8 px-3 text-[13px] gap-2',
  lg: 'h-9 px-4 text-[13px] gap-2',
}

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: 'border border-fg bg-fg text-surface hover:opacity-85',
  default:
    'border border-rule-strong bg-transparent text-fg hover:border-fg hover:bg-fg hover:text-surface',
  ghost:
    'border border-transparent bg-transparent text-muted hover:border-rule-strong hover:text-fg',
  quiet: 'border border-transparent bg-transparent text-fg hover:bg-fg hover:text-surface',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  active?: boolean
  icon?: ReactNode
}

export function Button({
  variant = 'default',
  size = 'md',
  active = false,
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const appearance = active ? BUTTON_VARIANT.primary : BUTTON_VARIANT[variant]
  return (
    <button
      type={type}
      className={cx(
        'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-[2px] font-medium transition-colors',
        BUTTON_SIZE[size],
        appearance,
        'disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}

/* ---------------------------------------------------------------- inputs */

const CONTROL =
  'w-full rounded-[2px] border border-rule-strong bg-transparent px-2 text-fg transition-colors hover:border-fg focus:border-fg disabled:opacity-40'

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(CONTROL, 'h-8 font-mono text-[12px]', className)} {...rest} />
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx(CONTROL, 'min-h-20 resize-y py-2 font-mono text-[12px] leading-5', className)}
      {...rest}
    />
  )
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(CONTROL, 'h-8 font-mono text-[12px]', className)} {...rest}>
      {children}
    </select>
  )
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
  className,
}: {
  label: string
  hint?: ReactNode
  htmlFor?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <label htmlFor={htmlFor} className="label text-muted">
        {label}
      </label>
      {children}
      {hint ? <p className="text-[12px] leading-4 text-muted">{hint}</p> : null}
    </div>
  )
}

/* ---------------------------------------------------------------- toggle */

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
  id,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
  id?: string
}) {
  const generated = useId()
  const inputId = id ?? generated
  return (
    <div className={cx('flex items-start justify-between gap-4 py-2', disabled && 'opacity-40')}>
      <label htmlFor={inputId} className="min-w-0 cursor-pointer select-none">
        <span className="block text-[13px] font-medium leading-5">{label}</span>
        {description ? (
          <span className="block text-[12px] leading-4 text-muted">{description}</span>
        ) : null}
      </label>
      <button
        id={inputId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative mt-0.5 h-5 w-9 shrink-0 rounded-[2px] border transition-colors',
          checked ? 'border-fg bg-fg' : 'border-rule-strong bg-transparent hover:border-fg',
        )}
      >
        <span
          className={cx(
            'absolute top-[3px] h-3 w-3 transition-transform duration-150',
            checked ? 'translate-x-[18px] bg-surface' : 'translate-x-[3px] bg-fg',
          )}
        />
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ pill */

export function StatusPill({
  tone,
  children,
  title,
}: {
  tone: 'solid' | 'outline' | 'dashed'
  children: ReactNode
  title?: string
}) {
  return (
    <span className={`pill pill-${tone}`} title={title}>
      {children}
    </span>
  )
}

/* --------------------------------------------------------------- section */

export function Section({
  title,
  description,
  actions,
  children,
  className,
  id,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <section id={id} className={cx('border-b border-rule px-6 py-6 last:border-b-0', className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="label text-muted">{title}</h2>
          {description ? (
            <p className="mt-1 max-w-[65ch] text-[12px] leading-4 text-muted">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  )
}

/* ---------------------------------------------------------------- layout */

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border border-dashed border-rule-strong px-6 py-8">
      <p className="text-[15px] font-semibold tracking-[-0.01em]">{title}</p>
      {children ? (
        <div className="mt-2 max-w-[65ch] text-[13px] leading-5 text-muted">{children}</div>
      ) : null}
    </div>
  )
}

export function Facts({
  items,
}: {
  items: Array<{ label: string; value: ReactNode; mono?: boolean }>
}) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-x-6 gap-y-4">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="label text-muted">{item.label}</dt>
          <dd
            className={cx(
              'mt-0.5 break-words text-[13px] leading-5',
              item.mono !== false && 'font-mono text-[12px]',
            )}
          >
            {item.value === undefined || item.value === '' ? (
              <span className="text-faint">-</span>
            ) : (
              item.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function Tabs({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: Array<{ id: string; label: string; count?: number }>
  value: string
  onChange: (id: string) => void
  label?: string
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex flex-wrap gap-x-5 border-b border-rule px-6"
    >
      {tabs.map((tab) => {
        const selected = tab.id === value
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.id)}
            className={cx(
              'label -mb-px border-b-2 py-3 transition-colors',
              selected ? 'border-fg text-fg' : 'border-transparent text-muted hover:text-fg',
            )}
          >
            {tab.label}
            {tab.count !== undefined ? (
              <span className="ml-1.5 text-muted">{tab.count}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

export function CodeBlock({
  children,
  className,
  label,
}: {
  children: ReactNode
  className?: string
  label?: string
}) {
  return (
    <section aria-label={label} className="min-w-0">
      <pre
        className={cx(
          'overflow-auto whitespace-pre-wrap break-all border border-rule bg-transparent p-3 font-mono text-[12px] leading-5',
          className,
        )}
      >
        {children}
      </pre>
    </section>
  )
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1400)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setCopied(true))
      }}
    >
      {copied ? 'Copied' : label}
    </Button>
  )
}

export function InlineNote({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'error'
  children: ReactNode
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : undefined}
      className={cx(
        'border-l-2 py-1 pl-3 text-[12px] leading-4',
        tone === 'error' ? 'border-fg font-medium text-fg' : 'border-rule-strong text-muted',
      )}
    >
      {children}
    </p>
  )
}

/* ----------------------------------------------------------------- modal */

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
}: {
  open: boolean
  title: string
  description?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const panel = panelRef.current
    const focusable = panel?.querySelector<HTMLElement>(
      'input, select, textarea, button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
    focusable?.focus()
    return () => {
      previousFocus.current?.focus()
    }
  }, [open])

  if (!open) return null

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key !== 'Tab') return
    const panel = panelRef.current
    if (!panel) return
    const nodes = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ),
    )
    if (nodes.length === 0) return
    const first = nodes[0] as HTMLElement
    const last = nodes[nodes.length - 1] as HTMLElement
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 cursor-default bg-fg/35"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={onKeyDown}
        className="relative flex max-h-[85vh] w-full max-w-lg flex-col border border-fg bg-surface"
      >
        <div className="flex items-start justify-between gap-4 border-b border-rule px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold leading-5 tracking-[-0.01em]">{title}</h2>
            {description ? (
              <p className="mt-1 text-[12px] leading-4 text-muted">{description}</p>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Close dialog"
            onClick={onClose}
            icon={<IconX size={14} />}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-rule px-5 py-3">{footer}</div>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Typed-serial confirmation for fastboot actions. The confirm button stays
 * disabled until the exact device serial has been typed.
 */
export function TypedConfirmModal({
  open,
  action,
  serial,
  facts,
  confirmLabel,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean
  action: 'fastboot:flash' | 'fastboot:wipe' | 'fastboot:unlock' | 'fastboot:lock' | string
  serial: string
  facts?: Array<{ label: string; value: ReactNode }>
  confirmLabel: string
  busy?: boolean
  onCancel: () => void
  onConfirm: (typed: string) => void
}) {
  const [typed, setTyped] = useState('')
  const info = describeDestructiveAction(action)
  const inputId = useId()

  useEffect(() => {
    if (open) setTyped('')
  }, [open])

  const matches = confirmationMatches(typed, serial)
  return (
    <Modal
      open={open}
      title={info.title}
      description={info.consequence}
      onClose={onCancel}
      footer={
        <>
          <Button variant="default" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!matches || busy || !serial}
            onClick={() => onConfirm(typed)}
          >
            {busy ? 'Working...' : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {facts && facts.length > 0 ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border border-rule p-3">
            {facts.map((fact) => (
              <div key={fact.label} className="contents">
                <dt className="label text-muted">{fact.label}</dt>
                <dd className="break-all font-mono text-[12px] leading-5">{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="flex flex-col gap-1">
          <label htmlFor={inputId} className="label text-muted">
            Type the serial to confirm: <span className="text-fg normal-case">{serial}</span>
          </label>
          <Input
            id={inputId}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder={serial}
            aria-describedby={`${inputId}-hint`}
          />
          <p id={`${inputId}-hint`} className="text-[12px] leading-4 text-muted">
            {matches
              ? 'Serial matches. The action is enabled.'
              : 'The serial must match exactly, including case.'}
          </p>
        </div>
      </div>
    </Modal>
  )
}
