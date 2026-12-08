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
import { LeagueCandidateUser, LeaguePlayerEntry } from '../../../core/models/league.model';
import { Player } from '../../../core/models/player.model';
import { PlayerAvatarComponent } from '../player-avatar/player-avatar.component';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-player-picker-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, PlayerAvatarComponent, SpodaIconComponent],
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

  candidateUsers = signal<LeagueCandidateUser[]>([]);
  isLoadingCandidates = signal(false);
  activeCandidate = signal<LeagueCandidateUser | null>(null);
  candidateAliasInput = signal('');
  addingCandidateUserId = signal<string | null>(null);

  showGuestForm = signal(false);
  guestAliasInput = signal('');
  creatingGuest = signal(false);

  private readonly candidateSearch$ = new Subject<string>();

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

  readonly outsideLeagueCandidates = computed(() =>
    this.candidateUsers().filter((c) => !c.alreadyInLeague),
  );

  constructor() {
    this.candidateSearch$
      .pipe(debounceTime(220), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => this.fetchCandidates(q));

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
    if (this.canManageRoster()) {
      const trimmed = value.trim();
      if (trimmed.length >= 2) {
        this.candidateSearch$.next(trimmed);
      } else {
        this.candidateUsers.set([]);
        this.activeCandidate.set(null);
      }
    }
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.currentPage.set(0);
    this.candidateUsers.set([]);
    this.activeCandidate.set(null);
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

  openCandidateAliasForm(candidate: LeagueCandidateUser): void {
    this.activeCandidate.set(candidate);
    this.candidateAliasInput.set('');
  }

  cancelCandidateAliasForm(): void {
    this.activeCandidate.set(null);
    this.candidateAliasInput.set('');
  }

  confirmAddCandidate(candidate: LeagueCandidateUser): void {
    const lid = this.leagueId();
    if (!lid || this.addingCandidateUserId()) return;
    const customAlias = this.candidateAliasInput().trim() || null;

    this.addingCandidateUserId.set(candidate.userId);
    this.leagueService.addUserToRoster(lid, candidate.userId, customAlias).subscribe({
      next: (added) => {
        this.addingCandidateUserId.set(null);
        this.activeCandidate.set(null);
        this.candidateAliasInput.set('');
        this.candidateUsers.update((list) =>
          list.filter((c) => c.userId !== candidate.userId),
        );
        this.searchQuery.set('');
        this.currentPage.set(0);

        const entry = this.toLeaguePlayerEntry(added, customAlias);
        this.leaguePlayers.update((list) => {
          const exists = list.some((p) => p.id === entry.id);
          return exists ? list.map((p) => (p.id === entry.id ? entry : p)) : [entry, ...list];
        });

        this.playerAddedToLeague.emit(added);
        if (!this.isMaxReached() && !this.isSelected(entry.id)) {
          this.playerToggle.emit({ player: entry, selected: true });
        }
        this.toast.show(
          `${this.i18n.pick('Dodano do ligi:', 'Added to league:')} ${entry.alias}`,
        );
      },
      error: (err) => {
        this.addingCandidateUserId.set(null);
        this.toast.show(
          err?.error?.message ||
            this.i18n.pick(
              'Nie udało się dodać użytkownika do ligi.',
              'Failed to add user to league.',
            ),
          'error',
        );
      },
    });
  }

  openQuickGuest(): void {
    this.guestAliasInput.set(this.searchQuery().trim());
    this.showGuestForm.set(true);
  }

  cancelQuickGuest(): void {
    this.showGuestForm.set(false);
    this.guestAliasInput.set('');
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

  private fetchCandidates(query: string): void {
    const lid = this.leagueId();
    if (!lid || query.length < 2) {
      this.candidateUsers.set([]);
      return;
    }
    this.isLoadingCandidates.set(true);
    this.leagueService.getCandidateUsers(lid, query, true).subscribe({
      next: (list) => {
        this.candidateUsers.set(list ?? []);
        this.isLoadingCandidates.set(false);
      },
      error: () => {
        this.isLoadingCandidates.set(false);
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
