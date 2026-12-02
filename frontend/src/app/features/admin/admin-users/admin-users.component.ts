import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminUserSummary, SupportService, SupportThread } from '../../../core/services/support.service';
import { AdminService } from '../../../core/services/admin.service';
import { LeagueService } from '../../../core/services/league.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/services/i18n.service';
import { League } from '../../../core/models/league.model';

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  template: `
    <div class="admin-users-wrap">
      <section class="panel-block">
        <div class="block-header">
          <h3>📩 {{ i18n.pick('Zgłoszenia i prośby o spięcie konta', 'Requests & account linking') }} ({{ openThreadsCount() }} {{ i18n.pick('otwarte', 'open') }})</h3>
        </div>

        @for (t of threads(); track t.id) {
          <div class="thread-card" [class.open]="t.status === 'OPEN'">
            <div class="thread-head">
              <div>
                <strong>{{ t.userName }}</strong> ({{ t.userEmail }})
                <span class="badge">{{ t.type === 'LINK_PLAYER' ? i18n.pick('🔗 Spięcie gracza', '🔗 Link player') : i18n.pick('💬 Wsparcie', '💬 Support') }}</span>
                @if (t.requestedPlayerAlias) {
                  <span class="alias-hint">{{ i18n.pick('Ksywka:', 'Nickname:') }} <strong>{{ t.requestedPlayerAlias }}</strong></span>
                }
              </div>
              <span class="status-pill" [class.open]="t.status === 'OPEN'">{{ t.status }}</span>
            </div>

            <div class="thread-messages">
              @for (m of t.messages; track $index) {
                <div class="msg-line" [class.admin]="m.senderRole === 'ADMIN'">
                  <span class="sender">{{ m.senderName }} ({{ m.createdAt | date:'dd.MM HH:mm' }}):</span>
                  <span>{{ m.text }}</span>
                </div>
              }
            </div>

            @if (t.type === 'LINK_PLAYER' && t.status === 'OPEN') {
              <div class="link-action-row">
                <select
                  [ngModel]="selectedPlayerForThread()[t.id] || ''"
                  (ngModelChange)="setSelectedPlayerForThread(t.id, $event)"
                >
                  <option value="">{{ i18n.pick('-- Wybierz wolnego gracza do spięcia --', '-- Select unlinked player --') }}</option>
                  @for (p of availableUnlinkedPlayers(); track p.id) {
                    <option [value]="p.id">{{ p.alias }}</option>
                  }
                </select>
                <button
                  class="btn-primary btn-sm"
                  [disabled]="!selectedPlayerForThread()[t.id]"
                  (click)="linkAndResolve(t)"
                >
                  🔗 {{ i18n.pick('Podepnij i zamknij', 'Link & close') }}
                </button>
              </div>
            }

            <div class="reply-bar">
              <input
                type="text"
                [ngModel]="replyMap()[t.id] || ''"
                (ngModelChange)="setReply(t.id, $event)"
                [placeholder]="i18n.pick('Odpowiedz użytkownikowi...', 'Reply to user...')"
              />
              <button class="btn-secondary btn-sm" (click)="replyThread(t.id)">{{ i18n.pick('Odpisz', 'Reply') }}</button>
              @if (t.status === 'OPEN') {
                <button class="btn-secondary btn-sm" (click)="closeThread(t.id)">{{ i18n.t('common.close') }}</button>
              }
            </div>
          </div>
        } @empty {
          <p class="empty-msg">{{ i18n.pick('Brak zgłoszeń.', 'No requests.') }}</p>
        }
      </section>

      <section class="panel-block">
        <div class="block-header">
          <h3>👥 {{ i18n.pick('Użytkownicy', 'Users') }} ({{ users().length }})</h3>
          <input
            type="text"
            class="search-input"
            [ngModel]="searchUser()"
            (ngModelChange)="searchUser.set($event)"
            [placeholder]="i18n.pick('Szukaj po nazwie lub mailu...', 'Search by name or email...')"
          />
        </div>

        <div class="table-scroll">
          <table class="users-table">
            <thead>
              <tr>
                <th>{{ i18n.pick('Użytkownik', 'User') }}</th>
                <th>{{ i18n.pick('Rola', 'Role') }}</th>
                <th>{{ i18n.pick('Plan', 'Plan') }}</th>
                <th>{{ i18n.pick('Własne ligi', 'Owned leagues') }}</th>
                <th>{{ i18n.pick('Powiązani gracze', 'Linked players') }}</th>
                <th>{{ i18n.pick('Status', 'Status') }}</th>
              </tr>
            </thead>
            <tbody>
              @for (u of filteredUsers(); track u.id) {
                <tr>
                  <td data-label="Użytkownik">
                    <div class="user-cell">
                      <strong>{{ u.name }}</strong>
                      <small>{{ u.email }}</small>
                    </div>
                  </td>
                  <td data-label="Rola">
                    @if (u.role === 'ROLE_ADMIN') {
                      <span class="admin-badge">ROLE_ADMIN</span>
                    } @else {
                      <select
                        [ngModel]="u.role"
                        (ngModelChange)="changeAccess(u, $event, u.plan)"
                      >
                        <option value="ROLE_USER">ROLE_USER</option>
                        <option value="ROLE_PLAYER">ROLE_PLAYER</option>
                      </select>
                    }
                  </td>
                  <td data-label="Plan">
                    <select
                      [ngModel]="u.plan"
                      (ngModelChange)="changeAccess(u, u.role, $event)"
                    >
                      <option value="FREE">FREE</option>
                      <option value="PRO">PRO</option>
                    </select>
                  </td>
                  <td data-label="Własne ligi">{{ u.ownedLeaguesCount }}</td>
                  <td data-label="Powiązani gracze">
                    <div class="linked-list">
                      @for (lp of u.linkedPlayers; track lp.playerId) {
                        <span class="linked-chip">
                          {{ lp.alias }} ({{ lp.leagueName }})
                          <button type="button" class="chip-x" (click)="unlinkPlayer(lp.playerId)" title="Odepnij">✕</button>
                        </span>
                      }
                    </div>
                    <div class="quick-link-row">
                      <select
                        [ngModel]="selectedPlayerForUser()[u.id] || ''"
                        (ngModelChange)="setSelectedPlayerForUser(u.id, $event)"
                      >
                        <option value="">+ Podepnij gracza...</option>
                        @for (p of availableUnlinkedPlayers(); track p.id) {
                          <option [value]="p.id">{{ p.alias }} — {{ leagueName(p.leagueId) }}</option>
                        }
                      </select>
                      @if (selectedPlayerForUser()[u.id]) {
                        <button class="btn btn--primary btn--sm" (click)="linkToUser(u.id)">Podepnij</button>
                      }
                    </div>
                  </td>
                  <td data-label="Status">
                    <small>{{ u.onboardingCompleted ? '✅ Aktywne' : '⏳ Onboarding' }}</small>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  styles: [
    `
      .admin-users-wrap {
        display: flex;
        flex-direction: column;
        gap: 24px;
      }
      .panel-block {
        background: var(--card-bg, #ffffff);
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: 12px;
        padding: 18px;
      }
      .block-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        margin-bottom: 14px;
        flex-wrap: wrap;
      }
      .block-header h3 {
        margin: 0;
        color: var(--heading-color);
      }
      .search-input {
        padding: 8px 12px;
        border-radius: 8px;
        background: var(--surface-bg);
        color: var(--text-dark);
        border: 1px solid var(--border-color);
        min-width: 240px;
      }
      .thread-card {
        border: 1px solid var(--border-color);
        border-radius: 10px;
        padding: 14px;
        margin-bottom: 12px;
        background: var(--surface-bg);
      }
      .thread-card.open {
        border-color: var(--beer-gold, #f59e0b);
      }
      .thread-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 8px;
      }
      .badge,
      .alias-hint {
        margin-left: 8px;
        font-size: 0.82rem;
        color: var(--text-muted);
      }
      .status-pill {
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 800;
        background: #dcfce7;
        color: #166534;
      }
      .status-pill.open {
        background: #fef3c7;
        color: #92400e;
      }
      .thread-messages {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-bottom: 10px;
      }
      .msg-line {
        background: var(--card-bg);
        color: var(--text-dark);
        padding: 8px 10px;
        border-radius: 8px;
        font-size: 0.86rem;
        border: 1px solid var(--border-color);
      }
      .msg-line.admin {
        background: var(--beer-gold-soft);
      }
      .msg-line .sender {
        font-weight: 700;
        margin-right: 6px;
        color: var(--heading-color);
      }
      .link-action-row,
      .reply-bar {
        display: flex;
        gap: 8px;
        margin-top: 8px;
        flex-wrap: wrap;
      }
      .link-action-row select,
      .reply-bar input {
        flex: 1;
        min-width: 200px;
        padding: 7px 10px;
        border-radius: 6px;
        background: var(--surface-bg);
        color: var(--text-dark);
        border: 1px solid var(--border-color);
      }
      .table-scroll {
        overflow-x: auto;
      }
      .users-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.88rem;
      }
      .users-table th,
      .users-table td {
        padding: 10px 8px;
        border-bottom: 1px solid var(--border-color);
        text-align: left;
        vertical-align: top;
      }
      .user-cell {
        display: flex;
        flex-direction: column;
      }
      .user-cell small {
        color: var(--text-muted);
      }
      .admin-badge {
        display: inline-block;
        padding: 3px 8px;
        border-radius: 6px;
        background: #fef3c7;
        color: #92400e;
        font-weight: 800;
        font-size: 0.78rem;
      }
      .linked-list {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 6px;
      }
      .linked-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: #e2e8f0;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.78rem;
        font-weight: 600;
      }
      .chip-x {
        border: none;
        background: none;
        cursor: pointer;
        font-weight: 800;
        color: #991b1b;
        padding: 0;
      }
      .quick-link-row {
        display: flex;
        gap: 6px;
        align-items: center;
        flex-wrap: wrap;
      }
      .quick-link-row select {
        max-width: 100%;
        padding: 6px 8px;
        border-radius: 6px;
        border: 1px solid #cbd5e1;
        font-size: 0.85rem;
      }
      @media (max-width: 768px) {
        .table-scroll {
          overflow-x: visible;
        }
        .users-table thead {
          display: none;
        }
        .users-table,
        .users-table tbody,
        .users-table tr,
        .users-table td {
          display: block;
          width: 100%;
          box-sizing: border-box;
        }
        .users-table tr {
          border: 1px solid var(--border-color, #cbd5e1);
          border-radius: 12px;
          padding: 12px;
          margin-bottom: 12px;
          background: var(--surface-bg, #f8fafc);
        }
        .users-table td {
          border: none;
          padding: 6px 0;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .users-table td::before {
          content: attr(data-label);
          font-size: 0.72rem;
          font-weight: 800;
          text-transform: uppercase;
          color: var(--text-muted, #64748b);
        }
        .users-table select {
          width: 100%;
          min-height: 40px;
          padding: 8px 10px;
          border-radius: 8px;
        }
      }
      .empty-msg {
        color: #94a3b8;
        font-style: italic;
      }
    `,
  ],
})
export class AdminUsersComponent implements OnInit {
  private supportService = inject(SupportService);
  private adminService = inject(AdminService);
  private leagueService = inject(LeagueService);
  private confirmDialog = inject(ConfirmDialogService);
  private toast = inject(ToastService);
  public i18n = inject(I18nService);

  users = signal<AdminUserSummary[]>([]);
  threads = signal<SupportThread[]>([]);
  leagues = signal<League[]>([]);
  searchUser = signal('');

  replyMap = signal<Record<string, string>>({});
  selectedPlayerForThread = signal<Record<string, string>>({});
  selectedPlayerForUser = signal<Record<string, string>>({});

  openThreadsCount = computed(() => this.threads().filter((t) => t.status === 'OPEN').length);

  filteredUsers = computed(() => {
    const q = this.searchUser().trim().toLowerCase();
    if (!q) return this.users();
    return this.users().filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
    );
  });

  availableUnlinkedPlayers = computed(() =>
    this.adminService.players().filter((p) => !p.userId),
  );

  ngOnInit() {
    this.loadAll();
  }

  loadAll() {
    this.supportService.getAllUsers().subscribe((list) => this.users.set(list));
    this.supportService.getAllSupportThreads().subscribe((list) => this.threads.set(list));
    this.leagueService.getLeagues().subscribe((list) => this.leagues.set(list));
    this.adminService.loadPlayers();
  }

  leagueName(leagueId?: string | null): string {
    if (!leagueId) return 'Globalna';
    return this.leagues().find((l) => l.id === leagueId)?.name || 'Liga';
  }

  changeAccess(user: AdminUserSummary, nextRole: string, nextPlan: string) {
    this.supportService.updateUserAccess(user.id, nextRole, nextPlan).subscribe({
      next: () => {
        this.toast.show('Zaktualizowano uprawnienia użytkownika');
        this.loadAll();
      },
      error: (err) => this.toast.show(err?.error?.message || 'Błąd zmiany uprawnień', 'error'),
    });
  }

  setSelectedPlayerForThread(threadId: string, playerId: string) {
    this.selectedPlayerForThread.update((m) => ({ ...m, [threadId]: playerId }));
  }

  setSelectedPlayerForUser(userId: string, playerId: string) {
    this.selectedPlayerForUser.update((m) => ({ ...m, [userId]: playerId }));
  }

  setReply(threadId: string, text: string) {
    this.replyMap.update((m) => ({ ...m, [threadId]: text }));
  }

  linkAndResolve(thread: SupportThread) {
    const playerId = this.selectedPlayerForThread()[thread.id];
    if (!playerId) return;
    const reply = (this.replyMap()[thread.id] || '').trim();
    this.supportService.linkPlayerAndResolve(thread.id, playerId, reply || undefined).subscribe({
      next: () => {
        this.setReply(thread.id, '');
        this.toast.show('Spięto konto i zamknięto zgłoszenie');
        this.loadAll();
      },
      error: (err) => this.toast.show(err?.error?.message || 'Nie udało się spiąć konta', 'error'),
    });
  }

  linkToUser(userId: string) {
    const playerId = this.selectedPlayerForUser()[userId];
    if (!playerId) return;
    this.supportService.linkUserToPlayer(userId, playerId).subscribe({
      next: () => {
        this.setSelectedPlayerForUser(userId, '');
        this.toast.show('Podpięto profil gracza');
        this.loadAll();
      },
      error: (err) => this.toast.show(err?.error?.message || 'Nie udało się podpiąć gracza', 'error'),
    });
  }

  async unlinkPlayer(playerId: string) {
    const ok = await this.confirmDialog.confirm({
      title: 'Odpinanie gracza',
      message: 'Czy na pewno chcesz odpiąć ten profil gracza od konta użytkownika?',
      confirmText: 'Odepnij',
      variant: 'danger',
    });
    if (!ok) return;
    this.supportService.unlinkPlayer(playerId).subscribe({
      next: () => {
        this.toast.show('Odpięto profil gracza');
        this.loadAll();
      },
      error: (err) => this.toast.show(err?.error?.message || 'Błąd odpinania gracza', 'error'),
    });
  }

  replyThread(threadId: string) {
    const msg = (this.replyMap()[threadId] || '').trim();
    if (!msg) return;
    this.supportService.replyAsAdmin(threadId, msg).subscribe(() => {
      this.setReply(threadId, '');
      this.loadAll();
    });
  }

  closeThread(threadId: string) {
    this.supportService.closeThreadAsAdmin(threadId).subscribe(() => this.loadAll());
  }
}
