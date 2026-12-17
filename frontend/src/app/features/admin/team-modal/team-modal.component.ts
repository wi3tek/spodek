import {
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { LogoScannerService } from '../../../core/services/logo-scanner.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  BadgeShape,
  BorderStyle,
  CenterElement,
  PatternType,
  TEAM_COUNTRY_CATALOG,
  TEAM_TYPE_OPTIONS,
  TopElement,
  findTeamCountryPair,
} from '../../../core/models/team.model';
import { TeamShieldComponent } from '../../../shared/components/team-shield/team-shield.component';
import { isNationalTeamType } from '../../../shared/components/team-shield/team-shield-svg.util';

interface ShapeOption {
  value: BadgeShape;
  label: string;
  svgPath: string;
}

interface PatternOption {
  value: PatternType;
  label: string;
}

const V2_SHAPES: ShapeOption[] = [
  {
    value: 'SHIELD',
    label: 'Klasyczna',
    svgPath: 'M 4 5 Q 16 2 28 5 L 27.5 18 C 26.5 26 21 30 16 33 C 11 30 5.5 26 4.5 18 Z',
  },
  {
    value: 'OVAL_SHIELD',
    label: 'Medalion',
    svgPath: 'M 16 3 A 12 15 0 1 0 16 33 A 12 15 0 1 0 16 3 Z',
  },
  {
    value: 'CIRCLE',
    label: 'Okrąg',
    svgPath: 'M 16 4 A 14 14 0 1 0 16 32 A 14 14 0 1 0 16 4 Z',
  },
  {
    value: 'DIAMOND',
    label: 'Romb',
    svgPath: 'M 16 2 L 29 18 L 16 34 L 3 18 Z',
  },
  {
    value: 'BULGED_SHIELD',
    label: 'Pękata',
    svgPath:
      'M 6 5 L 26 5 C 30 12 30 23 25 29 C 22 32 18 33 16 34 C 14 33 10 32 7 29 C 2 23 2 12 6 5 Z',
  },
  {
    value: 'CREST_WITH_RIBBON',
    label: 'Ze wstęgą',
    svgPath:
      'M 4 4 L 28 4 L 27.5 19 C 27.5 23 26.5 25 30 27 L 30.5 30 Q 16 35 1.5 30 L 2 27 C 5.5 25 4.5 23 4.5 19 Z',
  },
  {
    value: 'SCALLOPED_SHIELD',
    label: 'Koronkowa',
    svgPath:
      'M 4 7 Q 8.5 3 12 6 Q 16 2 20 6 Q 23.5 3 28 7 L 27.5 18 C 26 26 21 30 16 33 C 11 30 6 26 4.5 18 Z',
  },
  {
    value: 'PENTAGON',
    label: 'Pięciokąt',
    svgPath: 'M 16 3 L 29 12 L 24 32 L 8 32 L 3 12 Z',
  },
  {
    value: 'WIDE_TRIANGLE',
    label: 'Trójkąt',
    svgPath: 'M 16 5 L 29 31 L 3 31 Z',
  },
  {
    value: 'FLAG',
    label: 'Flaga',
    svgPath:
      'M 5 5 L 8 5 L 8 32 L 5 32 Z M 8 7 C 14 4 21 10 28 7 L 28 22 C 21 25 14 19 8 22 Z',
  },
];

const LEGACY_SHAPE_LABELS: Partial<Record<BadgeShape, string>> = {
  SQUARE: 'Kwadrat (v1)',
  TRIANGLE: 'Trójkąt odwrotny (v1)',
  ELLIPSE: 'Elipsa (v1)',
};

const SHIELD_PAYLOAD_KEYS = [
  'shapeType',
  'patternType',
  'topElement',
  'centerElement',
  'centerText',
  'borderStyle',
  'shieldVersion',
  'primaryColor',
  'secondaryColor',
  'tertiaryColor',
  'quaternaryColor',
  'quinaryColor',
  'topElementColor',
  'centerElementColor',
] as const;

@Component({
  selector: 'app-team-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, TeamShieldComponent],
  styleUrls: ['./../admin.component.scss'],
  templateUrl: './team-modal.component.html',
})
export class TeamModalComponent implements OnInit, OnDestroy {
  private adminService = inject(AdminService);
  private scannerService = inject(LogoScannerService);
  private toast = inject(ToastService);

  team = input<any | null>(null);

  closeOut = output<void>();
  savedOut = output<void>();

  isEditMode = signal(false);
  corsError = signal(false);
  localAssetError = signal(false);
  isScanning = signal(false);
  isDragOver = signal(false);
  localPreviewUrl = signal<string | null>(null);

  private logoScanTimeout: ReturnType<typeof setTimeout> | null = null;
  private activeObjectUrl: string | null = null;
  private lastUploadedFile: File | null = null;
  private autoAssetUrl: string | null = null;
  private triedAssetFallback = false;
  private scanSeq = 0;
  private isDestroyed = false;

  readonly teamTypes = TEAM_TYPE_OPTIONS;
  readonly countryCatalog = TEAM_COUNTRY_CATALOG;

  formData = signal({
    id: undefined as string | undefined,
    assetId: undefined as string | undefined,
    name: '',
    namePl: '',
    nameEn: '',
    alias: '',
    type: 0,
    country: '' as string | null,
    countryPl: '' as string | null,
    countryEn: '' as string | null,
    logoUrl: '',
    shapeType: 'SHIELD' as BadgeShape,
    patternType: 'PLAIN' as PatternType,
    topElement: 'NONE' as TopElement,
    centerElement: 'NONE' as CenterElement,
    centerText: '' as string,
    borderStyle: 'DOUBLE' as BorderStyle,
    shieldVersion: 2,
    primaryColor: '#B0B0B0',
    secondaryColor: '#CCCCCC',
    tertiaryColor: '#1A1A1A',
    quaternaryColor: '#FFFFFF',
    quinaryColor: '#FFD700',
    topElementColor: '#FFD700',
    centerElementColor: '#FFD700',
  });

  readonly shapes: ShapeOption[] = V2_SHAPES;

  readonly patterns: PatternOption[] = [
    { value: 'PLAIN', label: 'Gładki' },
    { value: 'HALVES_V', label: 'Połówki L/P' },
    { value: 'HALVES_H', label: 'Połówki G/D' },
    { value: 'QUARTERS', label: 'Ćwiartki' },
    { value: 'STRIPES_V', label: 'Pasy pion.' },
    { value: 'STRIPES_H', label: 'Pasy poz.' },
    { value: 'SASH', label: 'Ukos' },
    { value: 'CENTER_BAND', label: 'Pas pion.' },
    { value: 'CENTER_HOOP', label: 'Pas poz.' },
    { value: 'RING', label: 'Pierścień' },
    { value: 'CROSS', label: 'Krzyż' },
    { value: 'CHECKER', label: 'Szachownica' },
  ];

  readonly borderStyles: { value: BorderStyle; label: string }[] = [
    { value: 'DOUBLE', label: 'Podwójna' },
    { value: 'SINGLE', label: 'Pojedyncza' },
    { value: 'GLOW', label: 'Z połyskiem' },
  ];

  isNationalTeam = computed(() => isNationalTeamType(this.formData().type));

  legacyShapeLabel = computed(() => LEGACY_SHAPE_LABELS[this.formData().shapeType] || null);

  previewImage = computed(() => {
    if (this.localPreviewUrl()) return this.localPreviewUrl();
    const url = this.formData().logoUrl?.trim();
    if (url && !this.corsError()) return url;
    return null;
  });

  autoInitial = computed(() => {
    const d = this.formData();
    const src = d.alias?.trim() || d.name?.trim() || '';
    return src ? src.charAt(0).toUpperCase() : '';
  });

  @HostListener('document:keydown.escape')
  handleEscape() {
    this.close();
  }

  ngOnInit() {
    const t = this.team();
    if (!t) return;

    this.isEditMode.set(true);
    const normalizedTop: TopElement =
      t.topElement === 'STAR' ? 'STAR_1' : t.topElement || 'NONE';
    const national = isNationalTeamType(t.type);

    this.formData.update((current) => ({
      ...current,
      ...t,
      name: t.name ?? '',
      namePl: t.namePl ?? '',
      nameEn: t.nameEn ?? '',
      alias: t.alias ?? '',
      type: t.type ?? current.type,
      logoUrl: t.logoUrl ?? '',
      country: t.country ?? t.countryEn ?? '',
      countryEn: t.countryEn ?? t.country ?? '',
      countryPl: t.countryPl ?? '',
      shapeType: t.shapeType || current.shapeType,
      patternType: t.patternType || current.patternType,
      topElement: normalizedTop,
      centerElement: t.centerElement || 'NONE',
      centerText: t.centerText || '',
      borderStyle: t.borderStyle || 'DOUBLE',
      shieldVersion: t.shieldVersion ?? 2,
      primaryColor: t.primaryColor || current.primaryColor,
      secondaryColor: t.secondaryColor || current.secondaryColor,
      tertiaryColor: t.tertiaryColor || current.tertiaryColor,
      quaternaryColor: t.quaternaryColor || current.quaternaryColor,
      quinaryColor: t.quinaryColor || current.quinaryColor,
      topElementColor: t.topElementColor || t.quinaryColor || current.topElementColor,
      centerElementColor: t.centerElementColor || t.quinaryColor || current.centerElementColor,
    }));

    const rawAssetId = t.assetId != null ? String(t.assetId).trim() : '';
    const localAssetUrl = rawAssetId ? `/logos/light/${rawAssetId}.png` : null;
    const existingLogoUrl = typeof t.logoUrl === 'string' ? t.logoUrl.trim() : '';

    if (localAssetUrl) {
      this.autoAssetUrl = localAssetUrl;
      this.localPreviewUrl.set(localAssetUrl);
      this.localAssetError.set(false);
      this.corsError.set(false);
      if (!national && !t.primaryColor) {
        void this.analyzeLogoUrl(localAssetUrl);
      }
    } else if (!national && !t.primaryColor && existingLogoUrl) {
      void this.analyzeLogoUrl(existingLogoUrl);
    }
  }

  ngOnDestroy() {
    this.isDestroyed = true;
    this.scanSeq++;
    this.clearScanTimeout();
    this.revokeObjectUrl();
  }

  updateField(key: string, value: any) {
    this.formData.update((data) => ({ ...data, [key as keyof typeof data]: value }));
  }

  onTypeChange(nextType: number) {
    if (isNationalTeamType(nextType)) {
      this.clearScanTimeout();
      this.scanSeq++;
      this.isScanning.set(false);
    }

    this.formData.update((data) => {
      const updated = { ...data, type: nextType };
      if (isNationalTeamType(nextType) && !data.countryPl?.trim() && !data.countryEn?.trim()) {
        const pair =
          findTeamCountryPair(data.nameEn) ||
          findTeamCountryPair(data.namePl) ||
          findTeamCountryPair(data.name);
        if (pair) {
          updated.countryEn = pair.en;
          updated.countryPl = pair.pl;
          updated.country = pair.en;
        }
      }
      return updated;
    });
  }

  onCountryChange(sourceLang: 'pl' | 'en', rawValue: string) {
    const pair = findTeamCountryPair(rawValue);
    this.formData.update((data) => {
      if (sourceLang === 'pl') {
        const nextEn = pair ? pair.en : data.countryEn;
        return {
          ...data,
          countryPl: rawValue,
          countryEn: nextEn,
          country: nextEn?.trim() || rawValue.trim() || null,
        };
      }
      const nextPl = pair ? pair.pl : data.countryPl;
      return {
        ...data,
        countryEn: rawValue,
        countryPl: nextPl,
        country: rawValue.trim() || nextPl?.trim() || null,
      };
    });
  }

  close() {
    this.closeOut.emit();
  }

  save() {
    const data = this.formData();
    if (!data.name?.trim()) {
      this.toast.show('Podaj przynajmniej nazwę drużyny!', 'error');
      return;
    }

    const cleanCountryEn = data.countryEn?.trim() || null;
    const cleanCountryPl = data.countryPl?.trim() || null;
    const cleanCountry = cleanCountryEn || data.country?.trim() || cleanCountryPl || null;

    const payload: any = {
      ...data,
      country: cleanCountry,
      countryEn: cleanCountryEn,
      countryPl: cleanCountryPl,
      alias: data.alias?.trim() || data.name.trim(),
      centerText: data.centerText?.trim().slice(0, 3).toUpperCase() || null,
      shieldVersion: 2,
    };

    // Reprezentacje (type=1 / type=3) pozostają na flagach — nie nadpisuj ani nie wstrzykuj domyślnej tarczy
    if (this.isNationalTeam()) {
      const orig = this.team();
      for (const key of SHIELD_PAYLOAD_KEYS) {
        if (orig && Object.prototype.hasOwnProperty.call(orig, key)) {
          payload[key] = orig[key];
        } else {
          delete payload[key];
        }
      }
    }

    if (this.isEditMode()) {
      this.adminService.updateTeam(payload).subscribe({
        next: () => {
          this.toast.show('Zapisano drużynę');
          this.savedOut.emit();
        },
        error: (err) => this.toast.show(err?.error?.message || 'Błąd zapisu drużyny', 'error'),
      });
    } else {
      const { id: _id, ...newTeamPayload } = payload;
      this.adminService.addTeam(newTeamPayload).subscribe({
        next: () => {
          this.toast.show('Dodano drużynę');
          this.savedOut.emit();
        },
        error: (err) => this.toast.show(err?.error?.message || 'Błąd dodawania drużyny', 'error'),
      });
    }
  }

  onFileUpload(event: Event) {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    if (file) {
      void this.processLocalFile(file);
    }
    inputEl.value = '';
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    if (!this.isNationalTeam()) {
      this.isDragOver.set(true);
    }
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    this.isDragOver.set(false);
  }

  onDropFile(event: DragEvent) {
    event.preventDefault();
    this.isDragOver.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file && (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name))) {
      void this.processLocalFile(file);
    }
  }

  private async processLocalFile(file: File) {
    if (this.isNationalTeam()) {
      this.toast.show('Reprezentacje (type 1 / 3) używają flag państwowych — pominięto generowanie tarczy.');
      return;
    }

    this.clearScanTimeout();
    this.revokeObjectUrl();

    const objectUrl = URL.createObjectURL(file);
    this.activeObjectUrl = objectUrl;
    this.lastUploadedFile = file;
    this.triedAssetFallback = false;
    this.localPreviewUrl.set(objectUrl);
    this.corsError.set(false);
    this.localAssetError.set(false);

    await this.scanLocalFile(file);
  }

  private async scanLocalFile(file: File) {
    if (this.isNationalTeam()) return;

    const seq = ++this.scanSeq;
    this.isScanning.set(true);

    try {
      const result = await this.scannerService.scanFile(file);
      if (this.isDestroyed || seq !== this.scanSeq) return;
      this.applyScannedResult(result);
    } catch (e) {
      if (this.isDestroyed || seq !== this.scanSeq) return;
      console.warn('Local file scanner fail', e);
      this.toast.show('Nie udało się przeanalizować pliku graficznego.', 'error');
    } finally {
      if (!this.isDestroyed && seq === this.scanSeq) {
        this.isScanning.set(false);
      }
    }
  }

  clearMemoryPreview() {
    this.clearScanTimeout();
    this.scanSeq++;
    this.revokeObjectUrl();
    this.lastUploadedFile = null;
    this.triedAssetFallback = false;
    this.localPreviewUrl.set(null);
    this.localAssetError.set(false);
    this.corsError.set(false);
    this.isScanning.set(false);
  }

  onLogoUrlChange(url: string) {
    this.updateField('logoUrl', url);
    this.clearScanTimeout();
    this.scanSeq++;
    this.revokeObjectUrl();
    this.lastUploadedFile = null;
    this.triedAssetFallback = false;
    this.localPreviewUrl.set(null);
    this.corsError.set(false);
    this.localAssetError.set(false);
    this.isScanning.set(false);

    if (this.isNationalTeam()) return;

    const trimmed = url?.trim();
    if (trimmed && trimmed.length > 5 && (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/'))) {
      this.logoScanTimeout = setTimeout(() => {
        void this.analyzeLogoUrl(trimmed);
      }, 280);
    }
  }

  onPreviewImgError(event?: Event) {
    const failedSrc = (event?.target as HTMLImageElement | null)?.getAttribute('src');
    if (failedSrc && failedSrc !== this.previewImage()) {
      return;
    }

    const currentLocal = this.localPreviewUrl();
    if (currentLocal) {
      const wasAutoAsset = currentLocal === this.autoAssetUrl;
      this.revokeObjectUrl();
      this.lastUploadedFile = null;
      this.localPreviewUrl.set(null);

      if (wasAutoAsset) {
        this.localAssetError.set(true);
        const fallbackUrl = this.formData().logoUrl?.trim();
        if (fallbackUrl && fallbackUrl !== currentLocal && !this.triedAssetFallback) {
          this.triedAssetFallback = true;
          this.corsError.set(false);
          return;
        }
      }
      this.corsError.set(true);
      return;
    }

    this.corsError.set(true);
  }

  rescanPreview() {
    if (this.isNationalTeam()) {
      this.toast.show('Reprezentacje (type 1 / 3) używają flag państwowych — pominięto generowanie tarczy.');
      return;
    }
    if (this.lastUploadedFile) {
      void this.scanLocalFile(this.lastUploadedFile);
      return;
    }
    const targetUrl = this.localPreviewUrl() || this.formData().logoUrl?.trim();
    if (targetUrl) {
      void this.analyzeLogoUrl(targetUrl);
    }
  }

  async analyzeLogoUrl(forceUrl?: string) {
    if (this.isNationalTeam()) {
      this.toast.show('Reprezentacje (type 1 / 3) używają flag państwowych — pominięto generowanie tarczy.');
      return;
    }

    const url = (forceUrl || this.formData().logoUrl)?.trim();
    if (!url) return;

    this.clearScanTimeout();
    const seq = ++this.scanSeq;
    const isAutoAsset = url === this.autoAssetUrl && this.localPreviewUrl() === this.autoAssetUrl;

    this.corsError.set(false);
    this.localAssetError.set(false);
    this.isScanning.set(true);

    try {
      const result = await this.scannerService.scanImage(url);
      if (this.isDestroyed || seq !== this.scanSeq) return;
      if (result.previewDataUrl) {
        this.revokeObjectUrl();
        this.lastUploadedFile = null;
        this.localPreviewUrl.set(result.previewDataUrl);
      }
      this.applyScannedResult(result);
    } catch (e) {
      if (this.isDestroyed || seq !== this.scanSeq) return;
      console.warn('CORS Error / Scanner fail', e);
      if (isAutoAsset) {
        this.localAssetError.set(true);
        if (this.localPreviewUrl() === this.autoAssetUrl) {
          this.localPreviewUrl.set(null);
        }
        const fallbackUrl = this.formData().logoUrl?.trim();
        if (fallbackUrl && fallbackUrl !== url) {
          if (!this.triedAssetFallback) {
            this.triedAssetFallback = true;
            this.corsError.set(false);
          }
          return;
        }
      }
      this.corsError.set(true);
    } finally {
      if (!this.isDestroyed && seq === this.scanSeq) {
        this.isScanning.set(false);
      }
    }
  }

  private applyScannedResult(result: Awaited<ReturnType<LogoScannerService['scanImage']>>) {
    if (this.isNationalTeam()) return;

    const { previewDataUrl: _ignored, ...shieldFields } = result;
    this.formData.update((t) => ({
      ...t,
      ...shieldFields,
      centerElementColor: result.quinaryColor,
      shieldVersion: 2,
    }));
  }

  swapPrimarySecondary() {
    if (this.isNationalTeam()) return;
    this.formData.update((t) => ({
      ...t,
      primaryColor: t.secondaryColor,
      secondaryColor: t.primaryColor,
    }));
  }

  shuffleColors() {
    if (this.isNationalTeam()) return;
    this.formData.update((t) => ({
      ...t,
      primaryColor: t.secondaryColor,
      secondaryColor: t.tertiaryColor,
      tertiaryColor: t.quaternaryColor,
      quaternaryColor: t.quinaryColor,
      quinaryColor: t.primaryColor,
    }));
  }

  private clearScanTimeout() {
    if (this.logoScanTimeout) {
      clearTimeout(this.logoScanTimeout);
      this.logoScanTimeout = null;
    }
  }

  private revokeObjectUrl() {
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }
}
