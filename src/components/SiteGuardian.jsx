import { useState, useRef, useEffect } from 'react'

const MAX_CHARS = 1200
const MAX_MESSAGES = 20
const WELCOME = 'Bienvenue. Je suis Aël, le Gardien de la Bibliothèque de MediumIA. Que cherchez-vous à comprendre, explorer ou découvrir aujourd’hui ?'
const AVATAR = '/images/guardian/guardian-mediumia.png'

export default function SiteGuardian() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [messages, setMessages] = useState([
    { role: 'assistant', content: WELCOME },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef(null)
  const inputRef = useRef(null)

  const userMsgCount = messages.filter(m => m.role === 'user').length

  // Accueil sur téléphone : la bulle quitte le haut de page et suit le défilement.
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 40)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  useEffect(() => {
    if (open && endRef.current) endRef.current.scrollIntoView({ behavior: 'smooth' })
  }, [messages, open])

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus()
  }, [open])

  async function send() {
    const text = input.trim()
    if (!text || loading) return
    if (text.length > MAX_CHARS) return

    if (userMsgCount >= MAX_MESSAGES / 2) {
      setError('Vous avez atteint la limite de messages pour cette conversation.')
      return
    }

    const newMessages = [...messages, { role: 'user', content: text }]
    setMessages(newMessages)
    setInput('')
    setError('')
    setLoading(true)

    const history = newMessages.filter((_, i) => i > 0).slice(-(MAX_MESSAGES)).map(m =>
      m.role === 'assistant' && m.content.length > 2000
        ? { ...m, content: m.content.slice(0, 2000) }
        : m
    )

    try {
      const res = await fetch('/api/mediumia-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'guardian', history }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.message || data.error || 'Le Gardien est momentanément indisponible.')
        setLoading(false)
        return
      }
      const reply = (typeof data.reply === 'string' && data.reply.trim())
        ? data.reply.trim()
        : 'Un léger voile technique m’empêche de vous répondre correctement. Pouvez-vous reformuler votre question en quelques mots ?'
      setMessages(prev => [...prev, { role: 'assistant', content: reply }])
    } catch {
      setError('Impossible de contacter le Gardien. Réessayez.')
    }
    setLoading(false)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  const isFirstAssistant = (i) => {
    if (messages[i]?.role !== 'assistant') return false
    if (i === 0) return true
    return messages[i - 1]?.role !== 'assistant'
  }

  return (
    <>
      <style>{`
        @keyframes guardian-breathe {
          0%, 100% {
            box-shadow: 0 0 18px 5px rgba(201,168,76,0.28), 0 0 40px 10px rgba(24,63,112,0.15), 0 0 60px 16px rgba(10,31,70,0.12);
            transform: scale(1);
          }
          50% {
            box-shadow: 0 0 28px 10px rgba(201,168,76,0.4), 0 0 52px 16px rgba(24,63,112,0.2), 0 0 72px 22px rgba(10,31,70,0.15);
            transform: scale(1.025);
          }
        }
        @keyframes guardian-appear {
          from { opacity: 0; transform: scale(0.92); }
          to   { opacity: 1; transform: scale(1); }
        }
        @keyframes guardian-halo {
          0%, 100% { box-shadow: 0 0 6px 2px rgba(201,168,76,0.2), 0 0 14px 5px rgba(90,60,140,0.1); }
          50% { box-shadow: 0 0 14px 6px rgba(201,168,76,0.45), 0 0 22px 8px rgba(90,60,140,0.18); }
        }
        @keyframes guardian-thinking {
          0%, 100% { filter: brightness(1); box-shadow: 0 0 6px 2px rgba(201,168,76,0.2), 0 0 14px 5px rgba(90,60,140,0.1); }
          50% { filter: brightness(1.12); box-shadow: 0 0 14px 6px rgba(201,168,76,0.45), 0 0 22px 8px rgba(90,60,140,0.18); }
        }
        .guardian-fab {
          animation: guardian-appear 700ms ease-out both, guardian-breathe 4s ease-in-out 700ms infinite;
        }
        .guardian-fab:hover {
          animation: guardian-appear 700ms ease-out both;
          transform: scale(1.05);
          box-shadow: 0 0 32px 12px rgba(201,168,76,0.5), 0 0 56px 18px rgba(90,60,140,0.25), 0 0 72px 24px rgba(26,21,53,0.15);
        }
        .guardian-header-avatar {
          box-shadow: 0 0 14px 5px rgba(201,168,76,0.3), 0 0 24px 8px rgba(90,60,140,0.12);
        }
        .guardian-mini-halo {
          animation: guardian-thinking 4s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .guardian-fab {
            animation: none;
          }
          .guardian-fab:hover {
            animation: none;
          }
          .guardian-mini-halo {
            animation: none;
          }
        }
      `}</style>

      {!open && (
        <button
          onClick={() => setOpen(true)}
          data-scrolled={scrolled ? '' : undefined}
          className="guardian-fab fixed bottom-5 right-5 z-[60] w-[84px] h-[84px] md:w-[100px] md:h-[100px] rounded-full flex items-center justify-center transition-all overflow-hidden"
          style={{
            border: '1.5px solid rgba(201,168,76,0.58)',
            background: 'radial-gradient(circle at 50% 38%, #294f86 0%, #142e5c 55%, #091a3e 100%)',
          }}
          aria-label="Ouvrir le Gardien de MediumIA"
          title="Le Gardien de MediumIA"
        >
          <img
            src={AVATAR}
            alt="Le Gardien de MediumIA"
            className="rounded-full object-cover"
            style={{ width: '112%', height: '112%', objectPosition: '50% 38%' }}
          />
        </button>
      )}

      {open && (
        <div className="guardian-panel fixed bottom-4 right-4 z-[60] w-[calc(100vw-2rem)] sm:w-96 max-h-[80vh] flex flex-col rounded-2xl shadow-2xl border border-gold/25 overflow-hidden"
          style={{ background: '#FBFAF5' }}
        >
          <div className="bloc-clair px-4 py-3 flex items-center justify-between gap-3 border-b border-gold/20"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="guardian-header-avatar shrink-0 rounded-full overflow-hidden w-[54px] h-[54px] md:w-[60px] md:h-[60px]"
                style={{ border: '1.5px solid rgba(201,168,76,0.45)' }}
              >
                <img
                  src={AVATAR}
                  alt="Le Gardien de MediumIA"
                  className="object-cover"
                  style={{ width: '130%', height: '130%', maxWidth: 'none', objectPosition: '50% 38%', marginLeft: '-15%', marginTop: '-8%' }}
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-georgia text-cream text-sm font-semibold tracking-wide">AËL</h3>
                <p className="font-georgia text-cream/50 text-[11px] mt-0.5">Gardien de la Bibliothèque</p>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="text-cream/50 hover:text-cream transition-colors text-xl leading-none p-1 shrink-0"
              aria-label="Fermer"
            >
              ×
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 min-h-[200px] max-h-[50vh]">
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && isFirstAssistant(i) && (
                  <div className="w-[30px] h-[30px] rounded-full overflow-hidden shrink-0 mt-1 mr-2"
                    style={{ border: '1px solid rgba(201,168,76,0.3)' }}
                  >
                    <img
                      src={AVATAR}
                      alt=""
                      className="object-cover"
                      style={{ width: '140%', height: '140%', maxWidth: 'none', objectPosition: '50% 35%', marginLeft: '-20%', marginTop: '-10%' }}
                    />
                  </div>
                )}
                {msg.role === 'assistant' && !isFirstAssistant(i) && (
                  <div className="w-[30px] shrink-0 mr-2" />
                )}
                <div
                  className={`font-georgia text-sm leading-relaxed rounded-2xl px-4 py-3 max-w-[80%] whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-deep text-cream rounded-br-md'
                      : 'bg-gold/10 text-deep border border-gold/15 rounded-bl-md'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="guardian-mini-halo w-[30px] h-[30px] rounded-full overflow-hidden shrink-0 mt-1 mr-2"
                  style={{ border: '1px solid rgba(201,168,76,0.3)' }}
                >
                  <img
                    src={AVATAR}
                    alt=""
                    className="object-cover"
                    style={{ width: '140%', height: '140%', maxWidth: 'none', objectPosition: '50% 35%', marginLeft: '-20%', marginTop: '-10%' }}
                  />
                </div>
                <div className="bg-gold/10 border border-gold/15 rounded-2xl rounded-bl-md px-4 py-3 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 bg-gold/50 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 bg-gold/50 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 bg-gold/50 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
            {error && (
              <p className="font-georgia text-xs text-red-500 text-center px-2">{error}</p>
            )}
            <div ref={endRef} />
          </div>

          <div className="border-t border-gold/20 px-3 py-3">
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value.slice(0, MAX_CHARS))}
                onKeyDown={handleKeyDown}
                placeholder="Posez votre question…"
                rows={1}
                className="flex-1 font-georgia text-sm text-deep bg-white border border-gold/25 rounded-xl px-3 py-2.5 resize-none focus:outline-none focus:border-gold/60 transition-colors placeholder:text-mist/40"
                disabled={loading}
              />
              <button
                onClick={send}
                disabled={loading || !input.trim()}
                className="shrink-0 w-10 h-10 rounded-xl bg-deep text-gold flex items-center justify-center disabled:opacity-40 transition-opacity"
                aria-label="Envoyer"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </button>
            </div>
            <p className="font-georgia text-[9px] text-mist/40 text-center mt-2">Assistant IA · {input.length}/{MAX_CHARS}</p>
          </div>
        </div>
      )}
    </>
  )
}
