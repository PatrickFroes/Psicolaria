'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useState } from 'react';
import { ArrowUpRight, Compass, LogOut, Menu, X } from 'lucide-react';
import { AuthUserMe, useAuth } from '@/lib/auth-context';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface AppShellProps {
  user: AuthUserMe;
  breadcrumb: string;
  title: string;
  subtitle?: string;
  topAction?: React.ReactNode;
  navItems: SidebarNavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  children: React.ReactNode;
}

function getMobileShortLabel(label: string): string {
  const map: Record<string, string> = {
    'Aftercare & Diário': 'Aftercare',
    'Meu Aftercare': 'Aftercare',
    'Minhas Sessões': 'Sessões',
    'Agenda & Sessões': 'Agenda',
    'Meus Pacientes': 'Pacientes',
    'Modelos da Clínica': 'Modelos',
    'Inbox & Leads': 'Chat',
    Mensagens: 'Chat',
    'Contratos & Recibos': 'Docs',
    'Kit de Acalmar': 'Apoio',
    'Minha Conta': 'Conta',
    'Meus Horários': 'Horários',
    'Perfil & Valores': 'Perfil',
    'Fila de CRP': 'CRP',
    'Auditoria LGPD': 'Auditoria',
  };
  if (map[label]) return map[label];
  return label.split(' ')[0] || label;
}

/**
 * App Shell autenticado:
 * - Desktop (lg+): Sidebar esquerda fixa (#f4f1ea, 260px) + Topbar alinhada + Main (#f5f3ef).
 * - Mobile Web (< lg): Arquitetura unificada idêntica ao App Android —
 *   Header branco com botão de Drawer completo à esquerda + 5 abas diárias de primeiro nível no rodapé
 *   (zero aba "Mais" genérica; todas as seções acessíveis no Drawer lateral).
 */
export function AppShell({
  user,
  breadcrumb,
  title,
  subtitle,
  topAction,
  navItems,
  activeNavId,
  onSelectNav,
  children,
}: AppShellProps) {
  const { logout } = useAuth();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const initials = user.name
    .replace(/^(Dra?\.\s*)/i, '')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const roleLabel =
    user.role === 'PSYCHOLOGIST'
      ? 'Psicólogo(a)'
      : user.role === 'ADMIN'
        ? 'Administração'
        : 'Paciente';

  // As 5 seções diárias principais no rodapé; o Drawer exibe TODAS as seções (espelho da Sidebar Desktop)
  const bottomMobileItems = navItems.slice(0, 5);
  const drawerExtraBadges = navItems.slice(5).reduce((sum, item) => sum + (item.badge || 0), 0);

  async function handleLogout() {
    setDrawerOpen(false);
    await logout();
    router.push('/');
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f5f3ef] lg:grid lg:h-screen lg:grid-cols-[260px_1fr] lg:overflow-hidden">
      {/* DESKTOP SIDEBAR ESQUERDA (#f4f1ea) — 100% preservada em lg+ */}
      <aside className="hidden lg:flex lg:h-screen lg:flex-col lg:gap-5 lg:overflow-y-auto lg:border-r lg:border-[#e3e0da] lg:bg-[#f4f1ea] lg:px-4 lg:py-5">
        <div className="flex items-center justify-between gap-2 border-b border-[#eeebe6] pb-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 px-1 text-[#1a2420] no-underline"
          >
            <span className="psi-logo-symbol" aria-hidden="true" />
            <span className="text-[1.1rem] font-bold tracking-[-0.02em] text-[#1a2420]">
              Psicolaria
            </span>
          </Link>
        </div>

        <nav className="flex flex-1 flex-col gap-1 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                className={`flex min-h-[40px] shrink-0 items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[0.86rem] transition ${
                  active
                    ? 'bg-white/85 font-semibold text-[#10201c] shadow-[0_1px_2px_rgba(26,36,32,0.06)]'
                    : 'font-medium text-[#10201c]/85 hover:bg-white/55'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 text-[#2d4a3e]" />
                <span className="whitespace-nowrap">{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="ml-auto rounded-full bg-[#2d4a3e] px-2 py-0.5 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* RODAPÉ DA SIDEBAR DESKTOP */}
        <div className="flex flex-col gap-2 px-1">
          <Link
            href="/#buscar"
            className="flex items-center gap-2.5 rounded-[12px] border border-[#e4e0da] bg-white/45 px-3 py-2.5 text-[0.84rem] font-semibold text-[#1a2420] transition hover:bg-white/70"
          >
            <Compass className="h-4 w-4 text-[#2d4a3e]" />
            <span>Explorar psicólogos</span>
            <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-[#6b7b75]" />
          </Link>

          <div className="flex items-center gap-2.5 rounded-[12px] border border-[#e4e0da] bg-white/45 p-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#e4e0da] bg-cover text-xs font-bold text-white"
              style={
                user.psychologistProfile?.avatarUrl
                  ? {
                      backgroundImage: `url('${user.psychologistProfile.avatarUrl}')`,
                      backgroundPosition: 'center 25%',
                    }
                  : {
                      background: 'linear-gradient(135deg, #4f6f5b, #8aa49a)',
                    }
              }
            >
              {!user.psychologistProfile?.avatarUrl && initials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[0.82rem] font-semibold text-[#1a2420]">{user.name}</p>
              <p className="truncate text-[0.72rem] text-[#6b7b75]">
                {user.role === 'PSYCHOLOGIST'
                  ? `CRP ${user.psychologistProfile?.crpNumber || 'Pendente'}`
                  : user.role === 'ADMIN'
                    ? 'Administração & LGPD'
                    : 'Paciente'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-[12px] border border-[#e4e0da] px-3 py-2.5 text-left text-[0.84rem] font-semibold text-[#6b7b75] transition hover:bg-white/65 hover:text-[#1a2420]"
          >
            <LogOut className="h-4 w-4" />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      {/* ÁREA PRINCIPAL */}
      <div className="flex min-w-0 flex-col lg:h-screen lg:overflow-y-auto">
        {/* HEADER MOBILE (< lg) — idêntico ao App Android: Menu Drawer + Título + Explorar */}
        <header className="sticky top-0 z-30 flex items-center gap-2.5 border-b border-[#eeebe6] bg-white px-3.5 py-2.5 lg:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Abrir menu de navegação"
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[#f5f3ef] text-[#1a2420] transition active:scale-95"
          >
            <Menu className="h-5 w-5" />
            {drawerExtraBadges > 0 && (
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#2d4a3e]" />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[1.04rem] font-extrabold leading-tight tracking-[-0.01em] text-[#1a2420]">
              {title}
            </h1>
            <p className="mt-0.5 truncate text-[0.72rem] text-[#6b7b75]">
              {user.name} • {roleLabel}
            </p>
          </div>

          <Link
            href="/#buscar"
            aria-label="Explorar psicólogos"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e8efe9] text-[#2d4a3e] transition active:scale-95"
          >
            <Compass className="h-[18px] w-[18px]" />
          </Link>
        </header>

        {/* AÇÕES RÁPIDAS NO MOBILE (quando existir topAction) */}
        {topAction && (
          <div className="flex flex-wrap items-center gap-2 border-b border-[#eeebe6] bg-[#f5f3ef] px-4 py-2.5 lg:hidden">
            {topAction}
          </div>
        )}

        {/* HEADER DESKTOP (lg+) — 100% preservado */}
        <header className="hidden lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-3 lg:border-b lg:border-[#eeebe6] lg:bg-[#f5f3ef] lg:px-10 lg:py-4">
          <div>
            <span className="block text-[0.7rem] font-bold uppercase tracking-[0.06em] text-[#6b7b75]">
              {breadcrumb}
            </span>
            <h1 className="mt-0.5 text-[1.28rem] font-bold tracking-[-0.01em] text-[#10201c]">
              {title}
            </h1>
            {subtitle && <p className="mt-0.5 text-[0.84rem] text-[#5f6b66]">{subtitle}</p>}
          </div>
          {topAction && <div className="flex flex-wrap items-center gap-2">{topAction}</div>}
        </header>

        <main className="min-w-0 max-w-full flex-1 px-3 pt-4 pb-24 sm:px-6 lg:px-10 lg:py-7">{children}</main>
      </div>

      {/* BOTTOM TAB BAR FIXA NO MOBILE (< lg) — 5 abas principais diárias */}
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-[#e4e0da] bg-white px-1 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] shadow-[0_-2px_10px_rgba(26,36,32,0.06)] lg:hidden"
      >
        {bottomMobileItems.map((item) => {
          const Icon = item.icon;
          const active = activeNavId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                onSelectNav(item.id);
              }}
              className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-0.5 transition active:scale-95"
            >
              <span className="relative flex items-center justify-center">
                <Icon
                  className={`h-[21px] w-[21px] ${
                    active ? 'text-[#2d4a3e]' : 'text-[#87938e]'
                  }`}
                />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#2d4a3e] px-1 text-[9px] font-bold text-white">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </span>
              <span
                className={`max-w-full truncate text-[11px] leading-tight ${
                  active ? 'font-extrabold text-[#2d4a3e]' : 'font-semibold text-[#87938e]'
                }`}
              >
                {getMobileShortLabel(item.label)}
              </span>
            </button>
          );
        })}
      </nav>

      {/* DRAWER LATERAL COMPLETO NO MOBILE (< lg) — espelho da Sidebar Desktop e do App Android */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-[#1a2420]/45 lg:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="flex h-full w-[80%] max-w-[310px] flex-col border-r border-[#e3e0da] bg-[#f4f1ea] px-4 py-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#e4e0da] pb-3">
              <Link
                href="/"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center gap-2.5 text-[#1a2420] no-underline"
              >
                <span className="psi-logo-symbol" aria-hidden="true" />
                <span className="text-[1.08rem] font-bold tracking-[-0.02em] text-[#1a2420]">
                  Psicolaria
                </span>
              </Link>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Fechar menu"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/70 text-[#5f6b66]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="mt-3 flex flex-1 flex-col gap-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNavId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onSelectNav(item.id);
                    }}
                    className={`flex min-h-[42px] items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left text-[0.88rem] transition ${
                      active
                        ? 'border border-[#eeebe6] bg-white font-bold text-[#2d4a3e] shadow-xs'
                        : 'font-semibold text-[#1a2420]/85 hover:bg-white/55'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0 text-[#2d4a3e]" />
                    <span className="truncate">{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="ml-auto rounded-full bg-[#2d4a3e] px-2 py-0.5 text-[10px] font-bold text-white">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <Link
                href="/#buscar"
                onClick={() => setDrawerOpen(false)}
                className="mt-1 flex min-h-[42px] items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-[0.88rem] font-semibold text-[#1a2420]/85 hover:bg-white/55"
              >
                <Compass className="h-[18px] w-[18px] text-[#2d4a3e]" />
                <span>Explorar psicólogos</span>
                <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-[#6b7b75]" />
              </Link>
            </nav>

            <div className="mt-3 space-y-2 border-t border-[#e4e0da] pt-3 pb-[env(safe-area-inset-bottom)]">
              <div className="flex items-center gap-2.5 rounded-[12px] border border-[#e4e0da] bg-white/65 p-2.5">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#e4e0da] bg-cover text-xs font-bold text-white"
                  style={
                    user.psychologistProfile?.avatarUrl
                      ? {
                          backgroundImage: `url('${user.psychologistProfile.avatarUrl}')`,
                          backgroundPosition: 'center 25%',
                        }
                      : {
                          background: 'linear-gradient(135deg, #4f6f5b, #8aa49a)',
                        }
                  }
                >
                  {!user.psychologistProfile?.avatarUrl && initials}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[0.82rem] font-bold text-[#1a2420]">{user.name}</p>
                  <p className="truncate text-[0.72rem] text-[#6b7b75]">
                    {user.role === 'PSYCHOLOGIST'
                      ? `CRP ${user.psychologistProfile?.crpNumber || 'Pendente'}`
                      : roleLabel}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-2 rounded-[12px] border border-[#e5b4b4] bg-white py-2.5 text-[0.84rem] font-bold text-[#9e3b3b]"
              >
                <LogOut className="h-4 w-4" />
                <span>Sair da conta</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
