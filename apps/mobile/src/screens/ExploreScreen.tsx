import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MobileBookingModal } from '../components/MobileBookingModal';
import {
  getLocalFavorites,
  mobileFetch,
  resolveMediaUrl,
  saveLocalFavorites,
} from '../lib/api';
import { CARD_SHADOW, COLORS, formatBRL, getAvatarColor, getInitials } from '../theme';
import {
  APPROACH_OPTIONS,
  AUDIENCE_OPTIONS,
  LANGUAGE_OPTIONS,
  PsychologistSummary,
  SPECIALTY_OPTIONS,
} from '../types';

const DAY_CHIPS = [
  { v: 1, label: 'Seg' },
  { v: 2, label: 'Ter' },
  { v: 3, label: 'Qua' },
  { v: 4, label: 'Qui' },
  { v: 5, label: 'Sex' },
  { v: 6, label: 'Sáb' },
  { v: 0, label: 'Dom' },
];

const PERIOD_CHIPS: Array<{ v: 'MORNING' | 'AFTERNOON' | 'EVENING'; label: string }> = [
  { v: 'MORNING', label: 'Manhã' },
  { v: 'AFTERNOON', label: 'Tarde' },
  { v: 'EVENING', label: 'Noite' },
];

export function ExploreScreen({
  isPatient,
  onBooked,
  onStartChat,
}: {
  isPatient: boolean;
  onBooked: () => void;
  onStartChat: () => void;
}) {
  const { width: screenWidth } = useWindowDimensions();
  const compareColWidth = Math.min(Math.round(screenWidth * 0.78), 310);
  const [items, setItems] = useState<PsychologistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  // Comparador (até 3 psicólogos)
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  // Filtros customizáveis
  const [q, setQ] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [modality, setModality] = useState<'' | 'ONLINE' | 'IN_PERSON'>('');
  const [city, setCity] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [approach, setApproach] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [audience, setAudience] = useState('');
  const [language, setLanguage] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState<number | null>(null);
  const [period, setPeriod] = useState<'' | 'MORNING' | 'AFTERNOON' | 'EVENING'>('');
  const [onlyWelcome, setOnlyWelcome] = useState(false);
  const [sort, setSort] = useState<'RELEVANCE' | 'PRICE_ASC' | 'PRICE_DESC' | 'WELCOME_FIRST'>(
    'RELEVANCE',
  );

  // Detalhe do perfil, lista de espera e agendamento
  const [detailPsi, setDetailPsi] = useState<PsychologistSummary | null>(null);
  const [bookingPsi, setBookingPsi] = useState<PsychologistSummary | null>(null);
  const [expandedFaqIdx, setExpandedFaqIdx] = useState<number | null>(null);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitDays, setWaitDays] = useState<number[]>([1, 3, 5]);
  const [waitPeriod, setWaitPeriod] = useState<'MORNING' | 'AFTERNOON' | 'EVENING' | 'ANY'>('ANY');
  const [waitNote, setWaitNote] = useState('');
  const [savingWaitlist, setSavingWaitlist] = useState(false);

  const loadFavorites = useCallback(async () => {
    if (isPatient) {
      try {
        const res = await mobileFetch<{ psychologistIds: string[] }>('/profiles/patient/favorites');
        setFavorites(res.psychologistIds || []);
        return;
      } catch {
        // fallback local
      }
    }
    const local = await getLocalFavorites();
    setFavorites(local);
  }, [isPatient]);

  const loadPsychologists = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (modality) params.set('modality', modality);
      if (city.trim()) params.set('city', city.trim());
      if (maxPrice.trim()) {
        const cents = Math.round(Number(maxPrice.replace(/[^\d]/g, '')) * 100);
        if (cents > 0) params.set('maxPriceCents', String(cents));
      }
      if (approach) params.set('approach', approach);
      if (specialty) params.set('specialty', specialty);
      if (audience) params.set('audience', audience);
      if (language) params.set('language', language);
      if (dayOfWeek !== null) params.set('dayOfWeek', String(dayOfWeek));
      if (period) params.set('period', period);
      if (onlyWelcome) params.set('offersWelcomeSession', 'true');
      params.set('sort', sort);
      params.set('limit', '24');

      const res = await mobileFetch<{ items: PsychologistSummary[] }>(
        `/profiles/psychologists?${params.toString()}`,
      );
      setItems(res.items || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [
    q,
    modality,
    city,
    maxPrice,
    approach,
    specialty,
    audience,
    language,
    dayOfWeek,
    period,
    onlyWelcome,
    sort,
  ]);

  useEffect(() => {
    loadFavorites();
  }, [loadFavorites]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadPsychologists();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadPsychologists]);

  async function toggleFavorite(psiId: string) {
    const isFav = favorites.includes(psiId);
    const next = isFav ? favorites.filter((id) => id !== psiId) : [...favorites, psiId];
    setFavorites(next);
    await saveLocalFavorites(next);

    if (isPatient) {
      try {
        await mobileFetch(`/profiles/patient/favorites/${psiId}`, {
          method: isFav ? 'DELETE' : 'POST',
        });
      } catch {
        // mantém local
      }
    }
  }

  async function openDetail(summary: PsychologistSummary) {
    setDetailPsi(summary);
    setExpandedFaqIdx(null);
    setWaitlistOpen(false);
    setWaitNote('');
    try {
      const full = await mobileFetch<PsychologistSummary>(
        `/profiles/psychologists/${summary.slug}`,
      );
      setDetailPsi(full);
    } catch {
      // mantém resumo
    }
  }

  function toggleCompare(psiId: string) {
    setCompareIds((prev) => {
      if (prev.includes(psiId)) return prev.filter((id) => id !== psiId);
      if (prev.length >= 3) {
        Alert.alert('Comparador', 'Você pode comparar até 3 profissionais ao mesmo tempo.');
        return prev;
      }
      return [...prev, psiId];
    });
  }

  async function handleJoinWaitlist() {
    if (!detailPsi || waitDays.length === 0) {
      Alert.alert('Lista de Espera', 'Selecione ao menos um dia de preferência.');
      return;
    }
    setSavingWaitlist(true);
    try {
      await mobileFetch('/scheduling/waitlist', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: detailPsi.id,
          preferredDays: waitDays,
          preferredPeriod: waitPeriod,
          ...(waitNote.trim() ? { note: waitNote.trim() } : {}),
        }),
      });
      setWaitlistOpen(false);
      setWaitNote('');
      Alert.alert(
        'Na lista de espera!',
        `${detailPsi.name} recebeu sua preferência de horários e poderá avisar quando surgir vaga.`,
      );
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao entrar na lista.');
    } finally {
      setSavingWaitlist(false);
    }
  }

  async function handleStartChat(psi: PsychologistSummary) {
    if (!isPatient) {
      Alert.alert('Chat', 'Entre com uma conta de paciente para iniciar uma conversa.');
      return;
    }
    try {
      await mobileFetch('/messaging/conversations', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: psi.id,
          initialMessage: `Olá ${psi.name}! Vi seu perfil na Psicolaria e gostaria de tirar uma dúvida sobre atendimento.`,
        }),
      });
      setDetailPsi(null);
      onStartChat();
    } catch (err) {
      Alert.alert('Chat', err instanceof Error ? err.message : 'Não foi possível iniciar conversa.');
    }
  }

  function clearFilters() {
    setModality('');
    setCity('');
    setMaxPrice('');
    setApproach('');
    setSpecialty('');
    setAudience('');
    setLanguage('');
    setDayOfWeek(null);
    setPeriod('');
    setOnlyWelcome(false);
    setSort('RELEVANCE');
  }

  const activeFiltersCount = [
    modality,
    city.trim(),
    maxPrice.trim(),
    approach,
    specialty,
    audience,
    language,
    dayOfWeek !== null ? String(dayOfWeek) : '',
    period,
    onlyWelcome ? '1' : '',
  ].filter(Boolean).length;

  const visibleItems = onlyFavorites ? items.filter((p) => favorites.includes(p.id)) : items;
  const comparedItems = items.filter((p) => compareIds.includes(p.id));

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadPsychologists} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Barra de busca + filtros */}
        <View style={styles.searchBarRow}>
          <View style={styles.searchInputWrap}>
            <Ionicons name="search" size={18} color={COLORS.subtle} />
            <TextInput
              style={styles.searchInput}
              value={q}
              onChangeText={setQ}
              placeholder="Nome, tema, abordagem, cidade..."
              placeholderTextColor={COLORS.subtle}
            />
          </View>
          <TouchableOpacity
            style={[styles.filterBtn, activeFiltersCount > 0 && styles.filterBtnActive]}
            onPress={() => setFiltersOpen(true)}
          >
            <Ionicons
              name="options-outline"
              size={18}
              color={activeFiltersCount > 0 ? COLORS.white : COLORS.primary}
            />
            {activeFiltersCount > 0 ? (
              <Text style={styles.filterCount}>{activeFiltersCount}</Text>
            ) : null}
          </TouchableOpacity>
        </View>

        {/* Chips rápidos */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          <TouchableOpacity
            style={[styles.quickChip, onlyFavorites && styles.quickChipActive]}
            onPress={() => setOnlyFavorites((v) => !v)}
          >
            <Ionicons
              name={onlyFavorites ? 'heart' : 'heart-outline'}
              size={13}
              color={onlyFavorites ? COLORS.white : COLORS.accent}
            />
            <Text style={[styles.quickChipText, onlyFavorites && { color: COLORS.white }]}>
              Favoritos ({favorites.length})
            </Text>
          </TouchableOpacity>
          {(
            [
              { id: 'ONLINE', label: 'Online' },
              { id: 'IN_PERSON', label: 'Presencial' },
            ] as const
          ).map((m) => (
            <TouchableOpacity
              key={m.id}
              style={[styles.quickChip, modality === m.id && styles.quickChipActive]}
              onPress={() => setModality((prev) => (prev === m.id ? '' : m.id))}
            >
              <Text style={[styles.quickChipText, modality === m.id && { color: COLORS.white }]}>
                {m.label}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[styles.quickChip, onlyWelcome && styles.quickChipActive]}
            onPress={() => setOnlyWelcome((v) => !v)}
          >
            <Text style={[styles.quickChipText, onlyWelcome && { color: COLORS.white }]}>
              Acolhimento 15m
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {/* Barra de Comparação (quando há profissionais selecionados) */}
        {comparedItems.length > 0 && (
          <View style={styles.compareBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.compareBannerTitle}>
                Comparando {comparedItems.length}/3 profissional(is)
              </Text>
              <Text style={styles.compareBannerSub} numberOfLines={1}>
                {comparedItems.map((c) => c.name.split(' ')[0]).join(' • ')}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.compareOpenBtn}
              disabled={comparedItems.length < 2}
              onPress={() => setCompareOpen(true)}
            >
              <Text style={styles.compareOpenBtnText}>
                {comparedItems.length < 2 ? 'Escolha +1' : 'Comparar'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCompareIds([])} style={{ padding: 4 }}>
              <Ionicons name="close" size={18} color={COLORS.white} />
            </TouchableOpacity>
          </View>
        )}

        {/* Lista de Psicólogos */}
        {loading && items.length === 0 ? (
          <ActivityIndicator color={COLORS.primary} style={{ marginTop: 32 }} />
        ) : visibleItems.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.smallText}>
              Nenhum profissional encontrado com esses filtros.
            </Text>
            {activeFiltersCount > 0 && (
              <TouchableOpacity onPress={clearFilters} style={{ marginTop: 8 }}>
                <Text style={styles.linkText}>Limpar filtros</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          visibleItems.map((psi) => {
            const photo = resolveMediaUrl(psi.avatarUrl);
            const isFav = favorites.includes(psi.id);
            return (
              <TouchableOpacity
                key={psi.id}
                activeOpacity={0.9}
                style={[styles.card, CARD_SHADOW]}
                onPress={() => openDetail(psi)}
              >
                <View style={styles.psiTopRow}>
                  {photo ? (
                    <Image source={{ uri: photo }} style={styles.avatarImg} />
                  ) : (
                    <View
                      style={[
                        styles.avatarFallback,
                        { backgroundColor: getAvatarColor(psi.id) },
                      ]}
                    >
                      <Text style={styles.avatarText}>{getInitials(psi.name)}</Text>
                    </View>
                  )}

                  <View style={{ flex: 1 }}>
                    <Text style={styles.psiName}>{psi.name}</Text>
                    <Text style={styles.psiMeta}>
                      CRP {psi.crpNumber}
                      {psi.pronouns ? ` • ${psi.pronouns}` : ''}
                    </Text>
                    <Text style={styles.psiModality}>
                      {psi.modalities.includes('ONLINE') && psi.modalities.includes('IN_PERSON')
                        ? `Online e Presencial${psi.city ? ` (${psi.city})` : ''}`
                        : psi.modalities.includes('IN_PERSON')
                          ? `Presencial${psi.city ? ` (${psi.city})` : ''}`
                          : 'Online'}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.favBtn}
                    onPress={() => toggleFavorite(psi.id)}
                  >
                    <Ionicons
                      name={isFav ? 'heart' : 'heart-outline'}
                      size={21}
                      color={isFav ? COLORS.accent : COLORS.subtle}
                    />
                  </TouchableOpacity>
                </View>

                {psi.headline ? (
                  <Text style={styles.headline} numberOfLines={2}>
                    {psi.headline}
                  </Text>
                ) : null}

                <View style={styles.tagsWrap}>
                  {psi.approaches.slice(0, 3).map((ap) => (
                    <Text key={ap} style={styles.approachTag}>
                      {ap}
                    </Text>
                  ))}
                  {psi.specialties.slice(0, 2).map((sp) => (
                    <Text key={sp} style={styles.specTag}>
                      {sp}
                    </Text>
                  ))}
                </View>

                <View style={styles.psiFooter}>
                  <View>
                    <Text style={styles.priceText}>{formatBRL(psi.sessionPriceCents)}</Text>
                    <Text style={styles.priceSub}>/ {psi.sessionDurationMinutes} min</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <TouchableOpacity
                      style={[
                        styles.compareSmallBtn,
                        compareIds.includes(psi.id) && styles.compareSmallBtnActive,
                      ]}
                      onPress={() => toggleCompare(psi.id)}
                    >
                      <Text
                        style={[
                          styles.compareSmallBtnText,
                          compareIds.includes(psi.id) && { color: COLORS.white },
                        ]}
                      >
                        {compareIds.includes(psi.id) ? '✓ Comparar' : 'Comparar'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.bookSmallBtn}
                      onPress={() => {
                        if (!isPatient) {
                          openDetail(psi);
                        } else {
                          setBookingPsi(psi);
                        }
                      }}
                    >
                      <Text style={styles.bookSmallBtnText}>
                        {isPatient ? 'Agendar' : 'Ver perfil'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* MODAL: FILTROS AVANÇADOS */}
      <Modal visible={filtersOpen} animationType="slide" onRequestClose={() => setFiltersOpen(false)}>
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Filtros personalizados</Text>
            <TouchableOpacity onPress={() => setFiltersOpen(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={24} color={COLORS.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody}>
            <Text style={styles.label}>Cidade</Text>
            <TextInput
              style={styles.input}
              value={city}
              onChangeText={setCity}
              placeholder="Ex: Curitiba, São Paulo..."
              placeholderTextColor={COLORS.subtle}
            />

            <Text style={styles.label}>Valor máximo por sessão (R$)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={maxPrice}
              onChangeText={setMaxPrice}
              placeholder="Ex: 200"
              placeholderTextColor={COLORS.subtle}
            />

            <Text style={styles.label}>Abordagem</Text>
            <View style={styles.tagsWrap}>
              {APPROACH_OPTIONS.map((ap) => (
                <TouchableOpacity
                  key={ap}
                  style={[styles.quickChip, approach === ap && styles.quickChipActive]}
                  onPress={() => setApproach((prev) => (prev === ap ? '' : ap))}
                >
                  <Text style={[styles.quickChipText, approach === ap && { color: COLORS.white }]}>
                    {ap}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Especialidade / Tema</Text>
            <View style={styles.tagsWrap}>
              {SPECIALTY_OPTIONS.map((sp) => (
                <TouchableOpacity
                  key={sp}
                  style={[styles.quickChip, specialty === sp && styles.quickChipActive]}
                  onPress={() => setSpecialty((prev) => (prev === sp ? '' : sp))}
                >
                  <Text style={[styles.quickChipText, specialty === sp && { color: COLORS.white }]}>
                    {sp}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Público atendido</Text>
            <View style={styles.tagsWrap}>
              {AUDIENCE_OPTIONS.map((aud) => (
                <TouchableOpacity
                  key={aud}
                  style={[styles.quickChip, audience === aud && styles.quickChipActive]}
                  onPress={() => setAudience((prev) => (prev === aud ? '' : aud))}
                >
                  <Text style={[styles.quickChipText, audience === aud && { color: COLORS.white }]}>
                    {aud}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Idioma</Text>
            <View style={styles.tagsWrap}>
              {LANGUAGE_OPTIONS.map((lang) => (
                <TouchableOpacity
                  key={lang}
                  style={[styles.quickChip, language === lang && styles.quickChipActive]}
                  onPress={() => setLanguage((prev) => (prev === lang ? '' : lang))}
                >
                  <Text style={[styles.quickChipText, language === lang && { color: COLORS.white }]}>
                    {lang}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Dia da semana com agenda</Text>
            <View style={styles.tagsWrap}>
              {DAY_CHIPS.map((d) => (
                <TouchableOpacity
                  key={d.v}
                  style={[styles.quickChip, dayOfWeek === d.v && styles.quickChipActive]}
                  onPress={() => setDayOfWeek((prev) => (prev === d.v ? null : d.v))}
                >
                  <Text style={[styles.quickChipText, dayOfWeek === d.v && { color: COLORS.white }]}>
                    {d.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Período preferido</Text>
            <View style={styles.tagsWrap}>
              {PERIOD_CHIPS.map((p) => (
                <TouchableOpacity
                  key={p.v}
                  style={[styles.quickChip, period === p.v && styles.quickChipActive]}
                  onPress={() => setPeriod((prev) => (prev === p.v ? '' : p.v))}
                >
                  <Text style={[styles.quickChipText, period === p.v && { color: COLORS.white }]}>
                    {p.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Ordenação</Text>
            <View style={styles.tagsWrap}>
              {(
                [
                  { id: 'RELEVANCE', label: 'Relevância' },
                  { id: 'PRICE_ASC', label: 'Menor valor' },
                  { id: 'PRICE_DESC', label: 'Maior valor' },
                  { id: 'WELCOME_FIRST', label: 'Acolhimento primeiro' },
                ] as const
              ).map((s) => (
                <TouchableOpacity
                  key={s.id}
                  style={[styles.quickChip, sort === s.id && styles.quickChipActive]}
                  onPress={() => setSort(s.id)}
                >
                  <Text style={[styles.quickChipText, sort === s.id && { color: COLORS.white }]}>
                    {s.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 22 }}>
              <TouchableOpacity
                style={[styles.outlineBtn, { flex: 1 }]}
                onPress={clearFilters}
              >
                <Text style={styles.outlineBtnText}>Limpar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
                onPress={() => setFiltersOpen(false)}
              >
                <Text style={styles.primaryBtnText}>Ver resultados</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* MODAL: PERFIL COMPLETO DO PSICÓLOGO */}
      <Modal
        visible={Boolean(detailPsi)}
        animationType="slide"
        onRequestClose={() => setDetailPsi(null)}
      >
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Perfil Profissional</Text>
            <TouchableOpacity onPress={() => setDetailPsi(null)} style={{ padding: 6 }}>
              <Ionicons name="close" size={24} color={COLORS.text} />
            </TouchableOpacity>
          </View>
          {detailPsi ? (
            <ScrollView contentContainerStyle={styles.modalBody}>
              <View style={styles.psiTopRow}>
                {resolveMediaUrl(detailPsi.avatarUrl) ? (
                  <Image
                    source={{ uri: resolveMediaUrl(detailPsi.avatarUrl)! }}
                    style={styles.detailAvatar}
                  />
                ) : (
                  <View
                    style={[
                      styles.detailAvatarFallback,
                      { backgroundColor: getAvatarColor(detailPsi.id) },
                    ]}
                  >
                    <Text style={[styles.avatarText, { fontSize: 22 }]}>
                      {getInitials(detailPsi.name)}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={[styles.psiName, { fontSize: 19 }]}>{detailPsi.name}</Text>
                  <Text style={styles.psiMeta}>
                    CRP {detailPsi.crpNumber}
                    {detailPsi.pronouns ? ` • ${detailPsi.pronouns}` : ''}
                  </Text>
                  <Text style={[styles.priceText, { marginTop: 4 }]}>
                    {formatBRL(detailPsi.sessionPriceCents)} / {detailPsi.sessionDurationMinutes}{' '}
                    min
                  </Text>
                </View>
              </View>

              {detailPsi.headline ? (
                <Text style={[styles.headline, { marginTop: 12 }]}>{detailPsi.headline}</Text>
              ) : null}

              {detailPsi.introVideoUrl ? (
                <TouchableOpacity
                  style={styles.videoBtn}
                  onPress={() => Linking.openURL(resolveMediaUrl(detailPsi.introVideoUrl)!)}
                >
                  <Ionicons name="play-circle" size={20} color={COLORS.primary} />
                  <Text style={styles.videoBtnText}>Assistir vídeo de apresentação</Text>
                </TouchableOpacity>
              ) : null}

              {detailPsi.bio ? (
                <View style={styles.detailSection}>
                  <Text style={styles.sectionLabel}>Sobre mim</Text>
                  <Text style={styles.smallText}>{detailPsi.bio}</Text>
                </View>
              ) : null}

              {detailPsi.firstSessionGuide ? (
                <View style={styles.detailSection}>
                  <Text style={styles.sectionLabel}>Como funciona minha primeira sessão</Text>
                  <Text style={styles.smallText}>{detailPsi.firstSessionGuide}</Text>
                </View>
              ) : null}

              {detailPsi.clinicAddress ? (
                <View style={styles.detailSection}>
                  <Text style={styles.sectionLabel}>Consultório presencial</Text>
                  <Text style={styles.smallText}>{detailPsi.clinicAddress}</Text>
                </View>
              ) : null}

              {detailPsi.targetAudiences && detailPsi.targetAudiences.length > 0 ? (
                <View style={styles.detailSection}>
                  <Text style={styles.sectionLabel}>Públicos atendidos</Text>
                  <View style={styles.tagsWrap}>
                    {detailPsi.targetAudiences.map((a) => (
                      <Text key={a} style={styles.specTag}>
                        {a}
                      </Text>
                    ))}
                  </View>
                </View>
              ) : null}

              {detailPsi.languages && detailPsi.languages.length > 0 ? (
                <View style={styles.detailSection}>
                  <Text style={styles.sectionLabel}>Idiomas</Text>
                  <Text style={styles.smallText}>{detailPsi.languages.join(' • ')}</Text>
                </View>
              ) : null}

              {detailPsi.customFaqs && detailPsi.customFaqs.length > 0 ? (
                <View style={styles.detailSection}>
                  <Text style={styles.sectionLabel}>Perguntas frequentes</Text>
                  {detailPsi.customFaqs.map((faq, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={styles.faqCard}
                      onPress={() => setExpandedFaqIdx(expandedFaqIdx === idx ? null : idx)}
                    >
                      <Text style={styles.faqQ}>{faq.question}</Text>
                      {expandedFaqIdx === idx ? (
                        <Text style={[styles.smallText, { marginTop: 6 }]}>{faq.answer}</Text>
                      ) : null}
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              {isPatient && (
                <View style={{ gap: 8, marginTop: 18 }}>
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => {
                      const target = detailPsi;
                      setDetailPsi(null);
                      setBookingPsi(target);
                    }}
                  >
                    <Text style={styles.primaryBtnText}>Escolher horário e agendar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.outlineBtn}
                    onPress={() => handleStartChat(detailPsi)}
                  >
                    <Text style={styles.outlineBtnText}>Enviar mensagem</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: COLORS.border }]}
                    onPress={() => setWaitlistOpen((v) => !v)}
                  >
                    <Text style={[styles.outlineBtnText, { color: COLORS.muted }]}>
                      {waitlistOpen ? 'Fechar lista de espera' : 'Não achou horário? Entrar na lista de espera'}
                    </Text>
                  </TouchableOpacity>

                  {waitlistOpen && (
                    <View style={styles.waitlistBox}>
                      <Text style={styles.sectionLabel}>Preferência de horários</Text>
                      <View style={styles.tagsWrap}>
                        {DAY_CHIPS.map((d) => {
                          const active = waitDays.includes(d.v);
                          return (
                            <TouchableOpacity
                              key={d.v}
                              style={[styles.quickChip, active && styles.quickChipActive]}
                              onPress={() =>
                                setWaitDays((prev) =>
                                  prev.includes(d.v)
                                    ? prev.filter((x) => x !== d.v)
                                    : [...prev, d.v],
                                )
                              }
                            >
                              <Text style={[styles.quickChipText, active && { color: COLORS.white }]}>
                                {d.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <View style={[styles.tagsWrap, { marginTop: 8 }]}>
                        {(
                          [
                            { v: 'ANY', label: 'Qualquer período' },
                            { v: 'MORNING', label: 'Manhã' },
                            { v: 'AFTERNOON', label: 'Tarde' },
                            { v: 'EVENING', label: 'Noite' },
                          ] as const
                        ).map((p) => (
                          <TouchableOpacity
                            key={p.v}
                            style={[styles.quickChip, waitPeriod === p.v && styles.quickChipActive]}
                            onPress={() => setWaitPeriod(p.v)}
                          >
                            <Text
                              style={[
                                styles.quickChipText,
                                waitPeriod === p.v && { color: COLORS.white },
                              ]}
                            >
                              {p.label}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <TextInput
                        style={[styles.input, { marginTop: 10 }]}
                        value={waitNote}
                        onChangeText={setWaitNote}
                        placeholder="Observação opcional (ex: prefiro após 18h)"
                        placeholderTextColor={COLORS.subtle}
                      />
                      <TouchableOpacity
                        style={[styles.primaryBtn, { marginTop: 10 }, savingWaitlist && { opacity: 0.6 }]}
                        disabled={savingWaitlist}
                        onPress={handleJoinWaitlist}
                      >
                        <Text style={styles.primaryBtnText}>
                          {savingWaitlist ? 'Enviando...' : 'Confirmar entrada na lista'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </ScrollView>
          ) : null}
        </View>
      </Modal>

      {/* MODAL: COMPARAÇÃO LADO A LADO (ATÉ 3 PSICÓLOGOS) */}
      <Modal
        visible={compareOpen}
        animationType="slide"
        onRequestClose={() => setCompareOpen(false)}
      >
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Comparar Profissionais</Text>
            <TouchableOpacity onPress={() => setCompareOpen(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={24} color={COLORS.text} />
            </TouchableOpacity>
          </View>
          <ScrollView horizontal contentContainerStyle={{ padding: 16, gap: 12 }}>
            {comparedItems.map((psi) => (
              <View key={psi.id} style={[styles.compareCol, { width: compareColWidth }, CARD_SHADOW]}>
                <Text style={styles.psiName}>{psi.name}</Text>
                <Text style={styles.psiMeta}>CRP {psi.crpNumber}</Text>
                <View style={styles.compareRow}>
                  <Text style={styles.compareKey}>Valor / Duração</Text>
                  <Text style={styles.priceText}>
                    {formatBRL(psi.sessionPriceCents)} / {psi.sessionDurationMinutes}m
                  </Text>
                </View>
                <View style={styles.compareRow}>
                  <Text style={styles.compareKey}>Acolhimento 15m</Text>
                  <Text style={styles.smallText}>
                    {psi.offersWelcomeSession
                      ? psi.welcomeSessionPriceCents === 0
                        ? 'Gratuito'
                        : formatBRL(psi.welcomeSessionPriceCents)
                      : 'Não oferece'}
                  </Text>
                </View>
                <View style={styles.compareRow}>
                  <Text style={styles.compareKey}>Modalidade</Text>
                  <Text style={styles.smallText}>{psi.modalities.join(' • ')}</Text>
                </View>
                <View style={styles.compareRow}>
                  <Text style={styles.compareKey}>Abordagens</Text>
                  <Text style={styles.smallText}>{psi.approaches.join(', ')}</Text>
                </View>
                <View style={styles.compareRow}>
                  <Text style={styles.compareKey}>Especialidades</Text>
                  <Text style={styles.smallText}>{psi.specialties.slice(0, 4).join(', ')}</Text>
                </View>
                {psi.targetAudiences && psi.targetAudiences.length > 0 && (
                  <View style={styles.compareRow}>
                    <Text style={styles.compareKey}>Públicos</Text>
                    <Text style={styles.smallText}>{psi.targetAudiences.join(', ')}</Text>
                  </View>
                )}
                {psi.languages && psi.languages.length > 0 && (
                  <View style={styles.compareRow}>
                    <Text style={styles.compareKey}>Idiomas</Text>
                    <Text style={styles.smallText}>{psi.languages.join(', ')}</Text>
                  </View>
                )}
                <TouchableOpacity
                  style={[styles.primaryBtn, { marginTop: 12 }]}
                  onPress={() => {
                    setCompareOpen(false);
                    if (isPatient) setBookingPsi(psi);
                    else openDetail(psi);
                  }}
                >
                  <Text style={styles.primaryBtnText}>{isPatient ? 'Agendar' : 'Ver perfil'}</Text>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>

      {/* MODAL: AGENDAMENTO 2 ETAPAS */}
      <MobileBookingModal
        visible={Boolean(bookingPsi)}
        psychologist={bookingPsi}
        onClose={() => setBookingPsi(null)}
        onSuccess={onBooked}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 36, gap: 12 },
  searchBarRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.text },
  filterBtn: {
    height: 44,
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  filterBtnActive: { backgroundColor: COLORS.primary },
  filterCount: { color: COLORS.white, fontSize: 12, fontWeight: '800' },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  quickChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  quickChipText: { fontSize: 12, fontWeight: '600', color: COLORS.text },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
  },
  emptyCard: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
    padding: 24,
    alignItems: 'center',
  },
  psiTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarImg: { width: 54, height: 54, borderRadius: 27, backgroundColor: COLORS.sageSoft },
  avatarFallback: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailAvatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: COLORS.sageSoft },
  detailAvatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: COLORS.white, fontSize: 17, fontWeight: '800' },
  psiName: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  psiMeta: { fontSize: 12, color: COLORS.muted, marginTop: 1 },
  psiModality: { fontSize: 11, fontWeight: '700', color: COLORS.primary, marginTop: 2 },
  favBtn: { padding: 6 },
  headline: { fontSize: 13, color: COLORS.muted, marginTop: 10, lineHeight: 18 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  approachTag: {
    backgroundColor: COLORS.sageSoft,
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  specTag: {
    backgroundColor: COLORS.sageTint,
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '600',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  psiFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSoft,
  },
  priceText: { fontSize: 16, fontWeight: '800', color: COLORS.primary },
  priceSub: { fontSize: 11, color: COLORS.muted },
  bookSmallBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  bookSmallBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  modalScreen: { flex: 1, backgroundColor: COLORS.white },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSoft,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  modalBody: { padding: 16, paddingBottom: 40 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 14, marginBottom: 6 },
  input: {
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
  },
  detailSection: { marginTop: 16, gap: 4 },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: COLORS.primary },
  smallText: { fontSize: 13, color: COLORS.muted, lineHeight: 19 },
  videoBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.sageSoft,
    borderRadius: 12,
    paddingVertical: 12,
  },
  videoBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  faqCard: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    marginTop: 6,
  },
  faqQ: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  linkText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  compareBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  compareBannerTitle: { color: COLORS.white, fontSize: 12, fontWeight: '800' },
  compareBannerSub: { color: COLORS.sageSoft, fontSize: 11 },
  compareOpenBtn: {
    backgroundColor: COLORS.white,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  compareOpenBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: '800' },
  compareSmallBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  compareSmallBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  compareSmallBtnText: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  compareCol: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    alignSelf: 'flex-start',
  },
  compareRow: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSoft,
  },
  compareKey: { fontSize: 10, fontWeight: '800', color: COLORS.primary, textTransform: 'uppercase' },
  waitlistBox: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginTop: 6,
  },
});
