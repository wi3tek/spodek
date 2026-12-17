import { Injectable, signal } from '@angular/core';
import { environment } from '../../../environments/environment';

export type PlayerAvatarShape = 'HEXAGON' | 'CIRCLE' | 'SHIELD' | 'SQUIRCLE';

export function normalizePlayerAvatarShape(raw: string | null | undefined): PlayerAvatarShape {
  const upper = (raw || '').trim().toUpperCase();
  if (upper === 'CIRCLE' || upper === 'SHIELD' || upper === 'SQUIRCLE' || upper === 'HEXAGON') {
    return upper;
  }
  return 'HEXAGON';
}

@Injectable({
  providedIn: 'root',
})
export class CommonService {
  private readonly unsafeUrlChars = /[\s"'()<>\\`]/;
  private readonly failedImageUrls = new Set<string>();
  public readonly defaultLogoUrl = '/logo.png';
  public readonly defaultTeamCrestUrl = '/logos/light/9999751.png';
  public readonly useTeamShield = signal<boolean>(false);
  public readonly cupEnabled = signal<boolean>(false);
  public readonly playerAvatarShape = signal<PlayerAvatarShape>('HEXAGON');

  isSafeImageUrl(url: string | null | undefined): boolean {
    if (!url) return false;
    const trimmed = url.trim();
    if (
      !trimmed ||
      trimmed.length > 1024 ||
      this.unsafeUrlChars.test(trimmed) ||
      this.failedImageUrls.has(trimmed)
    ) {
      return false;
    }
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      return true;
    }
    return /^https:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed);
  }

  getLogoUrl(url: string | null | undefined): string {
    if (!url) return '/logo.png';
    const trimmed = url.trim();
    if (this.isSafeImageUrl(trimmed)) {
      return trimmed;
    }
    if (!trimmed.includes(':') && !trimmed.startsWith('//') && !this.unsafeUrlChars.test(trimmed)) {
      return '/' + trimmed.replace(/^\/+/, '');
    }
    return '/logo.png';
  }

  getTeamCrestUrl(
    assetId: string | number | null | undefined,
    logoUrl?: string | null | undefined,
  ): string {
    if (this.isSafeImageUrl(logoUrl)) {
      return logoUrl!.trim();
    }
    const rawAsset = assetId !== null && assetId !== undefined ? String(assetId).trim() : '';
    if (/^[1-9]\d*$/.test(rawAsset)) {
      const localPath = `/logos/light/${rawAsset}.png`;
      if (!this.failedImageUrls.has(localPath)) {
        return localPath;
      }
    }
    return this.defaultTeamCrestUrl;
  }

  getSafeCssBackground(url: string | null | undefined): string | null {
    if (!this.isSafeImageUrl(url)) {
      return null;
    }
    const safeUrl = url!.trim();
    return `linear-gradient(135deg, color-mix(in srgb, var(--card-bg) 78%, transparent) 0%, color-mix(in srgb, var(--card-bg) 62%, transparent) 100%), url("${safeUrl}")`;
  }

  getMastheadWatermark(url: string | null | undefined): string | null {
    if (!this.isSafeImageUrl(url)) {
      return null;
    }
    const safeUrl = url!.trim();
    return `linear-gradient(135deg, rgba(53, 33, 16, 0.86) 0%, rgba(74, 46, 22, 0.76) 100%), url("${safeUrl}")`;
  }

  getMediaFallbackUrl(url: string | null | undefined): string | null {
    if (!this.isSafeImageUrl(url)) {
      return null;
    }
    const trimmed = url!.trim();
    if (!/^https:\/\//i.test(trimmed) || trimmed.includes('/public/media/image')) {
      return null;
    }
    return `${environment.apiUrl}/public/media/image?url=${encodeURIComponent(trimmed)}`;
  }

  shouldShowCopyToast(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return true;
    }
    return !window.matchMedia('(pointer: coarse)').matches;
  }

  onImageError(event: Event, fallbackUrl = this.defaultLogoUrl) {
    const img = event.target as HTMLImageElement;
    const brokenSrc = img.getAttribute('src') || img.src || '';
    if (img.dataset['proxyTried'] !== '1') {
      const proxyUrl = this.getMediaFallbackUrl(brokenSrc);
      if (proxyUrl) {
        img.dataset['proxyTried'] = '1';
        img.src = proxyUrl;
        return;
      }
    }
    if (
      brokenSrc &&
      !brokenSrc.includes(fallbackUrl) &&
      !brokenSrc.includes(this.defaultLogoUrl) &&
      !brokenSrc.includes('/public/media/image')
    ) {
      this.failedImageUrls.add(brokenSrc.trim());
    }
    if (!img.src.includes(fallbackUrl)) {
      img.src = fallbackUrl;
    }
  }
}
