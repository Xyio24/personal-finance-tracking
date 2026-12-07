import { useState } from 'react'
import { isDemo } from '../lib/demo'
import { BottomNav } from './BottomNav'
import { PageFrame } from './PageFrame'
import { QuickAddSheet } from './QuickAddSheet'
import { SideNav } from './SideNav'

/**
 * Phones and tablets: a content column with a floating glass tab bar and a "+" beside it.
 * Desktop (lg and up): a floating glass sidebar on the left instead, and the page beside it,
 * up to 64rem wide (pages lay themselves out in columns from xl, see ui.ts).
 * `tabBar={false}` is for full-screen forms: no tab bar on phones, the sidebar stays on desktop.
 */
export function AppShell({ tabBar = true }: { tabBar?: boolean }) {
  const [quickAddOpen, setQuickAddOpen] = useState(false)

  return (
    <>
      <SideNav />
      <div
        className={`mx-auto min-h-dvh max-w-md lg:mr-0 lg:ml-0 lg:max-w-none lg:pr-3 lg:pb-8 lg:pl-[16.5rem] ${
          tabBar ? 'pb-[calc(env(safe-area-inset-bottom)+5.5rem)]' : ''
        }`}
      >
        <div className="lg:mx-auto lg:max-w-5xl">
          {isDemo && (
            <p className="bg-amber-100 px-4 py-1.5 text-center text-xs font-medium text-amber-900 lg:mx-4 lg:mt-3 lg:rounded-full dark:bg-amber-900/40 dark:text-amber-200">
              Mode demo — login Google dilewati, data tidak tersimpan
            </p>
          )}
          <PageFrame />
        </div>
      </div>
      {tabBar && (
        <>
          <BottomNav onQuickAdd={() => setQuickAddOpen(true)} />
          <QuickAddSheet open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
        </>
      )}
    </>
  )
}
