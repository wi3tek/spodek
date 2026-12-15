import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject, input, output, HostListener, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { AdminService } from '../../../core/services/admin.service';
import { LeagueService } from '../../../core/services/league.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/services/i18n.service';
import { Player } from '../../../core/models/player.model';
import { LeagueAddablePlayer } from '../../../core/models/league.model';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { InfoTooltipComponent } from '../../../shared/components/info-tooltip/info-tooltip.component';

@Component({
  selector: 'app-player-modal',
  imports: [FormsModule, CommonModule, SpodaIconComponent, InfoTooltipComponent],
  templateUrl: './player-modal.component.html',
  styleUrls: ['./../admin.component.scss'],
  styles: [`
    .pm-duplicate-banner {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 6px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--beer-gold-soft, rgba(245, 158, 11, 0.12));
      border: 1px solid var(--beer-gold);
      font-size: 0.8rem;
      color: var(--heading-color);
    }
    .pm-duplicate-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
  `],
})
export class PlayerModalComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly leagueService = inject(LeagueService);
  private readonly toast = inject(ToastService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  public readonly i18n = inject(I18nService);

  player = input<Player | null>(null);
  defaultLeagueId = input<string | null>(null);

  closeOut = output<void>();
  savedOut = output<void>();

  isEditMode = false;
  errorMsg = signal<string | null>(null);
  aliasError = signal<string | null>(null);
  failedAvatarUrl = signal<string | null>(null);
  duplicateMatches = signal<LeagueAddablePlayer[]>([]);
  addingExistingKey = signal<string | null>(null);
  formData: Player = { id: '', alias: '', imageUrl: '', leagueId: null };

  private readonly aliasSearch$ = new Subject<string>();

  constructor() {
    this.aliasSearch$
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => this.fetchDuplicates(q));
  }

  @HostListener('document:keydown.escape')
  handleEscape() {
    this.close();
  }

  ngOnInit() {
    const p = this.player();
    this.failedAvatarUrl.set(null);
    if (p) {
      this.isEditMode = true;
      this.formData = { ...p, leagueId: null };
    } else {
      this.formData.leagueId = this.defaultLeagueId() ?? null;
    }
  }

  onAliasChange(value: string) {
    this.formData.alias = value ?? '';
    if (this.aliasError() && this.formData.alias.trim()) {
      this.aliasError.set(null);
    }
    if (this.isEditMode || !this.defaultLeagueId()) {
      return;
    }
    const trimmed = this.formData.alias.trim();
    if (trimmed.length >= 2) {
      this.aliasSearch$.next(trimmed);
    } else {
      this.duplicateMatches.set([]);
    }
  }

  duplicateMatchKey(item: LeagueAddablePlayer): string {
    return `${item.type}:${item.playerId ?? item.userId ?? item.name}`;
  }

  duplicateWarningLabel(item: LeagueAddablePlayer): string {
    if (item.type === 'GUEST') {
      const manager = item.managedByAlias
        ? this.i18n.pick(`właściciel: ${item.managedByAlias}`, `manager: ${item.managedByAlias}`)
        : this.i18n.pick('bez opiekuna', 'no manager');
      return this.i18n.pick(
        `Istnieje już: ${item.name} (gość, ${manager})`,
        `Already exists: ${item.name} (guest, ${manager})`,
      );
    }
    return this.i18n.pick(
      `Istnieje już: ${item.name} (konto)`,
      `Already exists: ${item.name} (account)`,
    );
  }

  addExistingDuplicate(item: LeagueAddablePlayer) {
    const lid = this.defaultLeagueId();
    if (!lid || item.alreadyInLeague || this.addingExistingKey()) return;

    const key = this.duplicateMatchKey(item);
    const request$ =
      item.type === 'GUEST' && item.playerId
        ? this.leagueService.addPlayerToRoster(lid, item.playerId)
        : item.userId
          ? this.leagueService.addUserToRoster(lid, item.userId)
          : null;

    if (!request$) return;

    this.addingExistingKey.set(key);
    request$.subscribe({
      next: (added) => {
        this.addingExistingKey.set(null);
        this.toast.show(`${this.i18n.pick('Dodano do ligi:', 'Added to league:')} ${added.alias}`);
        this.savedOut.emit();
      },
      error: (err) => {
        this.addingExistingKey.set(null);
        this.errorMsg.set(
          err?.error?.message ||
            this.i18n.pick('Nie udało się dodać istniejącego gracza.', 'Failed to add existing player.'),
        );
      },
    });
  }

  private fetchDuplicates(query: string) {
    const lid = this.defaultLeagueId();
    if (!lid || query.length < 2) {
      this.duplicateMatches.set([]);
      return;
    }
    this.leagueService.searchAddablePlayers(lid, query).subscribe({
      next: (list) => this.duplicateMatches.set(list ?? []),
      error: () => this.duplicateMatches.set([]),
    });
  }

  onImageUrlChange(value: string) {
    const nextUrl = value ?? '';
    if (nextUrl.trim() !== (this.formData.imageUrl || '').trim()) {
      this.failedAvatarUrl.set(null);
    }
    this.formData.imageUrl = nextUrl;
  }

  onAvatarError() {
    this.failedAvatarUrl.set((this.formData.imageUrl || '').trim() || null);
    this.cdr.detectChanges();
  }

  close() {
    this.closeOut.emit();
  }

  save() {
    this.errorMsg.set(null);
    this.aliasError.set(null);
    if (!this.formData.alias?.trim()) {
      this.aliasError.set(this.i18n.pick('Podaj nazwę gracza.', 'Enter player name.'));
      return;
    }

    if (this.isEditMode) {
      this.adminService.updatePlayer(this.formData).subscribe({
        next: () => {
          this.toast.show('Zapisano zmiany gracza');
          this.savedOut.emit();
        },
        error: (err) => this.errorMsg.set(err?.error?.message || 'Błąd zapisu gracza'),
      });
    } else {
      const { id, ...newPlayer } = this.formData;
      this.adminService.addPlayer(newPlayer).subscribe({
        next: () => {
          this.toast.show('Dodano nowego gracza');
          this.savedOut.emit();
        },
        error: (err) => this.errorMsg.set(err?.error?.message || 'Błąd dodawania gracza'),
      });
    }
  }
}
