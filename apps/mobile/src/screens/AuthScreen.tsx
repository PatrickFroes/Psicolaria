import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import {
  MOBILE_API_URL,
  mobileFetch,
  saveSecureRefreshToken,
  setMobileAccessToken,
} from '../lib/api';
import { CARD_SHADOW, COLORS } from '../theme';
import { UserMe } from '../types';

export function AuthScreen({
  onAuthenticated,
  onExploreGuest,
}: {
  onAuthenticated: (user: UserMe) => void;
  onExploreGuest?: () => void;
}) {
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [role, setRole] = useState<'PATIENT' | 'PSYCHOLOGIST'>('PATIENT');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [password, setPassword] = useState('');
  const [crpNumber, setCrpNumber] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const showDemoQuickAccess = process.env.EXPO_PUBLIC_ENABLE_DEMO_LOGIN === 'true';

  useEffect(() => {
    mobileFetch<{ configured: boolean }>('/auth/google/status')
      .then((res) => setGoogleConfigured(Boolean(res?.configured)))
      .catch(() => setGoogleConfigured(false));
  }, []);

  async function doLogin(targetEmail: string, targetPassword: string) {
    setBusy(true);
    try {
      const res = await mobileFetch<{ accessToken: string; refreshToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail.trim(), password: targetPassword }),
      });
      setMobileAccessToken(res.accessToken);
      await saveSecureRefreshToken(res.refreshToken);
      const me = await mobileFetch<UserMe>('/auth/me');
      onAuthenticated(me);
    } catch (err) {
      Alert.alert(
        'Não foi possível entrar',
        `${err instanceof Error ? err.message : 'Verifique suas credenciais.'}\n\nServidor: ${MOBILE_API_URL}`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function doRegister() {
    if (!acceptedTerms) {
      Alert.alert('Termos', 'Aceite os Termos de Uso e Política de Privacidade para continuar.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate.trim())) {
      Alert.alert('Data de nascimento', 'Informe sua data de nascimento no formato AAAA-MM-DD (ex: 1996-06-14).');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        email: email.trim(),
        birthDate: birthDate.trim(),
        password,
        role,
        acceptedTerms: true,
      };
      if (role === 'PSYCHOLOGIST' && crpNumber.trim()) {
        payload.crpNumber = crpNumber.trim();
      }
      if (role === 'PATIENT' && inviteCode.trim()) {
        payload.inviteCode = inviteCode.trim().toUpperCase();
      }

      const res = await mobileFetch<{ accessToken: string; refreshToken: string }>(
        '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      setMobileAccessToken(res.accessToken);
      await saveSecureRefreshToken(res.refreshToken);
      const me = await mobileFetch<UserMe>('/auth/me');
      onAuthenticated(me);
    } catch (err) {
      Alert.alert('Erro no cadastro', err instanceof Error ? err.message : 'Verifique os campos.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleOAuth() {
    try {
      const res = await mobileFetch<{ url: string }>(`/auth/google/url?client=MOBILE&role=${role}`);
      await WebBrowser.openAuthSessionAsync(res.url, 'psicolaria://auth/callback');
    } catch (err) {
      Alert.alert(
        'Google OAuth',
        err instanceof Error
          ? err.message
          : 'O login com Google ainda não foi ativado neste ambiente.',
      );
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: COLORS.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandBox}>
          <View style={styles.logoMark}>
            <Text style={styles.logoMarkText}>P</Text>
          </View>
          <Text style={styles.brandTitle}>Psicolaria</Text>
          <Text style={styles.subtitle}>
            Atendimento psicológico sob medida, busca transparente e Aftercare contínuo.
          </Text>
        </View>

        <View style={styles.segmentRow}>
          <TouchableOpacity
            style={[styles.segmentBtn, authMode === 'LOGIN' && styles.segmentActive]}
            onPress={() => setAuthMode('LOGIN')}
          >
            <Text style={[styles.segmentText, authMode === 'LOGIN' && { color: COLORS.white }]}>
              Entrar
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segmentBtn, authMode === 'REGISTER' && styles.segmentActive]}
            onPress={() => setAuthMode('REGISTER')}
          >
            <Text style={[styles.segmentText, authMode === 'REGISTER' && { color: COLORS.white }]}>
              Criar Conta
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.card, CARD_SHADOW]}>
          {authMode === 'REGISTER' && (
            <>
              <View style={styles.segmentRow}>
                <TouchableOpacity
                  style={[styles.segmentBtn, role === 'PATIENT' && styles.segmentActive]}
                  onPress={() => setRole('PATIENT')}
                >
                  <Text style={[styles.segmentText, role === 'PATIENT' && { color: COLORS.white }]}>
                    Paciente
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segmentBtn, role === 'PSYCHOLOGIST' && styles.segmentActive]}
                  onPress={() => setRole('PSYCHOLOGIST')}
                >
                  <Text
                    style={[styles.segmentText, role === 'PSYCHOLOGIST' && { color: COLORS.white }]}
                  >
                    Psicólogo(a)
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Nome completo</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Seu nome completo"
                placeholderTextColor={COLORS.subtle}
              />

              <Text style={styles.label}>Data de nascimento (AAAA-MM-DD)</Text>
              <TextInput
                style={styles.input}
                value={birthDate}
                onChangeText={setBirthDate}
                placeholder="1996-06-14"
                placeholderTextColor={COLORS.subtle}
              />
            </>
          )}

          <Text style={styles.label}>E-mail</Text>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            placeholder="voce@email.com"
            placeholderTextColor={COLORS.subtle}
          />

          <Text style={styles.label}>Senha</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            placeholder={
              authMode === 'REGISTER' ? 'Mín. 8 caracteres, Aa + número' : '••••••••'
            }
            placeholderTextColor={COLORS.subtle}
          />

          {authMode === 'REGISTER' && (
            <>
              {role === 'PSYCHOLOGIST' ? (
                <>
                  <Text style={styles.label}>CRP (opcional agora)</Text>
                  <TextInput
                    style={styles.input}
                    value={crpNumber}
                    onChangeText={setCrpNumber}
                    placeholder="Ex: 08/12345"
                    placeholderTextColor={COLORS.subtle}
                  />
                </>
              ) : (
                <>
                  <Text style={styles.label}>Código do seu psicólogo (opcional)</Text>
                  <TextInput
                    style={styles.input}
                    autoCapitalize="characters"
                    value={inviteCode}
                    onChangeText={setInviteCode}
                    placeholder="Ex: PSI-DRAANA"
                    placeholderTextColor={COLORS.subtle}
                  />
                </>
              )}
              <View style={styles.switchRow}>
                <Switch
                  value={acceptedTerms}
                  onValueChange={setAcceptedTerms}
                  trackColor={{ true: COLORS.primary }}
                />
                <TouchableOpacity
                  style={{ flex: 1 }}
                  onPress={() =>
                    Alert.alert(
                      'Termos de Uso & Privacidade (LGPD)',
                      'Versão Beta Fechado: seus dados sensíveis de saúde, mensagens e Aftercare são criptografados (AES-256-GCM) e restritos ao vínculo entre você e seu psicólogo.\n\nA Psicolaria não substitui atendimento de emergência — em crise imediata, ligue 188 (CVV) ou 192 (SAMU). Você pode excluir/anonimizar sua conta a qualquer momento em Minha Conta.',
                    )
                  }
                >
                  <Text style={[styles.smallText, { textDecorationLine: 'underline' }]}>
                    Li e aceito os Termos de Uso e Política LGPD (toque para ler)
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          <TouchableOpacity
            style={[styles.primaryBtn, busy && { opacity: 0.6 }]}
            disabled={busy}
            onPress={() => (authMode === 'LOGIN' ? doLogin(email, password) : doRegister())}
          >
            <Text style={styles.primaryBtnText}>
              {busy
                ? 'Conectando...'
                : authMode === 'LOGIN'
                  ? 'Entrar na Psicolaria'
                  : 'Criar conta gratuita'}
            </Text>
          </TouchableOpacity>

          {googleConfigured && (
            <TouchableOpacity style={styles.outlineBtn} onPress={handleGoogleOAuth}>
              <Text style={styles.outlineBtnText}>Continuar com Google</Text>
            </TouchableOpacity>
          )}

          {onExploreGuest && (
            <TouchableOpacity
              style={[styles.outlineBtn, { borderColor: COLORS.border, marginTop: 8 }]}
              onPress={onExploreGuest}
            >
              <Text style={[styles.outlineBtnText, { color: COLORS.muted }]}>
                Explorar psicólogos antes de entrar
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {showDemoQuickAccess && (
          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.demoHeading}>Contas de demonstração (local)</Text>
            <TouchableOpacity
              style={styles.demoBtn}
              disabled={busy}
              onPress={() => doLogin('mariana@paciente.com', 'Paciente@123')}
            >
              <Text style={styles.demoBtnText}>Paciente 1 — Mariana Oliveira</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.demoBtn}
              disabled={busy}
              onPress={() => doLogin('bruno@paciente.com', 'Paciente@123')}
            >
              <Text style={styles.demoBtnText}>Paciente 2 — Bruno Almeida</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.demoBtn, { backgroundColor: COLORS.accentSoft }]}
              disabled={busy}
              onPress={() => doLogin('ana.mendes@psicolaria.com.br', 'Psicologo@123')}
            >
              <Text style={[styles.demoBtnText, { color: '#7A4B12' }]}>
                Psicóloga — Dra. Ana Clara Mendes
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, paddingBottom: 40 },
  brandBox: { alignItems: 'center', marginTop: 14, marginBottom: 20 },
  logoMark: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  logoMarkText: { color: COLORS.white, fontSize: 24, fontWeight: '800' },
  brandTitle: { fontSize: 28, fontWeight: '800', color: COLORS.primary },
  subtitle: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 19,
  },
  segmentRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#EAE6DF',
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: COLORS.primary },
  segmentText: { fontSize: 13, fontWeight: '700', color: COLORS.muted },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 8, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bgSoft,
    marginBottom: 6,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 },
  smallText: { fontSize: 12, color: COLORS.muted },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10,
  },
  primaryBtnText: { color: COLORS.white, fontWeight: '700', fontSize: 14 },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  outlineBtnText: { color: COLORS.primary, fontWeight: '700', fontSize: 13 },
  demoHeading: { fontSize: 13, fontWeight: '800', color: COLORS.text, marginBottom: 6 },
  demoBtn: {
    backgroundColor: COLORS.sageSoft,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  demoBtnText: { color: COLORS.primary, fontWeight: '700', fontSize: 13, textAlign: 'center' },
});
