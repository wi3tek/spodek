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
];

const LEGACY_SHAPE_LABELS: Partial<Record<BadgeShape, string>> = {
  SQUARE: 'Kwadrat (v1)',
  TRIANGLE: 'Trójkąt (v1)',
  WIDE_TRIANGLE: 'Szeroki trójkąt (v1)',
  FLAG: 'Flaga (v1)',
  ELLIPSE: 'Elipsa (v1)',
};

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
  isScanning = signal(false);
  isDragOver = signal(false);
  localPreviewUrl = signal<string | null>(null);
  private logoScanTimeout: ReturnType<typeof setTimeout> | null = null;
  private activeObjectUrl: string | null = null;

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
    if (t) {
      this.isEditMode.set(true);
      const normalizedTop: TopElement =
        t.topElement === 'STAR' ? 'STAR_1' : t.topElement || 'NONE';

      this.formData.update((current) => ({
        ...current,
        ...t,
        country: t.country ?? t.countryEn ?? '',
        countryEn: t.countryEn ?? t.country ?? '',
        countryPl: t.countryPl ?? '',
        topElement: normalizedTop,
        centerElement: t.centerElement || 'NONE',
        centerText: t.centerText || '',
        borderStyle: t.borderStyle || 'DOUBLE',
        shieldVersion: t.shieldVersion ?? 2,
      }));

      if (!t.primaryColor && t.assetId && !t.logoUrl) {
        const localAssetUrl = `/logos/light/${t.assetId}.png`;
        this.localPreviewUrl.set(localAssetUrl);
        this.analyzeLogoUrl(localAssetUrl);
      }
    }
  }

  ngOnDestroy() {
    if (this.logoScanTimeout) {
      clearTimeout(this.logoScanTimeout);
    }
    this.revokeObjectUrl();
  }

  updateField(key: string, value: any) {
    this.formData.update((data) => ({ ...data, [key as keyof typeof data]: value }));
  }

  onTypeChange(nextType: number) {
    this.formData.update((data) => {
      const updated = { ...data, type: nextType };
      if ((nextType === 1 || nextType === 3) && !data.countryPl?.trim() && !data.countryEn?.trim()) {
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

    const payload = {
      ...data,
      country: cleanCountry,
      countryEn: cleanCountryEn,
      countryPl: cleanCountryPl,
      alias: data.alias?.trim() || data.name.trim(),
      centerText: data.centerText?.trim().slice(0, 3).toUpperCase() || null,
      shieldVersion: 2,
    };

    if (this.isEditMode()) {
      this.adminService.updateTeam(payload).subscribe({
        next: () => {
          this.toast.show('Zapisano drużynę');
          this.savedOut.emit();
        },
        error: (err) => this.toast.show(err?.error?.message || 'Błąd zapisu drużyny', 'error'),
      });
    } else {
      const { id, ...newTeamPayload } = payload;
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
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.processLocalFile(file);
    }
    input.value = '';
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    this.isDragOver.set(true);
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    this.isDragOver.set(false);
  }

  onDropFile(event: DragEvent) {
    event.preventDefault();
    this.isDragOver.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      this.processLocalFile(file);
    }
  }

  private async processLocalFile(file: File) {
    this.revokeObjectUrl();
    const objectUrl = URL.createObjectURL(file);
    this.activeObjectUrl = objectUrl;
    this.localPreviewUrl.set(objectUrl);
    this.corsError.set(false);
    this.isScanning.set(true);

    try {
      const result = await this.scannerService.scanFile(file);
      this.applyScannedResult(result);
    } catch (e) {
      console.warn('Local file scanner fail', e);
      this.toast.show('Nie udało się przeanalizować pliku graficznego.', 'error');
    } finally {
      this.isScanning.set(false);
    }
  }

  clearMemoryPreview() {
    this.revokeObjectUrl();
    this.localPreviewUrl.set(null);
  }

  onLogoUrlChange(url: string) {
    this.updateField('logoUrl', url);
    this.revokeObjectUrl();
    this.localPreviewUrl.set(null);
    this.corsError.set(false);

    if (this.logoScanTimeout) {
      clearTimeout(this.logoScanTimeout);
    }
    const trimmed = url?.trim();
    if (trimmed && trimmed.length > 5 && /^https?:\/\//i.test(trimmed)) {
      this.logoScanTimeout = setTimeout(() => {
        this.analyzeLogoUrl(trimmed);
      }, 280);
    }
  }

  onPreviewImgError() {
    if (!this.localPreviewUrl()) {
      this.corsError.set(true);
    }
  }

  async analyzeLogoUrl(forceUrl?: string) {
    const url = (forceUrl || this.formData().logoUrl)?.trim();
    if (!url) return;

    this.corsError.set(false);
    this.isScanning.set(true);

    try {
      const result = await this.scannerService.scanImage(url);
      if (result.previewDataUrl) {
        this.revokeObjectUrl();
        this.localPreviewUrl.set(result.previewDataUrl);
      }
      this.applyScannedResult(result);
    } catch (e) {
      console.warn('CORS Error / Scanner fail', e);
      this.corsError.set(true);
    } finally {
      this.isScanning.set(false);
    }
  }

  private applyScannedResult(result: Awaited<ReturnType<LogoScannerService['scanImage']>>) {
    const { previewDataUrl: _ignored, ...shieldFields } = result;
    this.formData.update((t) => ({
      ...t,
      ...shieldFields,
      centerElementColor: result.quinaryColor,
      shieldVersion: 2,
    }));
  }

  swapPrimarySecondary() {
    this.formData.update((t) => ({
      ...t,
      primaryColor: t.secondaryColor,
      secondaryColor: t.primaryColor,
    }));
  }

  shuffleColors() {
    this.formData.update((t) => ({
      ...t,
      primaryColor: t.secondaryColor,
      secondaryColor: t.tertiaryColor,
      tertiaryColor: t.quaternaryColor,
      quaternaryColor: t.quinaryColor,
      quinaryColor: t.primaryColor,
    }));
  }

  private revokeObjectUrl() {
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }
}
