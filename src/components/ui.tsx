import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';

export function Button({ children, variant = 'primary', className = '', loading = false, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary'|'secondary'|'ghost'|'danger'; loading?: boolean }) {
  const styles = {
    primary: 'bg-teal text-ink hover:bg-[#28d4bf] disabled:bg-teal/40',
    secondary: 'border border-line bg-white/[0.04] text-white hover:bg-white/[0.08] disabled:opacity-50',
    ghost: 'text-muted hover:bg-white/[0.06] hover:text-white disabled:opacity-50',
    danger: 'border border-red-500/20 bg-red-500/10 text-red-300 hover:bg-red-500/15',
  }[variant];
  return <button {...props} disabled={props.disabled || loading} className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition duration-150 disabled:cursor-not-allowed ${styles} ${className}`}>
    {loading ? <LoaderCircle size={16} className="animate-spin" /> : children}
  </button>;
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`w-full rounded-xl border border-line bg-[#101010] px-3.5 py-3 text-sm text-white outline-none transition placeholder:text-[#686868] focus:border-teal/70 focus:ring-2 focus:ring-teal/10 ${props.className || ''}`} />;
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`w-full rounded-xl border border-line bg-[#101010] px-3.5 py-3 text-sm text-white outline-none transition focus:border-teal/70 ${props.className || ''}`} />;
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`w-full resize-y rounded-xl border border-line bg-[#101010] px-3.5 py-3 text-sm text-white outline-none transition placeholder:text-[#686868] focus:border-teal/70 focus:ring-2 focus:ring-teal/10 ${props.className || ''}`} />;
}
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-panel ${className}`}>{children}</section>;
}
export function CardHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4"><div><h2 className="text-sm font-semibold text-white">{title}</h2>{description && <p className="mt-1 text-xs text-muted">{description}</p>}</div>{action}</div>;
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block space-y-2"><span className="text-xs font-medium text-[#C9C9C9]">{label}</span>{children}{hint && <span className="block text-[11px] leading-4 text-muted">{hint}</span>}</label>;
}
export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral'|'green'|'yellow'|'red' }) {
  const css = { neutral: 'border-white/10 bg-white/[0.05] text-[#B6B6B6]', green: 'border-teal/20 bg-teal/10 text-teal', yellow: 'border-amber-300/20 bg-amber-300/10 text-amber-200', red: 'border-red-400/20 bg-red-400/10 text-red-300' }[tone];
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wide ${css}`}>{children}</span>;
}
export function Empty({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center"><div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-white/[0.03]"><Plus size={18} className="text-teal" /></div><h3 className="text-sm font-semibold text-white">{title}</h3><p className="mt-1 max-w-sm text-xs leading-5 text-muted">{description}</p>{action && <div className="mt-4">{action}</div>}</div>;
}
export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info'|'success'|'warning'|'error' }) {
  const styles = { info: 'border-white/10 bg-white/[0.035] text-muted', success: 'border-teal/20 bg-teal/[0.07] text-teal', warning: 'border-amber-300/20 bg-amber-300/[0.06] text-amber-100', error: 'border-red-400/20 bg-red-400/[0.06] text-red-200' }[tone];
  return <div className={`rounded-xl border px-4 py-3 text-xs leading-5 ${styles}`}>{children}</div>;
}
