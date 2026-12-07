import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminUserSummary, OrphanGuest, SupportService, SupportThread } from '../../../core/services/support.service';
import { AdminService } from '../../../core/services/admin.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/services/i18n.service';
import { CommonService } from '../../../core/services/common.service';
import { Player } from '../../../core/models/player.model';

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  template: `
    <div class="admin-users-wrap">
      <div class="admin-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          class="admin-tab"
          [class.active]="activeTab() === 'users'"
          [attr.aria-selected]="activeTab() === 'users'"
          (click)="activeTab.set('users')"
        >
          👥 {{ i18n.pick('Użytkownicy i zgłoszenia', 'Users & requests') }}
          @if (openThreadsCount() > 0) {
            <span class="tab-count">{{ openThreadsCount() }}</span>
          }
        </button>
        <button
          type="button"
          role="tab"
          class="admin-tab"
          [class.active]="activeTab() === 'orphans'"
          [attr.aria-selected]="activeTab() === 'orphans'"
          (click)="activeTab.set('orphans')"
        >
          🧩 {{ i18n.pick('Osieroceni / odziedziczeni goście', 'Orphan / inherited guests') }}
          <span class="tab-count">{{ orphans().length }}</span>
        </button>
      </div>

      @if (activeTab() === 'users') {
      <section class="panel-block">
        <div class="block-header">
          <h3><span aria-hidden="true">📩</span> {{ i18n.pick('Zgłoszenia i prośby o spięcie konta', 'Requests & account linking') }} ({{ openThreadsCount() }} {{ i18n.pick('otwarte', 'open') }})</h3>
        </div>

        @for (t of threads(); track t.id) {
          <div class="thread-card" [class.open]="t.status === 'OPEN'">
            <div class="thread-head">
              <div>
                <strong>{{ t.userName }}</strong> ({{ t.userEmail }})
                <span class="badge">
                  @if (t.type === 'LINK_PLAYER') {
                    <span aria-hidden="true">🔗</span> {{ i18n.pick('Spięcie gracza', 'Link player') }}
                  } @else {
                    <span aria-hidden="true">💬</span> {{ i18n.pick('Wsparcie', 'Support') }}
                  }
                </span>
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
                  <span aria-hidden="true">🔗</span> {{ i18n.pick('Podepnij i zamknij', 'Link & close') }}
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
          <div class="members-heading">
            <h3><span aria-hidden="true">👥</span> {{ i18n.pick('Użytkownicy', 'Members') }} ({{ filteredUsers().length }})</h3>
            <p class="members-subtitle">{{ i18n.pick('Kliknij ikonę ołówka przy użytkowniku, aby zmienić rolę, plan lub spiąć graczy.', 'Click the pencil icon next to a user to edit role, plan, or linked players.') }}</p>
          </div>
          <input
            type="text"
            class="search-input"
            [ngModel]="searchUser()"
            (ngModelChange)="searchUser.set($event)"
            [placeholder]="i18n.pick('Szukaj po nazwie lub mailu...', 'Search by name or email...')"
          />
        </div>

        <div class="members-box">
          <div class="members-list-head" aria-hidden="true">
            <span>{{ i18n.pick('Użytkownik', 'Account') }}</span>
            <span>{{ i18n.pick('Rola', 'Role') }}</span>
            <span>{{ i18n.pick('Plan', 'Plan') }}</span>
            <span>{{ i18n.pick('Powiązani gracze', 'Linked players') }}</span>
            <span>{{ i18n.pick('Dołączył', 'Joined') }}</span>
            <span class="head-actions"></span>
          </div>

          @for (u of filteredUsers(); track u.id) {
            <article class="member-row">
              <div class="member-identity">
                @if (commonService.isSafeImageUrl(u.avatarUrl)) {
                  <img
                    [src]="u.avatarUrl!"
                    (error)="commonService.onImageError($event)"
                    alt=""
                    class="member-avatar"
                  />
                } @else {
                  <span class="member-avatar-fallback">{{ userInitial(u) }}</span>
                }

                <div class="member-name-wrap">
                  <div class="member-name-line">
                    <strong class="member-name">{{ u.name }}</strong>
                    @if (!u.onboardingCompleted) {
                      <span class="mini-status-tag pending" [title]="i18n.pick('Onboarding w toku', 'Onboarding pending')">⏳</span>
                    }
                  </div>
                  <small class="member-email">{{ u.email }}</small>
                </div>
              </div>

              <div class="member-cell member-role">
                <span class="member-badge" [class.admin]="u.role === 'ROLE_ADMIN'" [class.player]="u.role === 'ROLE_PLAYER'">
                  {{ formatRole(u.role) }}
                </span>
              </div>

              <div class="member-cell member-plan">
                <span class="plan-pill" [class.pro]="u.plan === 'PRO'">
                  {{ u.plan }}
                </span>
              </div>

              <div class="member-cell member-players">
                @if (u.linkedPlayers.length > 0) {
                  <div class="linked-list-inline">
                    @for (lp of u.linkedPlayers; track lp.playerId) {
                      <span class="linked-chip-readonly">{{ lp.alias }}</span>
                    }
                  </div>
                } @else {
                  <span class="muted-cell">—</span>
                }
              </div>

              <div class="member-cell member-joined">
                @if (u.createdAt) {
                  <time [attr.datetime]="u.createdAt" [title]="u.createdAt | date:'dd.MM.yyyy HH:mm'">
                    {{ u.createdAt | date:'dd.MM.yyyy' }}
                  </time>
                } @else {
                  <span class="muted-cell">—</span>
                }
              </div>

              <div class="member-actions">
                <button
                  type="button"
                  class="btn btn--icon member-edit-btn"
                  (click)="openEditModal(u)"
                  [title]="i18n.pick('Edytuj użytkownika', 'Edit user')"
                  [attr.aria-label]="i18n.pick('Edytuj użytkownika', 'Edit user') + ' ' + u.name"
                >
                  ✏️
                </button>
              </div>
            </article>
          } @empty {
            <div class="members-empty">{{ i18n.pick('Brak pasujących użytkowników.', 'No matching users.') }}</div>
          }
        </div>
      </section>
      } @else {
      <section class="panel-block">
        <div class="block-header">
          <div class="members-heading">
            <h3><span aria-hidden="true">🧩</span> {{ i18n.pick('Osieroceni / odziedziczeni goście', 'Orphan / inherited guests') }} ({{ filteredOrphans().length }})</h3>
            <p class="members-subtitle">{{ i18n.pick('Goście bez opiekuna (np. po usunięciu konta w wielu ligach). Przypisanie przez Admina nie zużywa limitu planu FREE/PRO.', 'Guests without a manager (e.g. after account deletion across multiple leagues). Admin assignment does not consume FREE/PRO guest limits.') }}</p>
          </div>
          <div class="orphan-controls">
            <select
              class="spoda-control orphan-filter-select"
              [ngModel]="orphanFilter()"
              (ngModelChange)="orphanFilter.set($event)"
            >
              <option value="all">{{ i18n.pick('Wszyscy bez opiekuna', 'All without manager') }}</option>
              <option value="inherited">{{ i18n.pick('Tylko odziedziczeni', 'Inherited only') }}</option>
            </select>
            <input
              type="text"
              class="search-input"
              [ngModel]="searchOrphan()"
              (ngModelChange)="searchOrphan.set($event)"
              [placeholder]="i18n.pick('Szukaj po aliasie...', 'Search by alias...')"
            />
          </div>
        </div>

        <div class="orphan-list">
          @for (o of filteredOrphans(); track o.id) {
            <article class="orphan-row">
              <div class="orphan-info">
                <div class="orphan-title-line">
                  <strong>{{ o.alias }}</strong>
                  @if (o.inheritedGuest) {
                    <span class="orphan-badge inherited">{{ i18n.pick('Odziedziczony', 'Inherited') }}</span>
                  } @else {
                    <span class="orphan-badge">{{ i18n.pick('Bez opiekuna', 'No manager') }}</span>
                  }
                  <span class="orphan-matches">{{ o.matchesCount }} {{ i18n.pick('meczów', 'matches') }}</span>
                </div>
                <div class="orphan-meta">
                  @if (o.previousUserId) {
                    <span>{{ i18n.pick('Poprzednie konto:', 'Previous account:') }} <code>{{ o.previousUserId }}</code></span>
                  }
                  @if (o.unlinkedAt) {
                    <span>{{ i18n.pick('Odpięty:', 'Unlinked:') }} {{ o.unlinkedAt | date:'dd.MM.yyyy HH:mm' }}</span>
                  } @else if (o.createdAt) {
                    <span>{{ i18n.pick('Utworzony:', 'Created:') }} {{ o.createdAt | date:'dd.MM.yyyy' }}</span>
                  }
                </div>
              </div>

              <div class="orphan-actions">
                <select
                  class="spoda-control"
                  [ngModel]="selectedManagerForOrphan()[o.id] || ''"
                  (ngModelChange)="setSelectedManagerForOrphan(o.id, $event)"
                >
                  <option value="">{{ i18n.pick('-- Wybierz nowego opiekuna --', '-- Select new manager --') }}</option>
                  @for (u of users(); track u.id) {
                    <option [value]="u.id">{{ u.name }} ({{ u.email }})</option>
                  }
                </select>
                <button
                  type="button"
                  class="btn btn--primary btn--sm"
                  [disabled]="!selectedManagerForOrphan()[o.id] || reassigningOrphanId() === o.id"
                  (click)="reassignOrphan(o.id)"
                >
                  {{ reassigningOrphanId() === o.id ? i18n.pick('Przypisywanie...', 'Assigning...') : i18n.pick('Przypisz opiekuna', 'Assign manager') }}
                </button>
              </div>
            </article>
          } @empty {
            <div class="members-empty">{{ i18n.pick('Brak osieroconych lub odziedziczonych gości do przypisania.', 'No orphan or inherited guests to assign.') }}</div>
          }
        </div>
      </section>
      }
    </div>

    @if (editingUser(); as u) {
      <div class="spoda-modal-overlay" (click)="closeEditModal()">
        <section
          class="spoda-modal-card spoda-modal-card--sm animate-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editMemberModalTitle"
          (click)="$event.stopPropagation()"
        >
          <div class="spoda-modal-header">
            <div class="modal-user-head">
              @if (commonService.isSafeImageUrl(u.avatarUrl)) {
                <img
                  [src]="u.avatarUrl!"
                  (error)="commonService.onImageError($event)"
                  alt=""
                  class="member-avatar"
                />
              } @else {
                <span class="member-avatar-fallback">{{ userInitial(u) }}</span>
              }
              <div>
                <h3 id="editMemberModalTitle">{{ u.name }}</h3>
                <p class="spoda-hint" style="margin: 2px 0 0;">{{ u.email }}</p>
              </div>
            </div>
            <button type="button" class="btn btn--icon" (click)="closeEditModal()" [attr.aria-label]="i18n.t('common.close')">✕</button>
          </div>

          <div class="spoda-modal-body">
            <div class="modal-meta-strip">
              <span><span aria-hidden="true">📅</span> {{ i18n.pick('Dołączył:', 'Joined:') }} <strong>{{ u.createdAt ? (u.createdAt | date:'dd.MM.yyyy HH:mm') : '—' }}</strong></span>
              <span><span aria-hidden="true">🏆</span> {{ i18n.pick('Własne ligi:', 'Owned leagues:') }} <strong>{{ u.ownedLeaguesCount }}</strong></span>
              <span>
                @if (u.onboardingCompleted) {
                  <span aria-hidden="true">✅</span> {{ i18n.pick('Aktywne', 'Active') }}
                } @else {
                  <span aria-hidden="true">⏳</span> Onboarding
                }
              </span>
            </div>

            <div class="spoda-form-grid">
              <div class="spoda-field">
                <label class="spoda-label" for="editMemberRole">{{ i18n.pick('Rola', 'Role') }}</label>
                @if (u.role === 'ROLE_ADMIN') {
                  <div class="static-role-box">
                    <span class="member-badge admin">ADMIN (ROLE_ADMIN)</span>
                  </div>
                } @else {
                  <select
                    id="editMemberRole"
                    class="spoda-control"
                    [ngModel]="editRole()"
                    (ngModelChange)="editRole.set($event)"
                  >
                    <option value="ROLE_USER">ROLE_USER ({{ i18n.pick('Użytkownik', 'User') }})</option>
                    <option value="ROLE_PLAYER">ROLE_PLAYER ({{ i18n.pick('Gracz', 'Player') }})</option>
                  </select>
                }
              </div>

              <div class="spoda-field">
                <label class="spoda-label" for="editMemberPlan">{{ i18n.pick('Plan konta', 'Account plan') }}</label>
                <select
                  id="editMemberPlan"
                  class="spoda-control"
                  [ngModel]="editPlan()"
                  (ngModelChange)="editPlan.set($event)"
                >
                  <option value="FREE">FREE</option>
                  <option value="PRO">PRO</option>
                </select>
              </div>
            </div>

            <div class="modal-linked-section">
              <label class="spoda-label">{{ i18n.pick('Powiązany profil gracza (1:1)', 'Linked player profile (1:1)') }}</label>
              @if (u.linkedPlayers.length > 0) {
                <div class="linked-list">
                  @for (lp of u.linkedPlayers; track lp.playerId) {
                    <span class="linked-chip">
                      {{ lp.alias }}
                      <button
                        type="button"
                        class="chip-x"
                        (click)="unlinkPlayer(lp.playerId)"
                        [title]="i18n.pick('Odepnij (zamień na gościa)', 'Unlink (convert to guest)')"
                      >
                        ✕ {{ i18n.pick('Odepnij (zamień na gościa)', 'Unlink (convert to guest)') }}
                      </button>
                    </span>
                  }
                </div>
              } @else {
                <p class="spoda-hint" style="margin: 2px 0 8px;">{{ i18n.pick('Brak powiązanego profilu gracza.', 'No linked player profile.') }}</p>

                <div class="quick-link-row">
                  <select
                    class="spoda-control"
                    [ngModel]="selectedPlayerForUser()[u.id] || ''"
                    (ngModelChange)="setSelectedPlayerForUser(u.id, $event)"
                  >
                    <option value="">{{ i18n.pick('+ Podepnij wolnego gracza...', '+ Link unlinked player...') }}</option>
                    @for (p of availableUnlinkedPlayers(); track p.id) {
                      <option [value]="p.id">{{ p.alias }} — {{ guestStatusLabel(p) }}</option>
                    }
                  </select>
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    [disabled]="!selectedPlayerForUser()[u.id]"
                    (click)="linkToUser(u.id)"
                  >
                    {{ i18n.pick('Podepnij', 'Link') }}
                  </button>
                </div>
              }
            </div>
          </div>

          <div class="spoda-modal-footer">
            <button type="button" class="btn btn--secondary btn--sm" (click)="closeEditModal()">{{ i18n.t('common.cancel') }}</button>
            <button type="button" class="btn btn--primary btn--sm" [disabled]="savingAccess()" (click)="saveUserEdit()">
              {{ savingAccess() ? i18n.pick('Zapisywanie...', 'Saving...') : i18n.t('common.save') }}
            </button>
          </div>
        </section>
      </div>
    }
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
      .members-heading {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .members-subtitle {
        margin: 0;
        font-size: 0.82rem;
        color: var(--text-muted);
      }
      .search-input {
        height: 38px;
        padding: 0 14px;
        border-radius: 10px;
        background-color: var(--card-bg);
        color: var(--text-dark);
        border: 1px solid var(--border-color);
        min-width: 240px;
        font-size: 0.88rem;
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

      /* GitLab Project Members style */
      .members-box {
        border: 1px solid var(--border-color);
        border-radius: 10px;
        overflow: hidden;
        background: var(--card-bg);
      }
      .members-list-head {
        display: grid;
        grid-template-columns: minmax(220px, 2fr) 110px 82px minmax(140px, 1.3fr) 115px 46px;
        gap: 12px;
        align-items: center;
        padding: 10px 14px;
        background: var(--surface-bg);
        border-bottom: 1px solid var(--border-color);
        font-size: 0.72rem;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--text-muted);
      }
      .member-row {
        display: grid;
        grid-template-columns: minmax(220px, 2fr) 110px 82px minmax(140px, 1.3fr) 115px 46px;
        gap: 12px;
        align-items: center;
        padding: 12px 14px;
        border-bottom: 1px solid var(--border-color);
        transition: background-color 0.15s ease;

        &:last-child {
          border-bottom: none;
        }

        &:hover {
          background: var(--surface-bg);
        }
      }
      .member-identity {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .member-avatar {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        object-fit: cover;
        flex-shrink: 0;
        border: 1px solid var(--border-color);
      }
      .member-avatar-fallback {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 800;
        font-size: 0.9rem;
        background: var(--beer-gold-soft);
        color: var(--heading-color);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
      }
      .member-name-wrap {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }
      .member-name-line {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .member-name {
        color: var(--text-dark);
        font-size: 0.92rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .member-email {
        color: var(--text-muted);
        font-size: 0.78rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .member-badge {
        display: inline-flex;
        align-items: center;
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 0.72rem;
        font-weight: 800;
        background: var(--surface-bg);
        color: var(--text-muted);
        border: 1px solid var(--border-color);

        &.player {
          background: rgba(59, 130, 246, 0.12);
          color: #1d4ed8;
          border-color: rgba(59, 130, 246, 0.3);
        }

        &.admin {
          background: rgba(220, 38, 38, 0.12);
          color: #b91c1c;
          border-color: rgba(220, 38, 38, 0.3);
        }
      }
      .plan-pill {
        display: inline-flex;
        align-items: center;
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 0.72rem;
        font-weight: 800;
        background: var(--surface-bg);
        color: var(--text-muted);
        border: 1px solid var(--border-color);

        &.pro {
          background: var(--beer-gold);
          color: #1f140a;
          border-color: transparent;
        }
      }
      .linked-list-inline {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
      }
      .linked-chip-readonly {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 700;
        background: var(--surface-bg);
        color: var(--text-dark);
        border: 1px solid var(--border-color);
      }
      .member-joined {
        font-size: 0.8rem;
        color: var(--text-muted);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .muted-cell {
        color: var(--text-muted);
        font-size: 0.82rem;
      }
      .member-actions {
        display: flex;
        justify-content: flex-end;
      }
      .member-edit-btn {
        width: 34px !important;
        height: 34px !important;
        min-width: 34px !important;
        min-height: 34px !important;
      }
      .members-empty {
        padding: 20px;
        text-align: center;
        color: var(--text-muted);
        font-size: 0.9rem;
      }

      /* Edit Modal */
      .modal-user-head {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;

        h3 {
          margin: 0;
        }
      }
      .modal-meta-strip {
        display: flex;
        flex-wrap: wrap;
        gap: 8px 14px;
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        font-size: 0.8rem;
        color: var(--text-muted);
        margin-bottom: 14px;

        strong {
          color: var(--text-dark);
        }
      }
      .static-role-box {
        padding: 8px 0;
      }
      .modal-linked-section {
        margin-top: 16px;
        padding-top: 14px;
        border-top: 1px dashed var(--border-color);
      }
      .linked-list {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin: 6px 0 10px;
      }
      .linked-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: var(--surface-bg);
        color: var(--text-dark);
        border: 1px solid var(--border-color);
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 0.8rem;
        font-weight: 700;
      }
      .chip-x {
        border: none;
        background: none;
        cursor: pointer;
        font-weight: 800;
        color: #dc2626;
        padding: 0;
      }
      .quick-link-row {
        display: flex;
        gap: 8px;
        align-items: center;

        select {
          flex: 1;
          min-width: 0;
        }
      }

      @media (max-width: 768px) {
        .search-input {
          width: 100%;
          min-width: 0;
        }
        .members-list-head {
          display: none;
        }
        .member-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px 10px;
          padding: 13px 14px;
        }
        .member-identity {
          flex: 1 1 calc(100% - 48px);
          order: 1;
        }
        .member-actions {
          order: 2;
          flex: 0 0 auto;
        }
        .member-role {
          order: 3;
        }
        .member-plan {
          order: 4;
        }
        .member-joined {
          order: 5;
          margin-left: auto;
          font-size: 0.76rem;
        }
        .member-players {
          order: 6;
          flex: 1 0 100%;
        }
      }

      :host-context(body.theme-dark) {
        .member-badge.player {
          color: #93c5fd;
        }
        .member-badge.admin {
          color: #fca5a5;
        }
      }

      .empty-msg {
        color: #94a3b8;
        font-style: italic;
      }
      .admin-tabs {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .admin-tab {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 9px 14px;
        border-radius: 10px;
        border: 1px solid var(--border-color);
        background: var(--card-bg);
        color: var(--text-dark);
        font-weight: 700;
        font-size: 0.88rem;
        cursor: pointer;

        &.active {
          background: var(--beer-gold);
          color: #1f140a;
          border-color: transparent;
        }
      }
      .tab-count {
        padding: 1px 7px;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 800;
        background: rgba(15, 23, 42, 0.12);
      }
      .orphan-controls {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        align-items: center;
      }
      .orphan-filter-select {
        min-width: 185px;
      }
      .orphan-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .orphan-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 14px;
        flex-wrap: wrap;
        padding: 12px 14px;
        border: 1px solid var(--border-color);
        border-radius: 10px;
        background: var(--surface-bg);
      }
      .orphan-info {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 220px;
      }
      .orphan-title-line {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .orphan-badge {
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.72rem;
        font-weight: 800;
        background: var(--card-bg);
        border: 1px solid var(--border-color);
        color: var(--text-muted);

        &.inherited {
          background: rgba(245, 158, 11, 0.16);
          color: #b45309;
          border-color: rgba(245, 158, 11, 0.4);
        }
      }
      .orphan-matches,
      .orphan-meta {
        font-size: 0.8rem;
        color: var(--text-muted);
      }
      .orphan-meta {
        display: flex;
        gap: 12px;
        flex-wrap: wrap;
      }
      .orphan-actions {
        display: flex;
        gap: 8px;
        align-items: center;
        flex-wrap: wrap;

        select {
          min-width: 230px;
        }
      }
    `,
  ],
})
export class AdminUsersComponent implements OnInit {
  private supportService = inject(SupportService);
  private adminService = inject(AdminService);
  private confirmDialog = inject(ConfirmDialogService);
  private toast = inject(ToastService);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);

  activeTab = signal<'users' | 'orphans'>('users');
  users = signal<AdminUserSummary[]>([]);
  threads = signal<SupportThread[]>([]);
  orphans = signal<OrphanGuest[]>([]);
  searchUser = signal('');
  searchOrphan = signal('');
  orphanFilter = signal<'all' | 'inherited'>('all');

  replyMap = signal<Record<string, string>>({});
  selectedPlayerForThread = signal<Record<string, string>>({});
  selectedPlayerForUser = signal<Record<string, string>>({});
  selectedManagerForOrphan = signal<Record<string, string>>({});
  reassigningOrphanId = signal<string | null>(null);

  editingUserId = signal<string | null>(null);
  editRole = signal<string>('ROLE_USER');
  editPlan = signal<string>('FREE');
  savingAccess = signal(false);

  editingUser = computed(() => {
    const id = this.editingUserId();
    if (!id) return null;
    return this.users().find((u) => u.id === id) || null;
  });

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

  filteredOrphans = computed(() => {
    const q = this.searchOrphan().trim().toLowerCase();
    const onlyInherited = this.orphanFilter() === 'inherited';
    return this.orphans().filter((o) => {
      if (onlyInherited && !o.inheritedGuest) return false;
      if (q && !o.alias.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  ngOnInit() {
    this.loadAll();
  }

  loadAll() {
    this.supportService.getAllUsers().subscribe((list) => this.users.set(list));
    this.supportService.getAllSupportThreads().subscribe((list) => this.threads.set(list));
    this.supportService.getOrphanGuests().subscribe((list) => this.orphans.set(list));
    this.adminService.loadPlayers();
  }

  userInitial(user: AdminUserSummary): string {
    const source = (user.name || user.email || '?').trim();
    return source ? source[0].toUpperCase() : '?';
  }

  formatRole(role: string): string {
    switch (role) {
      case 'ROLE_ADMIN':
        return 'Admin';
      case 'ROLE_PLAYER':
        return this.i18n.pick('Gracz', 'Player');
      default:
        return this.i18n.pick('Użytkownik', 'User');
    }
  }

  guestStatusLabel(player: Player): string {
    if (!player.managedByUserId) {
      return player.inheritedGuest
        ? this.i18n.pick('Bez opiekuna (odziedziczony)', 'No manager (inherited)')
        : this.i18n.pick('Bez opiekuna', 'No manager');
    }
    const managerName =
      player.managedByAlias ||
      this.users().find((u) => u.id === player.managedByUserId)?.name ||
      this.i18n.pick('nieznany', 'unknown');
    return `${this.i18n.pick('Opiekun:', 'Manager:')} ${managerName}`;
  }

  setSelectedManagerForOrphan(playerId: string, userId: string) {
    this.selectedManagerForOrphan.update((m) => ({ ...m, [playerId]: userId }));
  }

  reassignOrphan(playerId: string) {
    const newManagerId = this.selectedManagerForOrphan()[playerId];
    if (!newManagerId) return;
    this.reassigningOrphanId.set(playerId);
    this.supportService.reassignGuestManager(playerId, newManagerId).subscribe({
      next: () => {
        this.reassigningOrphanId.set(null);
        this.setSelectedManagerForOrphan(playerId, '');
        this.toast.show(this.i18n.pick('Przypisano opiekuna do gościa', 'Manager assigned to guest'));
        this.loadAll();
      },
      error: (err) => {
        this.reassigningOrphanId.set(null);
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się przypisać opiekuna', 'Failed to assign manager'),
          'error',
        );
      },
    });
  }

  openEditModal(user: AdminUserSummary) {
    this.editingUserId.set(user.id);
    this.editRole.set(user.role);
    this.editPlan.set(user.plan);
  }

  closeEditModal() {
    this.editingUserId.set(null);
  }

  saveUserEdit() {
    const user = this.editingUser();
    if (!user) return;
    this.savingAccess.set(true);
    this.supportService.updateUserAccess(user.id, this.editRole(), this.editPlan()).subscribe({
      next: () => {
        this.savingAccess.set(false);
        this.toast.show(this.i18n.pick('Zaktualizowano uprawnienia użytkownika', 'User permissions updated'));
        this.loadAll();
        this.closeEditModal();
      },
      error: (err) => {
        this.savingAccess.set(false);
        this.toast.show(err?.error?.message || this.i18n.pick('Błąd zmiany uprawnień', 'Permission update failed'), 'error');
      },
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
        this.toast.show(this.i18n.pick('Spięto konto i zamknięto zgłoszenie', 'Account linked and thread closed'));
        this.loadAll();
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się spiąć konta', 'Failed to link account'), 'error'),
    });
  }

  linkToUser(userId: string) {
    const playerId = this.selectedPlayerForUser()[userId];
    if (!playerId) return;
    this.supportService.linkUserToPlayer(userId, playerId).subscribe({
      next: () => {
        this.setSelectedPlayerForUser(userId, '');
        this.toast.show(this.i18n.pick('Podpięto profil gracza', 'Player profile linked'));
        this.loadAll();
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się podpiąć gracza', 'Failed to link player'), 'error'),
    });
  }

  async unlinkPlayer(playerId: string) {
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Odpinanie gracza', 'Unlinking player'),
      message: this.i18n.pick('Czy na pewno chcesz odpiąć ten profil gracza od konta użytkownika?', 'Are you sure you want to unlink this player profile from this user account?'),
      confirmText: this.i18n.pick('Odepnij', 'Unlink'),
      variant: 'danger',
    });
    if (!ok) return;
    this.supportService.unlinkPlayer(playerId).subscribe({
      next: () => {
        this.toast.show(this.i18n.pick('Odpięto profil gracza', 'Player profile unlinked'));
        this.loadAll();
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Błąd odpinania gracza', 'Error unlinking player'), 'error'),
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
