import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BadgeShape, BorderStyle, PatternType, TopElement } from '../models/team.model';
import {
  SHIELD_SHAPE_PATHS,
  normalizeHexColor,
} from '../../shared/components/team-shield/team-shield-svg.util';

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

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface Lab {
  l: number;
  a: number;
  b: number;
  chroma: number;
}

interface Cluster extends Rgb {
  lab: Lab;
  hex: string;
  count: number;
  chroma: number;
  weightedCount: number;
}

interface ColorRoleResult {
  primary: string;
  secondary: string;
  tertiary: string;
  quaternary: string;
  quinary: string;
  topColor: string;
  borderStyle: BorderStyle;
}

const TEMPLATE_SIZE = 32;

const IOU_CANDIDATE_SHAPES: readonly BadgeShape[] = [
  'SHIELD',
  'OVAL_SHIELD',
  'CIRCLE',
  'DIAMOND',
  'BULGED_SHIELD',
  'CREST_WITH_RIBBON',
  'SCALLOPED_SHIELD',
  'PENTAGON',
  'SQUARE',
];

@Injectable({ providedIn: 'root' })
export class LogoScannerService {
  private readonly http = inject(HttpClient);
  private shapeTemplatesCache: Map<BadgeShape, Uint8Array> | null = null;

  public async scanImage(url: string): Promise<ScannedLogo> {
    let loadedViaProxy = false;
    let img: HTMLImageElement;

    try {
      img = await this.loadImage(url);
    } catch (err) {
      if (/^https?:\/\//i.test(url)) {
        img = await this.loadViaBackendProxy(url);
        loadedViaProxy = true;
      } else {
        throw err;
      }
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
    const maxDim = 220;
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
    const maxSize = 180;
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
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    const { data } = ctx.getImageData(0, 0, w, h);
    const fgMask = this.buildForegroundMask(data, w, h);
    const fullBounds = this.computeMaskBounds(fgMask, w, h, 0, h - 1);
    if (fullBounds.solidPixels < 16) {
      return this.getDefaultScannedLogo();
    }

    // 1. Flaga na drzewcu (np. Cracovia) — wykrywana przed detekcją gwiazdek/korony,
    // żeby kula na szczycie masztu i górny róg flagi nie zostały wzięte za STAR_2.
    if (this.isFlagSilhouette(fgMask, w, fullBounds)) {
      return this.analyzeFlagLogo(data, fgMask, w, h, fullBounds);
    }

    // 2. Symetryczne szerokie skrzydła / orzeł nad wąską centralną tarczą (np. Lazio)
    const wingedSplit = this.tryGetWingedShieldBodyBounds(fgMask, w, h, fullBounds);
    if (wingedSplit) {
      const wingColor = this.sampleDominantColor(data, fgMask, w, h, wingedSplit.wingBounds, true);
      const clusters = this.extractClusters(data, fgMask, w, h, wingedSplit.bodyBounds);
      const colors = this.assignColorRoles(
        data,
        fgMask,
        w,
        h,
        wingedSplit.bodyBounds,
        wingedSplit.wingBounds,
        'NONE',
        clusters,
        'SHIELD',
        wingColor || undefined,
      );
      const shapeType = this.detectShape(fgMask, w, wingedSplit.bodyBounds, false);
      const patternType = this.detectPattern(
        data,
        fgMask,
        w,
        h,
        wingedSplit.bodyBounds,
        colors.primary,
        colors.secondary,
        colors.tertiary,
        colors.quaternary,
        shapeType,
      );

      return {
        shapeType: shapeType === 'FLAG' || shapeType === 'ELLIPSE' ? 'SHIELD' : shapeType,
        patternType,
        topElement: 'NONE',
        borderStyle: colors.borderStyle,
        primaryColor: colors.primary,
        secondaryColor: colors.secondary,
        tertiaryColor: colors.tertiary,
        quaternaryColor: colors.quaternary,
        quinaryColor: colors.quinary,
        topElementColor: wingColor || colors.topColor,
      };
    }

    // 3. Odcięcie dolnego napisu pod znakiem graficznym (np. trójkątny logotyp Adidas)
    const iconBounds = this.tryTrimBottomWordmark(fgMask, w, h, fullBounds);
    const workingBounds = iconBounds ?? fullBounds;

    // 4. Detekcja elementu górnego (korona / gwiazdki) wraz z realnym przycięciem mainBounds
    const { topElement, topBounds, mainBounds } = this.detectTopAndMainBounds(
      fgMask,
      w,
      h,
      workingBounds,
    );

    // 5. Przycięcie cienkich wypustek dla okrągłych herbów (np. rękojeść miecza / grot)
    const circleCoreBounds = this.tryGetCircleCoreBounds(fgMask, w, mainBounds);
    const effectiveBounds = circleCoreBounds ?? mainBounds;

    const preliminaryShape = circleCoreBounds
      ? 'CIRCLE'
      : this.detectShape(fgMask, w, effectiveBounds, iconBounds !== null);

    const clusters = this.extractClusters(data, fgMask, w, h, effectiveBounds);
    const colors = this.assignColorRoles(
      data,
      fgMask,
      w,
      h,
      effectiveBounds,
      topBounds,
      topElement,
      clusters,
      preliminaryShape,
    );

    const patternType = this.detectPattern(
      data,
      fgMask,
      w,
      h,
      effectiveBounds,
      colors.primary,
      colors.secondary,
      colors.tertiary,
      colors.quaternary,
      preliminaryShape,
    );

    return {
      shapeType: preliminaryShape,
      patternType,
      topElement,
      borderStyle: colors.borderStyle,
      primaryColor: colors.primary,
      secondaryColor: colors.secondary,
      tertiaryColor: colors.tertiary,
      quaternaryColor: colors.quaternary,
      quinaryColor: colors.quinary,
      topElementColor: colors.topColor,
    };
  }

  private analyzeFlagLogo(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    h: number,
    full: Bounds,
  ): ScannedLogo {
    const clothBounds = this.computeFlagClothBounds(mask, w, h, full);
    const clusters = this.extractClusters(data, mask, w, h, clothBounds);

    const sortedByCount = [...clusters].sort((a, b) => b.count - a.count);
    const cMain = sortedByCount[0];
    const cSecond =
      sortedByCount.find((c) => c !== cMain && this.deltaE(c.lab, cMain.lab) >= 18) ??
      [...clusters]
        .filter((c) => this.deltaE(c.lab, cMain.lab) >= 18)
        .sort((a, b) => b.weightedCount - a.weightedCount)[0] ??
      cMain;

    const primary = cMain?.hex || '#FFFFFF';
    const secondary = cSecond?.hex || '#DC143C';

    const poleColor = this.sampleFlagPoleColor(data, mask, w, full);
    const cMainChroma = cMain?.chroma ?? 0;
    const cSecondChroma = cSecond?.chroma ?? 0;
    const fallbackBorder = cMainChroma >= cSecondChroma ? primary : secondary;
    const tertiary = poleColor || fallbackBorder;
    const quaternary = this.colorDeltaE(tertiary, primary) >= 18 ? primary : secondary;

    let patternType = this.detectPattern(
      data,
      mask,
      w,
      h,
      clothBounds,
      primary,
      secondary,
      tertiary,
      quaternary,
      'FLAG',
    );

    if (
      patternType === 'PLAIN' &&
      this.colorDeltaE(primary, secondary) >= 18 &&
      this.hasFlagHorizontalStripes(data, mask, w, h, clothBounds, primary, secondary)
    ) {
      patternType = 'STRIPES_H';
    }

    return {
      shapeType: 'FLAG',
      patternType,
      topElement: 'NONE',
      borderStyle: 'SINGLE',
      primaryColor: primary,
      secondaryColor: secondary,
      tertiaryColor: tertiary,
      quaternaryColor: quaternary,
      quinaryColor: secondary,
      topElementColor: tertiary,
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

  // --- KROK 1: MASKA PIERWSZEGO PLANU (ALPHA + MEDIAN FLOOD-FILL TŁA) ---
  private buildForegroundMask(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
    const total = w * h;
    const mask = new Uint8Array(total);
    let transparentCount = 0;

    for (let i = 0; i < total; i++) {
      if (data[i * 4 + 3] < 40) transparentCount++;
    }

    const cornerCoords = [
      [0, 0],
      [w - 1, 0],
      [0, h - 1],
      [w - 1, h - 1],
    ];
    let transparentCorners = 0;
    for (const [cx, cy] of cornerCoords) {
      if (data[(cy * w + cx) * 4 + 3] < 40) transparentCorners++;
    }

    if (transparentCorners >= 3 || transparentCount >= total * 0.04) {
      for (let i = 0; i < total; i++) {
        mask[i] = data[i * 4 + 3] >= 115 ? 1 : 0;
      }
      return mask;
    }

    mask.fill(1);
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    const patch = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    for (const [cx, cy] of cornerCoords) {
      const ox = cx === 0 ? 0 : Math.max(0, w - 2);
      const oy = cy === 0 ? 0 : Math.max(0, h - 2);
      for (const [dx, dy] of patch) {
        const idx = ((oy + dy) * w + (ox + dx)) * 4;
        rs.push(data[idx]);
        gs.push(data[idx + 1]);
        bs.push(data[idx + 2]);
      }
    }
    const bgLab = this.rgbToLab(this.median(rs), this.median(gs), this.median(bs));
    const threshold = bgLab.l > 88 ? 16 : 14;

    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (x: number, y: number) => {
      const p = y * w + x;
      if (visited[p]) return;
      const idx = p * 4;
      const lab = this.rgbToLab(data[idx], data[idx + 1], data[idx + 2]);
      if (this.deltaE(lab, bgLab) <= threshold) {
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

  private median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
  }

  private computeMaskBounds(
    mask: Uint8Array,
    w: number,
    h: number,
    yStart: number,
    yEnd: number,
    xStart = 0,
    xEnd = w - 1,
  ): Bounds {
    let minX = w;
    let maxX = -1;
    let minY = h;
    let maxY = -1;
    let solidPixels = 0;

    const y0 = Math.max(0, yStart);
    const y1 = Math.min(h - 1, yEnd);
    const x0 = Math.max(0, xStart);
    const x1 = Math.min(w - 1, xEnd);

    for (let y = y0; y <= y1; y++) {
      const rowOffset = y * w;
      for (let x = x0; x <= x1; x++) {
        if (mask[rowOffset + x]) {
          solidPixels++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (solidPixels === 0 || maxX < minX || maxY < minY) {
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

  private getRowSpan(
    mask: Uint8Array,
    w: number,
    b: Bounds,
    y: number,
  ): { minX: number; maxX: number; span: number; fill: number; runs: number } {
    let rMin = b.maxX + 1;
    let rMax = b.minX - 1;
    let fillCount = 0;
    let runs = 0;
    let inRun = false;
    let runLen = 0;
    const rowOffset = y * w;

    for (let x = b.minX; x <= b.maxX; x++) {
      if (mask[rowOffset + x]) {
        fillCount++;
        if (x < rMin) rMin = x;
        if (x > rMax) rMax = x;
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

    const span = rMax >= rMin ? rMax - rMin + 1 : 0;
    return {
      minX: rMin,
      maxX: rMax,
      span,
      fill: fillCount / Math.max(1, b.w),
      runs,
    };
  }

  // --- KROK 1B: DETEKCJA FLAGI KLUBOWEJ NA MASZCIE (np. Cracovia) ---
  private isFlagSilhouette(mask: Uint8Array, w: number, b: Bounds): boolean {
    const ar = b.w / Math.max(1, b.h);
    if (ar < 0.72 || ar > 1.75) return false;

    const yBot0 = b.minY + Math.floor(b.h * 0.72);
    const yBot1 = b.minY + Math.floor(b.h * 0.96);
    let botMaxSpan = 0;
    let botRowsWithSolid = 0;
    let botTotalRows = 0;
    let botRightPixels = 0;
    let botRightTotal = 0;
    let botLeftRightmost = 0;

    for (let y = yBot0; y <= yBot1; y++) {
      botTotalRows++;
      const s = this.getRowSpan(mask, w, b, y);
      if (s.span > 0) {
        botRowsWithSolid++;
        const spanNorm = s.span / b.w;
        if (spanNorm > botMaxSpan) botMaxSpan = spanNorm;
        const maxNormX = (s.maxX - b.minX) / Math.max(1, b.w - 1);
        if (maxNormX > botLeftRightmost) botLeftRightmost = maxNormX;
      }
      const xRightStart = b.minX + Math.floor(b.w * 0.54);
      for (let x = xRightStart; x <= b.maxX; x++) {
        botRightTotal++;
        if (mask[y * w + x]) botRightPixels++;
      }
    }

    if (botTotalRows === 0 || botRowsWithSolid < botTotalRows * 0.7) return false;
    if (botMaxSpan > 0.24) return false;
    if (botLeftRightmost > 0.56) return false;
    if (botRightTotal > 0 && botRightPixels / botRightTotal > 0.04) return false;

    const yMid0 = b.minY + Math.floor(b.h * 0.14);
    const yMid1 = b.minY + Math.floor(b.h * 0.55);
    let midWideRows = 0;
    let midRows = 0;
    let midRightReachCount = 0;
    let midPixels = 0;
    let midArea = 0;

    for (let y = yMid0; y <= yMid1; y++) {
      midRows++;
      const s = this.getRowSpan(mask, w, b, y);
      const spanNorm = s.span / b.w;
      const rightNorm = s.maxX >= s.minX ? (s.maxX - b.minX) / Math.max(1, b.w - 1) : 0;
      if (spanNorm >= 0.55) midWideRows++;
      if (rightNorm >= 0.82) midRightReachCount++;
      for (let x = b.minX + Math.floor(b.w * 0.35); x <= b.maxX; x++) {
        midArea++;
        if (mask[y * w + x]) midPixels++;
      }
    }

    if (midRows === 0) return false;
    const midDensity = midArea > 0 ? midPixels / midArea : 0;
    if (midWideRows < midRows * 0.55 || midRightReachCount < midRows * 0.45) return false;
    if (midDensity < 0.4) return false;

    // Ciągły maszt po lewej stronie (od góry do dołu)
    let leftPoleRows = 0;
    const totalScanRows = b.h;
    for (let y = b.minY + Math.floor(b.h * 0.08); y <= b.minY + Math.floor(b.h * 0.92); y++) {
      const s = this.getRowSpan(mask, w, b, y);
      if (s.span > 0 && (s.minX - b.minX) / Math.max(1, b.w - 1) <= 0.45) {
        leftPoleRows++;
      }
    }
    return leftPoleRows >= totalScanRows * 0.72;
  }

  private computeFlagClothBounds(mask: Uint8Array, w: number, h: number, full: Bounds): Bounds {
    let clothMinY = full.maxY;
    let clothMaxY = full.minY;

    for (let y = full.minY; y <= full.maxY; y++) {
      const s = this.getRowSpan(mask, w, full, y);
      const rightNorm = s.maxX >= s.minX ? (s.maxX - full.minX) / Math.max(1, full.w - 1) : 0;
      if (rightNorm >= 0.65 && s.span / full.w >= 0.45) {
        if (y < clothMinY) clothMinY = y;
        if (y > clothMaxY) clothMaxY = y;
      }
    }

    if (clothMaxY <= clothMinY + 6) {
      return this.computeMaskBounds(
        mask,
        w,
        h,
        full.minY,
        full.minY + Math.floor(full.h * 0.65),
        full.minX + Math.floor(full.w * 0.25),
        full.maxX,
      );
    }

    return this.computeMaskBounds(
      mask,
      w,
      h,
      clothMinY,
      clothMaxY,
      full.minX + Math.floor(full.w * 0.24),
      full.maxX,
    );
  }

  private sampleFlagPoleColor(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    full: Bounds,
  ): string {
    const y0 = full.minY + Math.floor(full.h * 0.72);
    const y1 = full.minY + Math.floor(full.h * 0.94);
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;

    for (let y = y0; y <= y1; y++) {
      for (let x = full.minX; x <= full.minX + Math.floor(full.w * 0.52); x++) {
        const p = y * w + x;
        if (!mask[p]) continue;
        const idx = p * 4;
        if (data[idx + 3] < 180) continue;
        rSum += data[idx];
        gSum += data[idx + 1];
        bSum += data[idx + 2];
        count++;
      }
    }

    if (count < 4) return '';
    return this.snapCleanHex(
      Math.round(rSum / count),
      Math.round(gSum / count),
      Math.round(bSum / count),
    );
  }

  private hasFlagHorizontalStripes(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    h: number,
    cloth: Bounds,
    c1: string,
    c2: string,
  ): boolean {
    const lab1 = this.hexToLab(c1);
    const lab2 = this.hexToLab(c2);
    const colXs = [0.35, 0.5, 0.65, 0.8].map((f) =>
      Math.min(cloth.maxX, cloth.minX + Math.floor(cloth.w * f)),
    );
    let sumChanges = 0;

    for (const x of colXs) {
      let prev = 0;
      let changes = 0;
      for (let y = cloth.minY + 1; y < cloth.maxY; y++) {
        const p = y * w + x;
        if (!mask[p] || this.isMaskEdge(mask, w, h, x, y)) continue;
        const idx = p * 4;
        const lab = this.rgbToLab(data[idx], data[idx + 1], data[idx + 2]);
        const d1 = this.deltaE(lab, lab1);
        const d2 = this.deltaE(lab, lab2);
        const cur = d1 <= d2 ? 1 : 2;
        if (prev !== 0 && cur !== prev) changes++;
        prev = cur;
      }
      sumChanges += changes;
    }

    return sumChanges / colXs.length >= 2.2;
  }

  // --- KROK 1C: SZEROKIE SKRZYDŁA NAD WĄSKĄ TARCZĄ (np. Lazio) ---
  private tryGetWingedShieldBodyBounds(
    mask: Uint8Array,
    w: number,
    h: number,
    b: Bounds,
  ): { wingBounds: Bounds; bodyBounds: Bounds } | null {
    const ar = b.w / Math.max(1, b.h);
    if (ar < 1.05 || b.h < 24 || b.w < 28) return null;

    const topScanEnd = b.minY + Math.floor(b.h * 0.34);
    let maxTopSpan = 0;
    let wingCenterSum = 0;
    let wingCenterRows = 0;

    for (let y = b.minY; y <= topScanEnd; y++) {
      const s = this.getRowSpan(mask, w, b, y);
      const spanNorm = s.span / b.w;
      if (spanNorm > maxTopSpan) maxTopSpan = spanNorm;
      if (spanNorm >= 0.65) {
        const cx = (s.minX + s.maxX) / 2;
        wingCenterSum += (cx - b.minX) / Math.max(1, b.w - 1);
        wingCenterRows++;
      }
    }

    if (maxTopSpan < 0.85 || wingCenterRows < 2) return null;
    const wingCenterNorm = wingCenterSum / wingCenterRows;
    if (Math.abs(wingCenterNorm - 0.5) > 0.14) return null;

    // Znajdź wyraźny spadek szerokości w dół na centralną tarczę
    let bodyStartY = -1;
    const searchStart = b.minY + Math.floor(b.h * 0.22);
    const searchEnd = b.minY + Math.floor(b.h * 0.52);

    for (let y = searchStart; y <= searchEnd; y++) {
      const s = this.getRowSpan(mask, w, b, y);
      const spanNorm = s.span / b.w;
      const cxNorm = s.span > 0 ? ((s.minX + s.maxX) / 2 - b.minX) / Math.max(1, b.w - 1) : 0;

      if (spanNorm >= 0.28 && spanNorm <= 0.64 && Math.abs(cxNorm - 0.5) <= 0.12) {
        // Sprawdź czy niżej cała dolna część trzyma wąską szerokość tarczy
        const lowerCheck = this.computeMaskBounds(mask, w, h, y + 2, b.maxY);
        const lowerWNorm = lowerCheck.w / b.w;
        const lowerHNorm = lowerCheck.h / b.h;
        const lowerFill = lowerCheck.solidPixels / Math.max(1, lowerCheck.w * lowerCheck.h);

        if (lowerWNorm >= 0.28 && lowerWNorm <= 0.64 && lowerHNorm >= 0.42 && lowerFill >= 0.52) {
          bodyStartY = y;
          break;
        }
      }
    }

    if (bodyStartY < 0) return null;

    const wingBounds = this.computeMaskBounds(mask, w, h, b.minY, bodyStartY - 1);
    const bodyBounds = this.computeMaskBounds(mask, w, h, bodyStartY, b.maxY);

    // Oba skrzydła muszą wyraźnie wystawać poza tarczę (symetria)
    const leftOverhang = (bodyBounds.minX - wingBounds.minX) / b.w;
    const rightOverhang = (wingBounds.maxX - bodyBounds.maxX) / b.w;
    if (leftOverhang < 0.12 || rightOverhang < 0.12) return null;

    return { wingBounds, bodyBounds };
  }

  // --- KROK 1D: ODCINANIE DOLNEGO NAPISU POD TRÓJKĄTEM/IKONĄ (np. Adidas) ---
  private tryTrimBottomWordmark(mask: Uint8Array, w: number, h: number, b: Bounds): Bounds | null {
    const startY = b.minY + Math.floor(b.h * 0.42);
    const endY = b.minY + Math.floor(b.h * 0.85);
    let gapStart = -1;
    let gapEnd = -1;

    for (let y = startY; y <= endY; y++) {
      const s = this.getRowSpan(mask, w, b, y);
      if (s.fill <= 0.025) {
        if (gapStart < 0) gapStart = y;
        gapEnd = y;
      } else if (gapStart >= 0) {
        break;
      }
    }

    if (gapStart < 0 || gapEnd - gapStart + 1 < 1) return null;

    const above = this.computeMaskBounds(mask, w, h, b.minY, gapStart - 1);
    const below = this.computeMaskBounds(mask, w, h, gapEnd + 1, b.maxY);

    if (above.solidPixels < b.solidPixels * 0.35 || above.h < b.h * 0.38) return null;
    if (below.solidPixels < b.solidPixels * 0.12 || below.h > b.h * 0.42) return null;
    if (below.w < above.w * 0.65) return null;

    // Upewnij się, że dół wygląda jak napis (wiele literowych odcinków)
    const midBelowY = Math.floor((below.minY + below.maxY) / 2);
    const belowSpan = this.getRowSpan(mask, w, below, midBelowY);
    const looksLikeWordmark = belowSpan.runs >= 3 || below.w / Math.max(1, below.h) >= 3.0;
    if (!looksLikeWordmark) return null;

    // Góra powinna przypominać ikonę rozszerzającą się ku dołowi lub wyraźny znak
    const wTop =
      this.getRowSpan(mask, w, above, above.minY + Math.floor(above.h * 0.18)).span / above.w;
    const wBot =
      this.getRowSpan(mask, w, above, above.minY + Math.floor(above.h * 0.85)).span / above.w;
    if (wBot >= 0.68 && wTop <= 0.58) {
      return above;
    }

    return null;
  }

  // --- KROK 2: DETEKCJA GWIAZDEK / KORONY NAD TARCZĄ (Z REALNYM PRZYCIĘCIEM!) ---
  private detectTopAndMainBounds(
    mask: Uint8Array,
    w: number,
    h: number,
    full: Bounds,
  ): { topElement: TopElement; topBounds: Bounds | null; mainBounds: Bounds } {
    // A. Najpierw szukaj przewężenia szyjki między koroną a okrągłą/owalną tarczą (Real, Villarreal)
    const pinchResult = this.tryDetectPinchTopper(mask, w, h, full);
    if (pinchResult) {
      return pinchResult;
    }

    const scanMaxY = Math.min(full.maxY, full.minY + Math.floor(full.h * 0.3));
    const rowRuns: { count: number; fill: number; span: number }[] = [];

    for (let y = full.minY; y <= scanMaxY; y++) {
      const s = this.getRowSpan(mask, w, full, y);
      rowRuns.push({
        count: s.runs,
        fill: s.fill,
        span: s.span / full.w,
      });
    }

    // B. Wyraźna przerwa (gap) między elementem górnym a tarczą (np. odseparowane gwiazdki / korona)
    let seenTop = false;
    let gapY = -1;
    for (let i = 0; i < rowRuns.length; i++) {
      const r = rowRuns[i];
      if (r.fill > 0.03) seenTop = true;
      if (seenTop && r.fill <= 0.025 && i >= 2) {
        const below = this.computeMaskBounds(mask, w, h, full.minY + i + 1, full.maxY);
        if (below.solidPixels > full.solidPixels * 0.62 && below.h >= full.h * 0.62) {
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

    // C. Stykające się gwiazdy / korona (z realnym odcięciem mainBounds!)
    let multiRunRows = 0;
    let narrowPeakEnd = -1;
    for (let i = 0; i < Math.min(rowRuns.length, Math.floor(full.h * 0.24)); i++) {
      const r = rowRuns[i];
      if (r.count >= 2 && r.fill < 0.48 && r.span >= 0.24 && r.span < 0.78) {
        multiRunRows++;
        narrowPeakEnd = full.minY + i;
      } else if (r.fill >= 0.62 && narrowPeakEnd > full.minY) {
        break;
      }
    }

    if (multiRunRows >= 3 && narrowPeakEnd > full.minY) {
      const cutY = Math.min(full.maxY - 10, narrowPeakEnd + 1);
      const trimmedMain = this.computeMaskBounds(mask, w, h, cutY, full.maxY);
      const topBounds = this.computeMaskBounds(mask, w, h, full.minY, narrowPeakEnd);
      const slice = rowRuns.slice(0, narrowPeakEnd - full.minY + 1);
      const avgRuns = slice.reduce((s, r) => s + r.count, 0) / slice.length;
      const topElement: TopElement =
        avgRuns >= 2.5
          ? topBounds.w / full.w > 0.36
            ? 'CROWN'
            : 'STAR_3'
          : topBounds.w / full.w > 0.46
            ? 'CROWN'
            : 'STAR_2';

      // Przytnij mainBounds, jeśli dół nadal jest sensowną tarczą/kołem (>= 65% pola i wysokości)
      const useTrimmed =
        trimmedMain.solidPixels >= full.solidPixels * 0.65 &&
        trimmedMain.h >= full.h * 0.62 &&
        topElement === 'CROWN';

      return {
        topElement,
        topBounds,
        mainBounds: useTrimmed ? trimmedMain : full,
      };
    }

    return { topElement: 'NONE', topBounds: null, mainBounds: full };
  }

  private tryDetectPinchTopper(
    mask: Uint8Array,
    w: number,
    h: number,
    full: Bounds,
  ): { topElement: TopElement; topBounds: Bounds; mainBounds: Bounds } | null {
    const ar = full.w / Math.max(1, full.h);
    // Koło/tarcza z koroną jest wyraźnie wyższa niż szersza
    if (ar > 0.9 || full.h < 32) return null;

    const widths = new Float32Array(full.h);
    for (let y = full.minY; y <= full.maxY; y++) {
      widths[y - full.minY] = this.getRowSpan(mask, w, full, y).span / full.w;
    }

    // Sprawdź lokalne minimum szerokości (szyjka) w przedziale 14%..38% wysokości
    const idxStart = Math.floor(full.h * 0.14);
    const idxEnd = Math.floor(full.h * 0.38);
    let bestNeckIdx = -1;
    let bestNeckScore = 0;

    for (let i = idxStart; i <= idxEnd; i++) {
      const neckW = widths[i];
      if (neckW < 0.08 || neckW > 0.72) continue;

      let peakAbove = 0;
      for (let a = Math.max(2, Math.floor(full.h * 0.04)); a < i; a++) {
        if (widths[a] > peakAbove) peakAbove = widths[a];
      }
      let peakBelow = 0;
      for (let bIdx = i + 2; bIdx < Math.min(full.h - 2, Math.floor(full.h * 0.85)); bIdx++) {
        if (widths[bIdx] > peakBelow) peakBelow = widths[bIdx];
      }

      // Korona powinna mieć wyraźną szerokość powyżej szyjki, potem się zwęzić, a potem ciało się mocno rozszerza
      if (peakAbove < 0.36 || peakBelow < 0.86) continue;
      if (neckW > peakAbove * 0.94 || neckW > peakBelow * 0.76) continue;

      const dropAbove = peakAbove - neckW;
      const dropBelow = peakBelow - neckW;
      const score = dropAbove * 1.4 + dropBelow;
      if (score > bestNeckScore) {
        bestNeckScore = score;
        bestNeckIdx = i;
      }
    }

    if (bestNeckIdx < 0) return null;

    const neckY = full.minY + bestNeckIdx;
    const topBounds = this.computeMaskBounds(mask, w, h, full.minY, Math.max(full.minY, neckY - 1));
    const bodyBounds = this.computeMaskBounds(mask, w, h, neckY, full.maxY);

    if (bodyBounds.solidPixels < full.solidPixels * 0.62) return null;

    const bodyAR = bodyBounds.w / Math.max(1, bodyBounds.h);
    if (bodyAR < 0.84 || bodyAR > 1.2) return null;

    const circleTpl = this.getShapeTemplates().get('CIRCLE');
    const bodyMask = this.resampleMask32(mask, w, bodyBounds);
    const circleIoU = circleTpl ? this.computeIoU(bodyMask, circleTpl) : 0;
    const bodyRadialCv = this.computeRadialCV(mask, w, bodyBounds);

    if (circleIoU < 0.84 || bodyRadialCv > 0.13) return null;

    const widthRatio = topBounds.w / Math.max(1, bodyBounds.w);
    const topElement: TopElement = widthRatio >= 0.38 ? 'CROWN' : 'STAR_1';

    return {
      topElement,
      topBounds,
      mainBounds: bodyBounds,
    };
  }

  private classifyDetachedTop(mask: Uint8Array, w: number, top: Bounds, main: Bounds): TopElement {
    if (top.solidPixels < 6) return 'NONE';

    const colOccupied: boolean[] = [];
    const colHeight: number[] = [];
    for (let x = top.minX; x <= top.maxX; x++) {
      let count = 0;
      for (let y = top.minY; y <= top.maxY; y++) {
        if (mask[y * w + x]) count++;
      }
      colOccupied.push(count > 0);
      colHeight.push(count);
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
        if (gapLen >= 2) inGroup = false;
      }
    }

    if (groups >= 3) return 'STAR_3';
    if (groups === 2) return 'STAR_2';

    const bottomY0 = top.maxY - Math.max(0, Math.floor(top.h * 0.28));
    let baseCols = 0;
    for (let x = top.minX; x <= top.maxX; x++) {
      for (let y = bottomY0; y <= top.maxY; y++) {
        if (mask[y * w + x]) {
          baseCols++;
          break;
        }
      }
    }
    const baseFill = baseCols / Math.max(1, top.w);

    const widthRatio = top.w / Math.max(1, main.w);
    const aspect = top.w / Math.max(1, top.h);
    if (widthRatio >= 0.34 && aspect >= 1.15 && baseFill >= 0.48) {
      return 'CROWN';
    }

    if (top.w > 10 && colHeight.length >= 9) {
      const smoothed = colHeight.map((_, i) => {
        const l = colHeight[Math.max(0, i - 1)];
        const c = colHeight[i];
        const r = colHeight[Math.min(colHeight.length - 1, i + 1)];
        return (l + c + r) / 3;
      });
      const maxH = Math.max(...smoothed);
      let peaks = 0;
      for (let i = 1; i < smoothed.length - 1; i++) {
        if (
          smoothed[i] >= maxH * 0.55 &&
          smoothed[i] >= smoothed[i - 1] &&
          smoothed[i] > smoothed[i + 1]
        ) {
          peaks++;
        }
      }
      if (peaks >= 3 && baseFill <= 0.62) return 'STAR_3';
      if (peaks === 2 && baseFill <= 0.55) return 'STAR_2';
    }

    return widthRatio >= 0.48 ? 'CROWN' : 'STAR_1';
  }

  // --- KROK 3: PRZYCINANIE CIENKICH WYPUSTEK DLA OKRĄGŁYCH HERBÓW ---
  private tryGetCircleCoreBounds(mask: Uint8Array, w: number, b: Bounds): Bounds | null {
    const rowWidths = new Int32Array(b.h);
    let maxRowWidth = 0;

    for (let y = b.minY; y <= b.maxY; y++) {
      let rMin = b.maxX + 1;
      let rMax = b.minX - 1;
      const offset = y * w;
      for (let x = b.minX; x <= b.maxX; x++) {
        if (mask[offset + x]) {
          if (x < rMin) rMin = x;
          if (x > rMax) rMax = x;
        }
      }
      const rw = rMax >= rMin ? rMax - rMin + 1 : 0;
      rowWidths[y - b.minY] = rw;
      if (rw > maxRowWidth) maxRowWidth = rw;
    }

    if (maxRowWidth < 12) return null;

    const minCoreWidth = maxRowWidth * 0.26;
    let topTrimIdx = 0;
    while (topTrimIdx < b.h && rowWidths[topTrimIdx] < minCoreWidth) topTrimIdx++;

    let botTrimIdx = b.h - 1;
    while (botTrimIdx > topTrimIdx && rowWidths[botTrimIdx] < minCoreWidth) botTrimIdx--;

    if (topTrimIdx === 0 && botTrimIdx === b.h - 1) return null;

    const coreY0 = b.minY + topTrimIdx;
    const coreY1 = b.minY + botTrimIdx;
    const coreH = coreY1 - coreY0 + 1;
    if (coreH < b.h * 0.7) return null;

    let coreMinX = w;
    let coreMaxX = -1;
    let corePixels = 0;
    for (let y = coreY0; y <= coreY1; y++) {
      const offset = y * w;
      for (let x = b.minX; x <= b.maxX; x++) {
        if (mask[offset + x]) {
          corePixels++;
          if (x < coreMinX) coreMinX = x;
          if (x > coreMaxX) coreMaxX = x;
        }
      }
    }

    if (coreMaxX < coreMinX || corePixels < b.solidPixels * 0.84) return null;

    const coreBounds: Bounds = {
      minX: coreMinX,
      maxX: coreMaxX,
      minY: coreY0,
      maxY: coreY1,
      w: coreMaxX - coreMinX + 1,
      h: coreH,
      solidPixels: corePixels,
    };

    const coreAR = coreBounds.w / Math.max(1, coreBounds.h);
    if (coreAR < 0.84 || coreAR > 1.18) return null;

    const circleTpl = this.getShapeTemplates().get('CIRCLE');
    if (!circleTpl) return null;

    const coreMask32 = this.resampleMask32(mask, w, coreBounds);
    const circleIoU = this.computeIoU(coreMask32, circleTpl);
    const coreRadialCv = this.computeRadialCV(mask, w, coreBounds);

    return circleIoU >= 0.87 && coreRadialCv <= 0.1 ? coreBounds : null;
  }

  // --- KROK 4: KLASTROWANIE KOLORÓW W CIELAB (K-MEANS + CHROMA BOOST) ---
  private extractClusters(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    h: number,
    bounds: Bounds,
  ): Cluster[] {
    const bucketCounts = new Map<string, { r: number; g: number; b: number; count: number }>();

    const collectSamples = (strictFlat: boolean, requireOpaque: boolean, skipEdge: boolean) => {
      bucketCounts.clear();
      for (let y = bounds.minY; y <= bounds.maxY; y++) {
        for (let x = bounds.minX; x <= bounds.maxX; x++) {
          const p = y * w + x;
          if (!mask[p]) continue;
          if (skipEdge && this.isMaskEdge(mask, w, h, x, y)) continue;

          const idx = p * 4;
          if (requireOpaque && data[idx + 3] < 210) continue;

          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          if (strictFlat && !this.isFlatPixel(data, w, h, x, y, 68)) continue;

          const br = Math.round(r / 10) * 10;
          const bg = Math.round(g / 10) * 10;
          const bb = Math.round(b / 10) * 10;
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

    collectSamples(true, true, true);
    if (bucketCounts.size < 2) collectSamples(false, true, true);
    if (bucketCounts.size === 0) collectSamples(false, false, false);

    const samples = Array.from(bucketCounts.values())
      .map((s) => {
        const r = s.r / s.count;
        const g = s.g / s.count;
        const b = s.b / s.count;
        const lab = this.rgbToLab(r, g, b);
        const weight = s.count * (1 + Math.min(lab.chroma / 35, 1.5));
        return { r, g, b, lab, count: s.count, weight };
      })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 96);

    if (samples.length === 0) {
      const defLab = this.rgbToLab(176, 176, 176);
      return [
        {
          r: 176,
          g: 176,
          b: 176,
          lab: defLab,
          hex: '#B0B0B0',
          count: 1,
          chroma: 0,
          weightedCount: 1,
        },
      ];
    }

    const k = Math.min(9, samples.length);
    const centroids: Lab[] = [samples[0].lab];

    while (centroids.length < k) {
      let bestSample = samples[0];
      let bestScore = -1;
      for (const s of samples) {
        let minDist = Infinity;
        for (const c of centroids) {
          const d = this.deltaE(s.lab, c);
          if (d < minDist) minDist = d;
        }
        const score = minDist * Math.sqrt(s.weight);
        if (score > bestScore) {
          bestScore = score;
          bestSample = s;
        }
      }
      centroids.push(bestSample.lab);
    }

    for (let iter = 0; iter < 10; iter++) {
      const sums = centroids.map(() => ({ r: 0, g: 0, b: 0, l: 0, a: 0, bLab: 0, w: 0 }));
      for (const s of samples) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let ci = 0; ci < centroids.length; ci++) {
          const d = this.deltaE(s.lab, centroids[ci]);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = ci;
          }
        }
        const acc = sums[bestIdx];
        acc.r += s.r * s.count;
        acc.g += s.g * s.count;
        acc.b += s.b * s.count;
        acc.l += s.lab.l * s.count;
        acc.a += s.lab.a * s.count;
        acc.bLab += s.lab.b * s.count;
        acc.w += s.count;
      }
      for (let ci = 0; ci < centroids.length; ci++) {
        const acc = sums[ci];
        if (acc.w > 0) {
          const l = acc.l / acc.w;
          const a = acc.a / acc.w;
          const bVal = acc.bLab / acc.w;
          centroids[ci] = { l, a, b: bVal, chroma: Math.hypot(a, bVal) };
        }
      }
    }

    const accum = centroids.map(() => ({ r: 0, g: 0, b: 0, count: 0 }));
    for (const s of samples) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let ci = 0; ci < centroids.length; ci++) {
        const d = this.deltaE(s.lab, centroids[ci]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = ci;
        }
      }
      accum[bestIdx].r += s.r * s.count;
      accum[bestIdx].g += s.g * s.count;
      accum[bestIdx].b += s.b * s.count;
      accum[bestIdx].count += s.count;
    }

    const rawClusters: Cluster[] = accum
      .filter((x) => x.count > 0)
      .map((x) => {
        const r = Math.round(x.r / x.count);
        const g = Math.round(x.g / x.count);
        const b = Math.round(x.b / x.count);
        const lab = this.rgbToLab(r, g, b);
        const weightedCount = x.count * (1 + Math.min(lab.chroma / 35, 1.5));
        return {
          r,
          g,
          b,
          lab,
          hex: '',
          count: x.count,
          chroma: lab.chroma,
          weightedCount,
        };
      })
      .sort((a, b) => b.count - a.count);

    // Łączenie niemal identycznych odcieni (próg CIELAB 13 zachowuje jasny błękit oddzielnie od bieli)
    const merged: Cluster[] = [];
    for (const c of rawClusters) {
      const target = merged.find((m) => this.deltaE(m.lab, c.lab) < 13);
      if (target) {
        const totalW = target.count + c.count;
        target.r = Math.round((target.r * target.count + c.r * c.count) / totalW);
        target.g = Math.round((target.g * target.count + c.g * c.count) / totalW);
        target.b = Math.round((target.b * target.count + c.b * c.count) / totalW);
        target.count = totalW;
        target.lab = this.rgbToLab(target.r, target.g, target.b);
        target.chroma = target.lab.chroma;
        target.weightedCount = totalW * (1 + Math.min(target.chroma / 35, 1.5));
      } else {
        merged.push({ ...c });
      }
    }

    for (const c of merged) {
      c.hex = this.snapCleanHex(c.r, c.g, c.b);
    }

    return merged.sort((a, b) => b.count - a.count);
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
    shape: BadgeShape,
    preferredOuterColor?: string,
  ): ColorRoleResult {
    const cx = (main.minX + main.maxX) / 2;
    const cy = (main.minY + main.maxY) / 2;
    const rx = Math.max(1, main.w / 2);
    const ry = Math.max(1, main.h / 2);

    const outerVotes = new Map<string, number>();
    const midVotes = new Map<string, number>();
    const coreVotes = new Map<string, number>();
    const coreWeighted = new Map<string, number>();

    const step = Math.max(1, Math.floor(Math.min(main.w, main.h) / 68));
    const isCircle = shape === 'CIRCLE';

    let outerTotal = 0;
    let midTotal = 0;
    let coreTotal = 0;

    for (let y = main.minY; y <= main.maxY; y += step) {
      for (let x = main.minX; x <= main.maxX; x += step) {
        const p = y * w + x;
        if (!mask[p] || this.isMaskEdge(mask, w, h, x, y)) continue;

        const idx = p * 4;
        if (data[idx + 3] < 190) continue;

        const cluster = this.nearestCluster(data[idx], data[idx + 1], data[idx + 2], clusters);
        const rNorm = Math.hypot((x - cx) / rx, (y - cy) / ry);
        const chromaBoost = 1 + Math.min(cluster.chroma / 30, 1.8);

        if (rNorm >= 0.8) {
          outerVotes.set(cluster.hex, (outerVotes.get(cluster.hex) || 0) + 1);
          outerTotal++;
        } else if (rNorm >= (isCircle ? 0.56 : 0.62)) {
          midVotes.set(cluster.hex, (midVotes.get(cluster.hex) || 0) + 1);
          midTotal++;
        } else {
          coreVotes.set(cluster.hex, (coreVotes.get(cluster.hex) || 0) + 1);
          coreWeighted.set(cluster.hex, (coreWeighted.get(cluster.hex) || 0) + chromaBoost);
          coreTotal++;
        }
      }
    }

    const sortedOuter = Array.from(outerVotes.entries()).sort((a, b) => b[1] - a[1]);
    const sortedMid = Array.from(midVotes.entries()).sort((a, b) => b[1] - a[1]);
    const sortedCoreRaw = Array.from(coreVotes.entries()).sort((a, b) => b[1] - a[1]);
    const sortedCoreWeighted = Array.from(coreWeighted.entries()).sort((a, b) => b[1] - a[1]);

    // Wybór C3 (zewnętrzna rama): na okręgu omija cienką białą otoczkę naklejki (np. Bayern),
    // zachowując grubą białą ramkę (np. Bilbao) oraz czarną ramkę (np. Inter).
    let tertiary =
      preferredOuterColor || sortedOuter[0]?.[0] || clusters[clusters.length - 1]?.hex || '#1A1A1A';

    if (!preferredOuterColor && sortedOuter.length > 0 && midTotal > 0 && outerTotal > 0) {
      const outerTopHex = sortedOuter[0][0];
      const outerTopShare = sortedOuter[0][1] / outerTotal;
      const outerTopLab = this.hexToLab(outerTopHex);
      const midTop = sortedMid[0];
      const midTopShare = midTop ? midTop[1] / midTotal : 0;
      const midTopLab = midTop ? this.hexToLab(midTop[0]) : null;

      const isThinWhiteHalo =
        outerTopLab.l > 90 &&
        outerTopLab.chroma < 10 &&
        outerTopShare < 0.72 &&
        midTop !== undefined &&
        midTopShare >= 0.42 &&
        midTopLab !== null &&
        midTopLab.chroma >= 20;

      if (isThinWhiteHalo && midTop) {
        tertiary = midTop[0];
      }
    }

    // Wybór C4 (wewnętrzny pierścień ramki)
    const ringPool = new Map<string, number>();
    for (const [hex, cnt] of sortedMid) {
      ringPool.set(hex, (ringPool.get(hex) || 0) + cnt);
    }
    for (const [hex, cnt] of sortedOuter) {
      if (this.colorDeltaE(hex, tertiary) >= 18) {
        ringPool.set(hex, (ringPool.get(hex) || 0) + cnt * 0.75);
      }
    }

    const totalRingWeight = Math.max(
      1,
      Array.from(ringPool.values()).reduce((s, v) => s + v, 0),
    );
    const distinctRingCandidates = Array.from(ringPool.entries())
      .filter(([hex, cnt]) => {
        if (this.colorDeltaE(hex, tertiary) < 18) return false;
        const cl = clusters.find((c) => c.hex === hex);
        const minShare = cl && cl.chroma >= 18 ? 0.08 : 0.14;
        return cnt / totalRingWeight >= minShare;
      })
      .sort((a, b) => {
        const ca = clusters.find((c) => c.hex === a[0]);
        const cb = clusters.find((c) => c.hex === b[0]);
        const wa = a[1] * (1 + Math.min((ca?.chroma ?? 0) / 45, 0.9));
        const wb = b[1] * (1 + Math.min((cb?.chroma ?? 0) / 45, 0.9));
        return wb - wa;
      });

    // Wybór C1 i C2 (rdzeń z preferencją wyraźnego akcentu barwnego zamiast zlewania z szarością)
    const primary = sortedCoreRaw[0]?.[0] || clusters[0]?.hex || '#B0B0B0';
    const coreMinShare = 0.04;

    const validCoreAccents = sortedCoreWeighted
      .filter(([hex]) => {
        const rawCnt = coreVotes.get(hex) || 0;
        const share = coreTotal > 0 ? rawCnt / coreTotal : 0;
        return share >= coreMinShare && this.colorDeltaE(hex, primary) >= 19;
      })
      .map(([hex, weight]) => {
        const cl = clusters.find((c) => c.hex === hex);
        const chroma = cl?.chroma ?? 0;
        const isNeutral = chroma < 12;
        const differsFromOuter = this.colorDeltaE(hex, tertiary) >= 18;
        // Delikatna premia dla nasyconego koloru innego niż rama C3 (np. błękit Realu, czerwień Villarrealu)
        const adjusted = weight * (differsFromOuter ? 1.25 : 0.92) * (isNeutral ? 0.72 : 1.0);
        return { hex, adjusted, chroma, differsFromOuter };
      })
      .sort((a, b) => b.adjusted - a.adjusted);

    let secondary = validCoreAccents[0]?.hex || '';
    if (!secondary) {
      const ringFallback = sortedMid.find(
        ([hex]) => this.colorDeltaE(hex, primary) >= 19 && this.colorDeltaE(hex, tertiary) >= 18,
      );
      const anyFallback = [...clusters]
        .filter((c) => this.colorDeltaE(c.hex, primary) >= 19)
        .sort((a, b) => b.weightedCount - a.weightedCount)[0];
      secondary = ringFallback?.[0] || anyFallback?.hex || primary;
    }

    const distinctRingEntry = distinctRingCandidates.find(
      ([hex]) => this.colorDeltaE(hex, tertiary) >= 18,
    );
    const borderStyle: BorderStyle = distinctRingEntry ? 'DOUBLE' : 'SINGLE';

    let quaternary = distinctRingEntry?.[0] || '';
    if (!quaternary) {
      const hasWhite = clusters.some((c) => c.hex === '#FFFFFF' && c.count >= 12);
      if (hasWhite && this.colorDeltaE('#FFFFFF', tertiary) >= 18) {
        quaternary = '#FFFFFF';
      } else {
        const tLab = this.hexToLab(tertiary);
        quaternary = tLab.l > 75 ? '#1A1A1A' : '#FFFFFF';
      }
    }

    const topColor =
      topElement !== 'NONE' && topBounds
        ? this.sampleDominantColor(data, mask, w, h, topBounds, true)
        : '';

    const accentCandidate = [...clusters]
      .filter(
        (c) =>
          c.chroma > 20 &&
          this.colorDeltaE(c.hex, primary) >= 20 &&
          this.colorDeltaE(c.hex, secondary) >= 20 &&
          this.colorDeltaE(c.hex, tertiary) >= 18,
      )
      .sort((a, b) => b.chroma - a.chroma)[0];

    const quinary = topColor || accentCandidate?.hex || '#FFD700';

    return {
      primary,
      secondary,
      tertiary,
      quaternary,
      quinary,
      topColor: topColor || quinary,
      borderStyle,
    };
  }

  private sampleDominantColor(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    h: number,
    bounds: Bounds,
    preferChroma = false,
  ): string {
    const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();

    const collect = (skipEdges: boolean) => {
      buckets.clear();
      for (let y = bounds.minY; y <= bounds.maxY; y++) {
        for (let x = bounds.minX; x <= bounds.maxX; x++) {
          const p = y * w + x;
          if (!mask[p]) continue;
          if (skipEdges && this.isMaskEdge(mask, w, h, x, y)) continue;
          const idx = p * 4;
          if (data[idx + 3] < 170) continue;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const key = `${Math.round(r / 14)},${Math.round(g / 14)},${Math.round(b / 14)}`;
          const prev = buckets.get(key);
          if (prev) {
            prev.r += r;
            prev.g += g;
            prev.b += b;
            prev.count++;
          } else {
            buckets.set(key, { r, g, b, count: 1 });
          }
        }
      }
    };

    collect(true);
    if (buckets.size === 0) collect(false);

    const best = Array.from(buckets.values()).sort((a, b) => {
      const labA = this.rgbToLab(a.r / a.count, a.g / a.count, a.b / a.count);
      const labB = this.rgbToLab(b.r / b.count, b.g / b.count, b.b / b.count);
      const multA = preferChroma ? 1 + Math.min(labA.chroma / 28, 1.8) : 1;
      const multB = preferChroma ? 1 + Math.min(labB.chroma / 28, 1.8) : 1;
      return b.count * multB - a.count * multA;
    })[0];

    if (!best) return '';
    return this.snapCleanHex(
      Math.round(best.r / best.count),
      Math.round(best.g / best.count),
      Math.round(best.b / best.count),
    );
  }

  private nearestCluster(r: number, g: number, b: number, clusters: Cluster[]): Cluster {
    const lab = this.rgbToLab(r, g, b);
    let best = clusters[0];
    let bestDist = Infinity;
    for (const c of clusters) {
      const d = this.deltaE(lab, c.lab);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  private snapCleanHex(r: number, g: number, b: number): string {
    if (r > 236 && g > 236 && b > 236) return '#FFFFFF';
    if (r < 26 && g < 26 && b < 26) return '#1A1A1A';
    return this.rgbToHex(r, g, b).toUpperCase();
  }

  // --- KROK 5: ROZPOZNAWANIE KSZTAŁTU (CECHY GEOMETRYCZNE + IOU + ODPORNOŚĆ NA WIENIEC) ---
  private detectShape(
    mask: Uint8Array,
    w: number,
    bounds: Bounds,
    fromWordmarkTrim: boolean,
  ): BadgeShape {
    const aspectRatio = bounds.w / Math.max(1, bounds.h);
    const fillRatio = bounds.solidPixels / Math.max(1, bounds.w * bounds.h);

    const getRowWidth = (yPct: number) => {
      const y = Math.min(
        bounds.maxY,
        Math.max(bounds.minY, Math.floor(bounds.minY + bounds.h * yPct)),
      );
      return this.getRowSpan(mask, w, bounds, y).span / bounds.w;
    };

    const w06 = getRowWidth(0.06);
    const w10 = getRowWidth(0.1);
    const w18 = getRowWidth(0.18);
    const w30 = getRowWidth(0.3);
    const w50 = getRowWidth(0.5);
    const w74 = getRowWidth(0.74);
    const w86 = getRowWidth(0.86);
    const w90 = getRowWidth(0.9);

    // 1. Trójkąt równoramienny podstawą w dół (np. Adidas)
    const isUprightTriangle =
      w86 >= 0.72 &&
      w86 > w50 * 1.15 &&
      w50 > w18 * 1.18 &&
      w18 < 0.56 &&
      w10 < 0.44 &&
      fillRatio >= 0.36 &&
      fillRatio <= 0.72;

    if (isUprightTriangle || (fromWordmarkTrim && w86 >= 0.68 && w18 < 0.58)) {
      return 'WIDE_TRIANGLE';
    }

    // 2. Odwrócony trójkąt podstawą u góry
    if (w10 > 0.78 && w50 < 0.62 && w86 < 0.25) {
      return 'TRIANGLE';
    }

    // 3. Szeroka elipsa pozioma (nie flaga!)
    if (aspectRatio > 1.32 && fillRatio > 0.66) {
      return 'ELLIPSE';
    }

    // 4. Rozpoznawanie wianka laurowego lub płaskiej góry klasycznej tarczy (np. Śląsk Wrocław)
    const hasFlatShieldTop = w06 >= 0.62 && w10 >= 0.7 && w18 >= 0.8;
    const rimRoughness = this.computeRadialRoughness(mask, w, bounds);
    const isWreathedShield = rimRoughness > 0.048 && w90 < 0.52;

    const normMask = this.resampleMask32(mask, w, bounds);
    const templates = this.getShapeTemplates();
    const radialCv = this.computeRadialCV(mask, w, bounds);

    let bestShape: BadgeShape = 'SHIELD';
    let bestScore = -1;

    for (const [shape, tpl] of templates.entries()) {
      let score = this.computeIoU(normMask, tpl);

      if (shape === 'CIRCLE') {
        if (hasFlatShieldTop || isWreathedShield) {
          score -= 0.16;
        } else if (
          aspectRatio >= 0.86 &&
          aspectRatio <= 1.15 &&
          radialCv < 0.075 &&
          rimRoughness <= 0.045 &&
          fillRatio > 0.68
        ) {
          score += 0.16;
        } else if (radialCv > 0.13) {
          score -= 0.09;
        }
      } else if (shape === 'SHIELD') {
        if (hasFlatShieldTop || isWreathedShield) {
          score += 0.14;
        }
      } else if (shape === 'DIAMOND') {
        if (w50 > 0.82 && w10 < 0.36 && w86 < 0.36 && fillRatio < 0.64) {
          score += 0.14;
        }
      } else if (shape === 'CREST_WITH_RIBBON') {
        if (w86 > w74 * 1.07 && w86 > 0.62) {
          score += 0.14;
        }
      } else if (shape === 'PENTAGON') {
        if (w10 < 0.45 && w50 > 0.82 && w86 > 0.45) {
          score += 0.1;
        }
      } else if (shape === 'BULGED_SHIELD') {
        if (w50 > w10 * 1.1 && w30 > 0.85 && w86 < 0.45) {
          score += 0.06;
        }
      } else if (shape === 'OVAL_SHIELD') {
        if (aspectRatio < 0.86 && w10 < 0.65 && w50 > 0.9 && w86 < 0.65) {
          score += 0.09;
        }
      } else if (shape === 'SQUARE') {
        if (w10 > 0.8 && w50 > 0.86 && w74 > 0.72 && fillRatio > 0.8 && !isWreathedShield) {
          score += 0.06;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestShape = shape;
      }
    }

    return bestShape;
  }

  private sampleRadii(mask: Uint8Array, w: number, b: Bounds, samples = 36): number[] {
    const cx = b.minX + b.w / 2;
    const cy = b.minY + b.h / 2;
    const maxR = Math.max(b.w, b.h) * 0.75;
    const radii: number[] = [];

    for (let a = 0; a < samples; a++) {
      const ang = (a / samples) * Math.PI * 2;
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

    return radii;
  }

  private computeRadialCV(mask: Uint8Array, w: number, b: Bounds): number {
    const radii = this.sampleRadii(mask, w, b, 24);
    if (radii.length < 12) return 1;
    const mean = radii.reduce((s, v) => s + v, 0) / radii.length;
    const variance = radii.reduce((s, v) => s + (v - mean) ** 2, 0) / radii.length;
    return Math.sqrt(variance) / Math.max(1, mean);
  }

  // Wysokoczęstotliwościowa chropowatość krawędzi (wykrywa liście wieńca laurowego jak w Śląsku)
  private computeRadialRoughness(mask: Uint8Array, w: number, b: Bounds): number {
    const radii = this.sampleRadii(mask, w, b, 48);
    if (radii.length < 24) return 0;
    const mean = radii.reduce((s, v) => s + v, 0) / radii.length;
    let diffSum = 0;
    for (let i = 0; i < radii.length; i++) {
      const prev = radii[(i - 1 + radii.length) % radii.length];
      const next = radii[(i + 1) % radii.length];
      const smooth = (prev + next) / 2;
      diffSum += Math.abs(radii[i] - smooth);
    }
    return diffSum / radii.length / Math.max(1, mean);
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

    for (const shape of IOU_CANDIDATE_SHAPES) {
      const pathStr = SHIELD_SHAPE_PATHS[shape];
      ctx.clearRect(0, 0, 100, 120);
      ctx.fillStyle = '#000000';
      ctx.fill(new Path2D(pathStr));
      const imgData = ctx.getImageData(0, 0, 100, 120).data;
      const mask = new Uint8Array(100 * 120);
      for (let i = 0; i < mask.length; i++) {
        mask[i] = imgData[i * 4 + 3] > 120 ? 1 : 0;
      }
      const b = this.computeMaskBounds(mask, 100, 120, 0, 119);
      map.set(shape, this.resampleMask32(mask, 100, b));
    }

    this.shapeTemplatesCache = map;
    return map;
  }

  // --- KROK 6: ROZPOZNAWANIE WZORU (CIELAB + IGNOROWANIE C3 + UKOŚNE ROMBY) ---
  private detectPattern(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    h: number,
    bounds: Bounds,
    c1: string,
    c2: string,
    c3: string,
    c4: string,
    shape: BadgeShape,
  ): PatternType {
    if (this.colorDeltaE(c1, c2) < 16) {
      return 'PLAIN';
    }

    const N = 36;
    const c1Lab = this.hexToLab(c1);
    const c2Lab = this.hexToLab(c2);
    const c3Lab = this.hexToLab(c3);
    const c4Lab = this.hexToLab(c4);

    // 1. Sprawdź ukośną szachownicę bawarską (np. Bayern) w ścisłym wnętrzu okręgu bez odszumiania zlewającego romby
    if (shape === 'CIRCLE') {
      const innerDiamondRaw = this.buildColorGrid(
        data,
        mask,
        w,
        h,
        bounds,
        N,
        0.24,
        c1Lab,
        c2Lab,
        c3Lab,
        c4Lab,
      );
      const diamondScore = this.scoreDiamondChecker(innerDiamondRaw, N);
      if (diamondScore >= 0.72) {
        return 'CHECKER';
      }
    }

    // 2. Szerszy rdzeń (padding 6%) do wykrycia pierścienia RING
    const wideGrid = this.buildColorGrid(
      data,
      mask,
      w,
      h,
      bounds,
      N,
      0.06,
      c1Lab,
      c2Lab,
      c3Lab,
      c4Lab,
    );
    const wideRingScore = Math.max(
      this.scoreRing(wideGrid, N, 1, 2),
      this.scoreRing(wideGrid, N, 2, 1),
      this.scoreRing(wideGrid, N, 3, 1),
    );

    const corePad = shape === 'FLAG' ? 0.08 : 0.17;
    const rawCore = this.buildColorGrid(
      data,
      mask,
      w,
      h,
      bounds,
      N,
      corePad,
      c1Lab,
      c2Lab,
      c3Lab,
      c4Lab,
    );
    const corePattern = this.classifyGridPattern(
      this.denoiseGrid(rawCore, N),
      N,
      wideRingScore,
      wideGrid,
      shape,
    );
    if (corePattern !== 'PLAIN') {
      return corePattern;
    }

    // 3. Fallback na ścisłe centrum (padding 26%) — omija gruby wieniec/ramę napisową
    const innerRaw = this.buildColorGrid(
      data,
      mask,
      w,
      h,
      bounds,
      N,
      0.26,
      c1Lab,
      c2Lab,
      c3Lab,
      c4Lab,
    );
    return this.classifyGridPattern(this.denoiseGrid(innerRaw, N), N, 0, null, shape, 0.7, 0.72);
  }

  private classifyGridPattern(
    grid: Uint8Array,
    N: number,
    wideRingScore: number,
    wideGrid: Uint8Array | null,
    shape: BadgeShape,
    minScore = 0.66,
    minStripePurity = 0.7,
  ): PatternType {
    let count1 = 0;
    let count2 = 0;
    let count4 = 0;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === 1) count1++;
      else if (grid[i] === 2) count2++;
      else if (grid[i] === 3) count4++;
    }

    const total12 = count1 + count2;
    if (total12 < 24) return 'PLAIN';

    if (wideGrid && count2 < total12 * 0.1 && count4 > total12 * 0.2) {
      return this.scoreRing(wideGrid, N, 3, 1) >= 0.74 ? 'RING' : 'PLAIN';
    }

    if (count2 < total12 * 0.08) {
      return 'PLAIN';
    }

    const hTransitions = this.countAxisTransitions(grid, N, false);
    const vTransitions = this.countAxisTransitions(grid, N, true);
    const colPurity = this.axisPurity(grid, N, false);
    const rowPurity = this.axisPurity(grid, N, true);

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
        score: this.scoreTemplate(grid, N, (x, y) => (x < 0.5 === y < 0.5 ? 1 : 2)),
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
          this.scoreTemplate(grid, N, (x, y) => (Math.abs(x - y) < 0.2 ? 2 : 1)),
          this.scoreTemplate(grid, N, (x, y) => (Math.abs(x + y - 1) < 0.2 ? 2 : 1)),
        ),
      },
    ];

    if (wideGrid) {
      scores.push({
        pattern: 'RING',
        score: Math.max(
          this.scoreRing(grid, N, 1, 2),
          this.scoreRing(grid, N, 2, 1),
          wideRingScore * 0.94,
        ),
      });
    }

    // Szachownica prosta i ukośna (romby)
    if (hTransitions >= 1.9 && vTransitions >= 1.9) {
      let bestChecker = this.scoreDiamondChecker(grid, N);
      for (const freq of [3, 4, 5, 6]) {
        const s = this.scoreTemplate(grid, N, (x, y) => {
          const cx = Math.floor(x * freq);
          const cy = Math.floor(y * freq);
          return (cx + cy) % 2 === 0 ? 1 : 2;
        });
        if (s > bestChecker) bestChecker = s;
      }
      if (bestChecker >= 0.72) {
        scores.push({ pattern: 'CHECKER', score: bestChecker + 0.08 });
      }
    }

    // Pasy pionowe / poziome oceniane na podstawie spójności kolumn/wierszy
    if (hTransitions >= 1.8 && colPurity >= minStripePurity && colPurity > rowPurity + 0.08) {
      const multiStripeBonus = hTransitions >= 2.6 ? 0.08 : 0.03;
      scores.push({ pattern: 'STRIPES_V', score: 0.58 + colPurity * 0.34 + multiStripeBonus });
    } else if (
      vTransitions >= 1.8 &&
      rowPurity >= minStripePurity &&
      rowPurity > colPurity + 0.08
    ) {
      const multiStripeBonus = vTransitions >= 2.6 ? 0.08 : 0.03;
      scores.push({ pattern: 'STRIPES_H', score: 0.58 + rowPurity * 0.34 + multiStripeBonus });
    } else if (shape === 'FLAG' && vTransitions >= 2.0 && rowPurity >= colPurity + 0.04) {
      scores.push({ pattern: 'STRIPES_H', score: 0.68 + rowPurity * 0.2 });
    }

    // Nie pozwól pojedynczemu pasowi poziomemu/pionowemu wygrać z wyraźną szachownicą wieloprzejściową
    if (hTransitions >= 2.0 && vTransitions >= 2.0) {
      for (const item of scores) {
        if (item.pattern === 'CENTER_HOOP' || item.pattern === 'CENTER_BAND') {
          item.score -= 0.14;
        }
      }
    }

    scores.sort((a, b) => b.score - a.score);
    return scores[0].score >= minScore ? scores[0].pattern : 'PLAIN';
  }

  private scoreDiamondChecker(grid: Uint8Array, N: number): number {
    let best = 0;
    const angles = [28, 35, 42];
    const freqs = [4.0, 5.2, 6.4, 7.6];
    const phases = [0, 0.5];

    for (const deg of angles) {
      const rad = (deg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      for (const stretch of [0.85, 1.15]) {
        for (const freq of freqs) {
          for (const ph of phases) {
            let matchDirect = 0;
            let matchFlipped = 0;
            let total = 0;

            for (let y = 0; y < N; y++) {
              const dy = (y + 0.5) / N - 0.5;
              for (let x = 0; x < N; x++) {
                const val = grid[y * N + x];
                if (val !== 1 && val !== 2) continue;
                const dx = (x + 0.5) / N - 0.5;
                if (Math.hypot(dx, dy) > 0.48) continue;

                const u = (dx * cos - dy * sin) * freq * stretch + ph;
                const v = (dx * sin + dy * cos) * freq + ph;
                const exp = (Math.floor(u + 20) + Math.floor(v + 20)) % 2 === 0 ? 1 : 2;
                total++;
                if (val === exp) matchDirect++;
                else matchFlipped++;
              }
            }

            if (total >= 28) {
              const score = Math.max(matchDirect, matchFlipped) / total;
              if (score > best) best = score;
            }
          }
        }
      }
    }

    return best;
  }

  private buildColorGrid(
    data: Uint8ClampedArray,
    mask: Uint8Array,
    w: number,
    h: number,
    bounds: Bounds,
    N: number,
    padPct: number,
    c1: Lab,
    c2: Lab,
    c3: Lab,
    c4: Lab,
  ): Uint8Array {
    const grid = new Uint8Array(N * N);
    const padX = Math.floor(bounds.w * padPct);
    const padY = Math.floor(bounds.h * padPct);
    const innerW = Math.max(4, bounds.w - padX * 2);
    const innerH = Math.max(4, bounds.h - padY * 2);

    const ignoreC3 = this.deltaE(c3, c1) >= 20 && this.deltaE(c3, c2) >= 20;

    for (let gy = 0; gy < N; gy++) {
      const sy = Math.min(bounds.maxY, bounds.minY + padY + Math.floor(((gy + 0.5) / N) * innerH));
      for (let gx = 0; gx < N; gx++) {
        const sx = Math.min(
          bounds.maxX,
          bounds.minX + padX + Math.floor(((gx + 0.5) / N) * innerW),
        );
        const p = sy * w + sx;
        if (!mask[p] || this.isMaskEdge(mask, w, h, sx, sy)) continue;

        const idx = p * 4;
        if (data[idx + 3] < 190) continue;

        const lab = this.rgbToLab(data[idx], data[idx + 1], data[idx + 2]);
        const d1 = this.deltaE(lab, c1);
        const d2 = this.deltaE(lab, c2);
        const d3 = this.deltaE(lab, c3);
        const d4 = this.deltaE(lab, c4);

        // Ignoruj monogram / literę w kolorze obrysu C3 wewnątrz rdzenia (np. złote MCF w Realu)
        if (ignoreC3 && d3 + 4 < Math.min(d1, d2) && d3 < 30) {
          continue;
        }

        if (d1 <= d2 && d1 < 38) {
          grid[gy * N + gx] = 1;
        } else if (d2 < d1 && d2 < 38) {
          grid[gy * N + gx] = 2;
        } else if (d4 < 30) {
          grid[gy * N + gx] = 3;
        }
      }
    }

    return grid;
  }

  private denoiseGrid(grid: Uint8Array, N: number): Uint8Array {
    const out = new Uint8Array(grid);
    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        let n1 = 0;
        let n2 = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const v = grid[(y + dy) * N + (x + dx)];
            if (v === 1) n1++;
            else if (v === 2) n2++;
          }
        }
        const cur = grid[y * N + x];
        if (cur === 0) {
          if (n1 >= 5) out[y * N + x] = 1;
          else if (n2 >= 5) out[y * N + x] = 2;
        } else if (cur === 1 && n2 >= 6) {
          out[y * N + x] = 2;
        } else if (cur === 2 && n1 >= 6) {
          out[y * N + x] = 1;
        }
      }
    }
    return out;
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
    const probes = [0.28, 0.42, 0.58, 0.72].map((p) => Math.floor(N * p));
    for (const fixed of probes) {
      let changes = 0;
      let confirmed = 0;
      let candidate = 0;
      let candidateLen = 0;

      for (let i = 2; i < N - 2; i++) {
        const val = verticalAxis ? grid[i * N + fixed] : grid[fixed * N + i];
        if (val !== 1 && val !== 2) continue;

        if (val === confirmed) {
          candidate = 0;
          candidateLen = 0;
        } else if (val === candidate) {
          candidateLen++;
          if (candidateLen >= 2) {
            if (confirmed !== 0) changes++;
            confirmed = val;
            candidate = 0;
            candidateLen = 0;
          }
        } else {
          candidate = val;
          candidateLen = 1;
        }
      }
      sum += changes;
    }
    return sum / probes.length;
  }

  private axisPurity(grid: Uint8Array, N: number, byRow: boolean): number {
    let pureSum = 0;
    let lines = 0;
    for (let a = 3; a < N - 3; a++) {
      let c1 = 0;
      let c2 = 0;
      for (let b = 3; b < N - 3; b++) {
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

  // --- POMOCNICZE (CIELAB + GEOMETRIA) ---
  private isMaskEdge(mask: Uint8Array, w: number, h: number, x: number, y: number): boolean {
    if (x === 0 || x === w - 1 || y === 0 || y === h - 1) return true;
    const p = y * w + x;
    return !mask[p - 1] || !mask[p + 1] || !mask[p - w] || !mask[p + w];
  }

  private isFlatPixel(
    data: Uint8ClampedArray,
    w: number,
    h: number,
    x: number,
    y: number,
    maxDiff: number,
  ): boolean {
    if (x >= w - 1 || y >= h - 1) return false;
    const p = y * w + x;
    const idx = p * 4;
    const idxR = (p + 1) * 4;
    const idxD = (p + w) * 4;
    const diffR =
      Math.abs(data[idx] - data[idxR]) +
      Math.abs(data[idx + 1] - data[idxR + 1]) +
      Math.abs(data[idx + 2] - data[idxR + 2]);
    const diffD =
      Math.abs(data[idx] - data[idxD]) +
      Math.abs(data[idx + 1] - data[idxD + 1]) +
      Math.abs(data[idx + 2] - data[idxD + 2]);
    return diffR <= maxDiff && diffD <= maxDiff;
  }

  private rgbToLab(r: number, g: number, b: number): Lab {
    const toLinear = (v: number) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };

    const lr = toLinear(r);
    const lg = toLinear(g);
    const lb = toLinear(b);

    // sRGB -> XYZ (D65)
    const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
    const y = (0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb) / 1.0;
    const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;

    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const fx = f(x);
    const fy = f(y);
    const fz = f(z);

    const l = 116 * fy - 16;
    const a = 500 * (fx - fy);
    const bVal = 200 * (fy - fz);

    return { l, a, b: bVal, chroma: Math.hypot(a, bVal) };
  }

  private deltaE(a: Lab, b: Lab): number {
    const dl = a.l - b.l;
    const da = a.a - b.a;
    const db = a.b - b.b;
    return Math.sqrt(dl * dl + da * da + db * db);
  }

  private hexToLab(hex: string): Lab {
    const rgb = this.hexToRgb(hex);
    return this.rgbToLab(rgb.r, rgb.g, rgb.b);
  }

  private colorDeltaE(hex1: string, hex2: string): number {
    if (!hex1 || !hex2) return 0;
    return this.deltaE(this.hexToLab(hex1), this.hexToLab(hex2));
  }

  private rgbToHex(r: number, g: number, b: number): string {
    return (
      '#' +
      [r, g, b]
        .map((x) => {
          const hex = Math.min(255, Math.max(0, Math.round(x))).toString(16);
          return hex.length === 1 ? '0' + hex : hex;
        })
        .join('')
    );
  }

  private hexToRgb(hex: string): Rgb {
    const clean = normalizeHexColor(hex, '#808080');
    return {
      r: parseInt(clean.substring(1, 3), 16),
      g: parseInt(clean.substring(3, 5), 16),
      b: parseInt(clean.substring(5, 7), 16),
    };
  }
}
