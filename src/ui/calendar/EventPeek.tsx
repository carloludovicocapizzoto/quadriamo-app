// Una voce del calendario aperta da fuori (Home: Adesso, Prossimi pagamenti, Programma): prima il dettaglio, come nel
// calendario (quando, quanto, Fatto), poi con «Modifica» il modulo. Un solo foglio, che cambia contenuto.
import { useState } from 'react'
import { useI18n } from '../../i18n/core'
import { useStore } from '../../store/context'
import { Sheet } from '../kit/Sheet'
import { EventDetail } from './EventDetail'
import { EventForm } from './EventForm'
import { useEvents } from './useEvents'

export type Peek = { id: string; date: string } | null

export function EventPeek({ peek, today, onClose }: { peek: Peek; today: string; onClose: () => void }) {
  const { t } = useI18n()
  const { state } = useStore()
  const { events, save, remove, toggleDone } = useEvents()
  const [editing, setEditing] = useState(false)
  const event = peek ? events.find(e => e.id === peek.id) ?? null : null
  const close = () => { setEditing(false); onClose() }
  return (
    <Sheet open={!!event} onClose={close} title={editing ? t('ev.edit') : undefined}>
      {event && peek && (editing
        ? <EventForm key={event.id} event={event} settings={state.data!.settings} today={today}
            onSave={e => { save(e); close() }} onDelete={() => { remove(event.id); close() }} />
        : <EventDetail event={event} date={peek.date} currency={state.data!.settings.currency} today={today}
            onToggle={() => toggleDone(event.id, peek.date)} onEdit={() => setEditing(true)} />)}
    </Sheet>
  )
}
