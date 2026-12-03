import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as LocalAuthentication from 'expo-local-authentication';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  clearSecureTokens,
  isBiometricLockEnabled,
  mobileFetch,
} from './src/lib/api';
import { AccountScreen } from './src/screens/AccountScreen';
import { AdminScreen } from './src/screens/AdminScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { ExploreScreen } from './src/screens/ExploreScreen';
import { PatientAftercareScreen } from './src/screens/PatientAftercareScreen';
import { PatientDocsScreen } from './src/screens/PatientDocsScreen';
import { PatientSessionsScreen } from './src/screens/PatientSessionsScreen';
import { PsychologistAvailabilityScreen } from './src/screens/PsychologistAvailabilityScreen';
import { PsychologistFinanceScreen } from './src/screens/PsychologistFinanceScreen';
import {
  PsychologistAgendaScreen,
  PsychologistPatientsScreen,
} from './src/screens/PsychologistHomeScreen';
import { PsychologistProfileScreen } from './src/screens/PsychologistProfileScreen';
import { PsychologistTemplatesScreen } from './src/screens/PsychologistTemplatesScreen';
import { SupportScreen } from './src/screens/SupportScreen';
import { COLORS, getAvatarColor, getInitials } from './src/theme';
import {
  AftercareTaskItem,
  ContractItem,
  CrisisPlanData,
  FullPsychologistProfile,
  LinkedPsychologistItem,
  MoodEntryItem,
  PatientSubTab,
  PendingIntakeItem,
  PsychologistPatientCard,
  ReceiptItem,
  RecommendationItem,
  SessionItem,
  TemplateItem,
  UserMe,
  WaitlistEntryItem,
} from './src/types';

type PatientSection =
  | 'aftercare'
  | 'sessions'
  | 'explore'
  | 'chat'
  | 'docs'
  | 'support'
  | 'account';

type PsychologistSection =
  | 'agenda'
  | 'patients'
  | 'templates'
  | 'finance'
  | 'chat'
  | 'availability'
  | 'profile'
  | 'account'
  | 'explore';

type AdminSection = 'crp' | 'audit' | 'account';

type IoniconName = keyof typeof Ionicons.glyphMap;

interface NavDefinition {
  id: string;
  label: string;
  shortLabel: string;
  icon: IoniconName;
  activeIcon: IoniconName;
  badge?: number;
}

function AppRoot() {
  const insets = useSafeAreaInsets();
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserMe | null>(null);
  const [guestExplore, setGuestExplore] = useState(false);
  const [lockedByBiometrics, setLockedByBiometrics] = useState(false);
  const [biometricPref, setBiometricPref] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [patientSection, setPatientSection] = useState<PatientSection>('aftercare');
  const [psiSection, setPsiSection] = useState<PsychologistSection>('agenda');
  const [adminSection, setAdminSection] = useState<AdminSection>('crp');

  const [focusPatientId, setFocusPatientId] = useState<string | null>(null);
  const [focusSubTab, setFocusSubTab] = useState<PatientSubTab>('brief');
  const [refreshing, setRefreshing] = useState(false);

  // Dados Paciente & Compartilhados
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [tasks, setTasks] = useState<AftercareTaskItem[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendationItem[]>([]);
  const [moods, setMoods] = useState<MoodEntryItem[]>([]);
  const [pendingIntakes, setPendingIntakes] = useState<PendingIntakeItem[]>([]);
  const [linkedPsychologists, setLinkedPsychologists] = useState<LinkedPsychologistItem[]>([]);
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [crisisData, setCrisisData] = useState<CrisisPlanData | null>(null);

  // Dados Psicólogo
  const [patients, setPatients] = useState<PsychologistPatientCard[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [psiProfile, setPsiProfile] = useState<FullPsychologistProfile | null>(null);
  const [waitlist, setWaitlist] = useState<WaitlistEntryItem[]>([]);

  const loadWorkspace = useCallback(async (me: UserMe) => {
    setRefreshing(true);
    try {
      if (me.role === 'PSYCHOLOGIST') {
        const [sessRes, patRes, tplRes, rcRes, profRes, wlRes] = await Promise.all([
          mobileFetch<SessionItem[]>('/scheduling/sessions').catch(() => []),
          mobileFetch<PsychologistPatientCard[]>('/profiles/psychologist/patients').catch(() => []),
          mobileFetch<TemplateItem[]>('/aftercare/templates').catch(() => []),
          mobileFetch<ReceiptItem[]>('/clinical/receipts').catch(() => []),
          mobileFetch<FullPsychologistProfile>('/profiles/psychologist/me').catch(() => null),
          mobileFetch<WaitlistEntryItem[]>('/scheduling/waitlist').catch(() => []),
        ]);
        setSessions(sessRes);
        setPatients(patRes);
        setTemplates(tplRes);
        setReceipts(rcRes);
        setPsiProfile(profRes);
        setWaitlist(wlRes);
      } else if (me.role === 'PATIENT') {
        const [sessRes, taskRes, recRes, moodRes, intakeRes, linkedRes, contRes, rcRes, cpRes] =
          await Promise.all([
            mobileFetch<SessionItem[]>('/scheduling/sessions').catch(() => []),
            mobileFetch<AftercareTaskItem[]>('/aftercare/tasks').catch(() => []),
            mobileFetch<RecommendationItem[]>('/aftercare/recommendations').catch(() => []),
            mobileFetch<MoodEntryItem[]>('/aftercare/mood').catch(() => []),
            mobileFetch<PendingIntakeItem[]>('/clinical/intake/pending').catch(() => []),
            mobileFetch<LinkedPsychologistItem[]>('/profiles/patient/psychologists').catch(
              () => [],
            ),
            mobileFetch<ContractItem[]>('/clinical/contracts').catch(() => []),
            mobileFetch<ReceiptItem[]>('/clinical/receipts').catch(() => []),
            mobileFetch<CrisisPlanData>('/aftercare/crisis-plan').catch(() => null),
          ]);
        setSessions(sessRes);
        setTasks(taskRes);
        setRecommendations(recRes);
        setMoods(moodRes);
        setPendingIntakes(intakeRes);
        setLinkedPsychologists(linkedRes);
        setContracts(contRes);
        setReceipts(rcRes);
        setCrisisData(cpRes);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  const refreshMeAndWorkspace = useCallback(async () => {
    try {
      const me = await mobileFetch<UserMe>('/auth/me');
      setUser(me);
      await loadWorkspace(me);
    } catch {
      // ignora
    }
  }, [loadWorkspace]);

  useEffect(() => {
    (async () => {
      try {
        const bio = await isBiometricLockEnabled();
        setBiometricPref(bio);
        const me = await mobileFetch<UserMe>('/auth/me');
        if (bio) setLockedByBiometrics(true);
        setUser(me);
        await loadWorkspace(me);
      } catch {
        setUser(null);
      } finally {
        setBooting(false);
      }
    })();
  }, [loadWorkspace]);

  async function unlockBiometrics() {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Desbloqueie a Psicolaria com sua biometria',
      fallbackLabel: 'Usar PIN do dispositivo',
    });
    if (res.success) setLockedByBiometrics(false);
  }

  async function handleLogout() {
    setDrawerOpen(false);
    try {
      await mobileFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) }, false);
    } catch {
      // ignora
    }
    await clearSecureTokens();
    setUser(null);
    setSessions([]);
    setTasks([]);
    setPatients([]);
    setReceipts([]);
    setPsiProfile(null);
    setWaitlist([]);
  }

  if (booting) {
    return (
      <View style={[styles.centerScreen, { paddingTop: insets.top }]}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.bootText}>Carregando Psicolaria...</Text>
      </View>
    );
  }

  if (user && lockedByBiometrics) {
    return (
      <View style={[styles.centerScreen, { paddingTop: insets.top }]}>
        <StatusBar style="dark" />
        <View style={styles.lockIcon}>
          <Ionicons name="finger-print" size={38} color={COLORS.white} />
        </View>
        <Text style={styles.lockTitle}>Psicolaria Protegida</Text>
        <Text style={styles.lockSub}>Use sua biometria ou PIN para continuar.</Text>
        <TouchableOpacity style={styles.unlockBtn} onPress={unlockBiometrics}>
          <Text style={styles.unlockBtnText}>Desbloquear agora</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Visitante explorando psicólogos sem login (paridade com landing pública Web)
  if (!user && guestExplore) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <StatusBar style="dark" />
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Encontrar Psicólogo</Text>
            <Text style={styles.headerSub}>Busca transparente • Psicolaria</Text>
          </View>
          <TouchableOpacity
            style={styles.guestLoginBtn}
            onPress={() => setGuestExplore(false)}
          >
            <Text style={styles.guestLoginText}>Entrar</Text>
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          <ExploreScreen
            isPatient={false}
            onBooked={() => setGuestExplore(false)}
            onStartChat={() => setGuestExplore(false)}
          />
        </View>
      </View>
    );
  }

  if (!user) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: COLORS.bg }}>
        <StatusBar style="dark" />
        <AuthScreen
          onExploreGuest={() => setGuestExplore(true)}
          onAuthenticated={async (me) => {
            setUser(me);
            setGuestExplore(false);
            setPatientSection('aftercare');
            setPsiSection('agenda');
            setAdminSection('crp');
            await loadWorkspace(me);
          }}
        />
      </View>
    );
  }

  const isPsychologist = user.role === 'PSYCHOLOGIST';
  const isAdmin = user.role === 'ADMIN';
  const pendingTasksCount = tasks.filter((t) => t.status !== 'COMPLETED').length;
  const upcomingCount = sessions.filter(
    (s) => s.status === 'SCHEDULED' || s.status === 'CONFIRMED',
  ).length;
  const pendingDocsCount =
    contracts.filter((c) => !c.acceptedAt).length + pendingIntakes.filter((i) => !i.submitted).length;

  const allNavItems: NavDefinition[] = isPsychologist
    ? [
        {
          id: 'agenda',
          label: 'Agenda & Sessões',
          shortLabel: 'Agenda',
          icon: 'calendar-outline',
          activeIcon: 'calendar',
          badge: upcomingCount || undefined,
        },
        {
          id: 'patients',
          label: 'Meus Pacientes',
          shortLabel: 'Pacientes',
          icon: 'people-outline',
          activeIcon: 'people',
          badge: patients.length || undefined,
        },
        {
          id: 'templates',
          label: 'Modelos da Clínica',
          shortLabel: 'Modelos',
          icon: 'layers-outline',
          activeIcon: 'layers',
        },
        {
          id: 'finance',
          label: 'Financeiro',
          shortLabel: 'Financeiro',
          icon: 'wallet-outline',
          activeIcon: 'wallet',
        },
        {
          id: 'chat',
          label: 'Inbox & Leads',
          shortLabel: 'Chat',
          icon: 'chatbubbles-outline',
          activeIcon: 'chatbubbles',
        },
        {
          id: 'availability',
          label: 'Meus Horários & Espera',
          shortLabel: 'Horários',
          icon: 'time-outline',
          activeIcon: 'time',
          badge: waitlist.length || undefined,
        },
        {
          id: 'profile',
          label: 'Perfil & Valores',
          shortLabel: 'Perfil',
          icon: 'options-outline',
          activeIcon: 'options',
        },
        {
          id: 'account',
          label: 'Minha Conta & LGPD',
          shortLabel: 'Conta',
          icon: 'person-circle-outline',
          activeIcon: 'person-circle',
        },
        {
          id: 'explore',
          label: 'Explorar Psicólogos',
          shortLabel: 'Explorar',
          icon: 'compass-outline',
          activeIcon: 'compass',
        },
      ]
    : isAdmin
      ? [
          {
            id: 'crp',
            label: 'Fila de CRP',
            shortLabel: 'CRP',
            icon: 'shield-checkmark-outline',
            activeIcon: 'shield-checkmark',
          },
          {
            id: 'audit',
            label: 'Auditoria LGPD',
            shortLabel: 'Auditoria',
            icon: 'document-text-outline',
            activeIcon: 'document-text',
          },
          {
            id: 'account',
            label: 'Minha Conta',
            shortLabel: 'Conta',
            icon: 'person-circle-outline',
            activeIcon: 'person-circle',
          },
        ]
      : [
          {
            id: 'aftercare',
            label: 'Aftercare & Diário',
            shortLabel: 'Aftercare',
            icon: 'sparkles-outline',
            activeIcon: 'sparkles',
            badge: pendingTasksCount || undefined,
          },
          {
            id: 'sessions',
            label: 'Minhas Sessões',
            shortLabel: 'Sessões',
            icon: 'calendar-outline',
            activeIcon: 'calendar',
            badge: upcomingCount || undefined,
          },
          {
            id: 'explore',
            label: 'Encontrar Psicólogo',
            shortLabel: 'Explorar',
            icon: 'search-outline',
            activeIcon: 'search',
          },
          {
            id: 'chat',
            label: 'Mensagens',
            shortLabel: 'Chat',
            icon: 'chatbubbles-outline',
            activeIcon: 'chatbubbles',
          },
          {
            id: 'docs',
            label: 'Contratos & Recibos',
            shortLabel: 'Docs',
            icon: 'document-text-outline',
            activeIcon: 'document-text',
            badge: pendingDocsCount || undefined,
          },
          {
            id: 'support',
            label: 'Kit de Acalmar & Apoio',
            shortLabel: 'Apoio',
            icon: 'heart-outline',
            activeIcon: 'heart',
          },
          {
            id: 'account',
            label: 'Minha Conta & LGPD',
            shortLabel: 'Conta',
            icon: 'person-circle-outline',
            activeIcon: 'person-circle',
          },
        ];

  // 5 abas principais diárias na barra inferior (ZERO aba genérica "Mais"!)
  const bottomTabs = allNavItems.slice(0, 5);
  const activeSectionId = isPsychologist
    ? psiSection
    : isAdmin
      ? adminSection
      : patientSection;
  const activeItem = allNavItems.find((i) => i.id === activeSectionId) || allNavItems[0];
  const drawerExtraBadges = allNavItems
    .slice(5)
    .reduce((sum, item) => sum + (item.badge || 0), 0);

  function selectSection(id: string) {
    setDrawerOpen(false);
    if (isPsychologist) setPsiSection(id as PsychologistSection);
    else if (isAdmin) setAdminSection(id as AdminSection);
    else setPatientSection(id as PatientSection);
  }

  const roleLabel = isPsychologist ? 'Psicólogo(a)' : isAdmin ? 'Administração' : 'Paciente';

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />

      {/* Header superior unificado: Drawer à esquerda + Título + Atualizar à direita */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => setDrawerOpen(true)}
          style={styles.menuBtn}
          accessibilityLabel="Abrir menu de navegação"
        >
          <Ionicons name="menu" size={22} color={COLORS.text} />
          {drawerExtraBadges > 0 && <View style={styles.menuDot} />}
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {activeItem.label}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {user.name} • {roleLabel}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => loadWorkspace(user)}
          style={styles.refreshBtn}
          accessibilityLabel="Atualizar dados"
        >
          <Ionicons name="refresh-outline" size={20} color={COLORS.primary} />
        </TouchableOpacity>
      </View>

      {/* Conteúdo principal */}
      <View style={{ flex: 1 }}>
        {isPsychologist && (
          <>
            {psiSection === 'agenda' && (
              <PsychologistAgendaScreen
                sessions={sessions}
                profile={psiProfile}
                refreshing={refreshing}
                onRefresh={() => loadWorkspace(user)}
                onOpenPatient={(pid) => {
                  setFocusPatientId(pid);
                  setFocusSubTab('brief');
                  setPsiSection('patients');
                }}
                onOpenPatientDocs={(pid) => {
                  setFocusPatientId(pid);
                  setFocusSubTab('docs');
                  setPsiSection('patients');
                }}
                onOpenAvailability={() => setPsiSection('availability')}
              />
            )}
            {psiSection === 'patients' && (
              <PsychologistPatientsScreen
                psychologistName={user.name}
                profile={psiProfile}
                patients={patients}
                templates={templates}
                sessions={sessions}
                receipts={receipts}
                initialPatientId={focusPatientId}
                initialSubTab={focusSubTab}
                onClearInitialPatient={() => setFocusPatientId(null)}
                refreshing={refreshing}
                onRefresh={() => loadWorkspace(user)}
              />
            )}
            {psiSection === 'templates' && (
              <PsychologistTemplatesScreen
                psychologistName={user.name}
                profile={psiProfile}
                templates={templates}
                refreshing={refreshing}
                onReload={() => loadWorkspace(user)}
              />
            )}
            {psiSection === 'finance' && (
              <PsychologistFinanceScreen
                sessions={sessions}
                patients={patients}
                refreshing={refreshing}
                onRefresh={() => loadWorkspace(user)}
                onOpenPatient={(pid) => {
                  setFocusPatientId(pid);
                  setFocusSubTab('brief');
                  setPsiSection('patients');
                }}
                onOpenPatientDocs={(pid) => {
                  setFocusPatientId(pid);
                  setFocusSubTab('docs');
                  setPsiSection('patients');
                }}
              />
            )}
            {psiSection === 'chat' && <ChatScreen currentUserId={user.id} role="PSYCHOLOGIST" />}
            {psiSection === 'availability' && (
              <PsychologistAvailabilityScreen
                profile={psiProfile}
                waitlist={waitlist}
                refreshing={refreshing}
                onReload={() => loadWorkspace(user)}
              />
            )}
            {psiSection === 'profile' && (
              <PsychologistProfileScreen
                profile={psiProfile}
                refreshing={refreshing}
                onReload={refreshMeAndWorkspace}
              />
            )}
            {psiSection === 'account' && (
              <AccountScreen
                user={user}
                biometricPref={biometricPref}
                onChangeBiometricPref={setBiometricPref}
                onRefreshUser={refreshMeAndWorkspace}
                onLogout={handleLogout}
              />
            )}
            {psiSection === 'explore' && (
              <ExploreScreen
                isPatient={false}
                onBooked={() => setPsiSection('agenda')}
                onStartChat={() => setPsiSection('chat')}
              />
            )}
          </>
        )}

        {isAdmin && (
          <>
            {adminSection === 'crp' && <AdminScreen mode="crp" />}
            {adminSection === 'audit' && <AdminScreen mode="audit" />}
            {adminSection === 'account' && (
              <AccountScreen
                user={user}
                biometricPref={biometricPref}
                onChangeBiometricPref={setBiometricPref}
                onRefreshUser={refreshMeAndWorkspace}
                onLogout={handleLogout}
              />
            )}
          </>
        )}

        {!isPsychologist && !isAdmin && (
          <>
            {patientSection === 'aftercare' && (
              <PatientAftercareScreen
                tasks={tasks}
                recommendations={recommendations}
                moods={moods}
                pendingIntakes={pendingIntakes}
                refreshing={refreshing}
                onRefresh={() => loadWorkspace(user)}
              />
            )}
            {patientSection === 'sessions' && (
              <PatientSessionsScreen
                sessions={sessions}
                linkedPsychologists={linkedPsychologists}
                googleCalendarConnected={Boolean(user.googleIntegration?.calendarSyncEnabled)}
                refreshing={refreshing}
                onRefresh={() => loadWorkspace(user)}
                onExplore={() => setPatientSection('explore')}
              />
            )}
            {patientSection === 'explore' && (
              <ExploreScreen
                isPatient
                onBooked={() => {
                  loadWorkspace(user);
                  setPatientSection('sessions');
                }}
                onStartChat={() => setPatientSection('chat')}
              />
            )}
            {patientSection === 'chat' && <ChatScreen currentUserId={user.id} role="PATIENT" />}
            {patientSection === 'docs' && (
              <PatientDocsScreen
                pendingIntakes={pendingIntakes}
                contracts={contracts}
                receipts={receipts}
                refreshing={refreshing}
                onRefresh={() => loadWorkspace(user)}
              />
            )}
            {patientSection === 'support' && <SupportScreen crisisData={crisisData} />}
            {patientSection === 'account' && (
              <AccountScreen
                user={user}
                biometricPref={biometricPref}
                onChangeBiometricPref={setBiometricPref}
                onRefreshUser={refreshMeAndWorkspace}
                onLogout={handleLogout}
              />
            )}
          </>
        )}
      </View>

      {/* Barra inferior com as 5 seções diárias de primeiro nível */}
      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {bottomTabs.map((item) => {
          const active = activeSectionId === item.id;
          return (
            <TouchableOpacity
              key={item.id}
              style={styles.tabItem}
              onPress={() => selectSection(item.id)}
            >
              <View style={{ position: 'relative' }}>
                <Ionicons
                  name={active ? item.activeIcon : item.icon}
                  size={22}
                  color={active ? COLORS.primary : COLORS.subtle}
                />
                {item.badge !== undefined && item.badge > 0 && (
                  <View style={styles.tabBadge}>
                    <Text style={styles.tabBadgeText}>
                      {item.badge > 9 ? '9+' : item.badge}
                    </Text>
                  </View>
                )}
              </View>
              <Text
                style={[styles.tabLabel, active && styles.tabLabelActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
              >
                {item.shortLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* DRAWER LATERAL COMPLETO (espelho exato da Sidebar Desktop) */}
      <Modal
        visible={drawerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDrawerOpen(false)}
      >
        <View style={styles.drawerBackdrop}>
          <View
            style={[
              styles.drawerPanel,
              { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 16) },
            ]}
          >
            <View style={styles.drawerBrandRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={styles.drawerLogo}>
                  <Text style={styles.drawerLogoText}>P</Text>
                </View>
                <Text style={styles.drawerBrandText}>Psicolaria</Text>
              </View>
              <TouchableOpacity onPress={() => setDrawerOpen(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 4, paddingVertical: 10 }}>
              {allNavItems.map((item) => {
                const active = activeSectionId === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.drawerItem, active && styles.drawerItemActive]}
                    onPress={() => selectSection(item.id)}
                  >
                    <Ionicons
                      name={active ? item.activeIcon : item.icon}
                      size={19}
                      color={active ? COLORS.primary : COLORS.muted}
                    />
                    <Text style={[styles.drawerItemLabel, active && styles.drawerItemLabelActive]}>
                      {item.label}
                    </Text>
                    {item.badge !== undefined && item.badge > 0 && (
                      <View style={styles.drawerBadge}>
                        <Text style={styles.drawerBadgeText}>{item.badge}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.drawerFooter}>
              <View style={styles.drawerUserCard}>
                <View style={[styles.drawerAvatar, { backgroundColor: getAvatarColor(user.id) }]}>
                  <Text style={styles.drawerAvatarText}>{getInitials(user.name)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.drawerUserName} numberOfLines={1}>
                    {user.name}
                  </Text>
                  <Text style={styles.drawerUserMeta} numberOfLines={1}>
                    {isPsychologist
                      ? `CRP ${user.psychologistProfile?.crpNumber || 'Pendente'}`
                      : roleLabel}
                  </Text>
                </View>
              </View>

              <TouchableOpacity style={styles.drawerLogoutBtn} onPress={handleLogout}>
                <Ionicons name="log-out-outline" size={17} color={COLORS.danger} />
                <Text style={styles.drawerLogoutText}>Sair da conta</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => setDrawerOpen(false)} />
        </View>
      </Modal>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppRoot />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  centerScreen: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  bootText: { marginTop: 12, fontSize: 13, color: COLORS.muted, fontWeight: '600' },
  lockIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  lockTitle: { fontSize: 22, fontWeight: '800', color: COLORS.text },
  lockSub: { fontSize: 13, color: COLORS.muted, marginTop: 4, marginBottom: 20 },
  unlockBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingHorizontal: 28,
    paddingVertical: 14,
  },
  unlockBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSoft,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  menuBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.bgSoft,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  menuDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  headerSub: { fontSize: 11, color: COLORS.muted, marginTop: 1 },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.sageSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestLoginBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  guestLoginText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 8,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 3 },
  tabLabel: { fontSize: 11, fontWeight: '600', color: COLORS.subtle },
  tabLabelActive: { color: COLORS.primary, fontWeight: '800' },
  tabBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tabBadgeText: { color: COLORS.white, fontSize: 9, fontWeight: '800' },
  drawerBackdrop: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(26, 36, 32, 0.45)',
  },
  drawerPanel: {
    width: '80%',
    maxWidth: 310,
    backgroundColor: '#F4F1EA',
    paddingHorizontal: 16,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
  },
  drawerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  drawerLogo: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerLogoText: { color: COLORS.white, fontSize: 16, fontWeight: '800' },
  drawerBrandText: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  drawerItemActive: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
  },
  drawerItemLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: COLORS.text },
  drawerItemLabelActive: { fontWeight: '800', color: COLORS.primary },
  drawerBadge: {
    backgroundColor: COLORS.primary,
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  drawerBadgeText: { color: COLORS.white, fontSize: 10, fontWeight: '800' },
  drawerFooter: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 12,
    gap: 8,
  },
  drawerUserCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.65)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
  },
  drawerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerAvatarText: { color: COLORS.white, fontSize: 13, fontWeight: '800' },
  drawerUserName: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  drawerUserMeta: { fontSize: 11, color: COLORS.muted },
  drawerLogoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5B4B4',
    backgroundColor: COLORS.white,
    paddingVertical: 10,
  },
  drawerLogoutText: { fontSize: 13, fontWeight: '700', color: COLORS.danger },
});
