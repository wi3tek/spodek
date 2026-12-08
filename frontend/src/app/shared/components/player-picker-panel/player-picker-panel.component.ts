import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { LeagueService } from '../../../core/services/league.service';
import { AdminService } from '../../../core/services/admin.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/services/i18n.service';
import { LeagueAddablePlayer, LeaguePlayerEntry } from '../../../core/models/league.model';
import { Player } from '../../../core/models/player.model';
import { PlayerAvatarComponent } from '../player-avatar/player-avatar.component';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';
import { AddPlayerModalComponent } from '../add-player-modal/add-player-modal.component';

@Component({
  selector: 'app-player-picker-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, PlayerAvatarComponent, SpodaIconComponent, AddPlayerModalComponent],
  templateUrl: './player-picker-panel.component.html',
  styleUrls: ['./player-picker-panel.component.scss'],
})
export class PlayerPickerPanelComponent {
  private readonly leagueService = inject(LeagueService);
  private readonly adminService = inject(AdminService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  public readonly i18n = inject(I18nService);

  leagueId = input.required<string>();
  selectedPlayerIds = input<string[]>([]);
  excludedPlayerIds = input<string[]>([]);
  maxSelected = input<number | null>(null);
  canManageRoster = input<boolean>(false);
  canCreateGuest = input<boolean>(false);
  refreshTrigger = input<number>(0);
  compact = input<boolean>(false);

  playerToggle = output<{ player: LeaguePlayerEntry; selected: boolean }>();
  playerAddedToLeague = output<Player>();

  readonly pageSize = 4;

  leaguePlayers = signal<LeaguePlayerEntry[]>([]);
  isLoadingPlayers = signal(false);
  currentPage = signal(0);
  searchQuery = signal('');

  showAddPlayerModal = signal(false);

  showGuestForm = signal(false);
  guestAliasInput = signal('');
  creatingGuest = signal(false);
  guestDuplicateMatches = signal<LeagueAddablePlayer[]>([]);
  addingExistingGuestKey = signal<string | null>(null);

  private readonly guestDuplicateSearch$ = new Subject<string>();

  readonly sortedPlayers = computed(() => {
    const excluded = new Set(this.excludedPlayerIds());
    return [...this.leaguePlayers()]
      .filter((p) => !excluded.has(p.id))
      .sort((a, b) => this.comparePlayers(a, b));
  });

  readonly filteredPlayers = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const list = this.sortedPlayers();
    if (!q) return list;
    return list.filter((p) => {
      const alias = (p.alias || '').toLowerCase();
      const leagueAlias = (p.leagueAlias || '').toLowerCase();
      return alias.includes(q) || leagueAlias.includes(q);
    });
  });

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredPlayers().length / this.pageSize)),
  );

  readonly safePage = computed(() =>
    Math.min(this.currentPage(), Math.max(0, this.totalPages() - 1)),
  );

  readonly pagedPlayers = computed(() => {
    const start = this.safePage() * this.pageSize;
    return this.filteredPlayers().slice(start, start + this.pageSize);
  });

  readonly isMaxReached = computed(() => {
    const max = this.maxSelected();
    return max !== null && this.selectedPlayerIds().length >= max;
  });

  constructor() {
    this.guestDuplicateSearch$
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => this.fetchGuestDuplicates(q));

    effect(() => {
      const lid = this.leagueId();
      this.refreshTrigger();
      if (lid) {
        this.loadLeaguePlayers(lid);
      }
    });
  }

  loadLeaguePlayers(leagueId: string): void {
    this.isLoadingPlayers.set(true);
    this.leagueService.getLeaguePlayers(leagueId, 0, 500, 'LAST_MATCH').subscribe({
      next: (res) => {
        this.leaguePlayers.set(res.content ?? []);
        this.isLoadingPlayers.set(false);
      },
      error: () => {
        this.isLoadingPlayers.set(false);
      },
    });
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.currentPage.set(0);
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.currentPage.set(0);
  }

  prevPage(): void {
    this.currentPage.set(Math.max(0, this.safePage() - 1));
  }

  nextPage(): void {
    this.currentPage.set(Math.min(this.totalPages() - 1, this.safePage() + 1));
  }

  isSelected(playerId: string): boolean {
    return this.selectedPlayerIds().includes(playerId);
  }

  onCardClick(player: LeaguePlayerEntry): void {
    const selected = this.isSelected(player.id);
    if (!selected && this.isMaxReached()) {
      return;
    }
    this.playerToggle.emit({ player, selected: !selected });
  }

  onAddPlayerModalAdded(added: Player): void {
    this.showAddPlayerModal.set(false);
    this.searchQuery.set('');
    this.currentPage.set(0);

    const entry = this.toLeaguePlayerEntry(added, null);
    this.leaguePlayers.update((list) => {
      const exists = list.some((p) => p.id === entry.id);
      return exists ? list.map((p) => (p.id === entry.id ? entry : p)) : [entry, ...list];
    });

    this.playerAddedToLeague.emit(added);
    if (!this.isMaxReached() && !this.isSelected(entry.id)) {
      this.playerToggle.emit({ player: entry, selected: true });
    }
  }

  openQuickGuest(): void {
    const initial = this.searchQuery().trim();
    this.guestAliasInput.set(initial);
    this.guestDuplicateMatches.set([]);
    this.showGuestForm.set(true);
    if (initial.length >= 2) {
      this.fetchGuestDuplicates(initial);
    }
  }

  onGuestAliasChange(value: string): void {
    this.guestAliasInput.set(value);
    const trimmed = value.trim();
    if (trimmed.length >= 2) {
      this.guestDuplicateSearch$.next(trimmed);
    } else {
      this.guestDuplicateMatches.set([]);
    }
  }

  cancelQuickGuest(): void {
    this.showGuestForm.set(false);
    this.guestAliasInput.set('');
    this.guestDuplicateMatches.set([]);
  }

  duplicateMatchKey(item: LeagueAddablePlayer): string {
    return `${item.type}:${item.playerId ?? item.userId ?? item.name}`;
  }

  duplicateWarningLabel(item: LeagueAddablePlayer): string {
    if (item.type === 'GUEST') {
      const manager = item.managedByAlias
        ? this.i18n.pick(`opiekun: ${item.managedByAlias}`, `manager: ${item.managedByAlias}`)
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

  addExistingDuplicate(item: LeagueAddablePlayer): void {
    const lid = this.leagueId();
    if (!lid || item.alreadyInLeague || this.addingExistingGuestKey()) return;

    const key = this.duplicateMatchKey(item);
    const request$ =
      item.type === 'GUEST' && item.playerId
        ? this.leagueService.addPlayerToRoster(lid, item.playerId)
        : item.userId
          ? this.leagueService.addUserToRoster(lid, item.userId)
          : null;

    if (!request$) return;

    this.addingExistingGuestKey.set(key);
    request$.subscribe({
      next: (added) => {
        this.addingExistingGuestKey.set(null);
        this.showGuestForm.set(false);
        this.guestAliasInput.set('');
        this.guestDuplicateMatches.set([]);
        this.searchQuery.set('');
        this.currentPage.set(0);

        const entry = this.toLeaguePlayerEntry(added, null);
        this.leaguePlayers.update((list) => {
          const exists = list.some((p) => p.id === entry.id);
          return exists ? list.map((p) => (p.id === entry.id ? entry : p)) : [entry, ...list];
        });
        this.playerAddedToLeague.emit(added);
        if (!this.isMaxReached() && !this.isSelected(entry.id)) {
          this.playerToggle.emit({ player: entry, selected: true });
        }
        this.toast.show(`${this.i18n.pick('Dodano do ligi:', 'Added to league:')} ${entry.alias}`);
      },
      error: (err) => {
        this.addingExistingGuestKey.set(null);
        this.toast.show(
          err?.error?.message ||
            this.i18n.pick('Nie udało się dodać istniejącego gracza.', 'Failed to add existing player.'),
          'error',
        );
      },
    });
  }

  submitQuickGuest(): void {
    const alias = this.guestAliasInput().trim();
    const lid = this.leagueId();
    if (!alias || !lid || this.creatingGuest()) return;

    this.creatingGuest.set(true);
    this.adminService.addPlayer({ alias, leagueId: lid }).subscribe({
      next: (created) => {
        this.creatingGuest.set(false);
        this.showGuestForm.set(false);
        this.guestAliasInput.set('');
        this.searchQuery.set('');
        this.currentPage.set(0);

        const entry = this.toLeaguePlayerEntry(created, null);
        this.leaguePlayers.update((list) => [entry, ...list]);
        this.playerAddedToLeague.emit(created);
        if (!this.isMaxReached() && !this.isSelected(entry.id)) {
          this.playerToggle.emit({ player: entry, selected: true });
        }
        this.toast.show(
          `${this.i18n.pick('Dodano gościa:', 'Guest added:')} ${entry.alias}`,
        );
      },
      error: (err) => {
        this.creatingGuest.set(false);
        this.toast.show(
          err?.error?.message ||
            this.i18n.pick('Nie udało się dodać gościa.', 'Failed to add guest.'),
          'error',
        );
      },
    });
  }

  formatLastMatchShort(iso?: string | null): string {
    if (!iso) return this.i18n.pick('Brak meczów', 'No matches');
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(this.i18n.lang() === 'pl' ? 'pl-PL' : 'en-GB', {
      day: '2-digit',
      month: '2-digit',
    });
  }

  private fetchGuestDuplicates(query: string): void {
    const lid = this.leagueId();
    if (!lid || query.length < 2) {
      this.guestDuplicateMatches.set([]);
      return;
    }
    this.leagueService.searchAddablePlayers(lid, query).subscribe({
      next: (list) => {
        this.guestDuplicateMatches.set(list ?? []);
      },
      error: () => {
        this.guestDuplicateMatches.set([]);
      },
    });
  }

  private toLeaguePlayerEntry(player: Player, customLeagueAlias: string | null): LeaguePlayerEntry {
    return {
      id: player.id || '',
      alias: customLeagueAlias || player.alias,
      imageUrl: player.imageUrl,
      leagueId: player.leagueId ?? null,
      userId: player.userId ?? null,
      global: true,
      matchesCount: 0,
      lastMatchAt: null,
      leagueAlias: customLeagueAlias,
      verifiedAccount: !!player.verifiedAccount || !!player.userId,
      managedByAlias: player.managedByAlias ?? null,
      inheritedGuest: player.inheritedGuest ?? false,
    };
  }

  private comparePlayers(a: LeaguePlayerEntry, b: LeaguePlayerEntry): number {
    const aTime = a.lastMatchAt ? Date.parse(a.lastMatchAt) : 0;
    const bTime = b.lastMatchAt ? Date.parse(b.lastMatchAt) : 0;
    if (aTime !== bTime) {
      return bTime - aTime;
    }
    return (a.alias || '').localeCompare(b.alias || '', 'pl', { sensitivity: 'base' });
  }
}
