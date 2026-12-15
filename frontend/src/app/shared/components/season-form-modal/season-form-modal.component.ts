import { CommonModule } from '@angular/common';
import {
  Component,
  HostListener,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { League, LeagueMatchFormat } from '../../../core/models/league.model';
import { Season, SeasonTableSortBy } from '../../../core/models/season.model';
import { CommonService } from '../../../core/services/common.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { I18nService } from '../../../core/services/i18n.service';
import { EditorCandidate, SeasonService } from '../../../core/services/season.service';
import { ToastService } from '../../../core/services/toast.service';
import { InfoTooltipComponent } from '../info-tooltip/info-tooltip.component';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-season-form-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent, InfoTooltipComponent],
  templateUrl: './season-form-modal.component.html',
  styleUrls: ['./season-form-modal.component.scss'],
})
export class SeasonFormModalComponent implements OnInit {
  private seasonService = inject(SeasonService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);

  leagueId = input.required<string>();
  league = input<League | null>(null);
  season = input<Season | null>(null);
  editorCandidates = input<EditorCandidate[]>([]);
  deleting = input<boolean>(false);

  closeOut = output<void>();
  savedOut = output<Season>();
  deleteOut = output<Season>();

  isEdit = computed(() => Boolean(this.season()?.id));
  isFinished = computed(() => this.isEdit() && this.status() === 'FINISHED');

  name = signal('');
  matchFormat = signal<LeagueMatchFormat>('TWO_VS_TWO');
  tableSortBy = signal<SeasonTableSortBy>('WIN_RATIO');
  private initialTableSortBy = signal<SeasonTableSortBy>('WIN_RATIO');
  minPlayerMatchAmount = signal<number | string>(10);
  logoUrl = signal('');
  uniqueTeams = signal(true);
  status = signal<'ACTIVE' | 'FINISHED'>('ACTIVE');
  startDate = signal<string | null>(null);
  endDate = signal<string | null>(null);
  editorUserIds = signal<string[]>([]);

  saving = signal(false);
  fieldErrors = signal<{ name?: string; minMatches?: string; logoUrl?: string }>({});

  isValidHttpLogoUrl = computed(() => {
    const trimmed = this.logoUrl().trim();
    if (!trimmed) return false;
    return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed) && this.commonService.isSafeImageUrl(trimmed);
  });

  ngOnInit(): void {
    const current = this.season();
    if (current) {
      this.name.set(current.name ?? '');
      this.matchFormat.set(current.matchFormat === 'ONE_VS_ONE' ? 'ONE_VS_ONE' : 'TWO_VS_TWO');
      const resolvedSort: SeasonTableSortBy =
        current.tableSortBy === 'POINTS' || current.tableSortBy === 'ELO' ? current.tableSortBy : 'WIN_RATIO';
      this.tableSortBy.set(resolvedSort);
      this.initialTableSortBy.set(resolvedSort);
      this.minPlayerMatchAmount.set(current.minPlayerMatchAmount ?? 0);
      this.logoUrl.set((current.logoUrl || current.image || '').trim());
      this.uniqueTeams.set(current.uniqueTeams ?? true);
      this.status.set(current.status === 'FINISHED' ? 'FINISHED' : 'ACTIVE');
      this.startDate.set(current.startDate ?? null);
      this.endDate.set(current.endDate ?? null);
      this.editorUserIds.set([...(current.editorUserIds || [])]);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.saving() && !this.deleting()) {
      this.closeOut.emit();
    }
  }

  updateEndDate(dateString: string): void {
    this.endDate.set(dateString ? new Date(dateString).toISOString() : null);
  }

  finishSeason(): void {
    this.status.set('FINISHED');
    this.endDate.set(null);
  }

  restoreSeason(): void {
    this.status.set('ACTIVE');
    this.endDate.set(null);
  }

  isEditorSelected(userId: string): boolean {
    return this.editorUserIds().includes(userId);
  }

  isEditorLimitReached(): boolean {
    const maxEditors = this.league()?.maxEditorsPerSeason;
    if (!maxEditors) return false;
    return this.editorUserIds().length >= maxEditors;
  }

  toggleEditor(userId: string, checked: boolean): void {
    const set = new Set(this.editorUserIds());
    const maxEditors = this.league()?.maxEditorsPerSeason;
    if (checked && maxEditors && !set.has(userId) && set.size >= maxEditors) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto limit ${maxEditors} edytorów na sezon.`,
          `Reached limit of ${maxEditors} editors per season.`,
        ),
        'error',
      );
      return;
    }
    if (checked) {
      set.add(userId);
    } else {
      set.delete(userId);
    }
    this.editorUserIds.set(Array.from(set));
  }

  requestDelete(): void {
    const current = this.season();
    if (current) {
      this.deleteOut.emit(current);
    }
  }

  async submit(): Promise<void> {
    if (this.saving() || this.deleting()) return;

    const trimmedName = this.name().trim();
    const rawMin = this.minPlayerMatchAmount();
    const minMatches = rawMin === '' || rawMin === null ? NaN : Number(rawMin);
    const unifiedLogo = this.logoUrl().trim();

    const errors: { name?: string; minMatches?: string; logoUrl?: string } = {};
    if (!trimmedName) {
      errors.name = this.i18n.pick('Podaj nazwę sezonu.', 'Enter season name.');
    }
    if (Number.isNaN(minMatches) || minMatches < 0 || minMatches > 200) {
      errors.minMatches = this.i18n.pick('Podaj wartość od 0 do 200.', 'Enter a value between 0 and 200.');
    }
    if (unifiedLogo && !this.isValidHttpLogoUrl()) {
      errors.logoUrl = this.i18n.pick('Podaj poprawny adres URL (http:// lub https://).', 'Enter a valid URL (http:// or https://).');
    }

    this.fieldErrors.set(errors);
    if (Object.keys(errors).length > 0) {
      setTimeout(() => {
        document.querySelector('.spoda-modal-body .spoda-control--error')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 20);
      return;
    }

    const current = this.season();

    if (current?.id && current.hasPlayedMatches && this.tableSortBy() !== this.initialTableSortBy()) {
      const confirmed = await this.confirmDialog.confirm({
        title: this.i18n.pick('Zmiana sortowania tabeli', 'Change table sorting'),
        message: this.i18n.pick(
          'Zmiana kryterium natychmiast przeliczy kolejność miejsc w tabeli sezonu.',
          'Changing the sorting criterion will immediately recalculate the season standings order.',
        ),
        confirmText: this.i18n.pick('Zmień i zapisz', 'Change & save'),
        variant: 'primary',
      });
      if (!confirmed) return;
    }

    this.saving.set(true);

    if (current?.id) {
      const payload: Season = {
        ...current,
        name: trimmedName,
        minPlayerMatchAmount: minMatches,
        logoUrl: unifiedLogo,
        image: unifiedLogo,
        uniqueTeams: this.uniqueTeams(),
        matchFormat: this.matchFormat(),
        tableSortBy: this.tableSortBy(),
        status: this.status(),
        endDate: this.endDate() as unknown as string,
        editorUserIds: this.editorUserIds(),
      };

      this.seasonService.updateSeason(current.id, payload).subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.savedOut.emit(saved);
        },
        error: (err) => {
          this.saving.set(false);
          this.toast.show(
            err?.error?.message || this.i18n.pick('Nie udało się zapisać zmian sezonu.', 'Failed to save season changes.'),
            'error',
          );
        },
      });
      return;
    }

    const newSeason: Partial<Season> = {
      name: trimmedName,
      leagueId: this.leagueId(),
      image: unifiedLogo,
      logoUrl: unifiedLogo,
      minPlayerMatchAmount: minMatches,
      uniqueTeams: this.uniqueTeams(),
      matchFormat: this.matchFormat(),
      tableSortBy: this.tableSortBy(),
      matchmakingMode: 'FAIR_MIX',
      status: 'ACTIVE',
    };

    this.seasonService.createSeason(newSeason).subscribe({
      next: (created) => {
        this.saving.set(false);
        this.savedOut.emit(created);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się utworzyć sezonu.', 'Failed to create season.'),
          'error',
        );
      },
    });
  }
}
