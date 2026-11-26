import { Component, OnInit, inject, input, output, HostListener, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { LogoScannerService } from '../../../core/services/logo-scanner.service';
import { BadgeShape, PatternType } from '../../../core/models/team.model';
import {
  CenterElement,
  TeamShieldComponent,
  TopElement,
} from '../../../shared/components/team-shield/team-shield.component';

@Component({
  selector: 'app-team-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, TeamShieldComponent],
  styleUrls: ['./../admin.component.scss'],
  templateUrl: './team-modal.component.html',
})
export class TeamModalComponent implements OnInit {
  private adminService = inject(AdminService);
  private scannerService = inject(LogoScannerService);

  team = input<any | null>(null);

  closeOut = output<void>();
  savedOut = output<void>();

  isEditMode = signal(false);
  corsError = signal(false);
  private logoScanTimeout: any;

  formData = signal({
    id: undefined as string | undefined,
    assetId: undefined as string | undefined,
    name: '',
    alias: '',
    logoUrl: '',
    shapeType: 'SHIELD' as BadgeShape,
    patternType: 'SASH' as PatternType,
    topElement: 'NONE' as TopElement,
    centerElement: 'NONE' as CenterElement,
    primaryColor: '#B0B0B0',
    secondaryColor: '#CCCCCC',
    tertiaryColor: '#464646',
    quaternaryColor: '#ffffff',
    quinaryColor: '#FFD700',
    topElementColor: '#FFD700',
    centerElementColor: '#FFD700',
  });

  // Słowniki dla nowoczesnych kafelków
  readonly shapes: { value: BadgeShape; label: string; icon: string }[] = [
    { value: 'SHIELD', label: 'Tarcza', icon: '🛡️' },
    { value: 'OVAL_SHIELD', label: 'Pękata', icon: '🏺' },
    { value: 'CREST_WITH_RIBBON', label: 'Z Szarfą', icon: '🎗️' },
    { value: 'CIRCLE', label: 'Koło', icon: '⏺' },
    { value: 'SQUARE', label: 'Kwadrat', icon: '⬛' },
    { value: 'TRIANGLE', label: 'Trójkąt', icon: '🔽' },
    { value: 'DIAMOND', label: 'Romb', icon: '♦️' },
    { value: 'FLAG', label: 'Flaga', icon: '🎌' },
  ];

  readonly patterns: { value: PatternType; label: string }[] = [
    { value: 'PLAIN', label: 'Gładki' },
    { value: 'SASH', label: 'Ukośny' },
    { value: 'STRIPES_V', label: 'Pionowe' },
    { value: 'STRIPES_H', label: 'Poziome' },
    { value: 'CHECKER', label: 'Szachownica' },
  ];

  @HostListener('document:keydown.escape', ['$event'])
  handleEscape() {
    this.close();
  }

  ngOnInit() {
    const t = this.team();
    if (t) {
      this.isEditMode.set(true);
      this.formData.update((current) => ({ ...current, ...t }));

      if (!t.primaryColor && t.assetId && !t.logoUrl) {
        const localUrl = `/logos/light/${t.assetId}.png`;
        this.updateField('logoUrl', localUrl);
        this.analyzeLogoUrl(localUrl);
      }
    }
  }

  // ROZWIĄZANIE PROBLEMU: Parametr to zwykły string. Zero bólu głowy z kompilatorem HTML, typowanie rzutujemy bezpiecznie wewnątrz aktualizacji.
  updateField(key: string, value: any) {
    this.formData.update((data) => ({ ...data, [key as keyof typeof data]: value }));
  }

  close() {
    this.closeOut.emit();
  }

  save() {
    const data = this.formData();
    if (!data.name?.trim()) {
      alert('Podaj przynajmniej nazwę drużyny!');
      return;
    }

    const payload = {
      ...data,
      alias: data.alias?.trim() || data.name.trim(),
    };

    if (this.isEditMode()) {
      this.adminService.updateTeam(payload).subscribe(() => this.savedOut.emit());
    } else {
      const { id, ...newTeamPayload } = payload;
      this.adminService.addTeam(newTeamPayload).subscribe(() => this.savedOut.emit());
    }
  }

  onFileUpload(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = (e) => {
        const base64 = e.target?.result as string;
        this.updateField('logoUrl', base64);
        this.analyzeLogoUrl(base64);
      };
      reader.readAsDataURL(file);
    }
  }

  onLogoUrlChange(url: string) {
    this.updateField('logoUrl', url);
    clearTimeout(this.logoScanTimeout);
    this.logoScanTimeout = setTimeout(() => {
      if (url && url.length > 5) {
        this.analyzeLogoUrl(url);
      }
    }, 150);
  }

  async analyzeLogoUrl(forceUrl?: string) {
    const url = forceUrl || this.formData().logoUrl;
    if (!url) return;
    this.corsError.set(false);

    try {
      const result = await this.scannerService.scanImage(url);
      this.formData.update((t) => ({
        ...t,
        ...result,
        topElementColor: result.quinaryColor,
        centerElementColor: result.quinaryColor,
      }));
    } catch (e) {
      console.warn('CORS Error / Scanner fail', e);
      this.corsError.set(true);
    }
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
}
