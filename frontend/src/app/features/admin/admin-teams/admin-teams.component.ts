import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { TeamModalComponent } from '../team-modal/team-modal.component';
import { AdminService } from '../../../core/services/admin.service';
import { TeamShieldComponent } from '../../../shared/components/team-shield/team-shield.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';
import { CommonService } from '../../../core/services/common.service';
import { I18nService } from '../../../core/services/i18n.service';
import { LogoScannerService } from '../../../core/services/logo-scanner.service';
import { ToastService } from '../../../core/services/toast.service';
import { Team } from '../../../core/models/team.model';

export interface BatchShieldItem {
  team: Team;
  updatedTeam: Team;
  previewSrc: string | null;
  sourceKind: 'url' | 'asset' | 'fallback';
  status: 'saved' | 'error';
  errorMessage?: string;
}

@Component({
  selector: 'app-admin-teams',
  imports: [TeamShieldComponent, TeamCrestComponent, TeamModalComponent, FormsModule, CommonModule],
  templateUrl: './admin-teams.component.html',
  styleUrls: ['./../admin.component.scss'],
})
export class AdminTeamsComponent implements OnInit, OnDestroy {
  public adminService = inject(AdminService);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);
  private scannerService = inject(LogoScannerService);
  private toast = inject(ToastService);

  teamSearchTerm = signal('');
  teamCurrentPage = signal(1);
  pageSizeTeams = 10;

  isModalOpen = signal(false);
  editingTeam = signal<Team | null>(null);

  // Globalny przełącznik wyświetlania herbów
  isTogglingShieldMode = signal(false);

  // Narzędzie masowego przeliczania herbów v2
  showBatchPanel = signal(false);
  batchScope = signal<'missing_or_v1' | 'all_with_source'>('missing_or_v1');
  batchRunning = signal(false);
  batchStopping = signal(false);
  batchProcessed = signal(0);
  batchTotal = signal(0);
  batchFilter = signal<'all' | 'saved' | 'error'>('all');
  batchResults = signal<BatchShieldItem[]>([]);
  private batchCancelled = false;

  filteredTeams = computed(() => {
    const term = this.teamSearchTerm().toLowerCase();
    return this.adminService
      .teams()
      .filter((t) => t.name.toLowerCase().includes(term) || t.alias?.toLowerCase().includes(term));
  });

  paginatedTeams = computed(() => {
    const start = (this.teamCurrentPage() - 1) * this.pageSizeTeams;
    return this.filteredTeams().slice(start, start + this.pageSizeTeams);
  });

  totalTeamPages = computed(() => Math.ceil(this.filteredTeams().length / this.pageSizeTeams));

  batchCandidates = computed<Team[]>(() => {
    const all = this.adminService.teams() as Team[];
    const scope = this.batchScope();
    return all.filter((team) => {
      const hasSource = Boolean(this.resolveSourceUrl(team));
      const needsV2 = !team.primaryColor || !team.shapeType || (team.shieldVersion ?? 1) < 2;
      if (scope === 'all_with_source') {
        return hasSource || needsV2;
      }
      return needsV2;
    });
  });

  batchProgressPercent = computed(() => {
    const total = this.batchTotal();
    if (total <= 0) return 0;
    return Math.min(100, Math.round((this.batchProcessed() / total) * 100));
  });

  batchSavedCount = computed(
    () => this.batchResults().filter((item) => item.status === 'saved').length,
  );

  batchErrorCount = computed(
    () => this.batchResults().filter((item) => item.status === 'error').length,
  );

  filteredBatchResults = computed(() => {
    const filter = this.batchFilter();
    const list = this.batchResults();
    if (filter === 'all') return list;
    return list.filter((item) => item.status === filter);
  });

  ngOnInit() {
    this.adminService.getTeamShieldSetting().subscribe({ error: () => {} });
  }

  ngOnDestroy() {
    this.batchCancelled = true;
  }

  setGlobalShieldMode(useTeamShield: boolean) {
    if (this.isTogglingShieldMode() || this.commonService.useTeamShield() === useTeamShield) {
      return;
    }
    this.isTogglingShieldMode.set(true);
    this.adminService.updateTeamShieldSetting(useTeamShield).subscribe({
      next: (res) => {
        this.isTogglingShieldMode.set(false);
        this.toast.show(
          res.useTeamShield
            ? this.i18n.pick(
                'Włączono globalnie herby TeamShield SVG',
                'TeamShield SVG crests enabled globally',
              )
            : this.i18n.pick(
                'Przywrócono oryginalne logo (URL)',
                'Restored original team logos (URL)',
              ),
        );
      },
      error: (err) => {
        this.isTogglingShieldMode.set(false);
        this.toast.show(
          err?.error?.message ||
            this.i18n.pick('Nie udało się zapisać ustawienia', 'Failed to save setting'),
          'error',
        );
      },
    });
  }

  toggleBatchPanel() {
    if (this.batchRunning()) return;
    this.showBatchPanel.update((v) => !v);
  }

  async startBatchMigration() {
    if (this.batchRunning()) return;
    const candidates = this.batchCandidates();
    if (candidates.length === 0) {
      this.toast.show(
        this.i18n.pick('Brak drużyn do przeliczenia dla wybranego zakresu.', 'No teams to process.'),
      );
      return;
    }

    this.batchCancelled = false;
    this.batchStopping.set(false);
    this.batchRunning.set(true);
    this.batchProcessed.set(0);
    this.batchTotal.set(candidates.length);
    this.batchResults.set([]);
    this.batchFilter.set('all');

    let savedInRun = 0;
    for (const team of candidates) {
      if (this.batchCancelled) {
        break;
      }
      const item = await this.processSingleTeam(team);
      if (item.status === 'saved') {
        savedInRun++;
      }
      this.batchResults.update((prev) => [item, ...prev]);
      this.batchProcessed.update((v) => v + 1);
    }

    this.batchRunning.set(false);
    this.batchStopping.set(false);
    if (savedInRun > 0) {
      this.adminService.loadTeams(true);
    }

    this.toast.show(
      this.batchCancelled
        ? this.i18n.pick(
            `Przerwano przeliczanie. Zapisano ${savedInRun} drużyn.`,
            `Batch stopped. Saved ${savedInRun} teams.`,
          )
        : this.i18n.pick(
            `Zakończono przeliczanie: zapisano ${savedInRun} z ${candidates.length} drużyn.`,
            `Batch completed: saved ${savedInRun} of ${candidates.length} teams.`,
          ),
    );
  }

  stopBatchMigration() {
    if (!this.batchRunning()) return;
    this.batchCancelled = true;
    this.batchStopping.set(true);
  }

  async retryBatchItem(item: BatchShieldItem) {
    if (this.batchRunning()) return;
    const updated = await this.processSingleTeam(item.team);
    this.batchResults.update((list) =>
      list.map((entry) => (entry.team.id === item.team.id ? updated : entry)),
    );
    if (updated.status === 'saved') {
      this.adminService.loadTeams(true);
      this.toast.show(
        this.i18n.pick(
          `Przeliczono ponownie: ${item.team.alias || item.team.name}`,
          `Recalculated: ${item.team.alias || item.team.name}`,
        ),
      );
    }
  }

  private async processSingleTeam(team: Team): Promise<BatchShieldItem> {
    const source = this.resolveSourceUrl(team);
    if (!source) {
      const fallbackTeam = this.buildFallbackShieldTeam(team);
      try {
        const saved = await firstValueFrom(this.adminService.updateTeam(fallbackTeam, false));
        return {
          team: saved ?? fallbackTeam,
          updatedTeam: saved ?? fallbackTeam,
          previewSrc: null,
          sourceKind: 'fallback',
          status: 'saved',
        };
      } catch (err: any) {
        return {
          team,
          updatedTeam: fallbackTeam,
          previewSrc: null,
          sourceKind: 'fallback',
          status: 'error',
          errorMessage: err?.error?.message || 'Błąd zapisu fallbacku v2',
        };
      }
    }

    try {
      const scanned = await this.scannerService.scanImage(source.url);
      const { previewDataUrl, ...shieldFields } = scanned;
      const updatedTeam: Team = {
        ...team,
        ...shieldFields,
        centerElement: team.centerElement || 'NONE',
        centerElementColor: team.centerElementColor || scanned.quinaryColor,
        centerText: team.centerText || null,
        shieldVersion: 2,
      };
      const saved = await firstValueFrom(this.adminService.updateTeam(updatedTeam, false));
      return {
        team: saved ?? updatedTeam,
        updatedTeam: saved ?? updatedTeam,
        previewSrc: previewDataUrl || source.url,
        sourceKind: source.kind,
        status: 'saved',
      };
    } catch (err: any) {
      return {
        team,
        updatedTeam: team,
        previewSrc: source.url,
        sourceKind: source.kind,
        status: 'error',
        errorMessage: err?.error?.message || err?.message || 'Nie udało się pobrać lub zapisać',
      };
    }
  }

  private resolveSourceUrl(team: Team): { url: string; kind: 'url' | 'asset' } | null {
    const url = team.logoUrl?.trim();
    if (url) {
      return { url, kind: 'url' };
    }
    const rawAsset = team.assetId !== null && team.assetId !== undefined ? String(team.assetId).trim() : '';
    if (/^[1-9]\d*$/.test(rawAsset)) {
      return { url: `/logos/light/${rawAsset}.png`, kind: 'asset' };
    }
    return null;
  }

  private buildFallbackShieldTeam(team: Team): Team {
    const palette = [
      ['#1D4ED8', '#FFFFFF', '#0F172A', '#F8FAFC', '#FACC15'],
      ['#B91C1C', '#FFFFFF', '#111827', '#F8FAFC', '#FBBF24'],
      ['#15803D', '#FDE047', '#052E16', '#FFFFFF', '#F59E0B'],
      ['#7C2D12', '#FDBA74', '#1C1917', '#FFF7ED', '#FACC15'],
      ['#3730A3', '#E0E7FF', '#1E1B4B', '#FFFFFF', '#F59E0B'],
    ];
    const seed = (team.alias || team.name || 'FC')
      .split('')
      .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const [c1, c2, c3, c4, c5] = palette[seed % palette.length];
    return {
      ...team,
      primaryColor: c1,
      secondaryColor: c2,
      tertiaryColor: c3,
      quaternaryColor: c4,
      quinaryColor: c5,
      shapeType: 'SHIELD',
      patternType: seed % 2 === 0 ? 'HALVES_V' : 'CENTER_BAND',
      topElement: 'NONE',
      centerElement: 'INITIAL',
      topElementColor: c5,
      centerElementColor: c4,
      centerText: (team.alias || team.name || 'FC').trim().slice(0, 2).toUpperCase(),
      borderStyle: 'DOUBLE',
      shieldVersion: 2,
    };
  }

  openModal(team: Team | null) {
    this.editingTeam.set(team);
    this.isModalOpen.set(true);
  }

  closeModal() {
    this.isModalOpen.set(false);
    this.editingTeam.set(null);
  }

  handleModalSaved() {
    const savedId = this.editingTeam()?.id;
    this.closeModal();
    if (savedId) {
      this.adminService.getTeams().subscribe((teams) => {
        const fresh = teams.find((t) => t.id === savedId);
        if (fresh) {
          this.batchResults.update((list) =>
            list.map((item) =>
              item.team.id === savedId ? { ...item, team: fresh, updatedTeam: fresh } : item,
            ),
          );
        }
      });
    }
  }

  goToPage(event: any) {
    const target = Number.parseInt(event.target.value, 10);
    if (!Number.isNaN(target) && target >= 1 && target <= this.totalTeamPages()) {
      this.teamCurrentPage.set(target);
    } else {
      event.target.value = this.teamCurrentPage();
    }
  }
}
