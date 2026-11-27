import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export type BadgeShape =
  | 'SHIELD'
  | 'SQUARE'
  | 'CIRCLE'
  | 'TRIANGLE'
  | 'WIDE_TRIANGLE'
  | 'DIAMOND'
  | 'FLAG'
  | 'CREST_WITH_RIBBON'
  | 'OVAL_SHIELD'
  | 'ELLIPSE';
export type PatternType = 'PLAIN' | 'SASH' | 'STRIPES_V' | 'STRIPES_H' | 'CHECKER';

export interface ScannedLogo {
  shapeType: BadgeShape;
  patternType: PatternType;
  primaryColor: string;
  secondaryColor: string;
  tertiaryColor: string;
  quaternaryColor: string;
  quinaryColor: string;
}

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  w: number;
  h: number;
  solidPixels: number;
}

@Injectable({ providedIn: 'root' })
export class LogoScannerService {
  private readonly http = inject(HttpClient);

  public scanImage(url: string): Promise<ScannedLogo> {
    return this.loadImage(url)
      .catch(() => this.loadViaBackendProxy(url))
      .then((img) => this.extractShapeAndColors(img));
  }

  private async loadViaBackendProxy(url: string): Promise<HTMLImageElement> {
    const blob = await firstValueFrom(
      this.http.get(`${environment.apiUrl}/admin/logo-proxy`, {
        params: { url },
        responseType: 'blob',
      }),
    );
    const objectUrl = URL.createObjectURL(blob);
    try {
      return await this.loadImage(objectUrl);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  private loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (!url.startsWith('blob:')) {
        img.crossOrigin = 'Anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => reject('Błąd wczytywania obrazka. Link uszkodzony lub zablokowany.');
      img.src = url;
    });
  }

  private extractShapeAndColors(img: HTMLImageElement): ScannedLogo {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    if (!ctx) throw new Error('Brak kontekstu Canvas');

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    // NOWE: Dokładne docinanie tła do kształtów
    const bounds = this.getTightBounds(imageData);

    if (bounds.w <= 0 || bounds.h <= 0) {
      return this.getDefaultScannedLogo();
    }

    // NOWE: Algorytmy oparte na ciasnych "bounds" dla lepszego wyłapywania rombów/flag
    const shape = this.detectSmartShape(imageData, bounds);
    const pattern = this.detectPattern(imageData, bounds);

    // STARE: Twój oryginalny, lepszy ekstraktor kolorów
    const colors = this.extractSpatialColors(imageData.data, canvas.width, canvas.height);

    return {
      shapeType: shape,
      patternType: pattern,
      primaryColor: colors.primary,
      secondaryColor: colors.secondary,
      tertiaryColor: colors.tertiary,
      quaternaryColor: colors.quaternary,
      quinaryColor: colors.quinary,
    };
  }

  private getDefaultScannedLogo(): ScannedLogo {
    return {
      shapeType: 'SHIELD',
      patternType: 'PLAIN',
      primaryColor: '#B0B0B0',
      secondaryColor: '#CCCCCC',
      tertiaryColor: '#464646',
      quaternaryColor: '#ffffff',
      quinaryColor: '#FFD700',
    };
  }

  // --- KROK 1: CIASNE ODCINANIE PRZEZROCZYSTEGO TŁA ---
  private getTightBounds(imageData: ImageData): Bounds {
    const data = imageData.data;
    const w = imageData.width;
    const h = imageData.height;

    let minX = w,
      maxX = 0,
      minY = h,
      maxY = 0;
    let solidPixels = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 50) {
          solidPixels++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    return {
      minX,
      maxX,
      minY,
      maxY,
      w: Math.max(maxX - minX, 1),
      h: Math.max(maxY - minY, 1),
      solidPixels,
    };
  }

  // --- KROK 2: WYKRYWANIE KSZTAŁTU NA BAZIE MATEMATYCZNEGO PROFILU ---
  private detectSmartShape(imageData: ImageData, bounds: Bounds): BadgeShape {
    const data = imageData.data;
    const imgW = imageData.width;
    const { minX, maxX, minY, w, h, solidPixels } = bounds;

    const aspectRatio = w / h;
    const totalBoxPixels = w * h;
    const fillRatio = solidPixels / totalBoxPixels;

    const getRowWidth = (yPct: number) => {
      const y = Math.floor(minY + h * yPct);
      let rMin = imgW,
        rMax = 0;
      for (let x = minX; x <= maxX; x++) {
        if (data[(y * imgW + x) * 4 + 3] > 100) {
          if (x < rMin) rMin = x;
          if (x > rMax) rMax = x;
        }
      }
      return rMax >= rMin ? rMax - rMin : 0;
    };

    const w10 = getRowWidth(0.1);
    const w25 = getRowWidth(0.25);
    const w50 = getRowWidth(0.5);
    const w75 = getRowWidth(0.75);
    const w90 = getRowWidth(0.9);

    if (aspectRatio > 1.25) {
      if (fillRatio > 0.75) return 'ELLIPSE';
      return 'FLAG';
    }

    if (w50 > w10 * 1.8 && w50 > w90 * 1.8 && fillRatio < 0.65) {
      return 'DIAMOND';
    }

    if (aspectRatio >= 0.85 && aspectRatio <= 1.15 && fillRatio > 0.7 && fillRatio < 0.88) {
      if (w10 < w * 0.8 && w90 < w * 0.8 && w50 > w * 0.9) {
        return 'CIRCLE';
      }
    }

    if (w90 > w75 * 1.15 || (w10 > w * 0.8 && w90 > w * 0.6 && w75 < w * 0.55)) {
      return 'CREST_WITH_RIBBON';
    }

    if (w10 > w50 && w50 > w90 * 1.5) {
      return 'TRIANGLE';
    }

    if (fillRatio > 0.92) return 'SQUARE';

    return 'SHIELD';
  }

  // --- KROK 3: WYKRYWANIE WZORU NA BAZIE RDZENIA HERBU ---
  private detectPattern(imageData: ImageData, bounds: Bounds): PatternType {
    const data = imageData.data;
    const imgW = imageData.width;

    const coreMinX = Math.floor(bounds.minX + bounds.w * 0.35);
    const coreMaxX = Math.floor(bounds.minX + bounds.w * 0.65);
    const coreMinY = Math.floor(bounds.minY + bounds.h * 0.35);
    const coreMaxY = Math.floor(bounds.minY + bounds.h * 0.65);

    const getTransitions = (isVertical: boolean, fixedPos: number) => {
      let changes = 0;
      let lastHex = '';
      const start = isVertical ? coreMinY : coreMinX;
      const end = isVertical ? coreMaxY : coreMaxX;

      for (let i = start; i <= end; i += 3) {
        const x = isVertical ? fixedPos : i;
        const y = isVertical ? i : fixedPos;
        const idx = (y * imgW + x) * 4;

        if (data[idx + 3] < 150) continue;

        const hex = this.quantizeColor(data[idx], data[idx + 1], data[idx + 2]);

        if (lastHex !== '' && hex !== lastHex) {
          changes++;
        }
        lastHex = hex;
      }
      return changes;
    };

    const midX1 = Math.floor(bounds.minX + bounds.w * 0.4);
    const midX2 = Math.floor(bounds.minX + bounds.w * 0.6);
    const midY1 = Math.floor(bounds.minY + bounds.h * 0.4);
    const midY2 = Math.floor(bounds.minY + bounds.h * 0.6);

    const hChanges = (getTransitions(false, midY1) + getTransitions(false, midY2)) / 2;
    const vChanges = (getTransitions(true, midX1) + getTransitions(true, midX2)) / 2;

    if (hChanges >= 1.5 && vChanges >= 1.5) return 'CHECKER';
    if (hChanges >= 1.5 && vChanges < 1.0) return 'STRIPES_V';
    if (vChanges >= 1.5 && hChanges < 1.0) return 'STRIPES_H';
    if (hChanges > 0.5 || vChanges > 0.5) return 'SASH';

    return 'PLAIN';
  }

  // --- KROK 4: EKSTRAKCJA KOLORÓW (Oryginalna, sprawdzona wersja) ---
  private extractSpatialColors(data: Uint8ClampedArray, width: number, height: number) {
    let minX = width,
      maxX = 0,
      minY = height,
      maxY = 0;
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        if (data[(y * width + x) * 4 + 3] > 50) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const radiusX = (maxX - minX) / 2;
    const radiusY = (maxY - minY) / 2;

    const coreColors: Record<string, number> = {};
    const edgeColors: Record<string, number> = {};
    const accentCandidates: { hex: string; saturation: number }[] = [];

    for (let y = minY; y <= maxY; y += 3) {
      for (let x = minX; x <= maxX; x += 3) {
        const idx = (y * width + x) * 4;
        if (data[idx + 3] < 200) continue;

        const r = data[idx],
          g = data[idx + 1],
          b = data[idx + 2];
        const hex = this.quantizeColor(r, g, b);
        const diff = Math.max(r, g, b) - Math.min(r, g, b);

        if (diff > 40 && hex !== '#ffffff' && hex !== '#464646') {
          accentCandidates.push({ hex, saturation: diff });
        }

        const dx = (x - centerX) / (radiusX || 1);
        const dy = (y - centerY) / (radiusY || 1);
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 0.85) edgeColors[hex] = (edgeColors[hex] || 0) + 1;
        else coreColors[hex] = (coreColors[hex] || 0) + 1;
      }
    }

    const sortedEdge = Object.entries(edgeColors).sort((a, b) => b[1] - a[1]);
    const sortedCore = Object.entries(coreColors).sort((a, b) => b[1] - a[1]);

    const tertiary = sortedEdge.length > 0 ? sortedEdge[0][0] : '#464646';
    const selectedCoreHexes: string[] = [];

    for (const [hex] of sortedCore) {
      let isTooClose = false;
      if (this.colorDistance(hex, tertiary) < 60) isTooClose = true;
      if (!isTooClose) {
        for (const sel of selectedCoreHexes) {
          if (this.colorDistance(hex, sel) < 60) {
            isTooClose = true;
            break;
          }
        }
      }
      if (!isTooClose) selectedCoreHexes.push(hex);
      if (selectedCoreHexes.length >= 3) break;
    }

    let primary = selectedCoreHexes[0] || '#B0B0B0';
    let secondary = selectedCoreHexes[1] || primary;
    let quaternary = selectedCoreHexes[2] || '#ffffff';
    let quinary = '';

    accentCandidates.sort((a, b) => b.saturation - a.saturation);
    for (const acc of accentCandidates) {
      if (
        this.colorDistance(acc.hex, primary) > 50 &&
        this.colorDistance(acc.hex, secondary) > 50 &&
        this.colorDistance(acc.hex, tertiary) > 50 &&
        this.colorDistance(acc.hex, quaternary) > 50
      ) {
        quinary = acc.hex;
        break;
      }
    }

    if (!quinary) quinary = '#FFD700';
    return { primary, secondary, tertiary, quaternary, quinary };
  }

  // (Oryginalna, sprawdzona wersja kwantyzacji)
  private quantizeColor(r: number, g: number, b: number): string {
    if (r > 220 && g > 220 && b > 220) return '#ffffff';
    if (r < 35 && g < 35 && b < 35) return '#494949';
    const step = 32;
    return this.rgbToHex(
      Math.round(r / step) * step,
      Math.round(g / step) * step,
      Math.round(b / step) * step,
    );
  }

  private rgbToHex(r: number, g: number, b: number): string {
    return (
      '#' +
      [r, g, b]
        .map((x) => {
          const h = Math.min(255, Math.max(0, x)).toString(16);
          return h.length === 1 ? '0' + h : h;
        })
        .join('')
    );
  }

  private colorDistance(hex1: string, hex2: string): number {
    if (!hex1 || !hex2) return 0;
    const r1 = parseInt(hex1.substring(1, 3), 16);
    const g1 = parseInt(hex1.substring(3, 5), 16);
    const b1 = parseInt(hex1.substring(5, 7), 16);
    const r2 = parseInt(hex2.substring(1, 3), 16);
    const g2 = parseInt(hex2.substring(3, 5), 16);
    const b2 = parseInt(hex2.substring(5, 7), 16);
    return Math.sqrt(Math.pow(r1 - r2, 2) + Math.pow(g1 - g2, 2) + Math.pow(b1 - b2, 2));
  }
}
