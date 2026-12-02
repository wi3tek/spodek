import { Component, OnInit, effect, inject, signal } from '@angular/core';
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

@Component({
  selector: 'app-friends',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, RouterLink],
  template: `
    <div class="dashboard-container friends-page">
      <section class="masthead-card animate-in">
        <div class="masthead-main">
          <span class="masthead-eyebrow">🤝 SPOŁECZNOŚĆ ŚPODA•FC</span>
          <h1 class="masthead-title">👥 Znajomi</h1>
          <div class="masthead-pills">
            <span class="masthead-pill">Znajomi: {{ overview()?.friends?.length || 0 }}</span>
            @if ((overview()?.incomingRequests?.length || 0) > 0) {
              <span class="masthead-pill masthead-pill--gold">
                📩 Zaproszenia: {{ overview()?.incomingRequests?.length }}
              </span>
            }
          </div>
        </div>
        <div class="masthead-actions">
          <a routerLink="/profile" class="btn-glass">👤 Mój Profil</a>
        </div>
      </section>

      <!-- ZAPROSZENIA PRZYCHODZĄCE -->
      @if ((overview()?.incomingRequests?.length || 0) > 0) {
        <section class="card incoming-card animate-in">
          <h2>📩 Oczekujące zaproszenia ({{ overview()!.incomingRequests.length }})</h2>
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
                      <small>Wysłano: {{ req.since | date: 'dd.MM.yyyy HH:mm' }}</small>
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
                    ✅ Akceptuj
                  </button>
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    [disabled]="busyId() === req.friendshipId"
                    (click)="decline(req)"
                  >
                    ✕ Odrzuć
                  </button>
                </div>
              </article>
            }
          </div>
        </section>
      }

      <!-- WYSZUKIWARKA + SUGESTIE Z TWOICH LIG -->
      <section class="card search-friends-card animate-in">
        <h2>🔍 Znajdź znajomych z lig</h2>
        <p class="section-sub">
          Wpisz ksywkę gracza albo nazwę konta (min. 2 znaki) lub zaproś osoby spotkane w swoich ligach.
        </p>

        <div class="search-bar-row">
          <input
            type="text"
            class="spoda-control"
            [ngModel]="searchQuery()"
            (ngModelChange)="onSearchChange($event)"
            placeholder="Szukaj po ksywce gracza lub nazwie konta..."
          />
        </div>

        @if (searching()) {
          <p class="muted-msg">Szukam graczy...</p>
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
                    <small>{{ c.players.length > 0 ? 'Ksywki: ' + formatAliases(c) : 'Użytkownik aplikacji' }}</small>
                  </div>
                </div>
                <div class="ft-actions">
                  <button
                    type="button"
                    class="btn btn--primary btn--sm"
                    [disabled]="busyId() === c.userId"
                    (click)="inviteCandidate(c)"
                  >
                    ➕ Dodaj do znajomych
                  </button>
                </div>
              </article>
            } @empty {
              <p class="muted-msg">Brak nowych kandydatów pasujących do „{{ searchQuery() }}”.</p>
            }
          </div>
        }

        @if ((overview()?.suggestions?.length || 0) > 0 && searchQuery().trim().length < 2) {
          <h3 class="sub-head">🏟️ Osoby z Twoich lig</h3>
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
                    ➕ Dodaj do znajomych
                  </button>
                </div>
              </article>
            }
          </div>
        }
      </section>

      <!-- TWOI ZNAJOMI -->
      <section class="card friends-list-card animate-in">
        <h2>✅ Twoi znajomi ({{ overview()?.friends?.length || 0 }})</h2>
        @if (loading()) {
          <p class="muted-msg">Ładowanie znajomych...</p>
        } @else {
          <div class="friends-grid">
            @for (f of overview()?.friends || []; track f.friendshipId) {
              <article class="friend-tile">
                <div class="ft-top">
                  @if (commonService.isSafeImageUrl(f.avatarUrl)) {
                    <img [src]="f.avatarUrl!" class="ft-avatar" alt="" />
                  } @else {
                    <span class="ft-fallback">{{ f.userName.charAt(0).toUpperCase() }}</span>
                  }
                  <div class="ft-info">
                    <strong>{{ f.userName }}</strong>
                    @if (f.since) {
                      <small>Znajomi od {{ f.since | date: 'dd.MM.yyyy' }}</small>
                    }
                  </div>
                </div>

                @if (f.players.length > 0) {
                  <div class="ft-players">
                    @for (pl of f.players; track pl.playerId) {
                      <a [routerLink]="['/players', pl.playerId]" class="player-chip" title="Zobacz statystyki gracza">
                        📊 {{ pl.alias }}
                      </a>
                    }
                  </div>
                }

                <div class="ft-actions">
                  <button
                    type="button"
                    class="btn btn--danger btn--sm"
                    [disabled]="busyId() === f.friendshipId"
                    (click)="removeFriend(f)"
                  >
                    🗑️ Usuń
                  </button>
                </div>
              </article>
            } @empty {
              <div class="empty-friends">
                <p>Nie masz jeszcze potwierdzonych znajomych. Wyślij zaproszenie osobom ze swoich lig!</p>
              </div>
            }
          </div>
        }
      </section>

      <!-- WYSŁANE ZAPROSZENIA -->
      @if ((overview()?.outgoingRequests?.length || 0) > 0) {
        <section class="card outgoing-card animate-in">
          <h2>⏳ Wysłane zaproszenia ({{ overview()!.outgoingRequests.length }})</h2>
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
                    <small>Oczekuje na akceptację</small>
                  </div>
                </div>
                <div class="ft-actions">
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    [disabled]="busyId() === out.friendshipId"
                    (click)="decline(out)"
                  >
                    Anuluj zaproszenie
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

  overview = signal<FriendsOverview | null>(null);
  loading = signal(true);
  busyId = signal<string | null>(null);

  searchQuery = signal('');
  searching = signal(false);
  searchResults = signal<FriendCandidate[]>([]);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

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
      title: 'Znajomi',
      backLink: '/dashboard',
      backText: 'Ligi',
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
        this.toast.show(`👋 Wysłano zaproszenie do ${candidate.userName}`);
        this.searchResults.update((list) => list.filter((x) => x.userId !== candidate.userId));
        this.loadOverview();
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.show(err?.error?.message || 'Nie udało się wysłać zaproszenia.', 'error');
      },
    });
  }

  accept(req: FriendUserSummary) {
    this.busyId.set(req.friendshipId);
    this.friendService.acceptRequest(req.friendshipId).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.show(`🤝 ${req.userName} jest teraz w Twoich znajomych`);
        this.loadOverview();
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.show(err?.error?.message || 'Nie udało się zaakceptować zaproszenia.', 'error');
      },
    });
  }

  decline(req: FriendUserSummary) {
    this.busyId.set(req.friendshipId);
    this.friendService.removeOrDecline(req.friendshipId).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.show('Zaproszenie zostało zamknięte', 'info');
        this.loadOverview();
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.show(err?.error?.message || 'Błąd operacji.', 'error');
      },
    });
  }

  async removeFriend(friend: FriendUserSummary) {
    const ok = await this.confirmDialog.confirm({
      title: 'Usuwanie ze znajomych',
      message: `Czy na pewno chcesz usunąć ${friend.userName} z listy znajomych?`,
      confirmText: 'Usuń',
      variant: 'danger',
    });
    if (!ok) return;

    this.busyId.set(friend.friendshipId);
    this.friendService.removeOrDecline(friend.friendshipId).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.show(`Usunięto ${friend.userName} ze znajomych`, 'info');
        this.loadOverview();
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.show(err?.error?.message || 'Nie udało się usunąć znajomego.', 'error');
      },
    });
  }
}
