import {
  ArrowLeftRight,
  ChartPie,
  HandCoins,
  House,
  type LucideIcon,
  Package,
  PiggyBank,
  Plus,
} from 'lucide-react'
import { Link, NavLink } from 'react-router'
import { useCurrentUser } from '../lib/auth'
import { Avatar } from './Avatar'
import { Logo } from './Logo'
import { primaryButtonClass } from './ui'

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean }

const items: Item[] = [
  { to: '/', label: 'Beranda', icon: House, end: true },
  { to: '/transaksi', label: 'Transaksi', icon: ArrowLeftRight },
  { to: '/laporan', label: 'Laporan', icon: ChartPie },
  { to: '/tabungan', label: 'Tabungan', icon: PiggyBank },
  { to: '/hutang', label: 'Hutang & Piutang', icon: HandCoins },
  { to: '/aset', label: 'Aset', icon: Package },
]

/** The current item rests in the same faint pill as the tab bar's resting glass pill. */
const itemClass = ({ isActive }: { isActive: boolean }) =>
  `flex h-11 items-center gap-3 rounded-full px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-500 ${
    isActive
      ? 'bg-slate-900/[0.08] text-emerald-700 dark:bg-white/[0.12] dark:text-emerald-300'
      : 'text-slate-700 hover:bg-slate-900/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.06]'
  }`

/**
 * Desktop navigation (lg and up), in place of the bottom tab bar: a floating panel of clear
 * glass on the left, like the sidebars of iPadOS and macOS 26. Same destinations as the tab bar,
 * plus Laporan, with "Catat transaksi" on top and the account (Pengaturan) at the bottom.
 * "Catat transaksi" opens the form straight away: there is room for its own type switcher, so
 * the phone's "Catat cepat" sheet would only be an extra click.
 */
export function SideNav() {
  const user = useCurrentUser()
  return (
    <aside
      data-side-nav
      className="glass fixed inset-y-3 left-3 z-20 hidden w-60 flex-col rounded-[1.75rem] p-3 lg:flex"
    >
      <Link
        to="/"
        className="flex items-center gap-2.5 rounded-full px-2 py-1.5 focus-visible:outline-2 focus-visible:outline-emerald-500"
      >
        <Logo className="size-8" />
        <span className="text-lg font-bold tracking-tight">Finance</span>
      </Link>

      <Link to="/transaksi/baru?type=expense" className={`${primaryButtonClass} mt-4 h-11`}>
        <Plus className="size-5" strokeWidth={2.5} aria-hidden />
        Catat transaksi
      </Link>

      <nav aria-label="Navigasi utama" className="mt-4">
        <ul className="space-y-1">
          {items.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink to={to} end={end} className={itemClass}>
                <Icon className="size-5 shrink-0" aria-hidden />
                <span className="truncate">{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <NavLink
        to="/pengaturan"
        aria-label="Pengaturan akun"
        className={(state) => `${itemClass(state)} mt-auto h-auto py-2 pl-2`}
      >
        <Avatar name={user.name} email={user.email} src={user.avatarUrl} className="size-9" />
        <span className="min-w-0">
          <span className="block truncate text-slate-900 dark:text-slate-100">
            {user.name ?? user.email}
          </span>
          <span className="block truncate text-xs font-normal text-slate-500 dark:text-slate-400">
            Pengaturan
          </span>
        </span>
      </NavLink>
    </aside>
  )
}
