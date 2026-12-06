'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { AlertTriangle, ArrowLeft, Lock, Search, Send } from 'lucide-react';
import { EMERGENCY_RESOURCES } from '@psicolaria/shared';
import { apiFetch, getAccessToken, WS_BASE_URL } from '@/lib/api';

interface ConversationItem {
  id: string;
  category: 'LEAD' | 'ACTIVE_PATIENT';
  lastMessageAt: string;
  unreadCount: number;
  psychologist: {
    id: string;
    userId: string;
    name: string;
    crpNumber: string | null;
    responseHoursText: string;
  };
  patient: {
    id: string;
    userId: string;
    name: string;
  };
  lastMessage: {
    id: string;
    senderUserId: string;
    content: string;
    createdAt: string;
  } | null;
}

interface ChatMessage {
  id: string;
  conversationId: string;
  senderUserId: string;
  content: string;
  createdAt: string;
}

export function ChatPanel({
  currentUserId,
  role,
}: {
  currentUserId: string;
  role: 'PATIENT' | 'PSYCHOLOGIST';
}) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [filterTab, setFilterTab] = useState<'ALL' | 'ACTIVE_PATIENT' | 'LEAD'>('ALL');
  const [chatSearch, setChatSearch] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiFetch<ConversationItem[]>('/messaging/conversations');
      setConversations(data);
      setActiveId((prev) => prev || (data.length > 0 ? data[0].id : null));
    } catch {
      // ignora
    }
  }, []);

  const loadConversationsRef = useRef(loadConversations);
  loadConversationsRef.current = loadConversations;

  const loadMessages = useCallback(async (conversationId: string) => {
    try {
      const res = await apiFetch<{ messages: ChatMessage[] }>(
        `/messaging/conversations/${conversationId}/messages`,
      );
      setMessages(res.messages);
    } catch {
      // ignora
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Mantém uma única conexão WebSocket estável sem reconectar ao trocar de conversa
  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    const socket = io(`${WS_BASE_URL}/ws/chat`, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      if (activeIdRef.current) {
        socket.emit('join_conversation', { conversationId: activeIdRef.current });
      }
    });

    socket.on('new_message', (msg: ChatMessage) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        if (msg.conversationId === activeIdRef.current) return [...prev, msg];
        return prev;
      });
      loadConversationsRef.current();
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!activeId) return;
    loadMessages(activeId);
    socketRef.current?.emit('join_conversation', { conversationId: activeId });
  }, [activeId, loadMessages]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !draft.trim()) return;
    setSending(true);
    setSendError(null);
    try {
      const msg = await apiFetch<ChatMessage>(`/messaging/conversations/${activeId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: draft.trim() }),
      });
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setDraft('');
      loadConversations();
    } catch {
      setSendError('Não foi possível enviar a mensagem agora. Verifique sua conexão e tente novamente.');
    } finally {
      setSending(false);
    }
  }

  const normalizedChatSearch = chatSearch.trim().toLowerCase();
  const filteredConversations = conversations.filter((c) => {
    if (filterTab !== 'ALL' && c.category !== filterTab) return false;
    if (normalizedChatSearch) {
      const targetName =
        role === 'PSYCHOLOGIST' ? c.patient.name : c.psychologist.name;
      if (!targetName.toLowerCase().includes(normalizedChatSearch)) return false;
    }
    return true;
  });
  const activeConv = conversations.find((c) => c.id === activeId) || null;

  return (
    <div className="overflow-hidden rounded-[12px] border border-[#e4e0da] bg-white shadow-[0_1px_4px_rgba(26,36,32,0.06)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eeebe6] bg-[#f5f3ef] px-4 py-2.5 text-xs text-[#6b7b75]">
        <span className="flex items-center gap-1.5">
          <AlertTriangle className="h-4 w-4 text-[#c47c2b]" />
          Este chat não substitui atendimento de emergência. Em crise, ligue{' '}
          <strong className="text-[#1a2420]">CVV {EMERGENCY_RESOURCES.cvvPhone}</strong> (24h).
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-[#2d4a3e]">
          <Lock className="h-3.5 w-3.5" />
          Criptografia AES-256-GCM
        </span>
      </div>

      <div className="grid min-h-[470px] grid-cols-1 md:grid-cols-12">
        <aside
          className={`min-w-0 border-b border-[#eeebe6] bg-[#faf8f5] md:col-span-4 md:block md:border-r md:border-b-0 ${
            mobileShowThread && activeConv ? 'hidden' : 'block'
          }`}
        >
          {role === 'PSYCHOLOGIST' && (
            <div className="space-y-2 border-b border-[#eeebe6] p-2.5">
              <div className="flex gap-1">
                {[
                  { id: 'ALL' as const, label: 'Todas' },
                  { id: 'ACTIVE_PATIENT' as const, label: 'Pacientes' },
                  { id: 'LEAD' as const, label: 'Leads' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFilterTab(t.id)}
                    className={`flex-1 rounded-[8px] py-1.5 text-[11px] font-semibold transition ${
                      filterTab === t.id
                        ? 'bg-[#2d4a3e] text-white'
                        : 'bg-white text-[#6b7b75] hover:text-[#1a2420]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9aaba5]" />
                <input
                  type="text"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Buscar conversa por nome..."
                  className="psi-input min-h-[34px] w-full bg-white pr-2.5 pl-8 text-xs"
                />
              </div>
            </div>
          )}

          <div className="max-h-[520px] divide-y divide-[#eeebe6] overflow-y-auto">
            {filteredConversations.length === 0 ? (
              <p className="p-5 text-xs text-[#6b7b75]">Nenhuma conversa nesta caixa ainda.</p>
            ) : (
              filteredConversations.map((conv) => {
                const title =
                  role === 'PSYCHOLOGIST' ? conv.patient.name : conv.psychologist.name;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setActiveId(conv.id);
                      setMobileShowThread(true);
                    }}
                    className={`w-full min-w-0 p-4 text-left transition ${
                      activeId === conv.id ? 'bg-[#e8eeea]/80' : 'hover:bg-white'
                    }`}
                  >
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-[#1a2420]">{title}</span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          conv.category === 'ACTIVE_PATIENT'
                            ? 'bg-[#e6f4ec] text-[#3a7d5a]'
                            : 'bg-[#fef3e2] text-[#c47c2b]'
                        }`}
                      >
                        {conv.category === 'ACTIVE_PATIENT' ? 'Paciente' : 'Lead'}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-[#6b7b75]">
                      {conv.lastMessage?.content || 'Conversa iniciada'}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <div
          className={`min-w-0 flex-col bg-white md:col-span-8 md:flex ${
            mobileShowThread && activeConv ? 'flex' : 'hidden'
          }`}
        >
          {!activeConv ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-[#6b7b75]">
              Selecione uma conversa ao lado para ler e responder mensagens.
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2.5 border-b border-[#eeebe6] px-4 py-3 sm:px-5 sm:py-3.5">
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  aria-label="Voltar para lista de conversas"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f5f3ef] text-[#2d4a3e] md:hidden"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[#1a2420]">
                    {role === 'PSYCHOLOGIST'
                      ? activeConv.patient.name
                      : activeConv.psychologist.name}
                  </p>
                  <p className="truncate text-[11px] text-[#6b7b75]">
                    Horário de resposta: {activeConv.psychologist.responseHoursText}
                  </p>
                </div>
              </div>

              <div className="max-h-[420px] min-h-[300px] flex-1 space-y-3 overflow-y-auto p-4 sm:max-h-[360px] sm:p-5">
                {messages.map((m) => {
                  const mine = m.senderUserId === currentUserId;
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] break-words rounded-[12px] px-3.5 py-2.5 text-sm sm:max-w-[80%] sm:px-4 ${
                          mine
                            ? 'bg-[#2d4a3e] text-white'
                            : 'border border-[#e4e0da] bg-[#f5f3ef] text-[#1a2420]'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.content}</p>
                        <p
                          className={`mt-1 text-[10px] ${
                            mine ? 'text-white/70' : 'text-[#6b7b75]'
                          }`}
                        >
                          {new Date(m.createdAt).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {sendError && (
                <div
                  role="alert"
                  className="mx-3 mt-2 rounded-[8px] border border-[#c0392b]/20 bg-[#fdecea] px-3 py-2 text-xs text-[#7a3434]"
                >
                  {sendError}
                </div>
              )}

              <form onSubmit={handleSend} className="flex min-w-0 items-center gap-2 border-t border-[#eeebe6] p-3">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Digite sua mensagem..."
                  className="psi-input min-h-[42px] min-w-0 flex-1 px-3.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  aria-label="Enviar mensagem"
                  className="psi-btn-primary inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 px-3.5 text-sm disabled:opacity-50 sm:px-4"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Enviar</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
