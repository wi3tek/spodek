import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BadgeShape, BorderStyle, PatternType, TopElement } from '../models/team.model';

export type { BadgeShape, BorderStyle, PatternType, TopElement };

export interface ScannedLogo {
  shapeType: BadgeShape;
  patternType: PatternType;
  topElement: TopElement;
  borderStyle: BorderStyle;
  primaryColor: string;
  secondaryColor: string;
  tertiaryColor: string;
  quaternaryColor: string;
  quinaryColor: string;
  topElementColor: string;
  previewDataUrl?: string;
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

interface Cluster {
  r: number;
  g: number;
  b: number;
  hex: string;
  count: number;
  saturation: number;
}

const TEMPLATE_SIZE = 32;

const CANONICAL_SHAPE_PATHS: Partial<Record<BadgeShape, string>> = {
  SHIELD: 'M 10 14 Q 50 7 90 14 L 89 56 C 86 86 67 103 50 111 C 33 103 14 86 11 56 Z',
  OVAL_SHIELD: 'M 50 7 A 39 51 0 1 0 50 109 A 39 51 0 1 0 50 7 Z',
  CIRCLE: 'M 50 10 A 48 48 0 1 0 50 106 A 48 48 0 1 0 50 10 Z',
  DIAMOND: 'M 50 6 L 93 58 L 50 110 L 7 58 Z',
  BULGED_SHIELD:
    'M 16 14 L 84 14 C 95 36 96 74 80 94 C 70 106 58 110 50 112 C 42 110 30 106 20 94 C 4 74 5 36 16 14 Z',
  CREST_WITH_RIBBON:
    'M 10 10 L 90 10 L 88 62 C 88 74 84 80 96 86 L 98 97 Q 50 115 2 97 L 4 86 C 16 80 12 74 12 62 Z',
  SCALLOPED_SHIELD:
    'M 10 20 Q 26 8 36 18 Q 50 6 64 18 Q 74 8 90 20 L 88 58 C 84 86 67 103 50 111 C 33 103 16 86 12 58 Z',
  PENTAGON: 'M 50 8 L 92 38 L 76 105 L 24 105 L 8 38 Z',
};

@Injectable({ providedIn: 'root' })
export class LogoScannerService {
  private readonly http = inject(HttpClient);
  private shapeTemplatesCache: Map<BadgeShape, Uint8Array> | null = null;

  public async scanImage(url: string): Promise<ScannedLogo> {
    let loadedViaProxy = false;
    let img: HTMLImageElement;

    try {
      img = await this.loadImage(url);
    } catch {
      img = await this.loadViaBackendProxy(url);
      loadedViaProxy = true;
    }

    const result = this.analyzeImage(img);
    if (loadedViaProxy) {
      result.previewDataUrl = this.createPreviewDataUrl(img);
    }
    return result;
  }

  public async scanFile(file: File): Promise<ScannedLogo> {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await this.loadImage(objectUrl);
      return this.analyzeImage(img);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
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
      if (!url.startsWith('blob:') && !url.startsWith('data:')) {
        img.crossOrigin = 'Anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Błąd wczytywania obrazka.'));
      img.src = url;
    });
  }

  private createPreviewDataUrl(img: HTMLImageElement): string | undefined {
    const maxDim = 180;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round((img.width || 1) * scale));
    const h = Math.max(1, Math.round((img.height || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, w, h);
    try {
      return canvas.toDataURL('image/png');
    } catch {
      return undefined;
    }
  }

  private analyzeImage(img: HTMLImageElement): ScannedLogo {
    const maxSize = 160;
    const srcW = Math.max(1, img.naturalWidth || img.width);
    const srcH = Math.max(1, img.naturalHeight || img.height);
    const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
    const w = Math.max(16, Math.round(srcW * scale));
    const h = Math.max(16, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Brak kontekstu Canvas');
    }

    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(img, 0, 0, w, h);

    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    const fgMask = this.buildForegroundMask(data, w, h);
    const fullBounds = this.computeMaskBounds(fgMask, w, h, 0, h - 1);
    if (fullBounds.solidPixels < 16) {
      return this.getDefaultScannedLogo();
    }

    const { topElement, topBounds, mainBounds } = this.detectTopAndMainBounds(
      fgMask,
      w,
      h,
      fullBounds,
    );

    const clusters = this.extractClusters(data, fgMask, w, h, mainBounds);
    const colors = this.assignColorRoles(
      data,
      fgMask,
      w,
      h,
      mainBounds,
      topBounds,
      topElement,
      clusters,
    );

    const shapeType = this.detectShape(fgMask, w, h, mainBounds);
    const patternType = this.detectPattern(
      data,
      fgMask,
      w,
      h,
      mainBounds,
      colors.primary,
      colors.secondary,
      colors.quaternary,
    );

    const borderStyle: BorderStyle =
      colors.quaternary !== '#FFFFFF' && this.colorDistance(colors.quaternary, colors.primary) > 40
        ? 'DOUBLE'
        : 'DOUBLE';

    return {
      shapeType,
      patternType,
      topElement,
      borderStyle,
      primaryColor: colors.primary,
      secondaryColor: colors.secondary,
      tertiaryColor: colors.tertiary,
      quaternaryColor: colors.quaternary,
      quinaryColor: colors.quinary,
      topElementColor: colors.topColor,
    };
  }

  private getDefaultScannedLogo(): ScannedLogo {
    return {
      shapeType: 'SHIELD',
      patternType: 'PLAIN',
      topElement: 'NONE',
      borderStyle: 'DOUBLE',
      primaryColor: '#B0B0B0',
      secondaryColor: '#CCCCCC',
      tertiaryColor: '#1A1A1A',
      quaternaryColor: '#FFFFFF',
      quinaryColor: '#FFD700',
      topElementColor: '#FFD700',
    };
  }

  // --- KROK 1: MASKA PIERWSZEGO PLANU (ALPHA + FLOOD-FILL TŁA) ---
  private buildForegroundMask(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
    const total = w * h;
    const mask = new Uint8Array(total);
    let transparentCount = 0;

    for (let i = 0; i < total; i++) {
      if (data[i * 4 + 3] < 40) transparentCount++;
    }

    if (transparentCount >= total * 0.04) {
      for (let i = 0; i < total; i++) {
        mask[i] = data[i * 4 + 3] >= 120 ? 1 : 0;
      }
      return mask;
    }

    // Obraz bez przezroczystości (np. JPG z jednolitym tłem): flood-fill od krawędzi
    mask.fill(1);
    const corners = [
      [0, 0],
      [w - 1, 0],
      [0, h - 1],
      [w - 1, h - 1],
    ];
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    for (const [cx, cy] of corners) {
      const idx = (cy * w + cx) * 4;
      bgR += data[idx];
      bgG += data[idx + 1];
      bgB += data[idx + 2];
    }
    bgR = Math.round(bgR / 4);
    bgG = Math.round(bgG / 4);
    bgB = Math.round(bgB / 4);

    const threshold = bgR > 220 && bgG > 220 && bgB > 220 ? 52 : 40;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (x: number, y: number) => {
      const p = y * w + x;
      if (visited[p]) return;
      const idx = p * 4;
      const dist = Math.hypot(data[idx] - bgR, data[idx + 1] - bgG, data[idx + 2] - bgB);
      if (dist <= threshold) {
        visited[p] = 1;
        mask[p] = 0;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x++) {
      tryEnqueue(x, 0);
      tryEnqueue(x, h - 1);
    }
    for (let y = 1; y < h - 1; y++) {
      tryEnqueue(0, y);
      tryEnqueue(w - 1, y);
    }

    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) tryEnqueue(x - 1, y);
      if (x + 1 < w) tryEnqueue(x + 1, y);
      if (y > 0) tryEnqueue(x, y - 1);
      if (y + 1 < h) tryEnqueue(x, y + 1);
    }

    return mask;
  }

  private computeMaskBounds(
    mask: Uint8Array,
    w: number,
    h: number,
    yStart: number,
    yEnd: number,
  ): Bounds {
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;
    let solidPixels = 0;

    const y0 = Math.max(0, yStart);
    const y1 = Math.min(h - 1, yEnd);

    for (let y = y0; y <= y1; y++) {
      const rowOffset = y * w;
      for (let x = 0; x < w; x++) {
        if (mask[rowOffset + x]) {
          solidPixels++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (solidPixels === 0) {
      return { minX: 0, maxX: 0, minY: 0, maxY: 0, w: 0, h: 0, solidPixels: 0 };
    }

    return {
      minX,
      maxX,
      minY,
      maxY,
      w: Math.max(1, maxX - minX + 1),
      h: Math.max(1, maxY - minY + 1),
      solidPixels,
    };
  }

  // --- KROK 2: DETEKCJA GWIAZDEK / KORONY NAD TARCZĄ ---
  private detectTopAndMainBounds(
    mask: Uint8Array,
    w: number,
    h: number,
    full: Bounds,
  ): { topElement: TopElement; topBounds: Bounds | null; mainBounds: Bounds } {
    const scanMaxY = Math.min(full.maxY, full.minY + Math.floor(full.h * 0.28));
    const rowRuns: { count: number; fill: number; span: number }[] = [];

    for (let y = full.minY; y <= scanMaxY; y++) {
      let runs = 0;
      let inRun = false;
      let runLen = 0;
      let fill = 0;
      let rowMinX = w;
      let rowMaxX = 0;

      for (let x = full.minX; x <= full.maxX; x++) {
        if (mask[y * w + x]) {
          fill++;
          if (x < rowMinX) rowMinX = x;
          if (x > rowMaxX) rowMaxX = x;
          if (!inRun) {
            inRun = true;
            runLen = 1;
          } else {
            runLen++;
          }
        } else if (inRun) {
          if (runLen >= 2) runs++;
          inRun = false;
          runLen = 0;
        }
      }
      if (inRun && runLen >= 2) runs++;
      rowRuns.push({
        count: runs,
        fill: fill / full.w,
        span: rowMaxX >= rowMinX ? (rowMaxX - rowMinX + 1) / full.w : 0,
      });
    }

    // Szukamy wyraźnej przerwy (gap) między górnym elementem a główną tarczą
    let seenTop = false;
    let gapY = -1;
    for (let i = 0; i < rowRuns.length; i++) {
      const r = rowRuns[i];
      if (r.fill > 0.03) seenTop = true;
      if (seenTop && r.fill <= 0.025 && i >= 2) {
        // Sprawdź, czy poniżej przerwy jest duży główny korpus
        const below = this.computeMaskBounds(mask, w, h, full.minY + i + 1, full.maxY);
        if (below.solidPixels > full.solidPixels * 0.65 && below.h >= full.h * 0.65) {
          gapY = full.minY + i;
          break;
        }
      }
    }

    if (gapY > full.minY) {
      const topBounds = this.computeMaskBounds(mask, w, h, full.minY, gapY - 1);
      const mainBounds = this.computeMaskBounds(mask, w, h, gapY + 1, full.maxY);
      const topElement = this.classifyDetachedTop(mask, w, topBounds, mainBounds);
      if (topElement !== 'NONE') {
        return { topElement, topBounds, mainBounds };
      }
    }

    // Przypadek stykających się gwiazdek/korony na górnej krawędzi (wąska góra < 34% przed szerokim blokiem)
    let multiRunRows = 0;
    let narrowPeakEnd = -1;
    for (let i = 0; i < Math.min(rowRuns.length, Math.floor(full.h * 0.18)); i++) {
      if (rowRuns[i].count >= 2 && rowRuns[i].fill < 0.35) {
        multiRunRows++;
        narrowPeakEnd = full.minY + i;
      } else if (rowRuns[i].fill >= 0.55) {
        break;
      }
    }

    if (multiRunRows >= 3 && narrowPeakEnd > full.minY) {
      const topBounds = this.computeMaskBounds(mask, w, h, full.minY, narrowPeakEnd);
      const avgRuns =
        rowRuns.slice(0, narrowPeakEnd - full.minY + 1).reduce((s, r) => s + r.count, 0) /
        (narrowPeakEnd - full.minY + 1);
      const topElement: TopElement =
        avgRuns >= 2.6 ? (topBounds.w / full.w > 0.45 ? 'CROWN' : 'STAR_3') : 'STAR_2';
      return { topElement, topBounds, mainBounds: full };
    }

    return { topElement: 'NONE', topBounds: null, mainBounds: full };
  }

  private classifyDetachedTop(
    mask: Uint8Array,
    w: number,
    top: Bounds,
    main: Bounds,
  ): TopElement {
    if (top.solidPixels < 6) return 'NONE';

    // Projekcja pozioma kolumn w topBounds -> zliczamy rozdzielone grupy poziome
    const colOccupied: boolean[] = [];
    for (let x = top.minX; x <= top.maxX; x++) {
      let any = false;
      for (let y = top.minY; y <= top.maxY; y++) {
        if (mask[y * w + x]) {
          any = true;
          break;
        }
      }
      colOccupied.push(any);
    }

    let groups = 0;
    let inGroup = false;
    let gapLen = 0;
    for (const occ of colOccupied) {
      if (occ) {
        if (!inGroup) {
          groups++;
          inGroup = true;
        }
        gapLen = 0;
      } else if (inGroup) {
        gapLen++;
        if (gapLen >= 2) {
          inGroup = false;
        }
      }
    }

    if (groups >= 3) return 'STAR_3';
    if (groups === 2) return 'STAR_2';

    const widthRatio = top.w / Math.max(1, main.w);
    const aspect = top.w / Math.max(1, top.h);
    // Korona jest zwykle szersza względem tarczy lub wyraźnie spłaszczona z wieloma zębami u góry
    if (widthRatio > 0.34 && aspect > 1.45) {
      return 'CROWN';
    }
    return 'STAR_1';
  }

  // --- KROK 3: KLASTROWANIE KOLORÓW (K-MEANS Z ODRZUCENIEM ANTYALIASINGU) ---
  private extractClusters(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    h: number,
    bounds: Bounds,
  ): Cluster[] {
    const bucketCounts = new Map<string, { r: number; g: number; b: number; count: number }>();

    const collectSamples = (strictFlat: boolean) => {
      bucketCounts.clear();
      for (let y = bounds.minY; y <= bounds.maxY; y++) {
        for (let x = bounds.minX; x <= bounds.maxX; x++) {
          const p = y * w + x;
          if (!mask[p]) continue;

          // Pomijamy piksele bezpośrednio stykające się z tłem (antyaliasing krawędzi)
          if (
            x === 0 ||
            x === w - 1 ||
            y === 0 ||
            y === h - 1 ||
            !mask[p - 1] ||
            !mask[p + 1] ||
            !mask[p - w] ||
            !mask[p + w]
          ) {
            continue;
          }

          const idx = p * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          if (strictFlat) {
            const idxR = (p + 1) * 4;
            const idxD = (p + w) * 4;
            const diffR =
              Math.abs(r - data[idxR]) + Math.abs(g - data[idxR + 1]) + Math.abs(b - data[idxR + 2]);
            const diffD =
              Math.abs(r - data[idxD]) + Math.abs(g - data[idxD + 1]) + Math.abs(b - data[idxD + 2]);
            if (diffR > 60 || diffD > 60) continue;
          }

          const br = Math.round(r / 12) * 12;
          const bg = Math.round(g / 12) * 12;
          const bb = Math.round(b / 12) * 12;
          const key = `${br},${bg},${bb}`;
          const prev = bucketCounts.get(key);
          if (prev) {
            prev.r += r;
            prev.g += g;
            prev.b += b;
            prev.count++;
          } else {
            bucketCounts.set(key, { r, g, b, count: 1 });
          }
        }
      }
    };

    collectSamples(true);
    if (bucketCounts.size === 0) {
      collectSamples(false);
    }

    const samples = Array.from(bucketCounts.values())
      .map((s) => ({
        r: s.r / s.count,
        g: s.g / s.count,
        b: s.b / s.count,
        count: s.count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 72);

    if (samples.length === 0) {
      return [
        { r: 176, g: 176, b: 176, hex: '#B0B0B0', count: 1, saturation: 0 },
      ];
    }

    // Deterministyczna inicjalizacja centroidów (najczęstszy + najdalsze kolory)
    const k = Math.min(6, samples.length);
    const centroids: { r: number; g: number; b: number }[] = [
      { r: samples[0].r, g: samples[0].g, b: samples[0].b },
    ];

    while (centroids.length < k) {
      let bestSample = samples[0];
      let bestScore = -1;
      for (const s of samples) {
        let minDist = Infinity;
        for (const c of centroids) {
          const d = Math.hypot(s.r - c.r, s.g - c.g, s.b - c.b);
          if (d < minDist) minDist = d;
        }
        const score = minDist * Math.sqrt(s.count);
        if (score > bestScore) {
          bestScore = score;
          bestSample = s;
        }
      }
      centroids.push({ r: bestSample.r, g: bestSample.g, b: bestSample.b });
    }

    // Ważony K-Means (8 iteracji)
    for (let iter = 0; iter < 8; iter++) {
      const sums = centroids.map(() => ({ r: 0, g: 0, b: 0, w: 0 }));
      for (const s of samples) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let ci = 0; ci < centroids.length; ci++) {
          const c = centroids[ci];
          const d = Math.hypot(s.r - c.r, s.g - c.g, s.b - c.b);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = ci;
          }
        }
        sums[bestIdx].r += s.r * s.count;
        sums[bestIdx].g += s.g * s.count;
        sums[bestIdx].b += s.b * s.count;
        sums[bestIdx].w += s.count;
      }
      for (let ci = 0; ci < centroids.length; ci++) {
        if (sums[ci].w > 0) {
          centroids[ci].r = sums[ci].r / sums[ci].w;
          centroids[ci].g = sums[ci].g / sums[ci].w;
          centroids[ci].b = sums[ci].b / sums[ci].w;
        }
      }
    }

    // Zliczamy wagi i łączymy zbyt bliskie klastry (< 42)
    const rawClusters: Cluster[] = centroids.map((c) => ({
      r: Math.round(c.r),
      g: Math.round(c.g),
      b: Math.round(c.b),
      hex: '',
      count: 0,
      saturation: Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b),
    }));

    for (const s of samples) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let ci = 0; ci < rawClusters.length; ci++) {
        const c = rawClusters[ci];
        const d = Math.hypot(s.r - c.r, s.g - c.g, s.b - c.b);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = ci;
        }
      }
      rawClusters[bestIdx].count += s.count;
    }

    const merged: Cluster[] = [];
    for (const c of rawClusters.filter((x) => x.count > 0).sort((a, b) => b.count - a.count)) {
      const target = merged.find((m) => Math.hypot(m.r - c.r, m.g - c.g, m.b - c.b) < 42);
      if (target) {
        const totalW = target.count + c.count;
        target.r = Math.round((target.r * target.count + c.r * c.count) / totalW);
        target.g = Math.round((target.g * target.count + c.g * c.count) / totalW);
        target.b = Math.round((target.b * target.count + c.b * c.count) / totalW);
        target.count = totalW;
        target.saturation = Math.max(target.r, target.g, target.b) - Math.min(target.r, target.g, target.b);
      } else {
        merged.push({ ...c });
      }
    }

    for (const c of merged) {
      c.hex = this.snapCleanHex(c.r, c.g, c.b);
    }
    return merged;
  }

  private assignColorRoles(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    h: number,
    main: Bounds,
    topBounds: Bounds | null,
    topElement: TopElement,
    clusters: Cluster[],
  ) {
    const cx = (main.minX + main.maxX) / 2;
    const cy = (main.minY + main.maxY) / 2;
    const rx = Math.max(1, main.w / 2);
    const ry = Math.max(1, main.h / 2);

    const edgeVotes = new Map<string, number>();
    const ringVotes = new Map<string, number>();
    const coreVotes = new Map<string, number>();

    const step = Math.max(1, Math.floor(Math.min(main.w, main.h) / 48));

    for (let y = main.minY; y <= main.maxY; y += step) {
      for (let x = main.minX; x <= main.maxX; x += step) {
        const p = y * w + x;
        if (!mask[p]) continue;
        // Pomijamy bezpośrednią 1px krawędź antyaliasingu
        if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
          if (!mask[p - 1] || !mask[p + 1] || !mask[p - w] || !mask[p + w]) continue;
        }

        const idx = p * 4;
        const hex = this.nearestClusterHex(data[idx], data[idx + 1], data[idx + 2], clusters);
        const rNorm = Math.hypot((x - cx) / rx, (y - cy) / ry);

        if (rNorm > 0.85) {
          edgeVotes.set(hex, (edgeVotes.get(hex) || 0) + 1);
        } else if (rNorm > 0.68) {
          ringVotes.set(hex, (ringVotes.get(hex) || 0) + 1);
        } else {
          coreVotes.set(hex, (coreVotes.get(hex) || 0) + 1);
        }
      }
    }

    const sortedEdge = Array.from(edgeVotes.entries()).sort((a, b) => b[1] - a[1]);
    const sortedRing = Array.from(ringVotes.entries()).sort((a, b) => b[1] - a[1]);
    const sortedCore = Array.from(coreVotes.entries()).sort((a, b) => b[1] - a[1]);

    const tertiary = sortedEdge[0]?.[0] || clusters[clusters.length - 1]?.hex || '#1A1A1A';

    const corePicked: string[] = [];
    for (const [hex] of sortedCore) {
      if (corePicked.every((sel) => this.colorDistance(hex, sel) >= 48)) {
        corePicked.push(hex);
      }
      if (corePicked.length >= 3) break;
    }

    const primary = corePicked[0] || clusters[0]?.hex || '#B0B0B0';
    let secondary = corePicked[1] || '';
    if (!secondary) {
      const ringAlt = sortedRing.find(
        ([hex]) =>
          this.colorDistance(hex, primary) >= 45 && this.colorDistance(hex, tertiary) >= 35,
      );
      const anyAlt = clusters.find(
        (c) => this.colorDistance(c.hex, primary) >= 48 && this.colorDistance(c.hex, tertiary) >= 35,
      );
      secondary = ringAlt?.[0] || anyAlt?.hex || primary;
    }

    let quaternary =
      sortedRing.find(
        ([hex]) =>
          this.colorDistance(hex, primary) >= 42 &&
          this.colorDistance(hex, secondary) >= 42 &&
          this.colorDistance(hex, tertiary) >= 42,
      )?.[0] ||
      corePicked[2] ||
      '';

    if (!quaternary) {
      const hasWhite = clusters.some((c) => c.hex === '#FFFFFF' && c.count >= 12);
      quaternary = hasWhite ? '#FFFFFF' : '#FFFFFF';
    }

    let topColor = '';
    if (topElement !== 'NONE' && topBounds) {
      const topVotes = new Map<string, number>();
      for (let y = topBounds.minY; y <= topBounds.maxY; y++) {
        for (let x = topBounds.minX; x <= topBounds.maxX; x++) {
          const p = y * w + x;
          if (!mask[p]) continue;
          const idx = p * 4;
          const hex = this.nearestClusterHex(data[idx], data[idx + 1], data[idx + 2], clusters);
          topVotes.set(hex, (topVotes.get(hex) || 0) + 1);
        }
      }
      const bestTop = Array.from(topVotes.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (bestTop) topColor = bestTop;
    }

    const accentCandidate = [...clusters]
      .filter(
        (c) =>
          c.saturation > 45 &&
          this.colorDistance(c.hex, primary) >= 45 &&
          this.colorDistance(c.hex, secondary) >= 45 &&
          this.colorDistance(c.hex, tertiary) >= 45,
      )
      .sort((a, b) => b.saturation - a.saturation)[0];

    const quinary = topColor || accentCandidate?.hex || '#FFD700';

    return {
      primary,
      secondary,
      tertiary,
      quaternary,
      quinary,
      topColor: topColor || quinary,
    };
  }

  private nearestClusterHex(r: number, g: number, b: number, clusters: Cluster[]): string {
    let best = clusters[0]?.hex || '#B0B0B0';
    let bestDist = Infinity;
    for (const c of clusters) {
      const d = Math.hypot(r - c.r, g - c.g, b - c.b);
      if (d < bestDist) {
        bestDist = d;
        best = c.hex;
      }
    }
    return best;
  }

  private snapCleanHex(r: number, g: number, b: number): string {
    if (r > 234 && g > 234 && b > 234) return '#FFFFFF';
    if (r < 28 && g < 28 && b < 28) return '#1A1A1A';
    return this.rgbToHex(r, g, b).toUpperCase();
  }

  // --- KROK 4: ROZPOZNAWANIE KSZTAŁTU (IOU + CECHY GEOMETRYCZNE) ---
  private detectShape(mask: Uint8Array, w: number, h: number, bounds: Bounds): BadgeShape {
    const aspectRatio = bounds.w / Math.max(1, bounds.h);
    const fillRatio = bounds.solidPixels / Math.max(1, bounds.w * bounds.h);

    if (aspectRatio > 1.28) {
      return fillRatio > 0.72 ? 'ELLIPSE' : 'FLAG';
    }

    const getRowWidth = (yPct: number) => {
      const y = Math.min(bounds.maxY, Math.max(bounds.minY, Math.floor(bounds.minY + bounds.h * yPct)));
      let rMin = bounds.maxX + 1;
      let rMax = bounds.minX - 1;
      for (let x = bounds.minX; x <= bounds.maxX; x++) {
        if (mask[y * w + x]) {
          if (x < rMin) rMin = x;
          if (x > rMax) rMax = x;
        }
      }
      return rMax >= rMin ? (rMax - rMin + 1) / bounds.w : 0;
    };

    const w10 = getRowWidth(0.1);
    const w30 = getRowWidth(0.3);
    const w50 = getRowWidth(0.5);
    const w74 = getRowWidth(0.74);
    const w88 = getRowWidth(0.88);

    // Wariant wsteczny dla bardzo spiczastych trójkątów
    if (w10 > 0.78 && w50 < 0.62 && w88 < 0.25) {
      return 'TRIANGLE';
    }

    // Znormalizowana maska 32x32 konturu + dopasowanie IoU do wzorców SVG
    const normMask = this.resampleMask32(mask, w, bounds);
    const templates = this.getShapeTemplates();

    let bestShape: BadgeShape = 'SHIELD';
    let bestScore = -1;

    // Odchylenie promieniowe do wykrywania idealnych kół
    const radialCv = this.computeRadialCV(mask, w, bounds);

    for (const [shape, tpl] of templates.entries()) {
      let score = this.computeIoU(normMask, tpl);

      if (shape === 'CIRCLE') {
        if (aspectRatio >= 0.86 && aspectRatio <= 1.15 && radialCv < 0.085 && fillRatio > 0.68) {
          score += 0.14;
        } else if (radialCv > 0.14) {
          score -= 0.08;
        }
      } else if (shape === 'DIAMOND') {
        if (w50 > 0.82 && w10 < 0.36 && w88 < 0.36 && fillRatio < 0.64) {
          score += 0.14;
        }
      } else if (shape === 'CREST_WITH_RIBBON') {
        if (w88 > w74 * 1.07 && w88 > 0.62) {
          score += 0.14;
        }
      } else if (shape === 'PENTAGON') {
        if (w10 < 0.45 && w50 > 0.82 && w88 > 0.45) {
          score += 0.1;
        }
      } else if (shape === 'BULGED_SHIELD') {
        if (w50 > w10 * 1.1 && w30 > 0.85 && w88 < 0.45) {
          score += 0.06;
        }
      } else if (shape === 'OVAL_SHIELD') {
        if (aspectRatio < 0.86 && w10 < 0.65 && w50 > 0.9 && w88 < 0.65) {
          score += 0.08;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestShape = shape;
      }
    }

    return bestShape;
  }

  private computeRadialCV(mask: Uint8Array, w: number, b: Bounds): number {
    const cx = b.minX + b.w / 2;
    const cy = b.minY + b.h / 2;
    const maxR = Math.max(b.w, b.h) * 0.75;
    const radii: number[] = [];

    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      let lastHit = 0;
      for (let r = 1; r <= maxR; r += 0.75) {
        const px = Math.round(cx + dx * r);
        const py = Math.round(cy + dy * r);
        if (px < b.minX || px > b.maxX || py < b.minY || py > b.maxY) break;
        if (mask[py * w + px]) lastHit = r;
      }
      if (lastHit > 0) radii.push(lastHit);
    }

    if (radii.length < 12) return 1;
    const mean = radii.reduce((s, v) => s + v, 0) / radii.length;
    const variance = radii.reduce((s, v) => s + (v - mean) ** 2, 0) / radii.length;
    return Math.sqrt(variance) / Math.max(1, mean);
  }

  private resampleMask32(mask: Uint8Array, w: number, b: Bounds): Uint8Array {
    const out = new Uint8Array(TEMPLATE_SIZE * TEMPLATE_SIZE);
    for (let ty = 0; ty < TEMPLATE_SIZE; ty++) {
      const sy = Math.min(b.maxY, Math.floor(b.minY + ((ty + 0.5) / TEMPLATE_SIZE) * b.h));
      for (let tx = 0; tx < TEMPLATE_SIZE; tx++) {
        const sx = Math.min(b.maxX, Math.floor(b.minX + ((tx + 0.5) / TEMPLATE_SIZE) * b.w));
        out[ty * TEMPLATE_SIZE + tx] = mask[sy * w + sx] ? 1 : 0;
      }
    }
    return out;
  }

  private computeIoU(a: Uint8Array, b: Uint8Array): number {
    let intersection = 0;
    let union = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] && b[i]) intersection++;
      if (a[i] || b[i]) union++;
    }
    return union > 0 ? intersection / union : 0;
  }

  private getShapeTemplates(): Map<BadgeShape, Uint8Array> {
    if (this.shapeTemplatesCache) return this.shapeTemplatesCache;

    const map = new Map<BadgeShape, Uint8Array>();
    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = 100;
    rawCanvas.height = 120;
    const ctx = rawCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return map;

    for (const [shape, pathStr] of Object.entries(CANONICAL_SHAPE_PATHS)) {
      if (!pathStr) continue;
      ctx.clearRect(0, 0, 100, 120);
      ctx.fillStyle = '#000000';
      ctx.fill(new Path2D(pathStr));
      const imgData = ctx.getImageData(0, 0, 100, 120).data;
      const mask = new Uint8Array(100 * 120);
      for (let i = 0; i < mask.length; i++) {
        mask[i] = imgData[i * 4 + 3] > 120 ? 1 : 0;
      }
      const b = this.computeMaskBounds(mask, 100, 120, 0, 119);
      map.set(shape as BadgeShape, this.resampleMask32(mask, 100, b));
    }

    this.shapeTemplatesCache = map;
    return map;
  }

  // --- KROK 5: ROZPOZNAWANIE WZORU PRZESTRZENNEGO ---
  private detectPattern(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    h: number,
    bounds: Bounds,
    c1: string,
    c2: string,
    c4: string,
  ): PatternType {
    const N = 32;
    const grid = new Uint8Array(N * N); // 0=tło/inne, 1=c1, 2=c2, 3=c4
    let count1 = 0;
    let count2 = 0;
    let count4 = 0;

    // Pomijamy zewnętrzne 14% obrysu, by ramka nie fałszowała wzoru rdzenia
    const padX = Math.floor(bounds.w * 0.14);
    const padY = Math.floor(bounds.h * 0.14);
    const innerW = Math.max(4, bounds.w - padX * 2);
    const innerH = Math.max(4, bounds.h - padY * 2);

    for (let gy = 0; gy < N; gy++) {
      const sy = Math.min(bounds.maxY, bounds.minY + padY + Math.floor(((gy + 0.5) / N) * innerH));
      for (let gx = 0; gx < N; gx++) {
        const sx = Math.min(bounds.maxX, bounds.minX + padX + Math.floor(((gx + 0.5) / N) * innerW));
        const p = sy * w + sx;
        if (!mask[p]) continue;
        // Ignoruj krawędź
        if (sx > 0 && sx < w - 1 && sy > 0 && sy < h - 1) {
          if (!mask[p - 1] || !mask[p + 1] || !mask[p - w] || !mask[p + w]) continue;
        }
        const idx = p * 4;
        const hex = this.rgbToHex(data[idx], data[idx + 1], data[idx + 2]);
        const d1 = this.colorDistance(hex, c1);
        const d2 = this.colorDistance(hex, c2);
        const d4 = this.colorDistance(hex, c4);

        if (d1 <= d2 && d1 < 75) {
          grid[gy * N + gx] = 1;
          count1++;
        } else if (d2 < d1 && d2 < 75) {
          grid[gy * N + gx] = 2;
          count2++;
        } else if (d4 < 65) {
          grid[gy * N + gx] = 3;
          count4++;
        }
      }
    }

    const total12 = count1 + count2;
    if (total12 < 20) return 'PLAIN';

    // Sprawdź pierścień złożony z c4 wokół c1
    if (count2 < total12 * 0.1 && count4 > total12 * 0.2) {
      const ringScore = this.scoreRing(grid, N, 3, 1);
      if (ringScore > 0.72) return 'RING';
      return 'PLAIN';
    }

    if (count2 < total12 * 0.1) {
      return 'PLAIN';
    }

    // Symetryczna ocena wzorców przestrzennych (niezależnie od kolejności c1/c2)
    const scores: { pattern: PatternType; score: number }[] = [
      {
        pattern: 'HALVES_V',
        score: this.scoreTemplate(grid, N, (x) => (x < 0.5 ? 1 : 2)),
      },
      {
        pattern: 'HALVES_H',
        score: this.scoreTemplate(grid, N, (_, y) => (y < 0.5 ? 1 : 2)),
      },
      {
        pattern: 'QUARTERS',
        score: this.scoreTemplate(grid, N, (x, y) => ((x < 0.5) === (y < 0.5) ? 1 : 2)),
      },
      {
        pattern: 'CENTER_BAND',
        score: this.scoreTemplate(grid, N, (x) => (Math.abs(x - 0.5) < 0.17 ? 2 : 1)),
      },
      {
        pattern: 'CENTER_HOOP',
        score: this.scoreTemplate(grid, N, (_, y) => (Math.abs(y - 0.5) < 0.17 ? 2 : 1)),
      },
      {
        pattern: 'CROSS',
        score: this.scoreTemplate(grid, N, (x, y) =>
          Math.abs(x - 0.5) < 0.14 || Math.abs(y - 0.5) < 0.14 ? 2 : 1,
        ),
      },
      {
        pattern: 'SASH',
        score: Math.max(
          this.scoreTemplate(grid, N, (x, y) => (Math.abs(x - y) < 0.18 ? 2 : 1)),
          this.scoreTemplate(grid, N, (x, y) => (Math.abs(x + y - 1) < 0.18 ? 2 : 1)),
        ),
      },
      {
        pattern: 'RING',
        score: Math.max(this.scoreRing(grid, N, 1, 2), this.scoreRing(grid, N, 2, 1)),
      },
    ];

    // Pasy pionowe / poziome / szachownica mierzone przejściami i spójnością kolumn/wierszy
    const hTransitions = this.countAxisTransitions(grid, N, false);
    const vTransitions = this.countAxisTransitions(grid, N, true);

    if (hTransitions >= 2.6 && vTransitions >= 2.6) {
      scores.push({ pattern: 'CHECKER', score: 0.85 });
    } else if (hTransitions >= 2.4 && vTransitions < 1.3) {
      const colPurity = this.axisPurity(grid, N, false);
      scores.push({ pattern: 'STRIPES_V', score: 0.65 + colPurity * 0.3 });
    } else if (vTransitions >= 2.4 && hTransitions < 1.3) {
      const rowPurity = this.axisPurity(grid, N, true);
      scores.push({ pattern: 'STRIPES_H', score: 0.65 + rowPurity * 0.3 });
    }

    scores.sort((a, b) => b.score - a.score);
    return scores[0].score >= 0.68 ? scores[0].pattern : 'PLAIN';
  }

  private scoreTemplate(
    grid: Uint8Array,
    N: number,
    expectedFn: (x: number, y: number) => 1 | 2,
  ): number {
    let matchDirect = 0;
    let matchFlipped = 0;
    let total = 0;

    for (let y = 0; y < N; y++) {
      const ny = (y + 0.5) / N;
      for (let x = 0; x < N; x++) {
        const val = grid[y * N + x];
        if (val !== 1 && val !== 2) continue;
        total++;
        const exp = expectedFn((x + 0.5) / N, ny);
        if (val === exp) matchDirect++;
        else matchFlipped++;
      }
    }

    if (total === 0) return 0;
    return Math.max(matchDirect, matchFlipped) / total;
  }

  private scoreRing(grid: Uint8Array, N: number, outerVal: number, innerVal: number): number {
    let matches = 0;
    let total = 0;
    for (let y = 0; y < N; y++) {
      const dy = (y + 0.5) / N - 0.5;
      for (let x = 0; x < N; x++) {
        const val = grid[y * N + x];
        if (val === 0) continue;
        const dx = (x + 0.5) / N - 0.5;
        const r = Math.hypot(dx, dy) * 2;
        if (r > 0.62 && r <= 1.0) {
          total++;
          if (val === outerVal) matches++;
        } else if (r <= 0.5) {
          total++;
          if (val === innerVal) matches++;
        }
      }
    }
    return total > 0 ? matches / total : 0;
  }

  private countAxisTransitions(grid: Uint8Array, N: number, verticalAxis: boolean): number {
    let sum = 0;
    const probes = [0.3, 0.45, 0.55, 0.7].map((p) => Math.floor(N * p));
    for (const fixed of probes) {
      let changes = 0;
      let last = 0;
      for (let i = 2; i < N - 2; i++) {
        const val = verticalAxis ? grid[i * N + fixed] : grid[fixed * N + i];
        if (val !== 1 && val !== 2) continue;
        if (last !== 0 && val !== last) changes++;
        last = val;
      }
      sum += changes;
    }
    return sum / probes.length;
  }

  private axisPurity(grid: Uint8Array, N: number, byRow: boolean): number {
    let pureSum = 0;
    let lines = 0;
    for (let a = 4; a < N - 4; a++) {
      let c1 = 0;
      let c2 = 0;
      for (let b = 4; b < N - 4; b++) {
        const val = byRow ? grid[a * N + b] : grid[b * N + a];
        if (val === 1) c1++;
        else if (val === 2) c2++;
      }
      const tot = c1 + c2;
      if (tot >= 6) {
        pureSum += Math.max(c1, c2) / tot;
        lines++;
      }
    }
    return lines > 0 ? pureSum / lines : 0;
  }

  private rgbToHex(r: number, g: number, b: number): string {
    return (
      '#' +
      [r, g, b]
        .map((x) => {
          const h = Math.min(255, Math.max(0, Math.round(x))).toString(16);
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
    return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
  }
}
