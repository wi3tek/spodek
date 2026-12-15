import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  FriendCandidate,
  FriendService,
  FriendUserSummary,
  FriendsOverview,
} from '../../core/services/friend.service';
import { HeaderService } from '../../core/services/header.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { NotificationService } from '../../core/services/notification.service';
import { CommonService } from '../../core/services/common.service';
import { I18nService } from '../../core/services/i18n.service';
import { FriendClaimActionsComponent } from './friend-claim-actions.component';

@Component({
  selector: 'app-friends',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, RouterLink, FriendClaimActionsComponent],
  template: `
    <div class="dashboard-container friends-page">
      <section class="masthead-card animate-in">
        <div class="masthead-main">
          <span class="masthead-eyebrow">🤝 {{ i18n.pick('SPOŁECZNOŚĆ ŚPODA•FC', 'ŚPODA•FC COMMUNITY') }}</span>
          <h1 class="masthead-title">👥 {{ i18n.t('nav.friends') }}</h1>
          <div class="masthead-pills">
            <span class="masthead-pill">{{ i18n.t('nav.friends') }}: {{ overview()?.friends?.length || 0 }}</span>
            @if ((overview()?.incomingRequests?.length || 0) > 0) {
              <span class="masthead-pill masthead-pill--gold">
                📩 {{ i18n.pick('Zaproszenia:', 'Invites:') }} {{ overview()?.incomingRequests?.length }}
              </span>
            }
          </div>
        </div>
        <div class="masthead-actions">
          <a routerLink="/profile" class="btn-glass">👤 {{ i18n.t('nav.profile') }}</a>
        </div>
      </section>

      <!-- ZAPROSZENIA PRZYCHODZĄCE -->
      @if ((overview()?.incomingRequests?.length || 0) > 0) {
        <section class="card incoming-card animate-in">
          <h2>📩 {{ i18n.pick('Oczekujące zaproszenia', 'Pending invites') }} ({{ overview()!.incomingRequests.length }})</h2>
          <div class="friends-grid">
            @for (req of overview()!.incomingRequests; track req.friendshipId) {
              <article class="friend-tile friend-tile--incoming">
                <div class="ft-top">
                  @if (commonService.isSafeImageUrl(req.avatarUrl)) {
                    <img [src]="req.avatarUrl!" class="ft-avatar" alt="" />
                  } @else {
                    <span class="ft-fallback">{{ req.userName.charAt(0).toUpperCase() }}</span>
                  }
                  <div class="ft-info">
                    <strong>{{ req.userName }}</strong>
                    @if (req.since) {
                      <small>{{ i18n.pick('Wysłano:', 'Sent:') }} {{ req.since | date: 'dd.MM.yyyy HH:mm' }}</small>
                    }
                  </div>
                </div>

                @if (req.players.length > 0) {
                  <div class="ft-players">
                    @for (pl of req.players; track pl.playerId) {
                      <a [routerLink]="['/players', pl.playerId]" class="player-chip">🎮 {{ pl.alias }}</a>
                    }
                  </div>
                }

                <div class="ft-actions">
                  <button
                    type="button"
                    class="btn btn--primary btn--sm"
                    [disabled]="busyId() === req.friendshipId"
                    (click)="accept(req)"
                  >
                    ✅ {{ i18n.pick('Akceptuj', 'Accept') }}
                  </button>
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    [disabled]="busyId() === req.friendshipId"
                    (click)="decline(req)"
                  >
                    ✕ {{ i18n.pick('Odrzuć', 'Decline') }}
                  </button>
                </div>
              </article>
            }
          </div>
        </section>
      }

      <!-- WYSZUKIWARKA + SUGESTIE Z TWOICH LIG -->
      <section class="card search-friends-card animate-in">
        <h2>🔍 {{ i18n.pick('Znajdź znajomych z lig', 'Find friends from leagues') }}</h2>
        <p class="section-sub">
          {{ i18n.pick(
            'Wpisz alias gracza albo nazwę konta (min. 2 znaki) lub zaproś osoby spotkane w swoich ligach.',
            'Enter a player nickname or account name (min. 2 chars) or invite people from your leagues.'
          ) }}
        </p>

        <div class="search-bar-row">
          <input
            type="text"
            class="spoda-control"
            [ngModel]="searchQuery()"
            (ngModelChange)="onSearchChange($event)"
            [placeholder]="i18n.pick('Szukaj po aliasie gracza lub nazwie konta...', 'Search by player nickname or account name...')"
          />
        </div>

        @if (searching()) {
          <p class="muted-msg">{{ i18n.pick('Szukam graczy...', 'Searching players...') }}</p>
        } @else if (searchQuery().trim().length >= 2) {
          <div class="friends-grid" style="margin-top: 12px;">
            @for (c of searchResults(); track c.userId) {
              <article class="friend-tile">
                <div class="ft-top">
                  @if (commonService.isSafeImageUrl(c.avatarUrl)) {
                    <img [src]="c.avatarUrl!" class="ft-avatar" alt="" />
                  } @else {
                    <span class="ft-fallback">{{ c.userName.charAt(0).toUpperCase() }}</span>
                  }
                  <div class="ft-info">
                    <strong>{{ c.userName }}</strong>
                    <small>{{ c.players.length > 0 ? i18n.pick('Aliasy: ', 'Nicknames: ') + formatAliases(c) : i18n.pick('Użytkownik aplikacji', 'App user') }}</small>
                  </div>
                </div>
                <div class="ft-actions">
                  <button
                    type="button"
                    class="btn btn--primary btn--sm"
                    [disabled]="busyId() === c.userId"
                    (click)="inviteCandidate(c)"
                  >
                    ➕ {{ i18n.pick('Dodaj do znajomych', 'Add friend') }}
                  </button>
                </div>
              </article>
            } @empty {
              <p class="muted-msg">{{ i18n.pick('Brak nowych kandydatów pasujących do', 'No matching candidates for') }} „{{ searchQuery() }}”.</p>
            }
          </div>
        }

        @if ((overview()?.suggestions?.length || 0) > 0 && searchQuery().trim().length < 2) {
          <h3 class="sub-head">🏟️ {{ i18n.pick('Osoby z Twoich lig', 'People from your leagues') }}</h3>
          <div class="friends-grid">
            @for (s of overview()!.suggestions; track s.userId) {
              <article class="friend-tile">
                <div class="ft-top">
                  @if (commonService.isSafeImageUrl(s.avatarUrl)) {
                    <img [src]="s.avatarUrl!" class="ft-avatar" alt="" />
                  } @else {
                    <span class="ft-fallback">{{ s.userName.charAt(0).toUpperCase() }}</span>
                  }
                  <div class="ft-info">
                    <strong>{{ s.userName }}</strong>
                    <small>{{ s.sharedLeagues.join(', ') }}</small>
                  </div>
                </div>
                @if (s.players.length > 0) {
                  <div class="ft-players">
                    @for (pl of s.players; track pl.playerId) {
                      <a [routerLink]="['/players', pl.playerId]" class="player-chip">🎮 {{ pl.alias }}</a>
                    }
                  </div>
                }
                <div class="ft-actions">
                  <button
                    type="button"
                    class="btn btn--primary btn--sm"
                    [disabled]="busyId() === s.userId"
                    (click)="inviteCandidate(s)"
                  >
                    ➕ {{ i18n.pick('Dodaj do znajomych', 'Add friend') }}
                  </button>
                </div>
              </article>
            }
          </div>
        }
      </section>

      <!-- TWOI ZNAJOMI (SLIM) -->
      <section class="card friends-list-card animate-in">
        <div class="friends-list-head">
          <h2>✅ {{ i18n.pick('Twoi znajomi', 'Your friends') }} ({{ overview()?.friends?.length || 0 }})</h2>
          @if ((overview()?.friends?.length || 0) > 6) {
            <input
              type="search"
              class="spoda-control friends-filter-input"
              [ngModel]="friendsFilter()"
              (ngModelChange)="friendsFilter.set($event)"
              [placeholder]="i18n.pick('Filtruj znajomych…', 'Filter friends…')"
            />
          }
        </div>
        @if (loading()) {
          <p class="muted-msg">{{ i18n.pick('Ładowanie znajomych...', 'Loading friends...') }}</p>
        } @else {
          <div class="friends-slim-list">
            @for (f of filteredFriends(); track f.friendshipId) {
              <article class="friend-slim-row">
                <div class="fsr-header">
                  <div class="ft-top">
                    @if (commonService.isSafeImageUrl(f.avatarUrl)) {
                      <img [src]="f.avatarUrl!" (error)="commonService.onImageError($event)" class="ft-avatar ft-avatar--sm" alt="" />
                    } @else {
                      <span class="ft-fallback ft-fallback--sm">{{ f.userName.charAt(0).toUpperCase() }}</span>
                    }
                    <div class="ft-info">
                      <div class="fsr-name-line">
                        <strong>{{ f.userName }}</strong>
                        @for (pl of f.players; track pl.playerId) {
                          <a [routerLink]="['/players', pl.playerId]" class="player-chip player-chip--inline" [title]="i18n.pick('Zobacz statystyki gracza', 'View player stats')">
                            📊 {{ pl.alias }}
                          </a>
                        }
                      </div>
                      @if (f.since) {
                        <small>{{ i18n.pick('Znajomi od', 'Friends since') }} {{ f.since | date: 'dd.MM.yyyy' }}</small>
                      }
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn btn--danger btn--sm fsr-del-btn"
                    [disabled]="busyId() === f.friendshipId"
                    (click)="removeFriend(f)"
                    [title]="i18n.t('common.delete')"
                    [attr.aria-label]="i18n.t('common.delete')"
                  >
                    ✕
                  </button>
                </div>

                <app-friend-claim-actions [friendUserId]="f.userId" />
              </article>
            } @empty {
              <div class="empty-friends">
                <p>{{ friendsFilter().trim() ? i18n.pick('Brak znajomych pasujących do filtra.', 'No friends match your filter.') : i18n.pick('Nie masz jeszcze potwierdzonych znajomych. Wyślij zaproszenie osobom ze swoich lig!', 'You have no confirmed friends yet. Send an invite to players in your leagues!') }}</p>
              </div>
            }
          </div>
        }
      </section>

      <!-- WYSŁANE ZAPROSZENIA -->
      @if ((overview()?.outgoingRequests?.length || 0) > 0) {
        <section class="card outgoing-card animate-in">
          <h2>⏳ {{ i18n.pick('Wysłane zaproszenia', 'Sent invites') }} ({{ overview()!.outgoingRequests.length }})</h2>
          <div class="friends-grid">
            @for (out of overview()!.outgoingRequests; track out.friendshipId) {
              <article class="friend-tile">
                <div class="ft-top">
                  @if (commonService.isSafeImageUrl(out.avatarUrl)) {
                    <img [src]="out.avatarUrl!" class="ft-avatar" alt="" />
                  } @else {
                    <span class="ft-fallback">{{ out.userName.charAt(0).toUpperCase() }}</span>
                  }
                  <div class="ft-info">
                    <strong>{{ out.userName }}</strong>
                    <small>{{ i18n.pick('Oczekuje na akceptację', 'Pending acceptance') }}</small>
                  </div>
                </div>
                <div class="ft-actions">
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    [disabled]="busyId() === out.friendshipId"
                    (click)="decline(out)"
                  >
                    {{ i18n.pick('Anuluj zaproszenie', 'Cancel invite') }}
                  </button>
                </div>
              </article>
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: [
    `
      .friends-page {
        display: flex;
        flex-direction: column;
        gap: 20px;
      }
      .incoming-card {
        border-left: 4px solid var(--beer-gold) !important;
      }
      .section-sub {
        margin: 4px 0 12px;
        font-size: 0.88rem;
        color: var(--text-muted);
      }
      .sub-head {
        margin: 18px 0 10px;
        font-size: 0.96rem;
        color: var(--heading-color);
      }
      .search-bar-row {
        max-width: 520px;
      }
      .muted-msg {
        color: var(--text-muted);
        font-size: 0.88rem;
        margin: 10px 0 0;
      }
      .friends-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
        gap: 12px;
        margin-top: 12px;
      }
      .friends-list-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        h2 { margin: 0; }
      }
      .friends-filter-input {
        width: min(260px, 100%);
        font-size: 0.86rem;
        padding: 6px 10px;
      }
      .friends-slim-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-top: 12px;
      }
      .friend-slim-row {
        padding: 10px 12px;
        border-radius: 12px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .fsr-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        min-width: 0;
      }
      .fsr-name-line {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        min-width: 0;
      }
      .ft-avatar--sm,
      .ft-fallback--sm {
        width: 34px;
        height: 34px;
        font-size: 0.88rem;
      }
      .player-chip--inline {
        padding: 1px 7px;
        font-size: 0.72rem;
      }
      .fsr-del-btn {
        flex-shrink: 0;
        padding: 4px 8px;
      }
      .friend-tile {
        padding: 14px;
        border-radius: 12px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        display: flex;
        flex-direction: column;
        gap: 10px;

        &--incoming {
          border-color: var(--beer-gold);
        }
      }
      .ft-top {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .ft-avatar,
      .ft-fallback {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        flex-shrink: 0;
        border: 2px solid var(--beer-gold);
      }
      .ft-avatar {
        object-fit: cover;
      }
      .ft-fallback {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: var(--gold-gradient);
        color: #1f140a;
        font-weight: 900;
        font-size: 1rem;
      }
      .ft-info {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;

        strong {
          font-size: 0.94rem;
          color: var(--heading-color);
        }
        small {
          font-size: 0.78rem;
          color: var(--text-muted);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }
      .ft-players {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .player-chip {
        padding: 3px 9px;
        border-radius: 999px;
        background: var(--card-bg);
        border: 1px solid var(--border-color);
        font-size: 0.76rem;
        font-weight: 700;
        color: var(--heading-color);
        text-decoration: none;

        &:hover {
          border-color: var(--beer-gold);
        }
      }
      .ft-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: auto;
      }
      .empty-friends {
        grid-column: 1 / -1;
        padding: 18px;
        text-align: center;
        color: var(--text-muted);
        border: 1px dashed var(--border-color);
        border-radius: 12px;
      }
    `,
  ],
})
export class FriendsComponent implements OnInit {
  private readonly friendService = inject(FriendService);
  private readonly headerService = inject(HeaderService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly notificationService = inject(NotificationService);
  public readonly commonService = inject(CommonService);
  public readonly i18n = inject(I18nService);

  overview = signal<FriendsOverview | null>(null);
  loading = signal(true);
  busyId = signal<string | null>(null);

  searchQuery = signal('');
  friendsFilter = signal('');
  searching = signal(false);
  searchResults = signal<FriendCandidate[]>([]);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  filteredFriends = computed(() => {
    const friends = this.overview()?.friends ?? [];
    const q = this.friendsFilter().trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.userName.toLowerCase().includes(q) ||
        f.players.some((p) => p.alias.toLowerCase().includes(q)),
    );
  });

  constructor() {
    effect(() => {
      const tick = this.notificationService.lastNotificationEvent();
      if (tick > 0) {
        this.loadOverview();
      }
    });
  }

  ngOnInit() {
    this.headerService.setState({
      title: this.i18n.t('nav.friends'),
      backLink: '/dashboard',
      backText: this.i18n.t('nav.leagues'),
    });
    this.loadOverview();
  }

  loadOverview() {
    this.friendService.getOverview().subscribe({
      next: (res) => {
        this.overview.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  onSearchChange(query: string) {
    this.searchQuery.set(query);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      this.searchResults.set([]);
      this.searching.set(false);
      return;
    }
    this.searching.set(true);
    this.searchTimer = setTimeout(() => {
      this.friendService.searchCandidates(trimmed).subscribe({
        next: (list) => {
          this.searchResults.set(list);
          this.searching.set(false);
        },
        error: () => this.searching.set(false),
      });
    }, 220);
  }

  formatAliases(c: FriendCandidate): string {
    return c.players.map((p) => p.alias).join(', ');
  }

  inviteCandidate(candidate: FriendCandidate) {
    this.busyId.set(candidate.userId);
    this.friendService.sendRequest({ targetUserId: candidate.userId }).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.show(`👋 ${this.i18n.pick('Wysłano zaproszenie do', 'Sent friend invite to')} ${candidate.userName}`);
        this.searchResults.update((list) => list.filter((x) => x.userId !== candidate.userId));
        this.loadOverview();
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się wysłać zaproszenia.', 'Failed to send invite.'), 'error');
      },
    });
  }

  accept(req: FriendUserSummary) {
    this.busyId.set(req.friendshipId);
    this.friendService.acceptRequest(req.friendshipId).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.show(`🤝 ${req.userName} ${this.i18n.pick('jest teraz w Twoich znajomych', 'is now your friend')}`);
        this.loadOverview();
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się zaakceptować zaproszenia.', 'Failed to accept invite.'), 'error');
      },
    });
  }

  decline(req: FriendUserSummary) {
    this.busyId.set(req.friendshipId);
    this.friendService.removeOrDecline(req.friendshipId).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.show(this.i18n.pick('Zaproszenie zostało zamknięte', 'Invite declined'), 'info');
        this.loadOverview();
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.show(err?.error?.message || this.i18n.pick('Błąd operacji.', 'Operation failed.'), 'error');
      },
    });
  }

  async removeFriend(friend: FriendUserSummary) {
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Usuwanie ze znajomych', 'Remove friend'),
      message: this.i18n.pick(`Czy na pewno chcesz usunąć ${friend.userName} z listy znajomych?`, `Are you sure you want to remove ${friend.userName} from friends?`),
      confirmText: this.i18n.t('common.delete'),
      variant: 'danger',
    });
    if (!ok) return;

    this.busyId.set(friend.friendshipId);
    this.friendService.removeOrDecline(friend.friendshipId).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.show(this.i18n.pick(`Usunięto ${friend.userName} ze znajomych`, `Removed ${friend.userName} from friends`), 'info');
        this.loadOverview();
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się usunąć znajomego.', 'Failed to remove friend.'), 'error');
      },
    });
  }
}
