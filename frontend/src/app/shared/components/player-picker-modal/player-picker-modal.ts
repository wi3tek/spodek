import {
  Component,
  HostListener,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LeaguePlayerEntry } from '../../../core/models/league.model';
import { LeagueService } from '../../../core/services/league.service';
import { I18nService } from '../../../core/services/i18n.service';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';
import { PlayerAvatarComponent } from '../player-avatar/player-avatar.component';

export type PlayerPickerFilter = 'ALL' | 'PRESENT' | 'VERIFIED' | 'GUEST';

@Component({
  selector: 'app-player-picker-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent, PlayerAvatarComponent],
  templateUrl: './player-picker-modal.html',
  styleUrls: ['./player-picker-modal.scss'],
})
export class PlayerPickerModalComponent implements OnInit {
  private readonly leagueService = inject(LeagueService);
  public readonly i18n = inject(I18nService);

  readonly PAGE_SIZE = 60;

  leagueId = input.required<string>();
  mode = input<'multi' | 'single'>('single');
  initialSelectedIds = input<string[]>([]);
  excludedPlayerIds = input<string[]>([]);
  excludedLabel = input<string>('');
  excludedLabels = input<Record<string, string>>({});
  hideExcluded = input<boolean>(false);
  inProgressPlayerIds = input<string[]>([]);
  presentPlayerIds = input<string[]>([]);
  lockedSelectedIds = input<string[]>([]);
  lockedSelectedHint = input<string>('');
  maxSelected = input<number | null>(null);
  refreshTrigger = input<number>(0);
  title = input<string>('');

  closeOut = output<void>();
  playerSelected = output<LeaguePlayerEntry>();
  selectionConfirmed = output<LeaguePlayerEntry[]>();

  leaguePlayers = signal<LeaguePlayerEntry[]>([]);
  isLoadingPlayers = signal<boolean>(false);
  activeFilter = signal<PlayerPickerFilter>('ALL');
  searchQuery = signal<string>('');
  showOnlySelected = signal<boolean>(false);
  visibleLimit = signal<number>(this.PAGE_SIZE);
  selectedIds = signal<string[]>([]);

  readonly resolvedTitle = computed(() => {
    const custom = this.title().trim();
    if (custom) return custom;
    return this.mode() === 'multi'
      ? this.i18n.pick('Wybierz graczy', 'Select players')
      : this.i18n.pick('Wybierz gracza', 'Select player');
  });

  readonly selectedIdSet = computed<Set<string>>(() => new Set(this.selectedIds()));
  readonly initialSelectedSet = computed<Set<string>>(
    () => new Set(this.initialSelectedIds().filter(Boolean)),
  );
  readonly excludedIdSet = computed<Set<string>>(() => {
    const ids = new Set(this.excludedPlayerIds().filter(Boolean));
    for (const key of Object.keys(this.excludedLabels())) {
      if (key) ids.add(key);
    }
    return ids;
  });
  readonly inProgressIdSet = computed<Set<string>>(
    () => new Set(this.inProgressPlayerIds().filter(Boolean)),
  );
  readonly presentIdSet = computed<Set<string>>(
    () => new Set(this.presentPlayerIds().filter(Boolean)),
  );
  readonly lockedIdSet = computed<Set<string>>(
    () => new Set(this.lockedSelectedIds().filter(Boolean)),
  );

  readonly selectedCount = computed<number>(() => this.selectedIds().length);
  readonly removableSelectedCount = computed<number>(() => {
    const locked = this.lockedIdSet();
    return this.selectedIds().filter((id) => !locked.has(id)).length;
  });

  readonly isLimitReached = computed<boolean>(() => {
    const max = this.maxSelected();
    return this.mode() === 'multi' && max !== null && this.selectedIds().length >= max;
  });

  readonly basePlayers = computed<LeaguePlayerEntry[]>(() => {
    const excluded = this.excludedIdSet();
    const list = this.hideExcluded()
      ? this.leaguePlayers().filter((p) => !excluded.has(p.id))
      : [...this.leaguePlayers()];
    return list.sort((a, b) => this.comparePlayers(a, b));
  });

  readonly filterOptions = computed<
    Array<{ value: PlayerPickerFilter; label: string; count: number }>
  >(() => {
    const all = this.basePlayers();
    const presentSet = this.presentIdSet();
    const presentCount = presentSet.size > 0 ? all.filter((p) => presentSet.has(p.id)).length : 0;
    const verifiedCount = all.filter((p) => Boolean(p.verifiedAccount)).length;
    const guestCount = all.length - verifiedCount;

    const opts: Array<{ value: PlayerPickerFilter; label: string; count: number }> = [
      { value: 'ALL', label: this.i18n.pick('Wszyscy', 'All'), count: all.length },
    ];

    if (presentCount > 0) {
      opts.push({
        value: 'PRESENT',
        label: this.i18n.pick('Na kanapie', 'On couch'),
        count: presentCount,
      });
    }

    if (verifiedCount > 0 && guestCount > 0) {
      opts.push({
        value: 'VERIFIED',
        label: this.i18n.pick('Zarejestrowani', 'Verified'),
        count: verifiedCount,
      });
      opts.push({
        value: 'GUEST',
        label: this.i18n.pick('Goście', 'Guests'),
        count: guestCount,
      });
    }

    return opts;
  });

  readonly hasActiveFilters = computed<boolean>(
    () => this.activeFilter() !== 'ALL' || this.searchQuery().trim().length > 0,
  );

  readonly filteredPlayers = computed<LeaguePlayerEntry[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const list = this.basePlayers();

    const matchesSearch = (p: LeaguePlayerEntry): boolean => {
      if (!query) return true;
      const alias = (p.alias || '').toLowerCase();
      const leagueAlias = (p.leagueAlias || '').toLowerCase();
      const globalAlias = (p.globalAlias || '').toLowerCase();
      return alias.includes(query) || leagueAlias.includes(query) || globalAlias.includes(query);
    };

    if (this.mode() === 'multi' && this.showOnlySelected()) {
      const selectedSet = this.selectedIdSet();
      return list.filter((p) => selectedSet.has(p.id) && matchesSearch(p));
    }

    const filter = this.activeFilter();
    const presentSet = this.presentIdSet();

    return list.filter((p) => {
      if (!matchesSearch(p)) return false;
      if (filter === 'PRESENT') return presentSet.has(p.id);
      if (filter === 'VERIFIED') return Boolean(p.verifiedAccount);
      if (filter === 'GUEST') return !p.verifiedAccount;
      return true;
    });
  });

  readonly visiblePlayers = computed<LeaguePlayerEntry[]>(() =>
    this.filteredPlayers().slice(0, this.visibleLimit()),
  );

  readonly hasMorePlayers = computed<boolean>(
    () => this.filteredPlayers().length > this.visibleLimit(),
  );

  readonly remainingPlayersCount = computed<number>(() =>
    Math.max(0, this.filteredPlayers().length - this.visibleLimit()),
  );

  constructor() {
    effect(() => {
      const lid = this.leagueId();
      this.refreshTrigger();
      if (lid) {
        this.loadLeaguePlayers(lid);
      }
    });
  }

  ngOnInit(): void {
    if (this.mode() === 'multi') {
      const uniqueInitial = Array.from(new Set(this.initialSelectedIds().filter(Boolean)));
      this.selectedIds.set(uniqueInitial);
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    event.stopPropagation();
    this.closeOut.emit();
  }

  private loadLeaguePlayers(leagueId: string): void {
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

  setFilter(filter: PlayerPickerFilter): void {
    this.activeFilter.set(filter);
    this.showOnlySelected.set(false);
    this.visibleLimit.set(this.PAGE_SIZE);
  }

  setSearchQuery(query: string): void {
    this.searchQuery.set(query);
    this.visibleLimit.set(this.PAGE_SIZE);
  }

  toggleShowOnlySelected(): void {
    this.showOnlySelected.update((v) => !v);
    this.visibleLimit.set(this.PAGE_SIZE);
  }

  resetFilters(): void {
    this.activeFilter.set('ALL');
    this.searchQuery.set('');
    this.showOnlySelected.set(false);
    this.visibleLimit.set(this.PAGE_SIZE);
  }

  clearSelection(): void {
    const locked = this.lockedIdSet();
    this.selectedIds.update((current) => current.filter((id) => locked.has(id)));
  }

  showMore(): void {
    this.visibleLimit.update((limit) => limit + this.PAGE_SIZE);
  }

  isSelected(player: LeaguePlayerEntry): boolean {
    return Boolean(player.id && this.selectedIdSet().has(player.id));
  }

  isExcluded(player: LeaguePlayerEntry): boolean {
    return Boolean(player.id && this.excludedIdSet().has(player.id));
  }

  isBusy(player: LeaguePlayerEntry): boolean {
    return Boolean(player.id && this.inProgressIdSet().has(player.id) && !this.isSelected(player));
  }

  isPresent(player: LeaguePlayerEntry): boolean {
    return Boolean(player.id && this.presentIdSet().has(player.id));
  }

  isLockedSelected(player: LeaguePlayerEntry): boolean {
    return Boolean(
      player.id &&
      this.mode() === 'multi' &&
      this.lockedIdSet().has(player.id) &&
      this.isSelected(player),
    );
  }

  getExcludedBadge(player: LeaguePlayerEntry): string {
    if (!this.isExcluded(player)) return '';
    const specific = this.excludedLabels()[player.id];
    if (specific) return specific;
    return this.excludedLabel().trim() || this.i18n.pick('Niedostępny', 'Unavailable');
  }

  isTileDisabled(player: LeaguePlayerEntry): boolean {
    if (!player.id) return true;
    if (this.isExcluded(player)) return true;
    if (this.isBusy(player)) return true;
    if (this.isLockedSelected(player)) return true;
    if (this.mode() === 'multi' && !this.isSelected(player) && this.isLimitReached()) {
      return true;
    }
    return false;
  }

  getTileTitle(player: LeaguePlayerEntry): string {
    if (this.isLockedSelected(player)) {
      return (
        this.lockedSelectedHint().trim() ||
        this.i18n.pick(
          'Gracz ma już statystyki w meczu — usuń lub zamień go na karcie',
          'Player already has match stats — remove or swap on card',
        )
      );
    }
    if (this.isExcluded(player)) {
      return `${player.alias} (${this.getExcludedBadge(player)})`;
    }
    if (this.isBusy(player)) {
      return `${player.alias} — ${this.i18n.pick('W trakcie innego meczu', 'In another live match')}`;
    }
    return this.formatLastMatchFull(player.lastMatchAt);
  }

  onTileClick(player: LeaguePlayerEntry): void {
    if (this.isTileDisabled(player) || !player.id) return;

    if (this.mode() === 'single') {
      this.playerSelected.emit(player);
      return;
    }

    const id = player.id;
    this.selectedIds.update((current) => {
      if (current.includes(id)) {
        if (this.lockedIdSet().has(id)) return current;
        return current.filter((item) => item !== id);
      }
      const max = this.maxSelected();
      if (max !== null && current.length >= max) {
        return current;
      }
      return [...current, id];
    });
  }

  confirmSelection(): void {
    if (this.mode() !== 'multi') return;
    const byId = new Map<string, LeaguePlayerEntry>();
    for (const p of this.leaguePlayers()) {
      if (p.id) byId.set(p.id, p);
    }
    const result: LeaguePlayerEntry[] = [];
    for (const id of this.selectedIds()) {
      const player = byId.get(id);
      if (player) result.push(player);
    }
    this.selectionConfirmed.emit(result);
  }

  formatLastMatchLabel(iso?: string | null): string {
    if (!iso) return this.i18n.pick('Brak meczów', 'No matches');
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const shortDate = date.toLocaleDateString(this.i18n.lang() === 'pl' ? 'pl-PL' : 'en-GB', {
      day: '2-digit',
      month: '2-digit',
    });
    return `${this.i18n.pick('Ost. mecz:', 'Last:')} ${shortDate}`;
  }

  formatLastMatchFull(iso?: string | null): string {
    if (!iso) {
      return this.i18n.pick(
        'Gracz nie rozegrał jeszcze meczu w tej lidze',
        'No matches played in this league yet',
      );
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const fullDate = date.toLocaleDateString(this.i18n.lang() === 'pl' ? 'pl-PL' : 'en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    return `${this.i18n.pick('Ostatni mecz w lidze:', 'Last league match:')} ${fullDate}`;
  }

  private getPlayerSortTier(p: LeaguePlayerEntry): number {
    if (this.excludedIdSet().has(p.id)) return 3;
    if (this.inProgressIdSet().has(p.id) && !this.initialSelectedSet().has(p.id)) return 2;
    if (this.presentIdSet().has(p.id)) return 0;
    return 1;
  }

  private comparePlayers(a: LeaguePlayerEntry, b: LeaguePlayerEntry): number {
    const tierDiff = this.getPlayerSortTier(a) - this.getPlayerSortTier(b);
    if (tierDiff !== 0) return tierDiff;

    const aTime = a.lastMatchAt ? Date.parse(a.lastMatchAt) : 0;
    const bTime = b.lastMatchAt ? Date.parse(b.lastMatchAt) : 0;
    if (aTime !== bTime) return bTime - aTime;

    return (a.alias || '').localeCompare(b.alias || '', this.i18n.lang(), { sensitivity: 'base' });
  }
}
