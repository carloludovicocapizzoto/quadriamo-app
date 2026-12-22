import { useEffect, useState } from 'react'
import { useInbox } from '../../beta/inbox'
import type { Streak } from '../../engine'
import { useI18n } from '../../i18n/core'
import { PERSONAL_PUSH_PAUSED } from '../../beta/push'
import { PAGES as LEGAL } from '../../config'
import { usePrefs } from '../../app/prefs'
import { track } from '../../beta/telemetry'
import { useHelp } from '../../profile/help'
import type { ProfilePage } from '../../profile/pages'
import type { AppData } from '../../store/state'
import { supabase } from '../../sync/client'
import { useSync } from '../../sync/context'
import { hasProEntitlementBadge, usePlan } from '../../billing/plan'
import { Group, Page, Row } from '../kit/List'
import { tap, turnPage } from '../kit/motion'
import { Flame } from '../Streak'
import { Avatar } from './Avatar'
import { Icon } from '../Icon'
import { PAGES } from './registry'
import { SECTIONS, pageLabel, type Ctx } from './sections'
import { ENV } from '../../env'
import { QuadrinoPill } from '../quadrino/QuadrinoPill'
import type { Question } from '../../engine'

const SITE = new URL(ENV.base, window.location.origin).href

/**
 * Profilo: chi sei (testata), i giorni di fila in una riga con la fiamma, poi tre sezioni corte disegnate dalla mappa (sections.ts).
 * Ogni voce apre una pagina di dettaglio (pages.tsx) con Indietro e titolo.
 */

// le pagine con la pillola «Chiedi a Quadrino» e la domanda adatta
const ASK: Partial<Record<ProfilePage, Question>> = { budget: 'rule', capital: 'fund', recurring: 'subs', yearCost: 'subs', goals: 'goal' }
export function ProfileScreen({ page, onPage, data, streak, today, onLogin, onAdmin }: {
  page: ProfilePage | null; onPage: (p: ProfilePage | null) => void; data: AppData; streak: Streak | null; today: string
  onLogin: () => void; onAdmin: () => void
}) {
  const { t, lang } = useI18n()
  const sync = useSync()
  const plan = usePlan()
  const prefs = usePrefs()
  const help = useHelp()
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => {
    if (!supabase || !sync.user || ENV.name === 'alpha') return
    void supabase.rpc('is_admin').then(({ data: ok }) => setIsAdmin(ok === true))
  }, [sync.user])
  const unread = useInbox().filter(x => !x.read && !x.archived).length
  // la voce toccata diventa il titolo della pagina; "Indietro" fa la strada inversa
  const open = (p: ProfilePage | null) => turnPage(() => { onPage(p); window.scrollTo(0, 0) }, p ? 'in' : 'back')

  if (page) return (
    <Page title={t(pageLabel(page, !!sync.user))} onBack={() => open(null)} aside={ASK[page] && <QuadrinoPill q={ASK[page]} />}>
      {PAGES[page]({ data, streak, today, onBack: () => open(null), onLogin, onHome: () => open(null), onPage: open })}
    </Page>
  )

  const ctx: Ctx = {
    signedIn: !!sync.user, isAdmin, prefs, contactEmail: help?.contact ?? '', version: ENV.label, unread,
    notifyPaused: PERSONAL_PUSH_PAUSED && !!ENV.supabase,
    privacyUrl: `${LEGAL.privacy}?lang=${lang}`, termsUrl: `${LEGAL.terms}?lang=${lang}`, t,
    invite: async () => {
      const url = `${SITE}?lang=${lang}`
      try {
        if (navigator.share) await navigator.share({ title: 'Quadriamo', text: t('beta.inviteText'), url })
        else await navigator.clipboard.writeText(`${t('beta.inviteText')} ${url}`)
        void track('share')
      } catch { /* condivisione annullata */ }
    },
    openAdmin: onAdmin,
  }
  const name = sync.user ? [sync.user.firstName, sync.user.lastName].filter(Boolean).join(' ') || sync.user.email.split('@')[0] : t('prof.guest')
  const streakCount = streak?.count ?? 0

  return (
    <div className="screen">
      <header className="me">
        <Avatar name={sync.user ? name : null} />
        <div className="me-text">
          <h1>{name}{hasProEntitlementBadge(plan) && <span className="pro-badge">Pro</span>}</h1>
          <p>{sync.user ? <>{sync.user.email}{!sync.user.emailConfirmed && <span className="warn-text"> · {t('personal.unverified')}</span>}</> : t(data.demo ? 'prof.guestHint' : sync.enabled ? 'prof.guestAccountHint' : 'prof.guestLocalHint')}</p>
        </div>
      </header>
      {!sync.user && sync.enabled && <button className="btn primary wide me-signin" onClick={onLogin}>{t('prof.signIn')}</button>}

      <button className="me-streak" onClick={() => { tap(); open('progress') }}>
        <Flame />
        <span>{streakCount === 1 ? t('prof.streakLineOne', { n: streakCount }) : t('prof.streakLine', { n: streakCount })}</span>
        <Icon name="chevron" size={18} className="row-chev" />
      </button>

      {SECTIONS.map(s => {
        const items = s.items.filter(i => !i.when || i.when(ctx))
        return (
          <Group key={s.title} title={t(s.title)}>
            {items.map((i, n) => {
              const label = t(i.label)
              if ('page' in i) return <Row key={n} label={label} danger={i.danger} value={i.value?.(ctx)} onClick={() => open(i.page)} />
              if ('href' in i) return <Row key={n} label={label} href={i.href(ctx)} />
              if ('toggle' in i) return <Row key={n} label={label} toggle={i.toggle(ctx)} />
              if ('action' in i) return <Row key={n} label={label} onClick={() => i.action(ctx)} />
              return <Row key={n} label={label} value={i.info(ctx)} detail={i.detail?.(ctx)} />
            })}
          </Group>
        )
      })}

      <p className="me-foot">
        <a href={ctx.privacyUrl} target="_blank" rel="noopener">{t('legal.privacy')}</a>
        <a href={ctx.termsUrl} target="_blank" rel="noopener">{t('legal.terms')}</a>
        <button className="link-btn" onClick={() => open('licenses')}>{t('prof.licensesShort')}</button>
        <span>{t('prof.version')} {ctx.version}</span>
      </p>
    </div>
  )
}
