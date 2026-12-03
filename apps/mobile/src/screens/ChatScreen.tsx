import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { io, Socket } from 'socket.io-client';
import { getMobileAccessToken, MOBILE_WS_URL, mobileFetch } from '../lib/api';
import { CARD_SHADOW, COLORS, getAvatarColor, getInitials } from '../theme';
import { ChatMessageItem, ConversationItem } from '../types';

export function ChatScreen({
  currentUserId,
  role,
}: {
  currentUserId: string;
  role: 'PATIENT' | 'PSYCHOLOGIST';
}) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterTab, setFilterTab] = useState<'ALL' | 'ACTIVE_PATIENT' | 'LEAD'>('ALL');
  const [search, setSearch] = useState('');
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeConvId;

  const loadConversations = useCallback(async () => {
    setLoading(true);
    try {
      const data = await mobileFetch<ConversationItem[]>('/messaging/conversations');
      setConversations(data || []);
    } catch {
      // ignora
    } finally {
      setLoading(false);
    }
  }, []);

  const loadConvsRef = useRef(loadConversations);
  loadConvsRef.current = loadConversations;

  const loadMessages = useCallback(async (convId: string) => {
    try {
      const res = await mobileFetch<{ messages: ChatMessageItem[] }>(
        `/messaging/conversations/${convId}/messages`,
      );
      setMessages(res.messages || []);
    } catch {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Uma única conexão Socket.IO estável enquanto a tela estiver montada
  useEffect(() => {
    const token = getMobileAccessToken();
    if (!token) return;
    const socket = io(`${MOBILE_WS_URL}/ws/chat`, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      if (activeIdRef.current) {
        socket.emit('join_conversation', { conversationId: activeIdRef.current });
      }
    });

    socket.on('new_message', (msg: ChatMessageItem) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        if (msg.conversationId === activeIdRef.current) return [...prev, msg];
        return prev;
      });
      loadConvsRef.current();
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!activeConvId) return;
    setMessages([]);
    loadMessages(activeConvId);
    socketRef.current?.emit('join_conversation', { conversationId: activeConvId });
  }, [activeConvId, loadMessages]);

  async function handleSend() {
    if (!activeConvId || !draft.trim()) return;
    setSending(true);
    try {
      const msg = await mobileFetch<ChatMessageItem>(
        `/messaging/conversations/${activeConvId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content: draft.trim() }),
        },
      );
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setDraft('');
      loadConversations();
    } catch (err) {
      Alert.alert('Chat', err instanceof Error ? err.message : 'Falha ao enviar.');
    } finally {
      setSending(false);
    }
  }

  const activeConv = conversations.find((c) => c.id === activeConvId) || null;

  // MODO CONVERSA ABERTA
  if (activeConv) {
    const title = role === 'PSYCHOLOGIST' ? activeConv.patient.name : activeConv.psychologist.name;
    return (
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: COLORS.bg }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={90}
      >
        <View style={styles.chatHeader}>
          <TouchableOpacity onPress={() => setActiveConvId(null)} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={COLORS.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.chatTitle}>{title}</Text>
            <Text style={styles.chatSub}>
              {activeConv.psychologist.responseHoursText || 'Atendimento em horário comercial'}
            </Text>
          </View>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, gap: 8 }}
          showsVerticalScrollIndicator={false}
        >
          {messages.length === 0 ? (
            <Text style={styles.emptyText}>Nenhuma mensagem nesta conversa ainda.</Text>
          ) : (
            messages.map((m) => {
              const mine = m.senderUserId === currentUserId;
              return (
                <View key={m.id} style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                  <Text style={[styles.bubbleText, mine && { color: COLORS.white }]}>
                    {m.content}
                  </Text>
                </View>
              );
            })
          )}
        </ScrollView>

        <View style={styles.composerRow}>
          <TextInput
            style={styles.composerInput}
            value={draft}
            onChangeText={setDraft}
            placeholder="Escreva sua mensagem..."
            placeholderTextColor={COLORS.subtle}
            multiline
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!draft.trim() || sending) && { opacity: 0.45 }]}
            disabled={!draft.trim() || sending}
            onPress={handleSend}
          >
            <Ionicons name="send" size={18} color={COLORS.white} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    );
  }

  // MODO LISTA DE CONVERSAS
  const q = search.trim().toLowerCase();
  const filtered = conversations.filter((c) => {
    if (role === 'PSYCHOLOGIST' && filterTab !== 'ALL' && c.category !== filterTab) return false;
    if (q) {
      const target = role === 'PSYCHOLOGIST' ? c.patient.name : c.psychologist.name;
      if (!target.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadConversations} />}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.noticeBanner}>
        <Ionicons name="shield-checkmark-outline" size={16} color={COLORS.primary} />
        <Text style={styles.noticeText}>
          Chat protegido. Em caso de emergência, ligue CVV 188 (24h).
        </Text>
      </View>

      {role === 'PSYCHOLOGIST' && (
        <>
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={16} color={COLORS.subtle} />
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Buscar conversa por nome..."
              placeholderTextColor={COLORS.subtle}
            />
          </View>
          <View style={styles.segmentRow}>
            {(
              [
                { id: 'ALL', label: 'Todas' },
                { id: 'ACTIVE_PATIENT', label: 'Pacientes' },
                { id: 'LEAD', label: 'Leads' },
              ] as const
            ).map((t) => (
              <TouchableOpacity
                key={t.id}
                style={[styles.segmentBtn, filterTab === t.id && styles.segmentActive]}
                onPress={() => setFilterTab(t.id)}
              >
                <Text style={[styles.segmentText, filterTab === t.id && { color: COLORS.white }]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}

      {filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>Nenhuma conversa disponível ainda.</Text>
        </View>
      ) : (
        filtered.map((conv) => {
          const title = role === 'PSYCHOLOGIST' ? conv.patient.name : conv.psychologist.name;
          const seedId = role === 'PSYCHOLOGIST' ? conv.patient.id : conv.psychologist.id;
          return (
            <TouchableOpacity
              key={conv.id}
              style={[styles.convCard, CARD_SHADOW]}
              onPress={() => setActiveConvId(conv.id)}
            >
              <View style={[styles.avatar, { backgroundColor: getAvatarColor(seedId) }]}>
                <Text style={styles.avatarText}>{getInitials(title)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.rowBetween}>
                  <Text style={styles.convName}>{title}</Text>
                  {conv.unreadCount > 0 ? (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadText}>{conv.unreadCount}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.convLast} numberOfLines={1}>
                  {conv.lastMessage?.content || 'Conversa iniciada'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.subtle} />
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 36, gap: 10 },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.sageSoft,
    borderRadius: 12,
    padding: 11,
  },
  noticeText: { flex: 1, fontSize: 12, color: COLORS.primaryDark, fontWeight: '600' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.text },
  segmentRow: { flexDirection: 'row', gap: 6 },
  segmentBtn: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: '#EAE6DF',
    paddingVertical: 9,
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: COLORS.primary },
  segmentText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  convCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  convName: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  convLast: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  unreadBadge: {
    backgroundColor: COLORS.primary,
    borderRadius: 99,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { color: COLORS.white, fontSize: 10, fontWeight: '800' },
  emptyCard: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
    padding: 24,
    alignItems: 'center',
  },
  emptyText: { fontSize: 13, color: COLORS.muted, textAlign: 'center' },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSoft,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  backBtn: { padding: 4 },
  chatTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  chatSub: { fontSize: 11, color: COLORS.muted },
  bubble: { maxWidth: '82%', borderRadius: 16, paddingHorizontal: 13, paddingVertical: 10 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: COLORS.primary },
  bubbleOther: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  bubbleText: { fontSize: 14, color: COLORS.text, lineHeight: 20 },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSoft,
    padding: 10,
  },
  composerInput: {
    flex: 1,
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    maxHeight: 110,
    fontSize: 14,
    color: COLORS.text,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
