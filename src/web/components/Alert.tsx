import type { ReactNode } from 'react'
import { Icon } from './icons'

/** Aviso de erro do v6: dourado claro com contorno e ícone. */
export function Alert({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p
      role="alert"
      className={`m-0 flex items-center gap-2 rounded-[10px] bg-gold-tint px-3 py-[9px] text-[13px] text-gold-ink shadow-[inset_0_0_0_1px_var(--gold-line)] ${className}`}
    >
      <Icon name="warning" size={14} className="flex-none" />
      <span className="min-w-0">{children}</span>
    </p>
  )
}
