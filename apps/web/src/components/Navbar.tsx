'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 text-[#1a2420] no-underline">
      <span className="psi-logo-symbol" aria-hidden="true" />
      <span className={`font-bold tracking-tight text-[#1a2420] ${compact ? 'text-base' : 'text-[1.12rem]'}`}>
        Psicolaria
      </span>
    </Link>
  );
}

export function Navbar() {
  const { user, logout } = useAuth();
  const router = useRouter();

  async function handleLogout() {
    await logout();
    router.push('/');
  }

  return (
    <header className="w-full py-7 sm:py-9">
      <div className="mx-auto grid w-[min(1440px,calc(100%-32px))] grid-cols-2 items-center gap-4 lg:grid-cols-[200px_1fr_220px]">
        <div className="flex items-center">
          <BrandLogo />
        </div>

        <nav
          className="hidden items-center justify-center gap-10 lg:flex"
          aria-label="Navegação principal"
        >
          <Link
            href="/#buscar"
            className="text-[0.88rem] font-bold text-[#2a3238] transition hover:text-[#2d4a3e]"
          >
            Explorar
          </Link>
          <Link
            href="/#como-funciona"
            className="text-[0.88rem] font-bold text-[#2a3238] transition hover:text-[#2d4a3e]"
          >
            Como funciona
          </Link>
          <Link
            href="/#psicologos"
            className="text-[0.88rem] font-bold text-[#2a3238] transition hover:text-[#2d4a3e]"
          >
            Psicólogos
          </Link>
          <Link
            href="/#match"
            className="text-[0.88rem] font-bold text-[#2a3238] transition hover:text-[#2d4a3e]"
          >
            Aftercare &amp; Match
          </Link>
        </nav>

        <div className="flex items-center justify-end gap-3 sm:gap-5">
          {user ? (
            <>
              <Link
                href="/dashboard"
                className="psi-btn-primary inline-flex items-center px-5 py-2.5 text-sm"
              >
                Meu espaço
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sair da conta"
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#e4e0da] bg-white/80 px-3 py-2.5 text-xs font-semibold text-[#6b7b75] transition hover:text-[#1a2420]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-[10px] px-3 py-2 text-sm font-semibold text-[#2d4a3e] transition hover:bg-[#f0f5f2] hover:text-[#1e332a]"
              >
                Entrar
              </Link>
              <Link
                href="/cadastro"
                className="psi-btn-primary inline-flex items-center px-5 py-2.5 text-sm"
              >
                Começar
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
