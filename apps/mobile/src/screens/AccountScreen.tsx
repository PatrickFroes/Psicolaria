import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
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
import * as WebBrowser from 'expo-web-browser';
import { MOBILE_WEB_ORIGIN, mobileFetch, setBiometricLockEnabled } from '../lib/api';
import { CARD_SHADOW, COLORS } from '../theme';
import { APPROACH_OPTIONS, SPECIALTY_OPTIONS, UserMe } from '../types';

interface PatientProfileDetail {
  preferredApproaches: string[];
  mainGoals: string[];
  shareMoodWithPsychologist: boolean;
  calendarPrivacyMode: 'DISCREET' | 'STANDARD';
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  cpfForReceipts: string | null;
}

export function AccountScreen({
  user,
  biometricPref,
  onChangeBiometricPref,
  onRefreshUser,
  onLogout,
}: {
  user: UserMe;
  biometricPref: boolean;
  onChangeBiometricPref: (val: boolean) => void;
  onRefreshUser: () => Promise<void>;
  onLogout: () => void;
}) {
  const [calPrivacy, setCalPrivacy] = useState<'DISCREET' | 'STANDARD'>(
    user.googleIntegration?.privacyMode === 'STANDARD' ? 'STANDARD' : 'DISCREET',
  );

  // Campos exclusivos do Paciente
  const [cpfForReceipts, setCpfForReceipts] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [shareMood, setShareMood] = useState(true);
  const [preferredApproaches, setPreferredApproaches] = useState<string[]>([]);
  const [mainGoals, setMainGoals] = useState<string[]>([]);
  const [savingPatient, setSavingPatient] = useState(false);

  // Modal de exclusão LGPD
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (user.role !== 'PATIENT') return;
    mobileFetch<PatientProfileDetail>('/profiles/patient/me')
      .then((prof) => {
        if (!prof) return;
        setCpfForReceipts(prof.cpfForReceipts || '');
        setEmergencyName(prof.emergencyContactName || '');
        setEmergencyPhone(prof.emergencyContactPhone || '');
        setShareMood(prof.shareMoodWithPsychologist ?? true);
        setPreferredApproaches(prof.preferredApproaches || []);
        setMainGoals(prof.mainGoals || []);
        setCalPrivacy(prof.calendarPrivacyMode === 'STANDARD' ? 'STANDARD' : 'DISCREET');
      })
      .catch(() => null);
  }, [user.role]);

  function toggleChip(list: string[], value: string, setter: (v: string[]) => void) {
    if (list.includes(value)) setter(list.filter((i) => i !== value));
    else setter([...list, value]);
  }

  async function handleSavePatientPrefs() {
    const cleanCpf = cpfForReceipts.replace(/\D/g, '');
    if (cleanCpf.length > 0 && cleanCpf.length !== 11) {
      Alert.alert('CPF inválido', 'Informe exatamente 11 dígitos numéricos ou deixe em branco.');
      return;
    }
    setSavingPatient(true);
    try {
      await mobileFetch('/profiles/patient/me', {
        method: 'PATCH',
        body: JSON.stringify({
          ...(cleanCpf.length === 11 ? { cpfForReceipts: cleanCpf } : {}),
          ...(emergencyName.trim() ? { emergencyContactName: emergencyName.trim() } : {}),
          ...(emergencyPhone.trim() ? { emergencyContactPhone: emergencyPhone.trim() } : {}),
          shareMoodWithPsychologist: shareMood,
          calendarPrivacyMode: calPrivacy,
          preferredApproaches,
          mainGoals,
        }),
      });
      await onRefreshUser();
      Alert.alert('Salvo!', 'Preferências pessoais e privacidade LGPD atualizadas.');
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Verifique os dados informados.');
    } finally {
      setSavingPatient(false);
    }
  }

  async function handleConnectCalendar() {
    try {
      const res = await mobileFetch<{ url: string }>(
        '/integrations/google-calendar/connect-url?client=MOBILE',
      );
      await WebBrowser.openAuthSessionAsync(res.url, 'psicolaria://calendar/connected');
      await onRefreshUser();
    } catch (err) {
      Alert.alert(
        'Google Agenda',
        err instanceof Error
          ? err.message
          : 'A sincronização automática com o Google Agenda ainda não está ativa neste ambiente.',
      );
    }
  }

  async function handleDisconnectCalendar() {
    Alert.alert(
      'Desconectar Google Agenda',
      'Os tokens de sincronização serão revogados imediatamente. Deseja continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desconectar',
          style: 'destructive',
          onPress: async () => {
            try {
              await mobileFetch('/integrations/google-calendar/disconnect', { method: 'DELETE' });
              await onRefreshUser();
              Alert.alert('Desconectado', 'Google Agenda revogado com segurança.');
            } catch (err) {
              Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao desconectar.');
            }
          },
        },
      ],
    );
  }

  async function handleChangeCalendarPrivacy(mode: 'DISCREET' | 'STANDARD') {
    setCalPrivacy(mode);
    if (user.googleIntegration?.calendarSyncEnabled) {
      try {
        await mobileFetch('/integrations/google-calendar/privacy', {
          method: 'PATCH',
          body: JSON.stringify({ privacyMode: mode }),
        });
        await onRefreshUser();
      } catch (err) {
        Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao atualizar privacidade.');
      }
    }
  }

  async function handleShareInvite() {
    const code = user.psychologistProfile?.inviteCode;
    if (!code) return;
    await Share.share({
      message: `Olá! Para acompanhar nossas sessões e Aftercare na Psicolaria, use meu código de convite direto: ${code}`,
    });
  }

  async function handleSharePublicPage() {
    const slug = user.psychologistProfile?.slug;
    if (!slug) return;
    await Share.share({
      message: `Conheça meu perfil e agende sua sessão na Psicolaria: ${MOBILE_WEB_ORIGIN}/p/${slug}`,
    });
  }

  async function handleChangePassword() {
    if (newPassword.length < 8) {
      Alert.alert('Senha', 'A nova senha deve ter no mínimo 8 caracteres, maiúscula, minúscula e número.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      Alert.alert('Senha', 'A confirmação da nova senha não confere.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await mobileFetch<{ message?: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          ...(currentPassword ? { currentPassword } : {}),
          newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      Alert.alert('Senha alterada', res?.message || 'Sua senha foi atualizada com sucesso!');
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível alterar a senha.');
    } finally {
      setSavingPassword(false);
    }
  }

  function handleLogoutAll() {
    Alert.alert(
      'Sair de todos os dispositivos',
      'Encerra todas as sessões abertas no navegador e no aplicativo Android.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Encerrar todas',
          style: 'destructive',
          onPress: async () => {
            try {
              await mobileFetch('/auth/logout-all', { method: 'POST', body: JSON.stringify({}) });
            } catch {
              // ignora
            }
            onLogout();
          },
        },
      ],
    );
  }

  async function handleDeleteLgpd() {
    if (confirmWord.trim().toUpperCase() !== 'EXCLUIR') return;
    setDeleting(true);
    try {
      await mobileFetch('/auth/account', { method: 'DELETE' });
      setDeleteModalOpen(false);
      onLogout();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Erro ao anonimizar conta.');
      setDeleting(false);
    }
  }

  const roleLabel =
    user.role === 'PSYCHOLOGIST'
      ? 'Psicólogo(a)'
      : user.role === 'ADMIN'
        ? 'Administrador'
        : 'Paciente';

  return (
    <>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Dados da Conta */}
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Dados da Conta</Text>
          <View style={styles.infoGrid}>
            <View style={styles.infoBox}>
              <Text style={styles.infoKey}>Nome</Text>
              <Text style={styles.infoVal}>{user.name}</Text>
            </View>
            <View style={styles.infoBox}>
              <Text style={styles.infoKey}>E-mail</Text>
              <Text style={styles.infoVal}>{user.email}</Text>
            </View>
            <View style={styles.infoBox}>
              <Text style={styles.infoKey}>Nascimento</Text>
              <Text style={styles.infoVal}>
                {user.birthDate
                  ? new Date(`${user.birthDate}T12:00:00`).toLocaleDateString('pt-BR')
                  : 'Não informada'}
              </Text>
            </View>
            <View style={styles.infoBox}>
              <Text style={styles.infoKey}>Perfil</Text>
              <Text style={[styles.infoVal, { color: COLORS.primary }]}>{roleLabel}</Text>
            </View>
          </View>

          {user.role === 'PSYCHOLOGIST' && (
            <View style={{ gap: 8, marginTop: 12 }}>
              {user.psychologistProfile?.inviteCode ? (
                <TouchableOpacity style={styles.primaryBtn} onPress={handleShareInvite}>
                  <Text style={styles.primaryBtnText}>
                    Compartilhar código de convite ({user.psychologistProfile.inviteCode})
                  </Text>
                </TouchableOpacity>
              ) : null}
              {user.psychologistProfile?.slug ? (
                <TouchableOpacity style={styles.outlineBtn} onPress={handleSharePublicPage}>
                  <Text style={styles.outlineBtnText}>Compartilhar link da Página Pública</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>

        {/* Preferências exclusivas do Paciente */}
        {user.role === 'PATIENT' && (
          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.cardTitle}>Dados Pessoais, Recibos & Privacidade</Text>
            <Text style={styles.smallText}>
              CPF e telefone de emergência são protegidos com criptografia AES-256-GCM.
            </Text>

            <Text style={styles.label}>CPF para recibos / reembolso (11 dígitos)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              maxLength={14}
              value={cpfForReceipts}
              onChangeText={setCpfForReceipts}
              placeholder="Somente números"
              placeholderTextColor={COLORS.subtle}
            />

            <Text style={styles.label}>Contato de emergência (nome)</Text>
            <TextInput
              style={styles.input}
              value={emergencyName}
              onChangeText={setEmergencyName}
              placeholder="Ex: Irmã / Familiar"
              placeholderTextColor={COLORS.subtle}
            />

            <Text style={styles.label}>Telefone de emergência</Text>
            <TextInput
              style={styles.input}
              keyboardType="phone-pad"
              value={emergencyPhone}
              onChangeText={setEmergencyPhone}
              placeholder="(41) 99999-9999"
              placeholderTextColor={COLORS.subtle}
            />

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.switchTitle}>Compartilhar Diário Emocional</Text>
                <Text style={styles.smallText}>
                  Permite que seu psicólogo veja o resumo do diário antes da sessão.
                </Text>
              </View>
              <Switch
                value={shareMood}
                onValueChange={setShareMood}
                trackColor={{ true: COLORS.primary }}
              />
            </View>

            <Text style={styles.label}>Abordagens de interesse</Text>
            <View style={styles.chipsWrap}>
              {APPROACH_OPTIONS.map((ap) => {
                const active = preferredApproaches.includes(ap);
                return (
                  <TouchableOpacity
                    key={ap}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => toggleChip(preferredApproaches, ap, setPreferredApproaches)}
                  >
                    <Text style={[styles.chipText, active && { color: COLORS.white }]}>{ap}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Meus objetivos</Text>
            <View style={styles.chipsWrap}>
              {SPECIALTY_OPTIONS.map((sp) => {
                const active = mainGoals.includes(sp);
                return (
                  <TouchableOpacity
                    key={sp}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => toggleChip(mainGoals, sp, setMainGoals)}
                  >
                    <Text style={[styles.chipText, active && { color: COLORS.white }]}>{sp}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 14 }, savingPatient && { opacity: 0.6 }]}
              disabled={savingPatient}
              onPress={handleSavePatientPrefs}
            >
              <Text style={styles.primaryBtnText}>
                {savingPatient ? 'Salvando...' : 'Salvar preferências'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Google Agenda & Meet */}
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Google Agenda & Meet</Text>
          {user.googleIntegration?.calendarSyncEnabled ? (
            <View style={{ gap: 10, marginTop: 6 }}>
              <View style={styles.connectedBox}>
                <Text style={styles.connectedTitle}>
                  Conectado{user.googleIntegration.googleEmail ? ` como ${user.googleIntegration.googleEmail}` : ' ✓'}
                </Text>
                <Text style={styles.smallText}>
                  Sincronização ativa com proteção OAuth criptografada.
                </Text>
              </View>
              <Text style={styles.label}>Título exibido nos eventos da agenda</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(
                  [
                    { id: 'DISCREET', label: 'Discreto ("Compromisso")' },
                    { id: 'STANDARD', label: 'Padrão ("Sessão")' },
                  ] as const
                ).map((m) => (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.choiceBtn, calPrivacy === m.id && styles.choiceBtnActive]}
                    onPress={() => handleChangeCalendarPrivacy(m.id)}
                  >
                    <Text
                      style={[styles.choiceText, calPrivacy === m.id && { color: COLORS.white }]}
                    >
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={styles.dangerOutlineBtn} onPress={handleDisconnectCalendar}>
                <Text style={styles.dangerText}>Desconectar e revogar acesso Google</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ marginTop: 4 }}>
              <Text style={styles.smallText}>
                Conecte sua conta Google para adicionar sessões automaticamente e gerar links do
                Google Meet.
              </Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleConnectCalendar}>
                <Text style={styles.primaryBtnText}>Conectar Google Agenda</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Biometria Android */}
        <View style={[styles.card, CARD_SHADOW]}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.cardTitle}>Bloqueio por Biometria</Text>
              <Text style={styles.smallText}>
                Exige impressão digital ou PIN ao abrir o aplicativo no Android.
              </Text>
            </View>
            <Switch
              value={biometricPref}
              trackColor={{ true: COLORS.primary }}
              onValueChange={async (val) => {
                onChangeBiometricPref(val);
                await setBiometricLockEnabled(val);
              }}
            />
          </View>
        </View>

        {/* Alterar Senha */}
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Alterar minha senha</Text>
          <Text style={styles.label}>Senha atual (deixe vazio se entrou só com Google)</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="••••••••"
            placeholderTextColor={COLORS.subtle}
          />
          <Text style={styles.label}>Nova senha (mín. 8 chars, Aa + número)</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Nova senha segura"
            placeholderTextColor={COLORS.subtle}
          />
          <Text style={styles.label}>Confirmar nova senha</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={confirmNewPassword}
            onChangeText={setConfirmNewPassword}
            placeholder="Repita a nova senha"
            placeholderTextColor={COLORS.subtle}
          />
          <TouchableOpacity
            style={[styles.primaryBtn, savingPassword && { opacity: 0.6 }]}
            disabled={savingPassword}
            onPress={handleChangePassword}
          >
            <Text style={styles.primaryBtnText}>
              {savingPassword ? 'Atualizando...' : 'Atualizar senha'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Segurança & Direitos LGPD */}
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Segurança & Direitos LGPD</Text>
          <TouchableOpacity style={styles.outlineBtn} onPress={handleLogoutAll}>
            <Text style={styles.outlineBtnText}>Sair de todos os dispositivos</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.dangerOutlineBtn}
            onPress={() => {
              setConfirmWord('');
              setDeleteModalOpen(true);
            }}
          >
            <Text style={styles.dangerText}>Anonimizar / excluir minha conta (LGPD)</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
            <Ionicons name="log-out-outline" size={16} color={COLORS.danger} />
            <Text style={styles.dangerText}>Sair neste aparelho</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Modal de confirmação LGPD */}
      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.cardTitle}>Confirmar anonimização (LGPD)</Text>
            <Text style={styles.smallText}>
              Esta ação desconectará todos os seus dispositivos, revogará o Google Agenda e
              anonimizará seus dados de acesso.
            </Text>
            <Text style={styles.label}>Digite EXCLUIR para confirmar:</Text>
            <TextInput
              style={styles.input}
              autoCapitalize="characters"
              value={confirmWord}
              onChangeText={setConfirmWord}
              placeholder="EXCLUIR"
              placeholderTextColor={COLORS.subtle}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <TouchableOpacity
                style={[styles.outlineBtn, { flex: 1, marginTop: 0 }]}
                onPress={() => setDeleteModalOpen(false)}
              >
                <Text style={styles.outlineBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.dangerSolidBtn,
                  { flex: 1 },
                  (deleting || confirmWord.trim().toUpperCase() !== 'EXCLUIR') && { opacity: 0.45 },
                ]}
                disabled={deleting || confirmWord.trim().toUpperCase() !== 'EXCLUIR'}
                onPress={handleDeleteLgpd}
              >
                <Text style={styles.primaryBtnText}>
                  {deleting ? 'Processando...' : 'Confirmar exclusão'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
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
  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginBottom: 4 },
  smallText: { fontSize: 12, color: COLORS.muted, lineHeight: 18 },
  infoGrid: { gap: 8, marginTop: 8 },
  infoBox: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    padding: 10,
  },
  infoKey: { fontSize: 10, fontWeight: '800', color: COLORS.muted, textTransform: 'uppercase' },
  infoVal: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginTop: 2 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 10, marginBottom: 4 },
  input: {
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  switchTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text },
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
  connectedBox: {
    backgroundColor: COLORS.successSoft,
    borderRadius: 10,
    padding: 12,
  },
  connectedTitle: { fontSize: 13, fontWeight: '800', color: COLORS.success },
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
  choiceText: { fontSize: 11, fontWeight: '700', color: COLORS.text },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 8,
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  dangerOutlineBtn: {
    borderWidth: 1,
    borderColor: '#E5B4B4',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 8,
  },
  dangerSolidBtn: {
    backgroundColor: COLORS.danger,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#E5B4B4',
    borderRadius: 12,
    paddingVertical: 11,
    marginTop: 8,
  },
  dangerText: { fontSize: 13, fontWeight: '700', color: COLORS.danger },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 36, 32, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalBox: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 18,
    gap: 6,
  },
});
