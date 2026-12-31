import './gestion.css'
import { alertBox, btn, btnMain, card, field, foldTitle, heading, help, label as fieldLabel, tag } from './gestionUi.js'
import IgnoredContacts from './IgnoredContacts.jsx'
import { requestsToHandle } from '../../lib/secretariatWindows.js'
import IncompleteReservationsPanel from './IncompleteReservationsPanel.jsx'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../../lib/useAuth'
import EmailQuestionsPanel from './EmailQuestionsPanel'
import CampaignsPanel from './CampaignsPanel'
import AccountingSection from './AccountingSection.jsx'
import DailyPayments from './DailyPayments.jsx'
import UnifiedAgenda from './UnifiedAgenda.jsx'
import BankTransferAdminPanel from './BankTransferAdminPanel.jsx'
import UpcomingVisioToCollect from './UpcomingVisioToCollect.jsx'
import { phoneActionHref } from '../../lib/rdvPhoneActions.js'
import RdvMessageHistory from './RdvMessageHistory.jsx'
import { createPortal } from 'react-dom'
import SlotOfferModal from './SlotOfferModal.jsx'
import ReadyReply from './ReadyReply.jsx'

// ── Helpers ──────────────────────────────────────────────────────────────────

function authHeader(session) {
  return session ? { Authorization: `Bearer ${session.access_token}` } : {}
}

function slugify(str) {
  return str.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

// Date civile française pour le suivi des visios des prochains jours.
function parisDayKey(value) {
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return ''
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(at)
  const get = type => parts.find(part => part.type === type)?.value || ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

function formatPrice(cents) {
  if (cents == null) return 'Tarif à confirmer'
  return `${(cents / 100).toFixed(0)} €`
}

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const MODALITIES = [
  { value: 'video', label: 'Vidéo' },
  { value: 'phone', label: 'Téléphone' },
  { value: 'in-person', label: 'Présentiel' },
]

// ── Sub-components ────────────────────────────────────────────────────────────

function StatusBadge({ status }) {
  if (status === 'ok') return (
    <span className="font-georgia text-[10px] uppercase tracking-wide text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-3 py-1">✓ Actif</span>
  )
  if (status === 'warn') return (
    <span className="font-georgia text-[10px] uppercase tracking-wide text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-3 py-1">⚠ Configuration requise</span>
  )
  return (
    <span className="font-georgia text-[10px] uppercase tracking-wide text-mist bg-deep/5 border border-gold/20 rounded-full px-3 py-1">— Non configuré</span>
  )
}

function Spinner({ size = 'sm' }) {
  const cls = size === 'lg'
    ? 'w-8 h-8 border-2 border-gold/30 border-t-gold rounded-full animate-spin'
    : 'w-4 h-4 border border-gold/30 border-t-gold rounded-full animate-spin'
  return <div className={cls} />
}

function Notice({ notice, onClose }) {
  if (!notice) return null
  return (
    <div className={`rounded-xl border px-5 py-3.5 mb-4 flex items-center justify-between gap-4 ${
      notice.type === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
        : 'border-red-200 bg-red-50 text-red-800'
    }`}>
      <p className="font-georgia text-xs">{notice.msg}</p>
      <button onClick={onClose} className="font-georgia text-xs opacity-60 hover:opacity-100 shrink-0">✕</button>
    </div>
  )
}

// ── LoginForm ─────────────────────────────────────────────────────────────────

function LoginForm({ signIn }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    const { error: err } = await signIn(email, password)
    if (err) {
      setError(err.message || 'Identifiants incorrects.')
      setLoading(false)
    }
  }

  return (
    <div data-gestion="v1" className="min-h-screen bg-cream flex items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <p className="font-georgia text-gold tracking-[0.24em] text-[11px] uppercase mb-3">ESPACE PRO</p>
          <h1 className="font-georgia font-medium text-2xl text-deep mb-2">MediumIA Rendez-vous</h1>
          <p className="font-georgia text-sm text-mist">Connexion praticien</p>
        </div>

        <form onSubmit={handleSubmit} className="rounded-2xl border border-gold/25 bg-white/60 p-7 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-xs text-red-800">
              {error}
            </div>
          )}
          <div>
            <label className="font-georgia text-xs text-mist block mb-1.5">Adresse email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              className="w-full border border-gold/25 rounded-xl px-4 py-2.5 font-georgia text-sm text-deep bg-white/80 focus:outline-none focus:border-gold/60 focus:ring-1 focus:ring-gold/20"
              placeholder="votre@email.com"
              autoComplete="email"
            />
          </div>
          <div>
            <label className="font-georgia text-xs text-mist block mb-1.5">Mot de passe</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              className="w-full border border-gold/25 rounded-xl px-4 py-2.5 font-georgia text-sm text-deep bg-white/80 focus:outline-none focus:border-gold/60 focus:ring-1 focus:ring-gold/20"
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-deep text-gold font-georgia text-sm py-3 rounded-xl hover:bg-deep/90 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {loading ? <Spinner /> : null}
            {loading ? 'Connexion…' : 'Se connecter →'}
          </button>
        </form>

        <p className="font-georgia text-[10px] text-mist/50 text-center mt-5">
          Accès réservé aux praticiens MediumIA
        </p>
      </div>
    </div>
  )
}

// ── ServiceModal ──────────────────────────────────────────────────────────────

function ServiceModal({ service, practitionerId, session, onSave, onClose }) {
  const isNew = !service?.id
  const [form, setForm] = useState({
    title: service?.title || '',
    slug: service?.slug || '',
    description: service?.description || '',
    duration_min: service?.duration_min || 60,
    price_euros: service?.price_cents != null ? service.price_cents / 100 : '',
    modality: service?.modality || [],
    is_active: service?.is_active !== false,
    sort_order: service?.sort_order || 0,
    booking_mode: service?.booking_mode || 'instant',
  })
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  function handleTitleChange(v) {
    setForm(f => ({ ...f, title: v, slug: isNew ? slugify(v) : f.slug }))
  }

  function toggleModality(val) {
    setForm(f => ({
      ...f,
      modality: f.modality.includes(val) ? f.modality.filter(m => m !== val) : [...f.modality, val],
    }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)

    const body = {
      practitioner_id: practitionerId,
      title: form.title,
      slug: form.slug,
      description: form.description,
      duration_min: Number(form.duration_min),
      price_cents: form.price_euros === '' ? null : Math.round(Number(form.price_euros) * 100),
      modality: form.modality,
      is_active: form.is_active,
      sort_order: Number(form.sort_order),
      booking_mode: form.booking_mode,
    }

    if (!isNew) body.id = service.id

    const method = isNew ? 'POST' : 'PUT'
    try {
      const res = await fetch('/api/rdv-admin?action=services', {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Erreur lors de la sauvegarde'); setSaving(false); return }
      onSave(data.service)
    } catch {
      setError('Erreur réseau')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-deep/50 flex items-center justify-center px-4">
      <div className="bg-cream rounded-2xl border border-gold/25 w-full max-w-lg p-7 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <h3 className="font-georgia text-lg font-medium">{isNew ? 'Nouvelle prestation' : 'Modifier la prestation'}</h3>
          <button onClick={onClose} className="text-mist hover:text-deep">✕</button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-xs text-red-800 mb-4">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="font-georgia text-xs text-mist block mb-1.5">Titre *</label>
              <input
                value={form.title}
                onChange={e => handleTitleChange(e.target.value)}
                required
                className="w-full border border-gold/25 rounded-xl px-4 py-2.5 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60"
                placeholder="Consultation médiumnité"
              />
            </div>
            <div className="col-span-2">
              <label className="font-georgia text-xs text-mist block mb-1.5">Slug (URL) *</label>
              <input
                value={form.slug}
                onChange={e => setForm(f => ({ ...f, slug: e.target.value }))}
                required
                pattern="[a-z0-9][a-z0-9-]*[a-z0-9]"
                className="w-full border border-gold/25 rounded-xl px-4 py-2.5 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60 font-mono text-xs"
                placeholder="consultation-mediumnite"
              />
            </div>
            <div>
              <label className="font-georgia text-xs text-mist block mb-1.5">Durée (min) *</label>
              <input
                type="number"
                value={form.duration_min}
                onChange={e => setForm(f => ({ ...f, duration_min: e.target.value }))}
                required min="5"
                className="w-full border border-gold/25 rounded-xl px-4 py-2.5 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60"
              />
            </div>
            <div>
              <label className="font-georgia text-xs text-mist block mb-1.5">Prix (€) <span className="opacity-60">optionnel</span></label>
              <input
                type="number"
                value={form.price_euros}
                onChange={e => setForm(f => ({ ...f, price_euros: e.target.value }))}
                min="0" step="0.01"
                className="w-full border border-gold/25 rounded-xl px-4 py-2.5 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60"
                placeholder="80"
              />
            </div>
          </div>

          <div>
            <label className="font-georgia text-xs text-mist block mb-1.5">Description</label>
            <textarea
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              rows={3}
              className="w-full border border-gold/25 rounded-xl px-4 py-2.5 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60 resize-none"
            />
          </div>

          <div>
            <label className="font-georgia text-xs text-mist block mb-2">Modalités</label>
            <div className="flex gap-3">
              {MODALITIES.map(m => (
                <label key={m.value} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.modality.includes(m.value)}
                    onChange={() => toggleModality(m.value)}
                    className="accent-gold"
                  />
                  <span className="font-georgia text-xs text-deep">{m.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="font-georgia text-xs text-mist block mb-1.5">Mode de réservation</label>
            <select
              value={form.booking_mode}
              onChange={e => setForm(f => ({ ...f, booking_mode: e.target.value }))}
              className="w-full border border-gold/25 rounded-xl px-4 py-2.5 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60"
            >
              <option value="instant">Instant — créneau choisi par le client</option>
              <option value="request">Sur demande — formulaire de demande (présentiel)</option>
            </select>
            {form.booking_mode === 'request' && (
              <p className="font-georgia text-[10px] text-mist/70 mt-1.5 leading-relaxed">
                Le client soumet une demande avec son adresse et ses coordonnées. Vous convenez de la date manuellement depuis le dashboard.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))}
                className="accent-gold"
              />
              <span className="font-georgia text-xs text-deep">Prestation active (visible sur la page publique)</span>
            </label>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 bg-deep text-gold font-georgia text-sm py-3 rounded-xl hover:bg-deep/90 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {saving ? <Spinner /> : null}
              {saving ? 'Sauvegarde…' : (isNew ? 'Créer la prestation' : 'Sauvegarder')}
            </button>
            <button type="button" onClick={onClose} className="px-5 py-3 rounded-xl border border-gold/25 font-georgia text-sm text-mist hover:text-deep">
              Annuler
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── AvailabilityEditor ────────────────────────────────────────────────────────

function AvailabilityEditor({ rules, practitionerId, session, onSave, onCancel }) {
  // draft: array of {day_of_week, start_time, end_time}
  const [draft, setDraft] = useState(() => rules.map(r => ({ ...r })))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  function addSlot(day) {
    setDraft(d => [...d, { day_of_week: day, start_time: '09:00', end_time: '17:00' }])
  }

  function removeSlot(day, idx) {
    let count = -1
    setDraft(d => d.filter(r => {
      if (r.day_of_week !== day) return true
      count++
      return count !== idx
    }))
  }

  function updateSlot(day, idx, field, val) {
    let count = -1
    setDraft(d => d.map(r => {
      if (r.day_of_week !== day) return r
      count++
      return count === idx ? { ...r, [field]: val } : r
    }))
  }

  async function handleSave() {
    setError(null)
    setSaving(true)
    try {
      const res = await fetch('/api/rdv-admin?action=availability', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify({ practitioner_id: practitionerId, rules: draft }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Erreur'); setSaving(false); return }
      onSave(data.rules)
    } catch {
      setError('Erreur réseau')
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-xs text-red-800">{error}</div>
      )}

      {DAYS.map((dayLabel, dayIdx) => {
        const daySlots = draft.filter(r => r.day_of_week === dayIdx)
        return (
          <div key={dayIdx} className="rounded-xl border border-gold/15 bg-white/30 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-georgia text-xs font-semibold text-deep w-10">{dayLabel}</span>
              <button
                onClick={() => addSlot(dayIdx)}
                className="font-georgia text-[10px] text-gold border border-gold/30 px-2 py-1 rounded-lg hover:bg-gold/10"
              >
                + Créneau
              </button>
            </div>
            {daySlots.length === 0 ? (
              <p className="font-georgia text-[10px] text-mist/50 italic">Indisponible ce jour</p>
            ) : (
              <div className="space-y-1.5">
                {daySlots.map((slot, slotIdx) => {
                  let count = -1
                  // find global index for this slot
                  const globalIdx = draft.findIndex((r, i) => {
                    if (r.day_of_week !== dayIdx) return false
                    count++
                    return count === slotIdx
                  })
                  return (
                    <div key={slotIdx} className="flex items-center gap-2">
                      <input
                        type="time"
                        value={slot.start_time.slice(0, 5)}
                        onChange={e => updateSlot(dayIdx, slotIdx, 'start_time', e.target.value)}
                        className="border border-gold/20 rounded-lg px-2 py-1 font-georgia text-xs bg-white/80 focus:outline-none focus:border-gold/60"
                      />
                      <span className="text-mist text-xs">→</span>
                      <input
                        type="time"
                        value={slot.end_time.slice(0, 5)}
                        onChange={e => updateSlot(dayIdx, slotIdx, 'end_time', e.target.value)}
                        className="border border-gold/20 rounded-lg px-2 py-1 font-georgia text-xs bg-white/80 focus:outline-none focus:border-gold/60"
                      />
                      <button
                        onClick={() => removeSlot(dayIdx, slotIdx)}
                        className="text-red-400 hover:text-red-600 font-georgia text-xs px-1"
                      >
                        ✕
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      <div className="flex gap-3 pt-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex-1 bg-deep text-gold font-georgia text-sm py-2.5 rounded-xl hover:bg-deep/90 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {saving ? <Spinner /> : null}
          {saving ? 'Sauvegarde…' : 'Sauvegarder les disponibilités'}
        </button>
        <button onClick={onCancel} className="px-4 py-2.5 rounded-xl border border-gold/25 font-georgia text-sm text-mist hover:text-deep">
          Annuler
        </button>
      </div>
    </div>
  )
}

// ── SettingsEditor ────────────────────────────────────────────────────────────

function SettingsEditor({ practitioner, session, onSave, onCancel }) {
  const [form, setForm] = useState({
    booking_horizon_days: practitioner.booking_horizon_days ?? 60,
    buffer_before_min: practitioner.buffer_before_min ?? 0,
    buffer_after_min: practitioner.buffer_after_min ?? 15,
    min_advance_hours: practitioner.min_advance_hours ?? 24,
    max_per_day: practitioner.max_per_day ?? '',
    booking_enabled: practitioner.booking_enabled ?? false,
    timezone: practitioner.timezone ?? 'Europe/Paris',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function handleSave() {
    setError(null)
    setSaving(true)
    const body = {
      practitioner_id: practitioner.id,
      booking_horizon_days: Number(form.booking_horizon_days),
      buffer_before_min: Number(form.buffer_before_min),
      buffer_after_min: Number(form.buffer_after_min),
      min_advance_hours: Number(form.min_advance_hours),
      max_per_day: form.max_per_day === '' ? null : Number(form.max_per_day),
      booking_enabled: form.booking_enabled,
      timezone: form.timezone,
    }
    try {
      const res = await fetch('/api/rdv-admin?action=settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Erreur'); setSaving(false); return }
      onSave(data.settings)
    } catch {
      setError('Erreur réseau')
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-xs text-red-800">{error}</div>
      )}

      <div className="grid grid-cols-2 gap-3">
        {[
          { key: 'booking_horizon_days', label: 'Horizon (jours)', min: 1 },
          { key: 'buffer_before_min', label: 'Tampon avant (min)', min: 0 },
          { key: 'buffer_after_min', label: 'Tampon après (min)', min: 0 },
          { key: 'min_advance_hours', label: 'Délai min. (heures)', min: 0 },
        ].map(({ key, label, min }) => (
          <div key={key}>
            <label className="font-georgia text-[11px] text-mist block mb-1">{label}</label>
            <input
              type="number"
              min={min}
              value={form[key]}
              onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
              className="w-full border border-gold/20 rounded-xl px-3 py-2 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60"
            />
          </div>
        ))}
        <div>
          <label className="font-georgia text-[11px] text-mist block mb-1">Max/jour <span className="opacity-60">(vide = illimité)</span></label>
          <input
            type="number"
            min="1"
            value={form.max_per_day}
            onChange={e => setForm(f => ({ ...f, max_per_day: e.target.value }))}
            className="w-full border border-gold/20 rounded-xl px-3 py-2 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60"
            placeholder="illimité"
          />
        </div>
        <div>
          <label className="font-georgia text-[11px] text-mist block mb-1">Fuseau horaire</label>
          <input
            type="text"
            value={form.timezone}
            onChange={e => setForm(f => ({ ...f, timezone: e.target.value }))}
            className="w-full border border-gold/20 rounded-xl px-3 py-2 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60"
          />
        </div>
      </div>

      <label className="flex items-center gap-2.5 cursor-pointer">
        <input
          type="checkbox"
          checked={form.booking_enabled}
          onChange={e => setForm(f => ({ ...f, booking_enabled: e.target.checked }))}
          className="accent-gold"
        />
        <span className="font-georgia text-xs text-deep">Réservations ouvertes (les clients peuvent réserver)</span>
      </label>

      <div className="flex gap-3 pt-1">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex-1 bg-deep text-gold font-georgia text-sm py-2.5 rounded-xl hover:bg-deep/90 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {saving ? <Spinner /> : null}
          {saving ? 'Sauvegarde…' : 'Sauvegarder les paramètres'}
        </button>
        <button onClick={onCancel} className="px-4 py-2.5 rounded-xl border border-gold/25 font-georgia text-sm text-mist hover:text-deep">
          Annuler
        </button>
      </div>
    </div>
  )
}

// ── ExceptionsEditor ──────────────────────────────────────────────────────────

function ExceptionsEditor({ exceptions, practitionerId, session, onChanged }) {
  const [list, setList] = useState(exceptions || [])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [form, setForm] = useState({ exception_date: '', exception_type: 'closed', note: '', slots: [] })
  const [showForm, setShowForm] = useState(false)
  const dateRef = useRef()

  useEffect(() => { setList(exceptions || []) }, [exceptions])

  async function handleAdd(e) {
    e.preventDefault()
    if (!form.exception_date) { setError('Date requise'); return }
    setError(null)
    setSaving(true)
    try {
      const body = {
        practitioner_id: practitionerId,
        exception_date: form.exception_date,
        exception_type: form.exception_type,
        note: form.note || null,
        slots: form.exception_type === 'modified' && form.slots.length ? form.slots : null,
      }
      const res = await fetch('/api/rdv-admin?action=exceptions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Erreur'); setSaving(false); return }
      const updated = data.exception
      setList(prev => {
        const idx = prev.findIndex(x => x.exception_date === updated.exception_date)
        return idx >= 0 ? prev.map((x, i) => i === idx ? updated : x) : [...prev, updated]
          .sort((a, b) => a.exception_date.localeCompare(b.exception_date))
      })
      setForm({ exception_date: '', exception_type: 'closed', note: '', slots: [] })
      setShowForm(false)
      if (onChanged) onChanged()
    } catch {
      setError('Erreur réseau')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(exc) {
    if (!window.confirm(`Supprimer l'exception du ${exc.exception_date} ?`)) return
    try {
      const res = await fetch(`/api/rdv-admin?action=exceptions&id=${exc.id}`, {
        method: 'DELETE',
        headers: authHeader(session),
      })
      if (res.ok) {
        setList(prev => prev.filter(x => x.id !== exc.id))
        if (onChanged) onChanged()
      }
    } catch {
      // Non-fatal
    }
  }

  const inputCls = "border border-gold/20 rounded-xl px-3 py-2 font-georgia text-sm bg-white/80 focus:outline-none focus:border-gold/60 w-full"

  return (
    <div>
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-xs text-red-800 mb-3">{error}</div>
      )}

      {list.length === 0 && !showForm && (
        <p className="font-georgia text-xs text-mist/50 italic mb-3">Aucune exception — congés, jours fériés, fermetures ponctuelles.</p>
      )}

      {list.length > 0 && (
        <div className="space-y-2 mb-3">
          {list.map(exc => (
            <div key={exc.id} className="rounded-xl border border-gold/15 bg-white/30 px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <span className="font-georgia text-sm font-semibold text-deep mr-3">{new Date(`${exc.exception_date}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</span>
                <span className={`font-georgia text-[10px] uppercase tracking-wide rounded-full px-2.5 py-0.5 ${
                  exc.exception_type === 'closed' ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}>
                  {exc.exception_type === 'closed' ? 'Fermé' : 'Horaires modifiés'}
                </span>
                {exc.note && <span className="font-georgia text-xs text-mist ml-2 italic">{exc.note}</span>}
              </div>
              <button
                onClick={() => handleDelete(exc)}
                className="font-georgia text-xs text-red-800 border border-gold/25 px-2.5 py-1 rounded-lg hover:bg-gold/10 shrink-0"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {showForm ? (
        <form onSubmit={handleAdd} className="rounded-xl border border-gold/20 bg-white/30 p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-georgia text-[11px] text-mist block mb-1">Date *</label>
              <input type="date" ref={dateRef} value={form.exception_date}
                onChange={e => setForm(f => ({ ...f, exception_date: e.target.value }))}
                className={inputCls} required />
            </div>
            <div>
              <label className="font-georgia text-[11px] text-mist block mb-1">Type</label>
              <select value={form.exception_type}
                onChange={e => setForm(f => ({ ...f, exception_type: e.target.value }))}
                className={inputCls}>
                <option value="closed">Fermeture complète</option>
                <option value="modified">Horaires modifiés</option>
              </select>
            </div>
          </div>
          <div>
            <label className="font-georgia text-[11px] text-mist block mb-1">Note <span className="opacity-60">(facultatif)</span></label>
            <input type="text" value={form.note}
              onChange={e => setForm(f => ({ ...f, note: e.target.value }))}
              className={inputCls} placeholder="Congés d'été, jour férié…" />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving}
              className="flex-1 bg-deep text-gold font-georgia text-xs py-2.5 rounded-xl hover:bg-deep/90 disabled:opacity-60 flex items-center justify-center gap-2">
              {saving ? <Spinner /> : null}
              {saving ? 'Ajout…' : 'Ajouter l\'exception'}
            </button>
            <button type="button" onClick={() => { setShowForm(false); setError(null) }}
              className="px-4 py-2.5 rounded-xl border border-gold/25 font-georgia text-xs text-mist hover:text-deep">
              Annuler
            </button>
          </div>
        </form>
      ) : (
        <button onClick={() => setShowForm(true)}
          className="font-georgia text-xs text-gold border border-gold/30 px-4 py-2 rounded-xl hover:bg-gold/10 transition-colors">
          + Ajouter une exception
        </button>
      )}
    </div>
  )
}

// ── RequestsSection ───────────────────────────────────────────────────────────

// ── Demandes détectées par un agent (Lumia) ──────────────────────────────────

const INTAKE_CHANNEL_LABELS = { sms: 'SMS', imessage: 'iMessage', whatsapp: 'WhatsApp', dots: 'Dots', chatgpt: 'ChatGPT', email: 'E-mail', form: 'Formulaire', other: 'Autre canal' }
const INTAKE_MODALITY_LABELS = { video: 'Visio', 'in-person': 'En présence', phone: 'Téléphone', unknown: 'Non précisée' }
// Lumia : type d'action d'une demande importée depuis les messages (toujours à vérifier).
const LUMIA_REQUEST_KIND_LABELS = { new: 'Nouvelle demande', reschedule: 'Déplacement / modification', cancel: 'Annulation', followup: 'Relance / suivi' }
const LUMIA_RELATED_BOOKING_LABEL = (req) => (req.related_booking_match === 'found'
  ? 'rendez-vous trouvé (non modifié)'
  : req.related_booking_match === 'multiple' ? 'plusieurs rendez-vous à venir, à identifier'
    : req.related_booking_match === 'not_found' ? 'aucun rendez-vous à venir trouvé' : null)
// Visio = WhatsApp ou FaceTime (jamais Google Meet).
const VIDEO_CHANNEL_LABELS = { whatsapp: 'WhatsApp', facetime: 'FaceTime', a_preciser: 'canal à confirmer' }
const videoLabel = (req) => (req?.requested_modality === 'video' ? `Visio — ${VIDEO_CHANNEL_LABELS[req.video_channel] || VIDEO_CHANNEL_LABELS.a_preciser}` : null)
const INTAKE_MATCH_LABELS = {
  phone: 'Client connu (même téléphone)',
  email: 'Client connu (même e-mail)',
  none: 'Nouveau client ou client à identifier',
  ambiguous: 'Client à identifier — rapprochement incertain, rien n’a été fusionné',
}
const INTAKE_MISSING_LABELS = { service: 'prestation', first_name: 'prénom', last_name: 'nom', email: 'e-mail', phone: 'téléphone', wish: 'date souhaitée' }
const agentLabel = (agent) => (agent === 'waitlist' ? 'Liste d’attente' : agent ? agent.charAt(0).toUpperCase() + agent.slice(1) : 'Agent')

function parisInputs(iso) {
  if (!iso) return { date: '', time: '' }
  const at = new Date(iso)
  return {
    date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at),
    time: new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at),
  }
}

function requestDisplayName(req) {
  const name = [req.customer_first_name || req.linked_customer?.first_name || req.related_booking?.customer_first_name,
    req.customer_last_name || req.linked_customer?.last_name || req.related_booking?.customer_last_name].filter(Boolean).join(' ')
  return name || req.customer_phone || req.related_booking?.customer_phone || 'Client à identifier'
}

const STATUS_LABELS = {
  pending: 'En attente', contacted: 'Contacté', scheduled: 'Planifié', rejected: 'Refusé', cancelled: 'Annulé', handled: 'Déjà traité',
}

// Date à afficher sur la fiche : rendez-vous fixé, rendez-vous concerné ou créneau demandé.
function requestAppointment(req) {
  if (req.scheduled_at) return { label: 'Rendez-vous fixé', at: req.scheduled_at }
  if (req.related_booking?.starts_at) return { label: 'Rendez-vous concerné', at: req.related_booking.starts_at }
  if (req.proposed_starts_at) return { label: 'Créneau demandé', at: req.proposed_starts_at }
  return null
}

function RequestsSection({ requests, services, practitionerId, practitionerSlug, session, onChanged }) {
  const [expandedId, setExpandedId] = useState(null)
  const [form, setForm] = useState({ date: '', time: '', travelFee: '', finalPrice: '', notes: '' })
  const [saving, setSaving] = useState(false)
  const [updating, setUpdating] = useState(null)
  const [syncingId, setSyncingId] = useState(null)
  const [error, setError] = useState(null)
  const [contact, setContact] = useState({ service_id: '', customer_first_name: '', customer_last_name: '', customer_email: '', customer_phone: '', video_channel: '' })
  const [savingContact, setSavingContact] = useState(false)
  const [waitlistOpen, setWaitlistOpen] = useState(false)
  const [offerFor, setOfferFor] = useState(null)
  const [waitlist, setWaitlist] = useState({ customer_first_name: '', customer_last_name: '', customer_phone: '', customer_email: '', preferred_period: '', customer_message: '', proposed_starts_at: '' })
  const waitlistKey = useRef(null)
  const [savingWaitlist, setSavingWaitlist] = useState(false)
  const [freeSlot, setFreeSlot] = useState('')
  const [openCategories, setOpenCategories] = useState({})
  const [ignoredVersion, setIgnoredVersion] = useState(0)

  async function saveContact(req) {
    setSavingContact(true)
    setError(null)
    try {
      const payload = { id: req.id, practitioner_id: practitionerId }
      for (const [key, value] of Object.entries(contact)) {
        if ((value || '') !== (req[key] || '')) payload[key] = value
      }
      const res = await fetch('/api/rdv-admin?action=requests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify(payload),
      })
      if (res.ok) onChanged()
      else { const d = await res.json().catch(() => ({})); setError(d.error || 'Erreur') }
    } catch { setError('Erreur réseau') }
    finally { setSavingContact(false) }
  }

  async function addToWaitlist(event) {
    event.preventDefault()
    setSavingWaitlist(true)
    setError(null)
    try {
      if (!waitlistKey.current) waitlistKey.current = globalThis.crypto.randomUUID()
      const response = await fetch('/api/rdv-admin?action=requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify({ ...waitlist, practitioner_id: practitionerId, idempotency_key: waitlistKey.current,
          proposed_starts_at: waitlist.proposed_starts_at ? new Date(waitlist.proposed_starts_at).toISOString() : null }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'waitlist_unavailable')
      waitlistKey.current = null
      setWaitlist({ customer_first_name: '', customer_last_name: '', customer_phone: '', customer_email: '', preferred_period: '', customer_message: '', proposed_starts_at: '' })
      setWaitlistOpen(false)
      onChanged()
    } catch { setError('Ajout incertain ou indisponible. Réessayez sans modifier le formulaire : la même tentative sera vérifiée avant tout nouvel ajout.') }
    finally { setSavingWaitlist(false) }
  }

  async function updateStatus(req, newStatus) {
    setUpdating(req.id)
    setError(null)
    try {
      const res = await fetch('/api/rdv-admin?action=requests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify({ id: req.id, practitioner_id: practitionerId, status: newStatus }),
      })
      if (res.ok) { onChanged(); setExpandedId(null) }
      else { const d = await res.json(); setError(d.error || 'Erreur') }
    } catch { setError('Erreur réseau') }
    finally { setUpdating(null) }
  }

  // Équipe, amis, famille : leurs messages n'arrivent plus dans les demandes (réversible).
  async function setAside(req) {
    const who = requestDisplayName(req)
    if (!window.confirm(`Mettre ${who} de côté ?\n\nSes prochains messages n’arriveront plus dans les demandes. Rien n’est supprimé : vous pourrez revenir en arrière en bas de cette page.`)) return
    setUpdating(req.id)
    setError(null)
    try {
      const res = await fetch('/api/rdv-admin?action=ignored-contacts', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify({ request_id: req.id, practitioner_id: practitionerId }),
      })
      if (!res.ok) throw new Error('unavailable')
      setIgnoredVersion(v => v + 1)
      onChanged()
    } catch { setError('Cette personne n’a pas été mise de côté. Réessayez dans un instant.') }
    finally { setUpdating(null) }
  }

  // Personnes qui ont réservé depuis leur demande : rangées ensemble dans les archives.
  async function archiveAll(list) {
    setUpdating('all')
    setError(null)
    let failed = 0
    for (const req of list) {
      try {
        const res = await fetch('/api/rdv-admin?action=requests', {
          method: 'PUT', headers: { 'Content-Type': 'application/json', ...authHeader(session) },
          body: JSON.stringify({ id: req.id, practitioner_id: practitionerId, status: 'handled' }),
        })
        if (!res.ok) failed++
      } catch { failed++ }
    }
    if (failed) setError(`${failed} demande${failed > 1 ? 's n’ont pas été rangées' : ' n’a pas été rangée'}. Réessayez.`)
    setUpdating(null)
    onChanged()
  }

  // Étiquette de suivi : ne crée aucun rendez-vous et n'envoie aucun message.
  async function setFollowup(req, followupState) {
    setUpdating(req.id)
    setError(null)
    try {
      const res = await fetch('/api/rdv-admin?action=request-followup', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify({ id: req.id, practitioner_id: practitionerId, followup_state: followupState }),
      })
      if (res.ok) onChanged()
      else setError('Le suivi n’a pas été enregistré. Actualisez la page puis réessayez.')
    } catch { setError('Erreur réseau') }
    finally { setUpdating(null) }
  }

  async function handleConfirm(req) {
    if (!form.date || !form.time) { setError('Date et heure requises'); return }
    setSaving(true)
    setError(null)
    try {
      const scheduled_at = new Date(`${form.date}T${form.time}:00`).toISOString()
      const res = await fetch('/api/rdv-admin?action=requests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify({
          id: req.id,
          practitioner_id: practitionerId,
          status: 'scheduled',
          scheduled_at,
          travel_fee_cents:  form.travelFee  ? Math.round(parseFloat(form.travelFee)  * 100) : 0,
          final_price_cents: form.finalPrice ? Math.round(parseFloat(form.finalPrice) * 100) : null,
          practitioner_notes: form.notes || null,
        }),
      })
      const d = await res.json()
      if (res.ok) {
        onChanged()
        setExpandedId(null)
        setForm({ date: '', time: '', travelFee: '', finalPrice: '', notes: '' })
        if (d.google_sync && d.google_sync !== 'synced') {
          setError(
            d.google_sync === 'not_connected'
              ? 'Rendez-vous confirmé. Google Agenda non connecté — synchronisez manuellement depuis la fiche.'
              : 'Rendez-vous confirmé. La synchronisation Google a échoué — relancez-la depuis la fiche.'
          )
        }
      } else {
        setError(d.error || 'Erreur lors de la confirmation')
      }
    } catch { setError('Erreur réseau') }
    finally { setSaving(false) }
  }

  async function handleSyncGoogle(req) {
    setSyncingId(req.id)
    setError(null)
    try {
      const res = await fetch('/api/rdv-admin?action=requests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify({ id: req.id, practitioner_id: practitionerId, operation: 'sync_google' }),
      })
      const d = await res.json()
      if (res.ok && d.google_sync === 'synced') {
        onChanged()
      } else {
        const msg = d.error || (
          d.google_sync === 'permission_missing'
            ? "Google Agenda n'autorise pas encore MediumIA à créer des événements. Déconnectez puis reconnectez Google Agenda."
            : d.google_sync === 'not_connected'
              ? 'Google Agenda non connecté.'
              : 'La synchronisation Google n’a pas marché. Réessayez.'
        )
        setError(msg)
      }
    } catch { setError('Erreur réseau lors de la synchronisation Google.') }
    finally { setSyncingId(null) }
  }

  // Ce qui demande une action d'abord, puis ce qui attend le client.
  const categories = [
    { key: 'believes_booked', label: 'Pensent avoir un rendez-vous', urgent: true, hint: 'Aucune réservation à leur nom sur le site. Regardez l’agenda avant de répondre.' },
    { key: 'urgent', label: 'Urgences', urgent: true },
    { key: 'new', label: 'Nouvelles demandes à contacter', toDo: true },
    { key: 'reschedule', label: 'Demandes de report', toDo: true },
    { key: 'has_booking', label: 'Messages de personnes déjà réservées', toDo: true, hint: 'Elles ont un rendez-vous à venir : une question, un retard, une précision.' },
    { key: 'verify', label: 'À vérifier', hint: 'Historique incomplet ou identité incertaine : lisez la fiche avant de contacter.' },
    { key: 'replied', label: 'Réponse déjà envoyée', hint: 'Une réponse est visible dans les messages. Vérifiez à part que le rendez-vous a bien changé.' },
    { key: 'awaiting_reply', label: 'En attente de réponse du client' },
    { key: 'awaiting_booking', label: 'En attente de prise de rendez-vous' },
    { key: 'waitlist', label: 'Liste d’attente' },
    { key: 'booked', label: 'Ont réservé depuis', hint: 'Leur rendez-vous est pris : plus rien à faire.', archiveAll: true },
    { key: 'archive', label: 'Archives' },
  ]
  const byCategory = Object.fromEntries(categories.map(({ key }) => [key, (requests || []).filter(r => (r.secretariat_category || 'verify') === key)]))
  const archivedRequests = byCategory.archive
  const waitlistRequests = byCategory.waitlist
  const matchingWaitlist = freeSlot ? waitlistRequests.filter(r => r.proposed_starts_at &&
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(r.proposed_starts_at)) === freeSlot.replace('T', ' ')) : []

  // Rubriques dépliantes : ouvertes d'office quand il y a quelque chose à faire,
  // sinon la première qui n'est pas vide. Le choix de la personne reste ensuite.
  const filled = categories.filter(c => c.key !== 'archive' && byCategory[c.key].length > 0)
  const firstToDo = filled.some(c => c.urgent || c.toDo)
  const isOpen = (category, index) => openCategories[category.key] ?? (firstToDo ? Boolean(category.urgent || category.toDo) : index === 0)
  const toggle = (key, event) => { const { open } = event.currentTarget; setOpenCategories(current => (current[key] === open ? current : { ...current, [key]: open })) }

  function openCard(req) {
    setError(null)
    setExpandedId(req ? req.id : null)
    if (!req) return
    const proposed = parisInputs(req.proposed_starts_at)
    setForm({ date: proposed.date, time: proposed.time, travelFee: '', finalPrice: '', notes: req.practitioner_notes || '' })
    setContact({
      service_id: req.service_id || '',
      customer_first_name: req.customer_first_name || '',
      customer_last_name: req.customer_last_name || '',
      customer_email: req.customer_email || '',
      customer_phone: req.customer_phone || '',
      video_channel: req.requested_modality === 'video' ? (req.video_channel || 'a_preciser') : '',
    })
  }

  // « Voir la demande » depuis Aujourd'hui : la bonne rubrique s'ouvre, à la bonne fiche.
  const goToRequest = useRef(null)
  useEffect(() => { goToRequest.current = ({ requestId, category }) => {
    const req = requestId && (requests || []).find(r => r.id === requestId)
    const key = req ? (req.secretariat_category || 'verify') : category
    if (key) setOpenCategories(current => ({ ...current, [key]: true }))
    window.setTimeout(() => {
      const target = document.getElementById(req && key !== 'archive' ? `demande-${req.id}` : `secretariat-${key}`) || document.getElementById('secretariat-demandes')
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  } })
  useEffect(() => {
    const listen = event => goToRequest.current?.(event.detail || {})
    window.addEventListener('mediumia:open-request', listen)
    return () => window.removeEventListener('mediumia:open-request', listen)
  }, [])

  const inp = field

  const renderRequestCard = (req) => {
        const svc = services.find(s => s.id === req.service_id)
        const isExpanded = expandedId === req.id
        const canConfirm = (req.status === 'pending' || req.status === 'contacted') && req.intake_agent !== 'waitlist'
        const messageHref = phoneActionHref(req.customer_phone, 'sms')
        const callHref = phoneActionHref(req.customer_phone, 'tel')
        const appointment = requestAppointment(req)
        const open = ['pending', 'contacted'].includes(req.status) && !req.confirmed_booking_id
        const canReply = open && req.intake_agent !== 'waitlist' && practitionerSlug
        const contactButtons = (
          <>
            {callHref && <a href={callHref} className={btn}>Appeler</a>}
            {messageHref && <a href={messageHref} className={btn} title="Répondre par message" aria-label="Répondre par message">Message</a>}
            <button type="button" className={btn} aria-expanded={isExpanded} onClick={() => openCard(isExpanded ? null : req)}>{isExpanded ? 'Fermer la fiche' : 'Voir la fiche'}</button>
          </>
        )

    return (
          <article key={req.id} id={`demande-${req.id}`} className="scroll-mt-24 space-y-3 border-t border-gold/20 py-4 first:border-t-0">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="font-georgia text-base font-semibold leading-snug text-deep [overflow-wrap:anywhere]">{requestDisplayName(req)}</p>
              <p className={help}>
                {svc?.title || (req.intake_agent ? 'Prestation à vérifier' : 'Prestation non précisée')}
                {req.city ? ` · ${req.city} (${req.postal_code})` : ''}
                {req.intake_agent ? ` · ${INTAKE_CHANNEL_LABELS[req.source_channel] || req.source_channel}` : ''}
                {' · reçue le '}{new Date(req.created_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })}
              </p>
              {appointment && (
                <p className="mt-1 font-georgia text-sm font-semibold text-deep">
                  {appointment.label} : {new Date(appointment.at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                </p>
              )}
              {req.upcoming_booking_at && <p className="mt-1 font-georgia text-sm font-semibold text-deep">A rendez-vous {new Date(req.upcoming_booking_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>}
              {open && req.handled_before_at && <p className={help}>Déjà une demande traitée, reçue le {new Date(req.handled_before_at).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' })}.</p>}
              {req.wrote_back && req.last_received_text
                ? <p className="mt-1 line-clamp-3 font-georgia text-sm leading-relaxed text-deep"><strong>Nouveau message{req.last_received_at ? ` du ${new Date(req.last_received_at).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' })}` : ''} :</strong> <em>« {req.last_received_text} »</em></p>
                : req.customer_message && !isExpanded && <p className="mt-1 line-clamp-2 font-georgia text-sm italic leading-relaxed text-deep">« {req.customer_message} »</p>}
              {((req.request_kind && req.request_kind !== 'new' && LUMIA_REQUEST_KIND_LABELS[req.request_kind]) || req.status !== 'pending') && (
                <p className="mt-2 flex flex-wrap gap-1.5">
                  {req.request_kind && req.request_kind !== 'new' && LUMIA_REQUEST_KIND_LABELS[req.request_kind] && <span className={tag}>{LUMIA_REQUEST_KIND_LABELS[req.request_kind]}, à vérifier</span>}
                  {req.status !== 'pending' && <span className={tag}>{STATUS_LABELS[req.status] || req.status}</span>}
                </p>
              )}
              {!req.customer_phone && req.related_booking?.customer_phone && <p className="mt-1 font-georgia text-sm text-deep">Téléphone du rendez-vous concerné : {req.related_booking.customer_phone}</p>}
              {!req.customer_phone && req.linked_customer?.phone_e164 && <p className="mt-1 font-georgia text-sm text-deep">Téléphone du fichier clients : {req.linked_customer.phone_e164}</p>}
              {req.related_booking && req.scheduled_at && <p className="mt-1 font-georgia text-sm text-deep">RDV concerné : {new Date(req.related_booking.starts_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' })}</p>}
              {req.related_booking_match === 'multiple' && <p className="mt-1 font-georgia text-sm text-amber-900">Plusieurs rendez-vous possibles : vérification nécessaire.</p>}
              {req.reply_state === 'replied' && req.secretariat_category !== 'replied' && <p className="mt-1 font-georgia text-sm text-deep">Une réponse est visible dans les messages.</p>}
              {req.reply_state === 'verify' && ['sms', 'imessage', 'rcs'].includes(req.source_channel) && req.secretariat_category !== 'verify' && <p className="mt-1 font-georgia text-sm text-amber-900">Historique ou identité à vérifier</p>}
              {req.slot_offer_warning && (
                <p className={`mt-2 ${alertBox}`} role="note">
                  <span aria-hidden="true">⚠ </span>
                  {req.slot_offer_warning.kind === 'customer'
                    ? `Créneau déjà proposé à ce client (${new Date(req.slot_offer_warning.starts_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })}), réponse en attente`
                    : `Créneau déjà proposé${req.slot_offer_warning.customer_first_name ? ` à ${req.slot_offer_warning.customer_first_name}` : ''} : ne pas le reproposer`}
                </p>
              )}
            </div>

            {canReply ? (
              <ReadyReply request={{ id: req.id, first_name: req.customer_first_name, phone: req.customer_phone, email: req.customer_email }}
                initialKind={req.followup_state ? 'relance' : 'places'} practitionerId={practitionerId} practitionerSlug={practitionerSlug} session={session} onDone={onChanged} archive={false}>
                {contactButtons}
              </ReadyReply>
            ) : (
              <div className="flex flex-wrap gap-2">
                {open && req.secretariat_category === 'waitlist' && <button type="button" onClick={() => setOfferFor(req)} className={btnMain}>Proposer un créneau</button>}
                {contactButtons}
              </div>
            )}

            {open && (
              <div className="flex flex-wrap items-end gap-2">
                <label className={`${fieldLabel} min-w-[12rem] flex-1 sm:max-w-xs`}>
                  Suivi{req.followup_state && req.followup_at ? ` depuis le ${new Date(req.followup_at).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' })}` : ''}
                  <select value={req.followup_state || ''} disabled={updating === req.id} onChange={event => setFollowup(req, event.target.value || null)} className={field}>
                    <option value="">{req.intake_agent === 'waitlist' ? 'Sur liste d’attente' : 'À traiter'}</option>
                    <option value="awaiting_reply">En attente de réponse</option>
                    <option value="awaiting_booking">En attente prise de RDV</option>
                    {req.intake_agent !== 'waitlist' && <option value="waitlist">Mettre sur liste d’attente</option>}
                  </select>
                </label>
                <button type="button" disabled={updating === req.id} onClick={() => updateStatus(req, 'handled')} className={btn}
                  title="Déplacer dans les archives, sans annuler de rendez-vous ni envoyer de message">
                  Déjà traité
                </button>
                {req.intake_agent && req.intake_agent !== 'waitlist' && (req.customer_phone || req.customer_email) && (
                  <button type="button" disabled={updating === req.id} onClick={() => setAside(req)} className={btn}
                    title="Équipe, amis, famille : leurs messages n’arriveront plus dans les demandes">
                    Mettre de côté
                  </button>
                )}
              </div>
            )}

            {isExpanded && (
              <div className="min-w-0 space-y-3 rounded-2xl border border-gold/30 bg-cream p-3 sm:p-4 [overflow-wrap:anywhere]">
                {req.intake_agent && (
                  <div className="rounded-xl border border-gold/25 bg-cream px-3 py-3 space-y-1 font-georgia text-sm">
                    <p className="font-semibold text-deep">Demande détectée par {agentLabel(req.intake_agent)}</p>
                    {req.request_kind && LUMIA_REQUEST_KIND_LABELS[req.request_kind] && (
                      <p><span className="text-mist">Type : </span><span className="text-deep">{LUMIA_REQUEST_KIND_LABELS[req.request_kind]}, à vérifier</span></p>
                    )}
                    {LUMIA_RELATED_BOOKING_LABEL(req) && (
                      <p><span className="text-mist">Rendez-vous concerné : </span><span className="text-deep">{LUMIA_RELATED_BOOKING_LABEL(req)}{req.related_booking_id ? ', à traiter dans l’agenda : Lumia ne l’a pas modifié' : ''}</span></p>
                    )}
                    <p><span className="text-mist">Source : </span><span className="text-deep">{INTAKE_CHANNEL_LABELS[req.source_channel] || req.source_channel}{req.source_message_at ? ` · reçu le ${new Date(req.source_message_at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : ''}</span></p>
                    <p><span className="text-mist">Prestation détectée : </span><span className="text-deep">{svc?.title || (req.service_hint ? `à vérifier (« ${req.service_hint} »)` : 'non déterminée')}</span></p>
                    <p><span className="text-mist">Modalité : </span><span className="text-deep">{videoLabel(req) || INTAKE_MODALITY_LABELS[req.requested_modality] || 'Non précisée'}</span></p>
                    {req.preferred_period && <p><span className="text-mist">Souhait : </span><span className="text-deep">{req.preferred_period}</span></p>}
                    {req.proposed_starts_at && (
                      <p><span className="text-mist">Créneau demandé : </span><span className="text-deep">{new Date(req.proposed_starts_at).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })} (à valider, rien n’est réservé)</span></p>
                    )}
                    <p><span className="text-mist">Client : </span><span className="text-deep">{INTAKE_MATCH_LABELS[req.customer_match] || INTAKE_MATCH_LABELS.none}</span></p>
                    {!req.customer_id && req.customer_suggestion_id && (
                      <p><span className="text-mist">Suggestion : </span><span className="text-deep">un client du même nom existe dans le fichier clients, à vérifier, rien n’a été fusionné</span></p>
                    )}
                    {req.intake_missing?.length > 0 && (
                      <p><span className="text-mist">À compléter : </span><span className="text-deep">{req.intake_missing.map(m => INTAKE_MISSING_LABELS[m] || m).join(', ')}</span></p>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-sm font-georgia min-w-0">
                  {req.customer_email && <div><span className="text-mist">Email : </span><a href={`mailto:${req.customer_email}`} className="text-deep underline">{req.customer_email}</a></div>}
                  {req.customer_phone && <div className="sm:col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span><span className="text-mist">Tél : </span>{messageHref
                      ? <a href={messageHref} title="Ouvrir Messages pour répondre" className="font-semibold text-deep underline underline-offset-2 hover:text-gold">{req.customer_phone}</a>
                      : <span className="text-deep">{req.customer_phone}</span>}</span>
                    {callHref && <a href={callHref} className="font-georgia text-sm text-deep underline underline-offset-2 hover:text-deep">Appeler</a>}
                  </div>}
                  {req.address_line1 && (
                    <div className="sm:col-span-2">
                      <span className="text-mist">Adresse : </span>
                      <span className="text-deep">{req.address_line1}{req.address_line2 ? `, ${req.address_line2}` : ''}, {req.postal_code} {req.city}</span>
                    </div>
                  )}
                  {req.preferred_period && !req.intake_agent && (
                    <div className="sm:col-span-2"><span className="text-mist">Préférence : </span><span className="text-deep italic">{req.preferred_period}</span></div>
                  )}
                  {req.customer_message && (
                    <div className="sm:col-span-2"><span className="text-mist">Message : </span><span className="text-deep italic">{req.customer_message}</span></div>
                  )}
                </div>

                <RdvMessageHistory key={req.id} kind="request" dossierId={req.id} practitionerId={practitionerId} session={session} phone={req.customer_phone} />

                {canConfirm && req.intake_agent && (
                  <details className="rounded-xl border border-gold/25 bg-white px-3">
                    <summary className={`${foldTitle} text-base`}>Compléter la demande</summary>
                    <div className="space-y-3 pb-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="col-span-2">
                        <label className={fieldLabel}>Prestation</label>
                        <select value={contact.service_id} onChange={e => setContact(c => ({ ...c, service_id: e.target.value }))} className={inp}>
                          <option value="">— Choisir une prestation —</option>
                          {services.filter(s => s.is_active !== false).map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className={fieldLabel}>Prénom</label>
                        <input value={contact.customer_first_name} onChange={e => setContact(c => ({ ...c, customer_first_name: e.target.value }))} className={inp} />
                      </div>
                      <div>
                        <label className={fieldLabel}>Nom</label>
                        <input value={contact.customer_last_name} onChange={e => setContact(c => ({ ...c, customer_last_name: e.target.value }))} className={inp} />
                      </div>
                      <div>
                        <label className={fieldLabel}>E-mail</label>
                        <input type="email" value={contact.customer_email} onChange={e => setContact(c => ({ ...c, customer_email: e.target.value }))} className={inp} />
                      </div>
                      <div>
                        <label className={fieldLabel}>Téléphone</label>
                        <input type="tel" value={contact.customer_phone} onChange={e => setContact(c => ({ ...c, customer_phone: e.target.value }))} className={inp} />
                      </div>
                      {req.requested_modality === 'video' && (
                        <div className="col-span-2">
                          <label className={fieldLabel}>Canal visio</label>
                          <select value={contact.video_channel} onChange={e => setContact(c => ({ ...c, video_channel: e.target.value }))} className={inp}>
                            <option value="a_preciser">À préciser</option>
                            <option value="whatsapp">WhatsApp</option>
                            <option value="facetime">FaceTime</option>
                          </select>
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => saveContact(req)}
                      disabled={savingContact}
                      className={btn}
                    >
                      {savingContact ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                    </div>
                  </details>
                )}

                {canConfirm && (
                  <details className="rounded-xl border border-gold/25 bg-white px-3">
                    <summary className={`${foldTitle} text-base`}>Fixer le rendez-vous soi-même</summary>
                    <div className="space-y-3 pb-3">
                    <p className={help}>
                      Un rendez-vous MediumIA sera créé, pris en compte dans vos disponibilités, synchronisé avec Google Agenda (si connecté) et un email de confirmation sera envoyé au client.
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className={fieldLabel}>Date *</label>
                        <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className={inp} />
                      </div>
                      <div>
                        <label className={fieldLabel}>Heure *</label>
                        <input type="time" value={form.time} onChange={e => setForm(f => ({ ...f, time: e.target.value }))} className={inp} />
                      </div>
                      <div>
                        <label className={fieldLabel}>Frais de déplacement (€)</label>
                        <input type="number" min="0" step="0.01" value={form.travelFee} onChange={e => setForm(f => ({ ...f, travelFee: e.target.value }))} className={inp} placeholder="0" />
                      </div>
                      <div>
                        <label className={fieldLabel}>Montant total TTC (€)</label>
                        <input type="number" min="0" step="0.01" value={form.finalPrice} onChange={e => setForm(f => ({ ...f, finalPrice: e.target.value }))} className={inp} placeholder={svc?.price_cents ? (svc.price_cents / 100).toFixed(0) : ''} />
                      </div>
                      <div className="col-span-2">
                        <label className={fieldLabel}>Notes internes</label>
                        <textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className={inp} placeholder="Code d'accès, observations…" />
                      </div>
                    </div>
                    <button
                      onClick={() => handleConfirm(req)}
                      disabled={saving}
                      className={`${btnMain} w-full gap-2`}
                    >
                      {saving && <Spinner />}
                      {saving ? 'Confirmation…' : 'Créer le rendez-vous et confirmer →'}
                    </button>
                    </div>
                  </details>
                )}

                {req.status === 'scheduled' && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 space-y-1.5">
                    <p className="font-georgia text-sm text-emerald-800 font-semibold">
                      Intervention planifiée le {req.scheduled_at
                        ? new Date(req.scheduled_at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
                        : '—'}
                      {req.scheduled_at ? ` à ${new Date(req.scheduled_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}
                    </p>
                    {req.final_price_cents != null && (
                      <p className="font-georgia text-sm text-emerald-700">Montant confirmé : {(req.final_price_cents / 100).toFixed(0)} €</p>
                    )}
                    {req.practitioner_notes && (
                      <p className="font-georgia text-sm text-emerald-700 italic">{req.practitioner_notes}</p>
                    )}
                    {req.google_event_id ? (
                      <p className="font-georgia text-sm text-emerald-600">✓ Google Agenda synchronisé</p>
                    ) : (
                      <div className="pt-1">
                        <p className="font-georgia text-sm text-amber-700 mb-1.5">Non synchronisé avec Google Agenda.</p>
                        <button
                          onClick={() => handleSyncGoogle(req)}
                          disabled={syncingId === req.id}
                          className={`${btn} gap-1.5`}
                        >
                          {syncingId === req.id && <Spinner />}
                          Synchroniser avec Google
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {canConfirm && (
                  <div className="flex flex-wrap gap-2 border-t border-gold/20 pt-3">
                    {req.status === 'pending' && <button type="button" onClick={() => updateStatus(req, 'contacted')} disabled={updating === req.id} className={btn}>Marquer comme contacté</button>}
                    <button type="button" onClick={() => updateStatus(req, 'cancelled')} disabled={updating === req.id} className={btn}>Annuler la demande</button>
                    <button type="button" onClick={() => updateStatus(req, 'rejected')} disabled={updating === req.id} className={`${btn} text-red-800`}>Refuser</button>
                  </div>
                )}
              </div>
            )}
          </article>
    )
  }

  return (
    <div className="space-y-3">
      {error && <p role="alert" className={alertBox}>{error}</p>}
      {offerFor && createPortal(<SlotOfferModal practitionerId={practitionerId} session={session} onClose={() => { setOfferFor(null); onChanged() }}
        prefill={{ firstName: offerFor.customer_first_name || '', phone: offerFor.customer_phone, email: offerFor.customer_email, serviceId: offerFor.service_id }} />, document.body)}
      {(requests || []).length === 100 && <p className={help}>Seuls les 100 dossiers les plus récents sont affichés.</p>}
      {filled.length === 0 && <p className={`${card} ${help}`}>Aucune demande en cours. Tout est à jour.</p>}
      {filled.map((category, index) => (
        <details key={category.key} id={`secretariat-${category.key}`} open={isOpen(category, index)} onToggle={event => toggle(category.key, event)} className={`scroll-mt-24 ${card} !py-2`}>
          <summary className={foldTitle}>
            <h3 className={`min-w-0 ${heading} ${category.urgent ? '!text-red-800' : ''}`}>{category.label} <span className="font-normal text-mist">({byCategory[category.key].length})</span></h3>
          </summary>
          {category.hint && <p className={`mt-1 ${help}`}>{category.hint}</p>}
          {category.archiveAll && <button type="button" className={`mt-2 ${btn}`} disabled={updating === 'all'} onClick={() => archiveAll(byCategory[category.key])}>{updating === 'all' ? 'Rangement…' : 'Tout ranger dans les archives'}</button>}
          <div className="mt-1">{byCategory[category.key].map(renderRequestCard)}</div>
        </details>
      ))}
      <details id="secretariat-waitlist-tools" className={`${card} !py-2`}>
        <summary className={foldTitle}><h3 className={heading}>Une place se libère</h3></summary>
        <div className="space-y-4 pb-3 pt-1">
          <p className={help}>Liste d’attente en cas de désistement. Aucun message ni rendez-vous n’est créé tout seul.</p>
          <label className={fieldLabel}>Créneau libéré à comparer
            <input type="datetime-local" value={freeSlot} onChange={event => setFreeSlot(event.target.value)} className={inp} />
          </label>
          {freeSlot && <p className={help}>{matchingWaitlist.length} préférence à cette date et heure. Les durées et disponibilités restent à vérifier. {waitlistRequests.length - matchingWaitlist.length} autres souhaits à examiner.</p>}
          {matchingWaitlist.map(r => <p key={r.id} className="font-georgia text-sm text-deep">{requestDisplayName(r)} · {r.customer_phone || r.customer_email} · {r.preferred_period || 'Préférence horaire à confirmer'}</p>)}
          <button type="button" className={btn} aria-expanded={waitlistOpen} onClick={() => setWaitlistOpen(v => !v)}>{waitlistOpen ? 'Fermer le formulaire' : 'Ajouter une personne à la liste'}</button>
          {waitlistOpen && <form onSubmit={addToWaitlist} className="grid grid-cols-1 gap-3 rounded-2xl border border-gold/30 bg-cream p-3 sm:grid-cols-2">
            {[
              ['customer_first_name', 'Prénom', 'text'], ['customer_last_name', 'Nom', 'text'],
              ['customer_phone', 'Téléphone', 'tel'], ['customer_email', 'E-mail', 'email'],
              ['proposed_starts_at', 'Date et heure souhaitées', 'datetime-local'],
              ['preferred_period', 'Autres préférences', 'text'],
            ].map(([name, text, type]) => <label key={name} className={fieldLabel}>{text}
              <input type={type} required={name === 'customer_first_name' || name === 'customer_last_name'}
                value={waitlist[name]} onChange={event => { waitlistKey.current = null; setWaitlist(v => ({ ...v, [name]: event.target.value })) }} className={inp} />
            </label>)}
            <label className={`${fieldLabel} sm:col-span-2`}>Précisions
              <textarea value={waitlist.customer_message} onChange={event => { waitlistKey.current = null; setWaitlist(v => ({ ...v, customer_message: event.target.value })) }} className={inp} rows="2" />
            </label>
            <button type="submit" disabled={savingWaitlist} className={`${btnMain} sm:col-span-2`}>{savingWaitlist ? 'Enregistrement…' : 'Ajouter sans réserver ni envoyer'}</button>
          </form>}
        </div>
      </details>
      {archivedRequests.length > 0 && (
        <details id="secretariat-archive" open={Boolean(openCategories.archive)} onToggle={event => toggle('archive', event)} className={`scroll-mt-24 ${card} !py-2`}>
          <summary className={foldTitle}><h3 className={heading}>Archives · Dossiers traités <span className="font-normal text-mist">({archivedRequests.length})</span></h3></summary>
          <p className={`mt-1 ${help}`}>Rien n’est supprimé : une demande peut être remise à traiter.</p>
          <div className="mt-1">
            {archivedRequests.map((req) => (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-gold/20 py-3 first:border-t-0">
                <div className="min-w-0">
                  <p className="font-georgia text-base text-deep">{requestDisplayName(req)}</p>
                  <p className={help}>
                    {INTAKE_CHANNEL_LABELS[req.source_channel] || req.source_channel || 'Formulaire'}
                    {' · '}{new Date(req.created_at).toLocaleDateString('fr-FR')}
                    {' · '}{req.auto_archived_at ? 'Rangé tout seul : simple remerciement' : STATUS_LABELS[req.status] || req.status}
                  </p>
                </div>
                {req.status === 'handled' && <button type="button" disabled={updating === req.id} onClick={() => updateStatus(req, 'pending')} className={btn}>Remettre à traiter</button>}
                {req.status === 'scheduled' && !req.google_event_id && (
                  <button type="button" disabled={syncingId === req.id} onClick={() => handleSyncGoogle(req)} className={btn}>
                    {syncingId === req.id ? 'Synchronisation…' : 'Synchroniser avec Google'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
      <IgnoredContacts practitionerId={practitionerId} session={session} version={ignoredVersion} />
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function RdvDashboard({ onBack, onOpenPublic, onOpenLumia }) {
  const { session, loading: authLoading, signIn, signOut } = useAuth()
  const agendaOnly = new URLSearchParams(window.location.search).get('vue') === 'agenda'

  // Dashboard data
  const [meData, setMeData] = useState(null)
  const [meLoading, setMeLoading] = useState(false)
  const [activeSlug, setActiveSlug] = useState(null)
  const [attention, setAttention] = useState({ email_pending: null, rdv_pending: {} })
  const [attentionError, setAttentionError] = useState(false)

  // Calendar section
  const [calStatus, setCalStatus] = useState(null)
  const [calLoading, setCalLoading] = useState(false)

  // Notifications
  const [notice, setNotice] = useState(null)
  const [resendingBookingId, setResendingBookingId] = useState(null)

  // Editing state
  const [editingService, setEditingService] = useState(null)   // null | 'new' | service object
  const [editingAvail, setEditingAvail] = useState(false)
  const [editingSettings, setEditingSettings] = useState(false)
  // Les Coulisses : montrer le travail quotidien avant les reglages techniques.
  const [activePanel, setActivePanel] = useState('rdv')

  // OAuth URL notice from redirect
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search)
    const success = urlParams.get('oauth_success')
    const err = urlParams.get('oauth_error')
    const practSlug = urlParams.get('practitioner')
    if (success) setNotice({ type: 'success', msg: 'Google Agenda connecté avec succès.' })
    if (err) {
      const msg = err === 'calendar_write_scope_missing'
        ? "Google Agenda est connecté sans autorisation d'écriture. Déconnectez puis reconnectez Google Agenda et acceptez l'autorisation de gestion des événements."
        : `Erreur de connexion Google (${err}). Réessayez.`
      setNotice({ type: 'error', msg })
    }
    if (success || err) window.history.replaceState({}, '', window.location.pathname)
    if (practSlug) setActiveSlug(practSlug)
  }, [])

  // Load me data when session is available
  const loadMe = useCallback(async (sess) => {
    if (!sess) { setMeData(null); return }
    setMeLoading(true)
    try {
      const res = await fetch('/api/rdv-admin?action=me', { headers: authHeader(sess) })
      const data = await res.json()
      if (res.ok) {
        setMeData(data)
        if (data.practitioners?.length > 0 && !activeSlug) {
          const urlSlug = new URLSearchParams(window.location.search).get('practitioner')
          const valid = data.practitioners.find(p => p.slug === urlSlug)
          setActiveSlug(valid?.slug || data.practitioners[0].slug)
        }
      }
    } catch {
      // Non-fatal — dashboard shows empty state
    } finally {
      setMeLoading(false)
    }
  }, [activeSlug])

  // Lecture propriétaire légère et indépendante des statistiques de trafic.
  // Le compteur n'est jamais diminué au clic : seul le vrai statut le fait.
  const loadAttention = useCallback(async (sess, signal) => {
    if (!sess?.access_token) {
      setAttention({ email_pending: null, rdv_pending: {} })
      setAttentionError(false)
      return
    }
    try {
      const res = await fetch('/api/rdv-admin?action=attention', {
        headers: authHeader(sess), cache: 'no-store', ...(signal ? { signal } : {}),
      })
      if (!res.ok) throw new Error('attention_unavailable')
      const data = await res.json()
      setAttention({ email_pending: data.email_pending, rdv_pending: data.rdv_pending || {} })
      setAttentionError(false)
    } catch (error) {
      if (error?.name === 'AbortError') return
      setAttentionError(true)
    }
  }, [])

  async function handleResendConfirmation(booking) {
    if (!window.confirm('Régénérer le lien d’annulation et renvoyer la confirmation à cette personne ?')) return
    setResendingBookingId(booking.id)
    setNotice(null)
    try {
      const response = await fetch('/api/rdv-admin?action=bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify({
          id: booking.id,
          practitioner_id: booking.practitioner_id,
          operation: 'resend_confirmation',
        }),
      })
      const data = await response.json()
      if (response.ok && data.email_confirmation === 'sent') {
        setNotice({ type: 'success', msg: 'Confirmation renvoyée. Un nouveau lien d’annulation sécurisé a été créé.' })
      } else {
        setNotice({ type: 'error', msg: data.error || 'Impossible de renvoyer la confirmation.' })
      }
    } catch {
      setNotice({ type: 'error', msg: 'Erreur réseau lors du renvoi de la confirmation.' })
    } finally {
      setResendingBookingId(null)
    }
  }

  // Rechargé quand le compte change, pas à chaque rafraîchissement du jeton
  // (sinon la page se re-montait et fermait la fenêtre ouverte, ex. urgence).
  useEffect(() => { loadMe(session) }, [session?.user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Mise à jour automatique en page de garde (visible uniquement), y compris
  // après retour à l'onglet, sans recharger tout l'agenda.
  useEffect(() => {
    if (!session?.access_token) {
      loadAttention(null)
      return
    }
    const controller = new AbortController()
    const refresh = () => {
      if (document.visibilityState === 'visible') loadAttention(session, controller.signal)
    }
    refresh()
    const timer = setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [session?.user?.id, session?.access_token, loadAttention])

  // Load calendar status when active practitioner changes
  useEffect(() => {
    if (!activeSlug || !session) return
    let cancelled = false
    setCalStatus(null)
    setCalLoading(true)
    fetch(`/api/google-calendar/status?practitioner=${encodeURIComponent(activeSlug)}`, { headers: authHeader(session) })
      .then(r => r.json())
      .then(d => { if (!cancelled) { setCalStatus(d); setCalLoading(false) } })
      .catch(() => { if (!cancelled) { setCalStatus({ connected: false, reason: 'fetch_error' }); setCalLoading(false) } })
    return () => { cancelled = true }
  }, [activeSlug, session])

  // ── Auth loading ──────────────────────────────────────────────────────────

  if (authLoading) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    )
  }

  if (!session) {
    return <LoginForm signIn={signIn} />
  }

  // ── Practitioners ─────────────────────────────────────────────────────────

  const practitioners = meData?.practitioners || []
  const activePractitioner = practitioners.find(p => p.slug === activeSlug)
  // Pastilles du menu (GestionNav).
  const gestionCounts = activePractitioner ? {
    demandes: requestsToHandle(activePractitioner.pending_requests, attention.rdv_pending?.[activePractitioner.id]),
    email: attention.email_pending,
  } : {}
  const futureBookings = (activePractitioner?.upcoming_bookings || []).filter(booking => parisDayKey(booking.starts_at) > parisDayKey(new Date()))

  // ── Google Calendar actions ────────────────────────────────────────────────

  async function handleConnect() {
    try {
      const res = await fetch(`/api/google-calendar/connect?practitioner=${encodeURIComponent(activeSlug)}`, { headers: authHeader(session) })
      if (res.status === 401 || res.status === 403) {
        setNotice({ type: 'error', msg: 'Authentification Supabase requise. Reconnectez-vous.' })
        return
      }
      if (res.status === 503) {
        const data = await res.json()
        if (data.error === 'redirect_uri_not_preview') {
          setNotice({ type: 'error', msg: 'Adresse de retour Google non valable pour cette préversion : connexion bloquée.' })
          return
        }
        setNotice({ type: 'error', msg: `Variables manquantes : ${(data.missing_env_vars || []).join(', ')}` })
        return
      }
      if (!res.ok) { setNotice({ type: 'error', msg: 'Erreur lors de la préparation OAuth. Réessayez.' }); return }
      const { url } = await res.json()
      window.location.href = url
    } catch {
      setNotice({ type: 'error', msg: 'Erreur réseau lors de la connexion Google.' })
    }
  }

  async function handleDisconnect() {
    if (!window.confirm('Déconnecter Google Agenda ? Les créneaux passeront en mode démonstration.')) return
    try {
      const res = await fetch('/api/google-calendar/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify({ practitioner: activeSlug }),
      })
      const data = await res.json()
      if (res.status === 401 || res.status === 403) {
        setNotice({ type: 'error', msg: 'Authentification requise pour déconnecter Google Agenda.' })
        return
      }
      if (data.disconnected) {
        setCalStatus({ connected: false, reason: 'disconnected' })
        setNotice({ type: 'success', msg: 'Google Agenda déconnecté.' })
      }
    } catch {
      setNotice({ type: 'error', msg: 'Erreur lors de la déconnexion.' })
    }
  }

  // ── Services helpers ──────────────────────────────────────────────────────

  function updatePractitionerData(slug, patchFn) {
    setMeData(prev => ({
      ...prev,
      practitioners: prev.practitioners.map(p => p.slug === slug ? { ...p, ...patchFn(p) } : p),
    }))
  }

  function handleServiceSaved(saved) {
    updatePractitionerData(activeSlug, p => {
      const existing = p.services.findIndex(s => s.id === saved.id)
      return {
        services: existing >= 0
          ? p.services.map(s => s.id === saved.id ? saved : s)
          : [...p.services, saved],
      }
    })
    setEditingService(null)
    setNotice({ type: 'success', msg: 'Prestation sauvegardée.' })
  }

  async function handleDeleteService(svc) {
    if (!window.confirm(`Supprimer "${svc.title}" ? Cette action est irréversible.`)) return
    try {
      const res = await fetch(`/api/rdv-admin?action=services&id=${svc.id}&practitioner_id=${activePractitioner.id}`, {
        method: 'DELETE',
        headers: authHeader(session),
      })
      if (!res.ok) { setNotice({ type: 'error', msg: 'Erreur lors de la suppression.' }); return }
      updatePractitionerData(activeSlug, p => ({ services: p.services.filter(s => s.id !== svc.id) }))
      setNotice({ type: 'success', msg: 'Prestation supprimée.' })
    } catch {
      setNotice({ type: 'error', msg: 'Erreur réseau.' })
    }
  }

  function handleAvailSaved(newRules) {
    updatePractitionerData(activeSlug, () => ({ availability_rules: newRules }))
    setEditingAvail(false)
    setNotice({ type: 'success', msg: 'Disponibilités mises à jour.' })
  }

  function handleSettingsSaved(newSettings) {
    updatePractitionerData(activeSlug, () => newSettings)
    setEditingSettings(false)
    setNotice({ type: 'success', msg: 'Paramètres sauvegardés.' })
  }

  // ── Render ────────────────────────────────────────────────────────────────

  if (agendaOnly) return (
    <div data-gestion="v1" className="min-h-screen bg-cream text-deep">
      <header className="sticky top-0 z-40 border-b border-gold/20 bg-cream/95 px-4 py-3 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <h1 className="font-georgia text-lg font-bold">Mon agenda MediumIA</h1>
          <div className="flex items-center gap-3 text-xs">
            <a href="/rdv" className="min-h-11 flex items-center font-georgia text-deep underline">Pilotage complet</a>
            <button type="button" onClick={signOut} className="min-h-11 rounded-lg border border-gold/30 px-3 font-georgia">Déconnexion</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-2 py-4 sm:px-6">
        {practitioners.length > 1 && <label className="mb-3 block font-georgia text-sm">Praticien
          <select value={activeSlug || ''} onChange={event => setActiveSlug(event.target.value)} className="ml-2 min-h-11 rounded border border-gold/30 bg-white px-2">
            {practitioners.map(p => <option key={p.slug} value={p.slug}>{p.name}</option>)}
          </select>
        </label>}
        {activePractitioner ? <UnifiedAgenda key={activePractitioner.id} practitionerId={activePractitioner.id} session={session} onOpenLumia={onOpenLumia} /> :
          <p role="status" className="p-5 font-georgia text-sm">{meLoading ? 'Chargement de votre agenda…' : 'Aucun agenda disponible. Vérifiez votre compte dans le pilotage complet.'}</p>}
      </main>
    </div>
  )

  return (
    <div data-gestion="v1" className="min-h-screen bg-cream text-deep">

      {/* Service modal */}
      {editingService !== null && activePractitioner && (
        <ServiceModal
          service={editingService === 'new' ? null : editingService}
          practitionerId={activePractitioner.id}
          session={session}
          onSave={handleServiceSaved}
          onClose={() => setEditingService(null)}
        />
      )}

      {/* Header */}
      <header className="sticky top-0 z-40 bg-cream/95 backdrop-blur-sm border-b border-gold/20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-3 sm:gap-4">
          <div className="flex shrink-0 items-center gap-3">
            <button onClick={onBack} className="whitespace-nowrap font-georgia text-xs text-mist hover:text-deep transition-colors">← Espace Pro</button>
            <span className="hidden text-gold/30 sm:inline">·</span>
            <span className="hidden font-georgia text-sm font-semibold text-deep sm:inline">MediumIA Rendez-vous</span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            {activeSlug && (
              <button
                onClick={() => onOpenPublic(activeSlug)}
                className="whitespace-nowrap font-georgia text-xs text-gold border border-gold/40 px-3 sm:px-4 py-2 rounded-lg hover:bg-gold/10 transition-colors"
              >
                <span className="sm:hidden">Ma page →</span><span className="hidden sm:inline">Voir ma page publique →</span>
              </button>
            )}
            {session?.user?.email && (
              <span className="hidden max-w-[16rem] truncate font-georgia text-[11px] text-mist lg:inline" title={session.user.email}>
                Connecté avec : <strong className="font-semibold text-deep">{session.user.email}</strong>
              </span>
            )}
            <button
              onClick={signOut}
              className="whitespace-nowrap font-georgia text-xs text-mist hover:text-deep border border-gold/20 px-3 py-2 rounded-lg"
            >
              Déconnexion
            </button>
          </div>
        </div>
        {session?.user?.email && (
          <p className="truncate px-6 pb-2 text-center font-georgia text-[11px] text-mist lg:hidden">Connecté avec : <strong className="font-semibold text-deep">{session.user.email}</strong></p>
        )}
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-6 pb-24 sm:px-6 sm:pt-8">

        <Notice notice={notice} onClose={() => setNotice(null)} />

        {/* Page heading */}
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
          <p className="font-georgia text-gold tracking-[0.24em] text-[11px] uppercase mb-2">ESPACE PRO</p>
          <h1 className="font-georgia font-medium text-3xl md:text-4xl leading-tight mb-2">MediumIA Rendez-vous</h1>
          <p className="font-georgia text-mist">Votre pratique. Votre agenda. Vos rendez-vous réunis.</p>
          </div>
          <button type="button" onClick={onOpenLumia} className="min-h-10 rounded border border-gold/40 bg-deep px-4 py-2 font-georgia text-sm font-semibold text-gold">
            Parler à Lumia
          </button>
        </div>

        {/* Loading */}
        {/* Premier chargement seulement : une mise à jour garde l'écran en place. */}
        {meLoading && !meData && (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        )}

        {/* No practitioners */}
        {(!meLoading || meData) && practitioners.length === 0 && (
          <div className="rounded-2xl border border-gold/25 bg-white/60 p-10 text-center">
            <p className="text-gold text-3xl mb-4">◈</p>
            <p className="font-georgia text-sm text-mist max-w-sm mx-auto leading-relaxed">
              Aucun profil praticien associé à votre compte. Appliquez le SQL dans Supabase et renseignez <code className="font-mono text-xs bg-white/60 px-1 rounded">owner_id</code> avec votre UUID.
            </p>
          </div>
        )}

        {(!meLoading || meData) && practitioners.length > 0 && (
          <>
            {/* Practitioner tabs */}
            {practitioners.length > 1 && (
              <div className="flex gap-2 mb-8 flex-wrap">
                {practitioners.map(p => (
                  <button
                    key={p.slug}
                    onClick={() => { setActiveSlug(p.slug); setActivePanel('rdv'); setEditingAvail(false); setEditingSettings(false) }}
                    className={`flex items-center gap-2.5 font-georgia text-sm px-4 py-2.5 rounded-xl border transition-all ${
                      activeSlug === p.slug ? 'bg-deep text-gold border-deep' : 'border-gold/30 text-mist hover:border-gold/60 hover:text-deep'
                    }`}
                  >
                    {p.photo_url && <img src={p.photo_url} alt="" className="w-6 h-6 rounded-full object-cover" />}
                    <span className="text-left">
                      <span className="block">{p.name}</span>
                      <span className="block font-mono text-[10px] opacity-70">{p.slug}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            {activePractitioner && (
              <div className="space-y-6">
                {/* Rien ne s'affiche ici quand tout va bien. */}
                {(attentionError || (!calLoading && calStatus && !calStatus.connected)) && (
                  <p role="status" className={alertBox}>{attentionError ? 'Les compteurs du menu sont à vérifier : actualisez la page.' : 'Google Agenda n’est pas connecté : ouvrez Réglages.'}</p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {/* Contenu de la rubrique choisie */}
                  <div className="md:col-span-2 space-y-5 min-w-0" style={activePanel === 'config' ? undefined : { gridColumn: '1 / -1' }}>
                    {activePanel === 'campagnes' && <CampaignsPanel session={session} />}

                    {activePanel === 'email' && activePractitioner.slug === 'sebastien-seguin' && (
                      <EmailQuestionsPanel session={session} onChanged={() => loadAttention(session)} />
                    )}

                    {activePanel === 'config' && (
                      <>
                  {/* Google Calendar */}
                  <section className="rounded-2xl border border-gold/25 bg-white/60 p-6">
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div>
                        <h2 className="font-georgia text-lg font-medium">Google Agenda</h2>
                      </div>
                      {calLoading
                        ? <span className="font-georgia text-[10px] uppercase tracking-wide text-mist bg-deep/5 border border-gold/20 rounded-full px-3 py-1">Chargement…</span>
                        : <StatusBadge status={calStatus?.connected ? 'ok' : 'warn'} />
                      }
                    </div>

                    {calStatus?.connected ? (
                      <>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 mb-4">
                          <p className="font-georgia text-xs text-emerald-800 font-semibold mb-0.5">Compte Google connecté</p>
                          <p className="font-georgia text-xs text-emerald-700">{calStatus.email}</p>
                        </div>
                        <p className="font-georgia text-xs text-mist leading-relaxed mb-4">
                          Les créneaux disponibles sont calculés en temps réel à partir de vos indisponibilités Google.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {/* Renouvelle l'autorisation Google sans supprimer la connexion :
                              le calendrier choisi (google_calendar_id) est conservé. */}
                          <button
                            onClick={handleConnect}
                            className="font-georgia text-xs px-5 py-2.5 rounded-xl bg-deep text-gold hover:bg-deep/90 transition-colors"
                          >
                            Reconnecter Google Agenda
                          </button>
                          <button
                            onClick={handleDisconnect}
                            className="font-georgia text-xs px-5 py-2.5 rounded-xl border border-red-200 text-red-700 bg-red-50 hover:bg-red-100 transition-colors"
                          >
                            Déconnecter Google Agenda
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="font-georgia text-sm text-mist leading-relaxed mb-4">
                          Connectez votre compte Google pour que vos indisponibilités soient lues automatiquement. Seule la lecture des plages occupées est utilisée.
                        </p>
                        {calStatus?.reason === 'supabase_not_configured' && (
                          <div className="rounded-xl border border-gold/15 bg-deep/5 px-4 py-3 mb-4 font-georgia text-xs">
                            <p className="text-mist mb-1">Variables serveur manquantes</p>
                            <code className="text-deep font-mono text-[10px]">GOOGLE_CLIENT_ID · GOOGLE_REDIRECT_URI · CALENDAR_TOKEN_ENCRYPTION_KEY (64 hex)</code>
                          </div>
                        )}
                        <button
                          onClick={handleConnect}
                          className="font-georgia text-xs px-5 py-2.5 rounded-xl bg-deep text-gold hover:bg-deep/90 transition-colors"
                        >
                          Connecter Google Agenda →
                        </button>
                      </>
                    )}
                  </section>

                  {/* Services */}
                  <section className="rounded-2xl border border-gold/25 bg-white/60 p-6">
                    <div className="flex items-center justify-between mb-5">
                      <div>
                        <h2 className="font-georgia text-lg font-medium">Prestations</h2>
                      </div>
                      <button
                        onClick={() => setEditingService('new')}
                        className="font-georgia text-xs px-4 py-2 rounded-xl bg-deep text-gold hover:bg-deep/90 transition-colors"
                      >
                        + Ajouter
                      </button>
                    </div>

                    {activePractitioner.services.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-gold/25 px-6 py-8 text-center">
                        <p className="font-georgia text-xs text-mist">Aucune prestation — cliquez sur Ajouter pour commencer.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {activePractitioner.services.map(svc => (
                          <div key={svc.id} className={`rounded-xl border p-4 flex items-start gap-4 ${svc.is_active ? 'border-gold/20 bg-white/40' : 'border-gold/10 bg-deep/3 opacity-60'}`}>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center flex-wrap gap-2 mb-1.5">
                                <p className="font-georgia text-sm font-semibold text-deep">{svc.title}</p>
                                {!svc.is_active && (
                                  <span className="font-georgia text-[10px] uppercase tracking-wide text-mist bg-deep/5 border border-gold/15 rounded px-2 py-0.5">Inactif</span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-3 font-georgia text-xs text-mist mb-1.5">
                                <span>⏱ {svc.duration_min} min</span>
                                <span>·</span>
                                <span>{formatPrice(svc.price_cents)}</span>
                                {svc.modality?.length > 0 && <><span>·</span><span>{svc.modality.map(mode => ({ video: 'visio', 'in-person': 'au cabinet' })[mode] || mode).join(', ')}</span></>}
                              </div>
                              {svc.description && (
                                <p className="font-georgia text-xs text-mist/80 leading-relaxed line-clamp-2">{svc.description}</p>
                              )}
                            </div>
                            <div className="flex flex-col gap-1.5 shrink-0">
                              <button
                                onClick={() => setEditingService(svc)}
                                className="font-georgia text-xs text-deep border border-gold/25 px-3 py-1.5 rounded-lg hover:bg-gold/10"
                              >
                                Modifier
                              </button>
                              <button
                                onClick={() => handleDeleteService(svc)}
                                className="font-georgia text-xs text-red-800 border border-gold/25 px-3 py-1.5 rounded-lg hover:bg-gold/10"
                              >
                                Supprimer
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Availability */}
                  <section className="rounded-2xl border border-gold/25 bg-white/60 p-6">
                    <div className="flex items-center justify-between mb-5">
                      <div>
                        <h2 className="font-georgia text-lg font-medium">Plages hebdomadaires</h2>
                      </div>
                      {!editingAvail && (
                        <button
                          onClick={() => setEditingAvail(true)}
                          className="font-georgia text-xs px-4 py-2 rounded-xl border border-gold/25 text-deep hover:border-gold/60"
                        >
                          Modifier
                        </button>
                      )}
                    </div>

                    {editingAvail ? (
                      <AvailabilityEditor
                        rules={activePractitioner.availability_rules}
                        practitionerId={activePractitioner.id}
                        session={session}
                        onSave={handleAvailSaved}
                        onCancel={() => setEditingAvail(false)}
                      />
                    ) : activePractitioner.availability_rules.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-gold/25 px-6 py-8 text-center">
                        <p className="font-georgia text-xs text-mist">Aucune plage définie. Cliquez sur Modifier pour configurer vos disponibilités.</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {DAYS.map((dayLabel, dayIdx) => {
                          const slots = activePractitioner.availability_rules.filter(r => r.day_of_week === dayIdx)
                          return (
                            <div key={dayIdx} className="flex items-center gap-4 py-2 border-b border-gold/10 last:border-0">
                              <span className="font-georgia text-xs font-semibold text-deep w-8 shrink-0">{dayLabel}</span>
                              {slots.length === 0 ? (
                                <span className="font-georgia text-xs text-mist/40 italic">Indisponible</span>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  {slots.map((s, i) => (
                                    <span key={i} className="font-georgia text-xs bg-gold/10 border border-gold/20 px-2.5 py-1 rounded-lg text-deep">
                                      {s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </section>

                      </>
                    )}

                    {activePanel === 'rdv' && (
                      <>
                  <a href="/rdv?vue=agenda" className="inline-flex min-h-11 items-center rounded border border-gold/40 bg-white px-4 py-2 font-georgia text-sm font-semibold text-deep">Ouvrir mon agenda seul →</a>
                  {/* Agenda quotidien complet, y compris les horaires déjà passés aujourd'hui. */}
                  <BankTransferAdminPanel practitionerId={activePractitioner.id} session={session}
                    onChanged={() => { loadMe(session); loadAttention(session) }} />
                  <UnifiedAgenda key={activePractitioner.id} practitionerId={activePractitioner.id} session={session} onOpenLumia={onOpenLumia} />
                  <DailyPayments
                    practitionerId={activePractitioner.id}
                    session={session}
                  />

                  {/* Demandes de déplacement et demandes reçues par message (Lumia) */}
                  {activePractitioner && (
                    <section id="secretariat-demandes" className="scroll-mt-24 space-y-3" aria-label="Demandes de rendez-vous">
                      <RequestsSection
                        requests={activePractitioner.pending_requests || []}
                        services={activePractitioner.services || []}
                        practitionerId={activePractitioner.id}
                        practitionerSlug={activePractitioner.slug}
                        session={session}
                        onChanged={() => { loadMe(session); loadAttention(session) }}
                      />
                      <IncompleteReservationsPanel key={activePractitioner.id} practitionerId={activePractitioner.id} session={session} />
                    </section>
                  )}

                  {/* Visios à suivre : paiements vérifiés, dossiers réglés masqués de ce panneau uniquement. */}
                  <UpcomingVisioToCollect
                    practitionerId={activePractitioner.id}
                    session={session}
                    bookings={futureBookings}
                    services={activePractitioner.services || []}
                    requests={activePractitioner.pending_requests || []}
                    resendingBookingId={resendingBookingId}
                    onResend={handleResendConfirmation}
                  />

                  {/* Caisse accessible dans Rendez-vous (y compris /rdv#encaisser). */}
                  <AccountingSection
                    practitionerId={activePractitioner.id}
                    session={session}
                    services={activePractitioner.services || []}
                    showDailyPayments={false}
                  />

                      </>
                    )}

                    {activePanel === 'config' && (
                      <>
                  {/* Exceptions / congés */}
                  <section className="rounded-2xl border border-gold/25 bg-white/60 p-6">
                    <div className="mb-5">
                      <h2 className="font-georgia text-lg font-medium">Congés et exceptions</h2>
                      <p className="font-georgia text-xs text-mist mt-1">Ces jours seront bloqués dans le calendrier de réservation.</p>
                    </div>
                    <ExceptionsEditor
                      exceptions={activePractitioner.exceptions || []}
                      practitionerId={activePractitioner.id}
                      session={session}
                      onChanged={() => loadMe(session)}
                    />
                  </section>
                      </>
                    )}
                  </div>

                {/* Colonne secondaire, visible seulement pour l'organisation */}
                {activePanel === 'config' && (
                  <div className="space-y-5 min-w-0">

                  {/* Settings */}
                  <section className="rounded-2xl border border-gold/25 bg-white/60 p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="font-georgia text-lg font-medium">Paramètres</h2>
                      {!editingSettings && (
                        <button
                          onClick={() => setEditingSettings(true)}
                          className="font-georgia text-[10px] text-deep border border-gold/20 px-2.5 py-1 rounded-lg hover:border-gold/50"
                        >
                          Modifier
                        </button>
                      )}
                    </div>

                    {editingSettings ? (
                      <SettingsEditor
                        practitioner={activePractitioner}
                        session={session}
                        onSave={handleSettingsSaved}
                        onCancel={() => setEditingSettings(false)}
                      />
                    ) : (
                      <>
                        {[
                          ['Fuseau horaire', activePractitioner.timezone || '—'],
                          ['Horizon', activePractitioner.booking_horizon_days != null ? `${activePractitioner.booking_horizon_days} j` : 'Non configuré'],
                          ['Tampon avant', activePractitioner.buffer_before_min != null ? `${activePractitioner.buffer_before_min} min` : '—'],
                          ['Tampon après', activePractitioner.buffer_after_min != null ? `${activePractitioner.buffer_after_min} min` : '—'],
                          ['Délai min.', activePractitioner.min_advance_hours != null ? `${activePractitioner.min_advance_hours} h` : '—'],
                          ['Max/jour', activePractitioner.max_per_day != null ? activePractitioner.max_per_day : 'Illimité'],
                        ].map(([label, val]) => (
                          <div key={label} className="flex items-center justify-between py-2 border-b border-gold/10 last:border-0">
                            <span className="font-georgia text-xs text-mist">{label}</span>
                            <span className="font-georgia text-xs font-semibold text-deep">{val}</span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between pt-2 mt-1">
                          <span className="font-georgia text-xs text-mist">Réservations</span>
                          <span className={`font-georgia text-[10px] uppercase tracking-wide rounded-full px-3 py-1 ${
                            activePractitioner.booking_enabled
                              ? 'text-emerald-700 bg-emerald-50 border border-emerald-200'
                              : 'text-mist bg-deep/5 border border-gold/20'
                          }`}>
                            {activePractitioner.booking_enabled ? '✓ Ouvertes' : 'Fermées'}
                          </span>
                        </div>
                      </>
                    )}
                  </section>

                  {/* Public page */}
                  <section
                    className="rounded-2xl border border-gold/25 bg-white/60 p-5"
                  >
                    <h2 className="font-georgia text-lg font-medium mb-2">Page publique</h2>
                    <p className="font-georgia text-xs text-mist leading-relaxed mb-4">
                      Votre page de réservation : vos clients n’ont pas besoin de se connecter.
                    </p>
                    <code className="font-mono text-[10px] text-deep bg-white/60 border border-gold/20 px-3 py-1.5 rounded-lg block mb-4 break-all">
                      /rdv/{activeSlug}
                    </code>
                    <button
                      onClick={() => onOpenPublic(activeSlug)}
                      className="font-georgia text-xs font-bold text-gold w-full text-center hover:text-gold/80 transition-colors"
                    >
                      Voir ma page publique →
                    </button>
                  </section>

                  {/* Account */}
                  <section className="rounded-2xl border border-gold/25 bg-white/60 p-5">
                    <h2 className="font-georgia text-lg font-medium mb-3">Compte</h2>
                    <p className="font-georgia text-xs text-mist leading-relaxed mb-3 break-all">
                      {session.user?.email}
                    </p>
                    <button
                      onClick={signOut}
                      className="font-georgia text-xs text-mist border border-gold/20 px-3 py-2 rounded-xl hover:border-gold/40 w-full"
                    >
                      Déconnexion
                    </button>
                  </section>

                  </div>
                )}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
