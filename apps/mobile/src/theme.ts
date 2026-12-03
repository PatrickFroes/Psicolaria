import { Platform } from 'react-native';

export const COLORS = {
  bg: '#F5F3EF',
  bgSoft: '#FAF8F5',
  card: '#FFFFFF',
  primary: '#2D4A3E',
  primaryDark: '#1E332A',
  sageSoft: '#E8EEEA',
  sageTint: '#EDF2F1',
  accent: '#C47C2B',
  accentSoft: '#FEF3E2',
  info: '#24556B',
  infoSoft: '#E8F1F5',
  success: '#2D6A4F',
  successSoft: '#E6F4EC',
  danger: '#B91C1C',
  dangerSoft: '#FDECEA',
  text: '#1A2420',
  muted: '#6B7B75',
  subtle: '#9AABA5',
  border: '#E4E0DA',
  borderSoft: '#EEEBE6',
  white: '#FFFFFF',
};

export const AVATAR_PALETTE = [
  '#2D4A3E',
  '#24556B',
  '#7A4B2A',
  '#56416B',
  '#3D6349',
];

export function getAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function getInitials(name: string): string {
  return name
    .replace(/^(Dra?\.\s*)/i, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function formatBRL(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export function inputToCents(raw: string): number {
  const parsed = Number.parseFloat(raw.replace(/[^\d.,]/g, '').replace(',', '.'));
  if (Number.isNaN(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  })} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const CARD_SHADOW = Platform.select({
  android: { elevation: 2 },
  ios: {
    shadowColor: '#1A2420',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  default: {},
});
