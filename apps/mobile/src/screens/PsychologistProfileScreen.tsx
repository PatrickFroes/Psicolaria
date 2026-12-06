import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  MOBILE_WEB_ORIGIN,
  mobileFetch,
  mobileUploadMultipart,
  resolveMediaUrl,
} from '../lib/api';
import { CARD_SHADOW, COLORS, centsToInput, inputToCents } from '../theme';
import {
  APPROACH_OPTIONS,
  AUDIENCE_OPTIONS,
  FullPsychologistProfile,
  LANGUAGE_OPTIONS,
  SPECIALTY_OPTIONS,
} from '../types';

export function PsychologistProfileScreen({
  profile,
  refreshing,
  onReload,
}: {
  profile: FullPsychologistProfile | null;
  refreshing: boolean;
  onReload: () => Promise<void>;
}) {
  const [crpNumber, setCrpNumber] = useState('');
  const [pronouns, setPronouns] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [education, setEducation] = useState('');
  const [city, setCity] = useState('');
  const [stateUf, setStateUf] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [introVideoUrl, setIntroVideoUrl] = useState('');
  const [defaultMeetingUrl, setDefaultMeetingUrl] = useState('');
  const [responseHoursText, setResponseHoursText] = useState('Seg a Sex, das 9h às 19h');
  const [modalities, setModalities] = useState<('ONLINE' | 'IN_PERSON')[]>(['ONLINE']);
  const [priceInput, setPriceInput] = useState('180,00');
  const [duration, setDuration] = useState('50');
  const [cancelHours, setCancelHours] = useState('24');
  const [offersWelcome, setOffersWelcome] = useState(true);
  const [welcomePriceInput, setWelcomePriceInput] = useState('0,00');
  const [approaches, setApproaches] = useState<string[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [audiences, setAudiences] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>(['Português']);
  const [customApproach, setCustomApproach] = useState('');
  const [customSpecialty, setCustomSpecialty] = useState('');
  const [customAudience, setCustomAudience] = useState('');
  const [customLanguage, setCustomLanguage] = useState('');
  const [firstSessionGuide, setFirstSessionGuide] = useState('');
  const [faqs, setFaqs] = useState<Array<{ question: string; answer: string }>>([]);
  const [taxRegime, setTaxRegime] = useState<'PF_RECEITA_SAUDE' | 'PJ_NFSE'>('PF_RECEITA_SAUDE');
  const [clinicLegalName, setClinicLegalName] = useState('');
  const [cnpjOrCpf, setCnpjOrCpf] = useState('');
  const [calendarPrivacyMode, setCalendarPrivacyMode] = useState<'DISCREET' | 'STANDARD'>('STANDARD');

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setCrpNumber(profile.crpNumber || '');
    setPronouns(profile.pronouns || '');
    setHeadline(profile.headline || '');
    setBio(profile.bio || '');
    setEducation(profile.education || '');
    setCity(profile.city || '');
    setStateUf(profile.state || '');
    setClinicAddress(profile.clinicAddress || '');
    setAvatarUrl(profile.avatarUrl || '');
    setIntroVideoUrl(profile.introVideoUrl || '');
    setDefaultMeetingUrl(profile.defaultMeetingUrl || '');
    setResponseHoursText(profile.responseHoursText || 'Seg a Sex, das 9h às 19h');
    setModalities(profile.modalities?.length ? profile.modalities : ['ONLINE']);
    setPriceInput(centsToInput(profile.sessionPriceCents));
    setDuration(String(profile.sessionDurationMinutes || 50));
    setCancelHours(String(profile.cancellationPolicyHours || 24));
    setOffersWelcome(Boolean(profile.offersWelcomeSession));
    setWelcomePriceInput(centsToInput(profile.welcomeSessionPriceCents || 0));
    setApproaches(profile.approaches || []);
    setSpecialties(profile.specialties || []);
    setAudiences(profile.targetAudiences || []);
    setLanguages(profile.languages?.length ? profile.languages : ['Português']);
    setFirstSessionGuide(profile.firstSessionGuide || '');
    setFaqs(Array.isArray(profile.customFaqs) ? profile.customFaqs : []);
    setTaxRegime(profile.taxRegime || 'PF_RECEITA_SAUDE');
    setClinicLegalName(profile.clinicLegalName || '');
    setCnpjOrCpf(profile.cnpjOrCpf || '');
    setCalendarPrivacyMode(profile.calendarPrivacyMode === 'DISCREET' ? 'DISCREET' : 'STANDARD');
  }, [profile]);

  function toggleTag(list: string[], value: string, setter: (v: string[]) => void, min = 0) {
    if (list.includes(value)) {
      if (list.length <= min) return;
      setter(list.filter((i) => i !== value));
    } else {
      setter([...list, value]);
    }
  }

  function addCustom(
    raw: string,
    list: string[],
    setter: (v: string[]) => void,
    clear: () => void,
    max: number,
  ) {
    const clean = raw.trim();
    if (clean.length < 2 || list.length >= max) return;
    if (!list.some((i) => i.toLowerCase() === clean.toLowerCase())) {
      setter([...list, clean]);
    }
    clear();
  }

  async function handlePickAvatar() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permissão', 'Autorize o acesso à galeria para enviar sua foto.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setUploadingAvatar(true);
    try {
      const form = new FormData();
      form.append('file', {
        uri: asset.uri,
        name: asset.fileName || 'avatar.jpg',
        type: asset.mimeType || 'image/jpeg',
      } as unknown as Blob);
      const uploaded = await mobileUploadMultipart<{ avatarUrl: string }>(
        '/profiles/psychologist/me/avatar',
        form,
      );
      setAvatarUrl(uploaded.avatarUrl);
      Alert.alert('Foto atualizada!', 'Sua foto de perfil foi enviada e salva.');
      await onReload();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Envie JPG, PNG ou WebP (máx. 5 MB).');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handlePickVideo() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permissão', 'Autorize o acesso à galeria para enviar seu vídeo.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      quality: 0.8,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setUploadingVideo(true);
    try {
      const form = new FormData();
      form.append('file', {
        uri: asset.uri,
        name: asset.fileName || 'intro.mp4',
        type: asset.mimeType || 'video/mp4',
      } as unknown as Blob);
      const uploaded = await mobileUploadMultipart<{ introVideoUrl: string }>(
        '/profiles/psychologist/me/intro-video',
        form,
      );
      setIntroVideoUrl(uploaded.introVideoUrl);
      Alert.alert('Vídeo salvo!', 'Seu vídeo de apresentação já está no perfil público.');
      await onReload();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Envie MP4 ou WebM (máx. 40 MB).');
    } finally {
      setUploadingVideo(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const cleanFaqs = faqs
        .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
        .filter((f) => f.question.length >= 3 && f.answer.length >= 3);

      await mobileFetch('/profiles/psychologist/me', {
        method: 'PATCH',
        body: JSON.stringify({
          ...(crpNumber.trim() ? { crpNumber: crpNumber.trim() } : {}),
          pronouns: pronouns.trim(),
          headline: headline.trim() || undefined,
          bio: bio.trim() || undefined,
          education: education.trim() || undefined,
          city: city.trim() || undefined,
          state: stateUf.trim().toUpperCase() || undefined,
          clinicAddress: clinicAddress.trim(),
          avatarUrl: avatarUrl.trim(),
          introVideoUrl: introVideoUrl.trim(),
          defaultMeetingUrl: defaultMeetingUrl.trim(),
          responseHoursText: responseHoursText.trim() || undefined,
          modalities,
          sessionPriceCents: inputToCents(priceInput),
          sessionDurationMinutes: Number(duration) || 50,
          cancellationPolicyHours: Number(cancelHours) || 24,
          offersWelcomeSession: offersWelcome,
          welcomeSessionPriceCents: inputToCents(welcomePriceInput),
          approaches: approaches.length ? approaches : ['TCC'],
          specialties: specialties.length ? specialties : ['Ansiedade e Estresse'],
          targetAudiences: audiences,
          languages: languages.length ? languages : ['Português'],
          firstSessionGuide: firstSessionGuide.trim(),
          customFaqs: cleanFaqs,
          taxRegime,
          clinicLegalName: clinicLegalName.trim() || undefined,
          cnpjOrCpf: cnpjOrCpf.trim() || undefined,
          calendarPrivacyMode,
        }),
      });
      Alert.alert('Perfil salvo!', 'Suas informações e valores já estão atualizados na busca pública.');
      await onReload();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Verifique os campos preenchidos.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSharePublicLink() {
    if (!profile?.slug) return;
    await Share.share({
      message: `Conheça meu perfil profissional na Psicolaria: ${MOBILE_WEB_ORIGIN}/p/${profile.slug}`,
    });
  }

  const resolvedAvatar = resolveMediaUrl(avatarUrl);

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onReload} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Foto, Vídeo & Página Pública */}
      <View style={[styles.card, CARD_SHADOW]}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Identidade & Mídia</Text>
          {profile?.crpStatus ? (
            <Text style={styles.pill}>
              CRP:{' '}
              {profile.crpStatus === 'VERIFIED'
                ? 'Verificado'
                : profile.crpStatus === 'PENDING'
                  ? 'Em análise'
                  : profile.crpStatus === 'REJECTED'
                    ? 'Rejeitado'
                    : 'Pendente'}
            </Text>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10 }}>
          {resolvedAvatar ? (
            <Image source={{ uri: resolvedAvatar }} style={styles.avatarPreview} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Ionicons name="person-outline" size={28} color={COLORS.primary} />
            </View>
          )}
          <View style={{ flex: 1, gap: 6 }}>
            <TouchableOpacity
              style={styles.smallPrimaryBtn}
              disabled={uploadingAvatar}
              onPress={handlePickAvatar}
            >
              <Text style={styles.smallPrimaryBtnText}>
                {uploadingAvatar ? 'Enviando foto...' : 'Enviar foto da galeria'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.smallOutlineBtn}
              disabled={uploadingVideo}
              onPress={handlePickVideo}
            >
              <Text style={styles.smallOutlineBtnText}>
                {uploadingVideo
                  ? 'Enviando vídeo...'
                  : introVideoUrl
                    ? 'Trocar vídeo de apresentação'
                    : 'Enviar vídeo de apresentação'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {profile?.slug && profile?.crpStatus === 'VERIFIED' ? (
          <TouchableOpacity style={[styles.outlineBtn, { marginTop: 12 }]} onPress={handleSharePublicLink}>
            <Text style={styles.outlineBtnText}>Compartilhar Página Pública (/p/{profile.slug})</Text>
          </TouchableOpacity>
        ) : null}

        <Text style={[styles.label, { marginTop: 12 }]}>
          Link padrão da sala online (Meet, Zoom, Teams)
        </Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          keyboardType="url"
          value={defaultMeetingUrl}
          onChangeText={setDefaultMeetingUrl}
          placeholder="https://meet.google.com/abc-defg-hij"
          placeholderTextColor={COLORS.subtle}
        />
      </View>

      {/* Valores, Duração & Modalidades */}
      <View style={[styles.card, CARD_SHADOW]}>
        <Text style={styles.cardTitle}>Honorários & Modalidades</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Valor da sessão (R$)</Text>
            <TextInput style={styles.input} value={priceInput} onChangeText={setPriceInput} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Duração (min)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={duration}
              onChangeText={setDuration}
            />
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Cancelamento (h)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={cancelHours}
              onChangeText={setCancelHours}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Valor Acolhimento 15m</Text>
            <TextInput
              style={styles.input}
              value={welcomePriceInput}
              onChangeText={setWelcomePriceInput}
            />
          </View>
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.labelInline}>Oferecer Acolhimento 15 min</Text>
          <Switch
            value={offersWelcome}
            onValueChange={setOffersWelcome}
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <Text style={styles.label}>Modalidades atendidas</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['ONLINE', 'IN_PERSON'] as const).map((m) => {
            const active = modalities.includes(m);
            return (
              <TouchableOpacity
                key={m}
                style={[styles.choiceBtn, active && styles.choiceBtnActive]}
                onPress={() => toggleTag(modalities, m, setModalities as (v: string[]) => void, 1)}
              >
                <Text style={[styles.choiceText, active && { color: COLORS.white }]}>
                  {m === 'ONLINE' ? 'Online' : 'Presencial'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Apresentação Clínica */}
      <View style={[styles.card, CARD_SHADOW]}>
        <Text style={styles.cardTitle}>Apresentação Profissional</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>CRP (XX/XXXXX)</Text>
            <TextInput style={styles.input} value={crpNumber} onChangeText={setCrpNumber} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Pronomes</Text>
            <TextInput
              style={styles.input}
              value={pronouns}
              onChangeText={setPronouns}
              placeholder="Ex: ela/dela"
            />
          </View>
        </View>
        <Text style={styles.label}>Título / Headline</Text>
        <TextInput style={styles.input} value={headline} onChangeText={setHeadline} />
        <Text style={styles.label}>Biografia</Text>
        <TextInput
          style={[styles.input, { minHeight: 90 }]}
          multiline
          textAlignVertical="top"
          value={bio}
          onChangeText={setBio}
        />
        <Text style={styles.label}>Formação acadêmica</Text>
        <TextInput style={styles.input} value={education} onChangeText={setEducation} />
        <Text style={styles.label}>Horário de resposta no chat</Text>
        <TextInput
          style={styles.input}
          value={responseHoursText}
          onChangeText={setResponseHoursText}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 2 }}>
            <Text style={styles.label}>Cidade</Text>
            <TextInput style={styles.input} value={city} onChangeText={setCity} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>UF</Text>
            <TextInput style={styles.input} maxLength={2} value={stateUf} onChangeText={setStateUf} />
          </View>
        </View>
        <Text style={styles.label}>Endereço do consultório (Presencial)</Text>
        <TextInput style={styles.input} value={clinicAddress} onChangeText={setClinicAddress} />
      </View>

      {/* Abordagens, Especialidades, Públicos e Idiomas (100% livres + sugestões) */}
      <View style={[styles.card, CARD_SHADOW]}>
        <Text style={styles.cardTitle}>Abordagens, Temas, Públicos & Idiomas</Text>

        <Text style={styles.label}>Abordagens</Text>
        <View style={styles.chipsWrap}>
          {Array.from(new Set([...APPROACH_OPTIONS, ...approaches])).map((ap) => {
            const active = approaches.includes(ap);
            return (
              <TouchableOpacity
                key={ap}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => toggleTag(approaches, ap, setApproaches, 1)}
              >
                <Text style={[styles.chipText, active && { color: COLORS.white }]}>{ap}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.addRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={customApproach}
            onChangeText={setCustomApproach}
            placeholder="Adicionar outra abordagem..."
          />
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() =>
              addCustom(customApproach, approaches, setApproaches, () => setCustomApproach(''), 8)
            }
          >
            <Text style={styles.addBtnText}>+</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.label}>Especialidades / Temas</Text>
        <View style={styles.chipsWrap}>
          {Array.from(new Set([...SPECIALTY_OPTIONS, ...specialties])).map((sp) => {
            const active = specialties.includes(sp);
            return (
              <TouchableOpacity
                key={sp}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => toggleTag(specialties, sp, setSpecialties, 1)}
              >
                <Text style={[styles.chipText, active && { color: COLORS.white }]}>{sp}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.addRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={customSpecialty}
            onChangeText={setCustomSpecialty}
            placeholder="Adicionar outra especialidade..."
          />
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() =>
              addCustom(customSpecialty, specialties, setSpecialties, () => setCustomSpecialty(''), 15)
            }
          >
            <Text style={styles.addBtnText}>+</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.label}>Públicos atendidos</Text>
        <View style={styles.chipsWrap}>
          {Array.from(new Set([...AUDIENCE_OPTIONS, ...audiences])).map((a) => {
            const active = audiences.includes(a);
            return (
              <TouchableOpacity
                key={a}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => toggleTag(audiences, a, setAudiences, 0)}
              >
                <Text style={[styles.chipText, active && { color: COLORS.white }]}>{a}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.addRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={customAudience}
            onChangeText={setCustomAudience}
            placeholder="Adicionar outro público..."
          />
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() =>
              addCustom(customAudience, audiences, setAudiences, () => setCustomAudience(''), 10)
            }
          >
            <Text style={styles.addBtnText}>+</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.label}>Idiomas</Text>
        <View style={styles.chipsWrap}>
          {Array.from(new Set([...LANGUAGE_OPTIONS, ...languages])).map((l) => {
            const active = languages.includes(l);
            return (
              <TouchableOpacity
                key={l}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => toggleTag(languages, l, setLanguages, 1)}
              >
                <Text style={[styles.chipText, active && { color: COLORS.white }]}>{l}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.addRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={customLanguage}
            onChangeText={setCustomLanguage}
            placeholder="Adicionar outro idioma..."
          />
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() =>
              addCustom(customLanguage, languages, setLanguages, () => setCustomLanguage(''), 6)
            }
          >
            <Text style={styles.addBtnText}>+</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Guia da 1ª Sessão & FAQs */}
      <View style={[styles.card, CARD_SHADOW]}>
        <Text style={styles.cardTitle}>Primeira Sessão & Perguntas Frequentes</Text>
        <Text style={styles.label}>Como funciona minha primeira sessão</Text>
        <TextInput
          style={[styles.input, { minHeight: 80 }]}
          multiline
          textAlignVertical="top"
          value={firstSessionGuide}
          onChangeText={setFirstSessionGuide}
          placeholder="Explique o que o paciente pode esperar..."
        />

        <View style={[styles.rowBetween, { marginTop: 12 }]}>
          <Text style={styles.label}>FAQs ({faqs.length}/8)</Text>
          {faqs.length < 8 && (
            <TouchableOpacity onPress={() => setFaqs((p) => [...p, { question: '', answer: '' }])}>
              <Text style={styles.linkText}>+ Adicionar pergunta</Text>
            </TouchableOpacity>
          )}
        </View>
        {faqs.map((faq, idx) => (
          <View key={idx} style={styles.faqBox}>
            <View style={styles.rowBetween}>
              <Text style={styles.smallText}>Pergunta {idx + 1}</Text>
              <TouchableOpacity onPress={() => setFaqs((p) => p.filter((_, i) => i !== idx))}>
                <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              value={faq.question}
              onChangeText={(v) =>
                setFaqs((p) => p.map((item, i) => (i === idx ? { ...item, question: v } : item)))
              }
              placeholder="Pergunta..."
            />
            <TextInput
              style={[styles.input, { minHeight: 54, marginTop: 6 }]}
              multiline
              value={faq.answer}
              onChangeText={(v) =>
                setFaqs((p) => p.map((item, i) => (i === idx ? { ...item, answer: v } : item)))
              }
              placeholder="Resposta..."
            />
          </View>
        ))}
      </View>

      {/* Dados Fiscais & Privacidade */}
      <View style={[styles.card, CARD_SHADOW]}>
        <Text style={styles.cardTitle}>Dados Fiscais & Agenda</Text>
        <Text style={styles.label}>Regime fiscal</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              { id: 'PF_RECEITA_SAUDE', label: 'PF (Receita Saúde)' },
              { id: 'PJ_NFSE', label: 'PJ (CNPJ)' },
            ] as const
          ).map((r) => (
            <TouchableOpacity
              key={r.id}
              style={[styles.choiceBtn, taxRegime === r.id && styles.choiceBtnActive]}
              onPress={() => setTaxRegime(r.id)}
            >
              <Text style={[styles.choiceText, taxRegime === r.id && { color: COLORS.white }]}>
                {r.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.label}>Nome profissional / Razão social</Text>
        <TextInput style={styles.input} value={clinicLegalName} onChangeText={setClinicLegalName} />
        <Text style={styles.label}>CPF ou CNPJ</Text>
        <TextInput style={styles.input} value={cnpjOrCpf} onChangeText={setCnpjOrCpf} />
        <Text style={styles.label}>Privacidade na Google Agenda</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              { id: 'STANDARD', label: 'Padrão' },
              { id: 'DISCREET', label: 'Discreto' },
            ] as const
          ).map((m) => (
            <TouchableOpacity
              key={m.id}
              style={[styles.choiceBtn, calendarPrivacyMode === m.id && styles.choiceBtnActive]}
              onPress={() => setCalendarPrivacyMode(m.id)}
            >
              <Text
                style={[styles.choiceText, calendarPrivacyMode === m.id && { color: COLORS.white }]}
              >
                {m.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          style={[styles.primaryBtn, { marginTop: 16 }, saving && { opacity: 0.6 }]}
          disabled={saving}
          onPress={handleSave}
        >
          <Text style={styles.primaryBtnText}>
            {saving ? 'Salvando perfil...' : 'Salvar todas as alterações do perfil'}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 36, gap: 12 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  smallText: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  pill: {
    backgroundColor: COLORS.sageSoft,
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  avatarPreview: { width: 68, height: 68, borderRadius: 34, backgroundColor: COLORS.sageSoft },
  avatarPlaceholder: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.sageSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallPrimaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  smallPrimaryBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  smallOutlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  smallOutlineBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 10, marginBottom: 4 },
  labelInline: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  input: {
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.text,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  choiceBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    backgroundColor: COLORS.bgSoft,
  },
  choiceBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  choiceText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSoft,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  addRow: { flexDirection: 'row', gap: 6, marginTop: 6 },
  addBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addBtnText: { color: COLORS.white, fontSize: 18, fontWeight: '800' },
  linkText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  faqBox: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    padding: 10,
    marginTop: 8,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
});
