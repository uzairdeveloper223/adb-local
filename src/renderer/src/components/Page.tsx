import type { ReactNode } from 'react'

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-rule px-6 py-5">
      <div className="min-w-0">
        <p className="label text-muted">{eyebrow}</p>
        <h1 className="mt-1 break-words text-[28px] font-semibold leading-[34px] tracking-[-0.02em]">
          {title}
        </h1>
        {description ? (
          <div className="mt-1 max-w-[72ch] text-[13px] leading-5 text-muted">{description}</div>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}
