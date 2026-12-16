import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LeagueService } from '../../../core/services/league.service';
import { I18nService } from '../../../core/services/i18n.service';
import { LeaguePlayerEntry } from '../../../core/models/league.model';
import { PlayerAvatarComponent } from '../player-avatar/player-avatar.component';

@Component({
  selector: 'app-player-picker-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, PlayerAvatarComponent],
  templateUrl: './player-picker-panel.component.html',
  styleUrls: ['./player-picker-panel.component.scss'],
})
export class PlayerPickerPanelComponent {
  private readonly leagueService = inject(LeagueService);
  public readonly i18n = inject(I18nService);

  leagueId = input.required<string>();
  selectedPlayerIds = input<string[]>([]);
  excludedPlayerIds = input<string[]>([]);
  inProgressPlayerIds = input<string[]>([]);
  maxSelected = input<number | null>(null);
  refreshTrigger = input<number>(0);
  compact = input<boolean>(false);

  playerToggle = output<{ player: LeaguePlayerEntry; selected: boolean }>();

  readonly pageSize = 4;

  leaguePlayers = signal<LeaguePlayerEntry[]>([]);
  isLoadingPlayers = signal(false);
  currentPage = signal(0);
  searchQuery = signal('');

  readonly inProgressSet = computed(() => new Set(this.inProgressPlayerIds()));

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
      const globalAlias = (p.globalAlias || '').toLowerCase();
      return alias.includes(q) || leagueAlias.includes(q) || globalAlias.includes(q);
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

  isInProgress(playerId: string): boolean {
    return this.inProgressSet().has(playerId);
  }

  onCardClick(player: LeaguePlayerEntry): void {
    const selected = this.isSelected(player.id);
    if (!selected && this.isMaxReached()) {
      return;
    }
    this.playerToggle.emit({ player, selected: !selected });
  }

  formatLastMatchLabel(iso?: string | null): string {
    if (!iso) return this.i18n.pick('Brak meczów', 'No matches');
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const shortDate = date.toLocaleDateString(this.i18n.lang() === 'pl' ? 'pl-PL' : 'en-GB', {
      day: '2-digit',
      month: '2-digit',
    });
    return `${this.i18n.pick('Ostatni mecz:', 'Last match:')} ${shortDate}`;
  }

  formatLastMatchFull(iso?: string | null): string {
    if (!iso) return this.i18n.pick('Gracz nie rozegrał jeszcze meczu w tej lidze', 'No matches played in this league yet');
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const fullDate = date.toLocaleDateString(this.i18n.lang() === 'pl' ? 'pl-PL' : 'en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    return `${this.i18n.pick('Ostatni mecz w lidze:', 'Last league match:')} ${fullDate}`;
  }

  private comparePlayers(a: LeaguePlayerEntry, b: LeaguePlayerEntry): number {
    const aBusy = this.isInProgress(a.id) ? 1 : 0;
    const bBusy = this.isInProgress(b.id) ? 1 : 0;
    if (aBusy !== bBusy) {
      return aBusy - bBusy;
    }
    const aTime = a.lastMatchAt ? Date.parse(a.lastMatchAt) : 0;
    const bTime = b.lastMatchAt ? Date.parse(b.lastMatchAt) : 0;
    if (aTime !== bTime) {
      return bTime - aTime;
    }
    return (a.alias || '').localeCompare(b.alias || '', 'pl', { sensitivity: 'base' });
  }
}
