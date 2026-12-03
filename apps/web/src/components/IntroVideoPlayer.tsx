'use client';

import React from 'react';
import { ExternalLink, Play, Video } from 'lucide-react';

function extractYoutubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;

      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function extractVimeoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = parsed.pathname.match(/\/(?:video\/)?(\d{5,15})/);
      return match ? match[1] : null;
    }
  } catch {
    return null;
  }
  return null;
}

function isDirectVideoUrl(url: string): boolean {
  return /\.(mp4|webm|ogg)(\?.*)?$/i.test(url) || /\/uploads\/videos\//i.test(url);
}

export function IntroVideoPlayer({
  url,
  title = 'Vídeo de apresentação',
  compact = false,
}: {
  url: string;
  title?: string;
  compact?: boolean;
}) {
  const trimmed = url.trim();
  if (!trimmed) return null;

  const youtubeId = extractYoutubeId(trimmed);
  if (youtubeId) {
    return (
      <div className="overflow-hidden rounded-[10px] border border-[#e4e0da] bg-black">
        <div className="relative aspect-video w-full">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0`}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            loading="lazy"
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
      </div>
    );
  }

  const vimeoId = extractVimeoId(trimmed);
  if (vimeoId) {
    return (
      <div className="overflow-hidden rounded-[10px] border border-[#e4e0da] bg-black">
        <div className="relative aspect-video w-full">
          <iframe
            src={`https://player.vimeo.com/video/${vimeoId}?dnt=1`}
            title={title}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            loading="lazy"
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
      </div>
    );
  }

  if (isDirectVideoUrl(trimmed)) {
    return (
      <div className="overflow-hidden rounded-[10px] border border-[#e4e0da] bg-black">
        <video
          src={trimmed}
          controls
          playsInline
          preload="metadata"
          className={`w-full bg-black ${compact ? 'max-h-[190px]' : 'max-h-[380px]'}`}
        />
      </div>
    );
  }

  return (
    <a
      href={trimmed}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-between gap-3 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] px-4 py-3 text-xs font-semibold text-[#1e332a] transition hover:border-[#2d4a3e] hover:bg-[#e8eeea]/60"
    >
      <span className="inline-flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2d4a3e] text-white">
          <Play className="ml-0.5 h-3.5 w-3.5" />
        </span>
        <span>
          <span className="block font-bold text-[#1a2420]">{title}</span>
          <span className="text-[11px] font-normal text-[#6b7b75]">
            Abrir vídeo de apresentação em nova aba
          </span>
        </span>
      </span>
      <ExternalLink className="h-4 w-4 shrink-0 text-[#2d4a3e]" />
    </a>
  );
}

export function IntroVideoBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#1a2420]/75 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-xs">
      <Video className="h-3 w-3" />
      Vídeo
    </span>
  );
}
