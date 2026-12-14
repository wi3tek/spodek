import {
  Component,
  DestroyRef,
  HostListener,
  OnInit,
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
import { LeagueAddablePlayer } from '../../../core/models/league.model';
import { Player } from '../../../core/models/player.model';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-add-player-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent],
  templateUrl: './add-player-modal.component.html',
  styleUrls: ['./add-player-modal.component.scss'],
})
export class AddPlayerModalComponent implements OnInit {
  private readonly leagueService = inject(LeagueService);
  private readonly adminService = inject(AdminService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  public readonly i18n = inject(I18nService);

  leagueId = input.required<string>();
  canCreateGuest = input<boolean>(true);
  title = input<string | null>(null);

  added = output<Player>();
  closed = output<void>();

  searchQuery = signal('');
  leagueAlias = signal('');
  selectedItem = signal<LeagueAddablePlayer | null>(null);
  results = signal<LeagueAddablePlayer[]>([]);
  isLoading = signal(false);
  addingKey = signal<string | null>(null);
  creatingGuest = signal(false);

  private readonly search$ = new Subject<string>();

  constructor() {
    this.search$
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => this.fetchPlayers(q));
  }

  ngOnInit(): void {
    this.fetchPlayers('');
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    event.stopPropagation();
    this.close();
  }

  onSearchInput(value: string): void {
    this.searchQuery.set(value);
    if (this.selectedItem()) {
      this.selectedItem.set(null);
      this.leagueAlias.set('');
    }
    this.search$.next(value.trim());
  }

  selectItem(item: LeagueAddablePlayer): void {
    if (item.alreadyInLeague || this.addingKey() || this.creatingGuest()) return;
    this.selectedItem.set(item);
    this.leagueAlias.set('');
  }

  clearSelection(): void {
    this.selectedItem.set(null);
    this.leagueAlias.set('');
  }

  confirmAddSelected(): void {
    const item = this.selectedItem();
    if (!item) return;
    this.addItem(item);
  }

  createNewGuest(): void {
    const lid = this.leagueId();
    const name = this.searchQuery().trim();
    if (!lid || !name || !this.canCreateGuest() || this.creatingGuest() || this.addingKey()) {
      return;
    }

    this.creatingGuest.set(true);
    this.adminService.addPlayer({ alias: name, imageUrl: '', leagueId: lid }).subscribe({
      next: (player) => {
        this.creatingGuest.set(false);
        this.searchQuery.set('');
        this.selectedItem.set(null);
        this.leagueAlias.set('');
        this.toast.show(
          `${this.i18n.pick('Utworzono gościa i dodano do ligi:', 'Created guest and added to league:')} ${player.alias}`,
        );
        this.added.emit(player);
        this.fetchPlayers('');
      },
      error: (err) => {
        this.creatingGuest.set(false);
        this.toast.show(
          err?.error?.message ||
            this.i18n.pick('Nie udało się utworzyć gościa.', 'Failed to create guest.'),
          'error',
        );
      },
    });
  }

  itemKey(item: LeagueAddablePlayer): string {
    return `${item.type}:${item.playerId ?? item.userId ?? item.name}`;
  }

  addItem(item: LeagueAddablePlayer): void {
    const lid = this.leagueId();
    if (!lid || item.alreadyInLeague || this.addingKey()) return;

    const key = this.itemKey(item);
    const customAlias = this.leagueAlias().trim() || null;

    const request$ =
      item.type === 'GUEST' && item.playerId
        ? this.leagueService.addPlayerToRoster(lid, item.playerId, customAlias)
        : item.userId
          ? this.leagueService.addUserToRoster(lid, item.userId, customAlias)
          : null;

    if (!request$) return;

    this.addingKey.set(key);
    request$.subscribe({
      next: (player) => {
        this.addingKey.set(null);
        this.selectedItem.set(null);
        this.leagueAlias.set('');
        this.results.update((list) =>
          list.map((entry) =>
            this.itemKey(entry) === key ? { ...entry, alreadyInLeague: true } : entry,
          ),
        );
        this.toast.show(`${this.i18n.pick('Dodano do ligi:', 'Added to league:')} ${player.alias}`);
        this.added.emit(player);
      },
      error: (err) => {
        this.addingKey.set(null);
        this.toast.show(
          err?.error?.message ||
            this.i18n.pick('Nie udało się dodać gracza do ligi.', 'Failed to add player to league.'),
          'error',
        );
      },
    });
  }

  guestMetaLabel(item: LeagueAddablePlayer): string {
    if (item.managedByAlias) {
      return this.i18n.pick(
        `gość · opiekun: ${item.managedByAlias}`,
        `guest · manager: ${item.managedByAlias}`,
      );
    }
    return this.i18n.pick('gość', 'guest');
  }

  close(): void {
    this.closed.emit();
  }

  private fetchPlayers(query: string): void {
    const lid = this.leagueId();
    if (!lid) return;
    this.isLoading.set(true);
    this.leagueService.searchAddablePlayers(lid, query).subscribe({
      next: (list) => {
        this.results.set(list ?? []);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.toast.show(
          err?.error?.message ||
            this.i18n.pick('Nie udało się wyszukać graczy.', 'Failed to search players.'),
          'error',
        );
      },
    });
  }
}
