import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import AgentDocuments from './AgentDocuments.jsx'
import { isSubmissionEnter } from '../lib/imeSafeEnter.js'

function formatConversationDate(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
}

export default function AgentChat({ agentId, onBack, backLabel = 'Mes agents', documentsEnabled = true, initialMessage = '' }) {
  const [agent, setAgent] = useState(null)
  const [conversationId, setConversationId] = useState(null)
  const [conversations, setConversations] = useState([])
  const [newConversationRequested, setNewConversationRequested] = useState(Boolean(initialMessage))
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState(initialMessage)
  const [status, setStatus] = useState('loading')
  const [sending, setSending] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [error, setError] = useState('')
  const [workspaceTab, setWorkspaceTab] = useState('chat')
  const endRef = useRef(null)

  useEffect(() => {
    let active = true

    async function load() {
      if (!supabase || !agentId) return
      setStatus('loading'); setError('')

      const { data: agentData, error: agentError } = await supabase
        .from('agents')
        .select('id, name, status, mission, audience, tone, knowledge_summary')
        .eq('id', agentId)
        .single()

      if (!active) return
      if (agentError || !agentData) {
        setError(agentError?.message || 'Agent introuvable.')
        setStatus('error')
        return
      }
      setAgent(agentData)

      const { data: conversationRows, error: conversationError } = await supabase
        .from('agent_conversations')
        .select('id, title, created_at, updated_at')
        .eq('agent_id', agentId)
        .order('created_at', { ascending: false })
        .limit(25)

      if (!active) return
      if (conversationError) {
        setError(conversationError.message)
        setStatus('error')
        return
      }

      const availableConversations = conversationRows || []
      setConversations(availableConversations)
      if (initialMessage) {
        setConversationId(null)
        setNewConversationRequested(true)
        setMessages([])
        setStatus('ready')
        return
      }
      const latest = availableConversations[0]
      if (latest) {
        setConversationId(latest.id)
        setNewConversationRequested(false)
        const { data: history, error: historyError } = await supabase
          .from('agent_messages')
          .select('id, role, content, created_at, sources')
          .eq('conversation_id', latest.id)
          .order('created_at', { ascending: true })
          .limit(100)

        if (!active) return
        if (historyError) {
          setError(historyError.message)
          setStatus('error')
          return
        }
        setMessages(history || [])
      }

      setStatus('ready')
    }

    load()
    return () => { active = false }
  }, [agentId, initialMessage])

  useEffect(() => {
    if (workspaceTab === 'chat') endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending, workspaceTab])

  async function openConversation(conversation) {
    if (!conversation?.id || sending || historyLoading) return
    if (!newConversationRequested && conversation.id === conversationId) return

    setHistoryLoading(true)
    setError('')
    setWorkspaceTab('chat')
    setNewConversationRequested(false)
    setConversationId(conversation.id)
    setMessages([])

    const { data: history, error: historyError } = await supabase
      .from('agent_messages')
      .select('id, role, content, created_at, sources')
      .eq('conversation_id', conversation.id)
      .order('created_at', { ascending: true })
      .limit(100)

    if (historyError) {
      setError(historyError.message || 'Impossible de charger cette conversation.')
    } else {
      setMessages(history || [])
    }
    setHistoryLoading(false)
  }

  function startNewConversation() {
    if (sending || historyLoading) return
    setConversationId(null)
    setNewConversationRequested(true)
    setMessages([])
    setInput('')
    setError('')
    setWorkspaceTab('chat')
  }

  async function sendMessage(e) {
    e?.preventDefault()
    const text = input.trim()
    if (!text || sending || !agent) return

    const startingFresh = newConversationRequested
    setSending(true); setError(''); setInput('')
    const optimistic = { id: `local-${Date.now()}`, role: 'user', content: text, sources: [] }
    setMessages((prev) => [...prev, optimistic])

    const { data: sessionData } = await supabase.auth.getSession()
    const token = sessionData?.session?.access_token
    if (!token) {
      setSending(false)
      setError('Votre session a expiré. Reconnectez-vous.')
      return
    }

    try {
      const response = await fetch('/api/agent-chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          agentId: agent.id,
          conversationId: startingFresh ? null : conversationId,
          newConversation: startingFresh,
          message: text,
        }),
      })
      const data = await response.json().catch(() => ({}))

      if (data.conversationId) {
        setConversationId(data.conversationId)
        setNewConversationRequested(false)
        if (startingFresh) {
          setConversations((prev) => [
            {
              id: data.conversationId,
              title: text.replace(/\s+/g, ' ').slice(0, 70) || 'Nouvelle conversation',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            ...prev.filter((conversation) => conversation.id !== data.conversationId),
          ])
        }
      }

      if (!response.ok) throw new Error(data.error || 'Impossible de joindre votre agent.')

      setMessages((prev) => [...prev, {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        sources: data.sources || [],
      }])
    } catch (err) {
      setError(err.message || 'Une erreur est survenue.')
    } finally {
      setSending(false)
    }
  }

  if (status === 'loading') {
    return <section className="px-6 pb-24 max-w-4xl mx-auto"><p className="font-georgia text-mist text-center py-16">Ouverture de votre agent…</p></section>
  }

  if (status === 'error' || !agent) {
    return <section className="px-6 pb-24 max-w-4xl mx-auto"><button onClick={onBack} className="font-georgia text-sm text-mist mb-6">← {backLabel}</button><div className="rounded-2xl border border-red-300/40 bg-red-50 p-6 text-center"><p className="font-georgia text-red-500">{error || 'Agent introuvable.'}</p></div></section>
  }

  return (
    <section className="px-4 md:px-6 pb-24 max-w-5xl mx-auto">
      <div className="mb-5 flex items-center justify-between gap-4">
        <button onClick={onBack} className="font-georgia text-sm text-mist">← {backLabel}</button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={startNewConversation}
            disabled={sending || historyLoading}
            className="font-georgia text-xs md:text-sm px-3 py-2 rounded-lg border border-gold/35 text-deep font-bold disabled:opacity-40"
          >
            + Nouvelle conversation
          </button>
          <span className="font-georgia text-[11px] uppercase tracking-wider text-gold bg-deep/5 rounded-full px-3 py-1">{agent.status}</span>
        </div>
      </div>

      <div className="rounded-3xl overflow-hidden border border-gold/25 shadow-xl bg-white/55 min-h-[650px] flex flex-col">
        <div className="bg-deep text-cream px-6 py-5 md:px-8 flex items-start justify-between gap-5">
          <div>
            <p className="font-georgia text-gold text-xs tracking-[0.2em] uppercase mb-2">Agent MediumIA</p>
            <h2 className="font-georgia text-2xl md:text-3xl">{agent.name}</h2>
            <p className="font-georgia text-cream/55 text-sm mt-2 line-clamp-2">{agent.mission}</p>
          </div>
          <span className="text-gold text-3xl">✦</span>
        </div>

        <div className="border-b border-gold/15 bg-cream/80 px-4 md:px-8 py-3">
          <div className="flex items-center justify-between gap-3 mb-2">
            <p className="font-georgia text-[11px] uppercase tracking-[0.16em] text-mist">Historique</p>
            <p className="font-georgia text-[11px] text-mist/60">{conversations.length} conversation{conversations.length > 1 ? 's' : ''}</p>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {conversations.map((conversation) => {
              const selected = !newConversationRequested && conversation.id === conversationId
              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => openConversation(conversation)}
                  disabled={sending || historyLoading}
                  aria-pressed={selected}
                  className={`shrink-0 max-w-[230px] rounded-xl border px-3 py-2 text-left disabled:opacity-40 ${selected ? 'bg-deep text-cream border-deep' : 'bg-white/70 text-deep border-gold/20'}`}
                >
                  <span className="block font-georgia text-xs truncate">{conversation.title || 'Conversation sans titre'}</span>
                  <span className={`block font-georgia text-[10px] mt-1 ${selected ? 'text-cream/55' : 'text-mist/55'}`}>{formatConversationDate(conversation.created_at)}</span>
                </button>
              )
            })}
            {conversations.length === 0 && (
              <p className="font-georgia text-xs text-mist/60 py-2">Aucun échange enregistré pour le moment.</p>
            )}
          </div>
        </div>

        {documentsEnabled && (
          <div className="border-b border-gold/15 bg-cream/80 px-4 md:px-8 py-3 flex gap-2 overflow-x-auto">
            <button onClick={() => setWorkspaceTab('chat')} className={`font-georgia text-sm px-4 py-2 rounded-lg ${workspaceTab === 'chat' ? 'bg-deep text-gold' : 'text-mist'}`}>Conversation</button>
            <button onClick={() => setWorkspaceTab('documents')} className={`font-georgia text-sm px-4 py-2 rounded-lg ${workspaceTab === 'documents' ? 'bg-deep text-gold' : 'text-mist'}`}>Documents & mémoire</button>
          </div>
        )}

        {documentsEnabled && workspaceTab === 'documents' ? (
          <AgentDocuments agentId={agent.id} />
        ) : (
          <>
            <div className="flex-1 px-4 md:px-8 py-7 space-y-4 overflow-y-auto max-h-[520px]">
              {historyLoading && (
                <div className="text-center py-12"><p className="font-georgia text-mist">Ouverture de la conversation…</p></div>
              )}

              {!historyLoading && messages.length === 0 && (
                <div className="max-w-xl mx-auto text-center py-16">
                  <p className="text-gold text-4xl mb-4">✦</p>
                  <p className="font-georgia text-2xl text-deep mb-3">{newConversationRequested ? 'Nouvelle conversation prête.' : 'Votre agent est prêt à vous écouter.'}</p>
                  <p className="font-georgia text-mist leading-relaxed">
                    {newConversationRequested
                      ? 'Votre prochain message ouvrira un nouvel échange indépendant. L’historique précédent reste conservé.'
                      : 'Commencez naturellement. Il connaît déjà sa mission et peut utiliser uniquement les sources métier que vous avez explicitement autorisées.'}
                  </p>
                </div>
              )}

              {!historyLoading && messages.map((message) => (
                <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] md:max-w-[72%] rounded-2xl px-5 py-4 ${message.role === 'user' ? 'bg-deep text-cream rounded-br-md' : 'bg-gold/10 border border-gold/20 text-deep rounded-bl-md'}`}>
                    <p className="font-georgia text-xs mb-2 opacity-50">{message.role === 'user' ? 'Vous' : agent.name}</p>
                    <p className="font-georgia text-sm md:text-base whitespace-pre-wrap leading-relaxed">{message.content}</p>
                    {message.role === 'assistant' && Array.isArray(message.sources) && message.sources.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-gold/20">
                        <p className="font-georgia text-[10px] uppercase tracking-wider text-mist mb-2">Sources MediumIA utilisées</p>
                        <div className="flex flex-wrap gap-2">
                          {[...new Map(message.sources.map((source) => [source.document_id || source.document_name, source])).values()].map((source) => (
                            <span key={`${source.document_id || source.document_name}-${source.chunk_index ?? 0}`} className="font-georgia text-[11px] rounded-full bg-white/70 border border-gold/25 px-2.5 py-1 text-mist">{source.document_name}</span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="flex justify-start"><div className="rounded-2xl rounded-bl-md bg-gold/10 border border-gold/20 px-5 py-4"><p className="font-georgia text-sm text-mist">{agent.name} réfléchit…</p></div></div>
              )}
              <div ref={endRef} />
            </div>

            <form onSubmit={sendMessage} className="border-t border-gold/15 p-4 md:p-6 bg-cream/80">
              {error && <p className="font-georgia text-sm text-red-500 mb-3">{error}</p>}
              <div className="flex items-end gap-3">
                <textarea
                  rows="2"
                  maxLength={4000}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (isSubmissionEnter(e) && !e.shiftKey) {
                      e.preventDefault()
                      sendMessage()
                    }
                  }}
                  placeholder={newConversationRequested ? 'Premier message de cette nouvelle conversation…' : 'Parlez à votre agent…'}
                  disabled={historyLoading}
                  className="flex-1 resize-none rounded-xl bg-white border border-gold/25 px-4 py-3 text-deep placeholder:text-mist/50 outline-none focus:border-gold/60 font-georgia leading-relaxed disabled:opacity-50"
                />
                <button type="submit" disabled={!input.trim() || sending || historyLoading} className="font-georgia px-5 py-3.5 rounded-xl bg-gold text-deep font-bold disabled:opacity-30">Envoyer</button>
              </div>
              <p className="font-georgia text-[11px] text-mist/55 mt-3">
                {documentsEnabled
                  ? 'Conversation enregistrée dans MediumIA. Les documents ne sont utilisés qu’après validation et les actions externes restent désactivées.'
                  : 'Conversation enregistrée dans MediumIA. L’annulation MediumIA ne s’exécute qu’après votre validation explicite ; les autres actions externes restent désactivées.'}
              </p>
            </form>
          </>
        )}
      </div>
    </section>
  )
}
