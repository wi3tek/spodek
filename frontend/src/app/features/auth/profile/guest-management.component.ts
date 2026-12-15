import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FriendService, FriendUserSummary } from '../../../core/services/friend.service';
import { PlayerClaimService } from '../../../core/services/player-claim.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/services/i18n.service';
import { ManagedGuest } from '../../../core/models/player-claim.model';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-guest-management',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent],
  template: `
    <section class="card guest-management-card">
      <div class="card-header">
        <h2 style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="users" [size]="18" /> {{ i18n.pick('Moi goście', 'My guests') }}</h2>
        @if (unlimited()) {
          <span class="limit-badge">{{ i18n.pick('Bez limitu', 'Unlimited') }}</span>
        } @else {
          <span class="limit-badge" [class.limit-reached]="managedGuestsCount() >= maxManagedGuests()">
            {{ managedGuestsCount() }}/{{ maxManagedGuests() }}
          </span>
        }
      </div>

      @if (showSearch()) {
        <div class="guest-search-bar">
          <input
            type="search"
            class="spoda-control guest-search-input"
            [ngModel]="searchQuery()"
            (ngModelChange)="onSearchChange($event)"
            [placeholder]="i18n.pick('Filtruj gości po nazwie…', 'Filter guests by name…')"
          />
        </div>
      }

      @if (loading()) {
        <p class="muted">{{ i18n.pick('Ładowanie…', 'Loading…') }}</p>
      } @else if (guests().length === 0) {
        <p class="muted">{{ i18n.pick('Nie zarządzasz jeszcze żadnym gościem.', 'You do not manage any guests yet.') }}</p>
      } @else if (filteredGuests().length === 0) {
        <p class="muted">{{ i18n.pick('Brak gości pasujących do wyszukiwania.', 'No guests match your filter.') }}</p>
      } @else {
        @if (regularGuests().length > 0) {
          <ul class="guest-list">
            @for (guest of pagedRegularGuests(); track guest.id) {
              <ng-container *ngTemplateOutlet="guestRowTpl; context: { $implicit: guest }" />
            }
          </ul>
          @if (regularTotalPages() > 1) {
            <div class="guest-pager">
              <button type="button" class="btn-secondary btn-sm" [disabled]="regularPage() <= 1" (click)="regularPage.set(regularPage() - 1)">←</button>
              <span class="guest-page-info">{{ regularPage() }} / {{ regularTotalPages() }} ({{ regularGuests().length }})</span>
              <button type="button" class="btn-secondary btn-sm" [disabled]="regularPage() >= regularTotalPages()" (click)="regularPage.set(regularPage() + 1)">→</button>
            </div>
          }
        } @else {
          <p class="muted">{{ i18n.pick('Brak gości wliczanych do limitu.', 'No guests counted toward your limit.') }}</p>
        }

        @if (inheritedGuests().length > 0) {
          <div class="inherited-subsection">
            <h3 class="inherited-heading">
              {{ i18n.pick('Odziedziczeni goście', 'Inherited guests') }}
              <span class="inherited-badge">{{ i18n.pick('Nie zużywa limitu', 'Excluded from limit') }}</span>
            </h3>
            <ul class="guest-list">
              @for (guest of pagedInheritedGuests(); track guest.id) {
                <ng-container *ngTemplateOutlet="guestRowTpl; context: { $implicit: guest }" />
              }
            </ul>
            @if (inheritedTotalPages() > 1) {
              <div class="guest-pager">
                <button type="button" class="btn-secondary btn-sm" [disabled]="inheritedPage() <= 1" (click)="inheritedPage.set(inheritedPage() - 1)">←</button>
                <span class="guest-page-info">{{ inheritedPage() }} / {{ inheritedTotalPages() }} ({{ inheritedGuests().length }})</span>
                <button type="button" class="btn-secondary btn-sm" [disabled]="inheritedPage() >= inheritedTotalPages()" (click)="inheritedPage.set(inheritedPage() + 1)">→</button>
              </div>
            }
          </div>
        }
      }

      <ng-template #guestRowTpl let-guest>
        <li class="guest-row" [class.guest-row--editing]="transferId() === guest.id">
          <div class="guest-main-line">
            <div class="guest-info">
              <div class="guest-name-line">
                <strong>{{ guest.alias }}</strong>
                @if (guest.inheritedGuest) {
                  <span class="inherited-badge">{{ i18n.pick('Odziedziczony', 'Inherited') }}</span>
                }
              </div>
              <span class="guest-matches muted">{{ matchesLabel(guest.matchesCount) }}</span>
            </div>

            @if (transferId() !== guest.id) {
              <div class="guest-actions">
                <button
                  type="button"
                  class="guest-action-btn guest-action-btn--claim"
                  (click)="openTransferMenu(guest)"
                >
                  <app-spoda-icon name="handshake" [size]="13" />
                  <span>{{ i18n.pick('Przekaż…', 'Transfer…') }}</span>
                </button>
              </div>
            }
          </div>

          @if (transferId() === guest.id) {
            <div class="guest-transfer-bar">
              @if (!transferMode()) {
                <span class="transfer-hint">{{ i18n.pick('Wybierz cel przekazania:', 'Choose transfer target:') }}</span>
                <div class="transfer-choice-grid">
                  <button type="button" class="transfer-choice-btn transfer-choice-btn--claim" (click)="selectTransferMode('invite')">
                    <strong>{{ i18n.pick('Przekaż profil (na konto gracza)', 'Transfer profile (to player account)') }}</strong>
                    <small>{{ i18n.pick('Gość stanie się stałym profilem gracza wybranego znajomego. Uwaga: operacja jest jednorazowa i wymaga konta bez rozegranych meczów.', 'Guest becomes the selected friend’s permanent player profile. Note: one-time action requiring an account with no matches played.') }}</small>
                  </button>
                  <button type="button" class="transfer-choice-btn" (click)="selectTransferMode('transfer')">
                    <strong>{{ i18n.pick('Przekaż opiekę (zostaje gościem)', 'Transfer care (stays guest)') }}</strong>
                    <small>{{ i18n.pick('Gość pozostaje profilem bez konta, przechodzi jedynie pod opiekę nowego użytkownika.', 'Profile stays a guest without an account, moving under a new user’s care.') }}</small>
                  </button>
                </div>
                <div class="transfer-controls">
                  <button type="button" class="btn-secondary btn-sm" (click)="cancelTransfer()">
                    {{ i18n.pick('Anuluj', 'Cancel') }}
                  </button>
                </div>
              } @else {
                <span class="transfer-hint">
                  {{
                    transferMode() === 'invite'
                      ? i18n.pick('Przekaż profil na konto znajomego (operacja jednorazowa — znajomy nie może mieć rozegranych meczów na swoim koncie):', 'Transfer profile to friend account (one-time action — friend must have no matches played):')
                      : i18n.pick('Przekaż opiekę nad gościem nowemu użytkownikowi (nadal zostaje gościem):', 'Transfer care of this guest to:')
                  }}
                </span>
                <div class="transfer-controls">
                  <select [ngModel]="transferTo()" (ngModelChange)="transferTo.set($event)" class="guest-select">
                    <option value="">{{ i18n.pick('Wybierz znajomego', 'Pick a friend') }}</option>
                    @for (friend of friends(); track friend.userId) {
                      <option [value]="friend.userId">{{ friend.userName }}</option>
                    }
                  </select>
                  <button type="button" class="btn-primary btn-sm" [disabled]="!transferTo() || busy()" (click)="confirmTransfer(guest)">
                    {{ transferMode() === 'invite' ? i18n.pick('Wyślij', 'Send') : i18n.pick('Przekaż', 'Transfer') }}
                  </button>
                  <button type="button" class="btn-secondary btn-sm" (click)="transferMode.set(null)">
                    {{ i18n.pick('Wróć', 'Back') }}
                  </button>
                  <button type="button" class="btn-secondary btn-sm" (click)="cancelTransfer()">
                    {{ i18n.pick('Anuluj', 'Cancel') }}
                  </button>
                </div>
              }
            </div>
          }
        </li>
      </ng-template>

      @if (!unlimited() && managedGuestsCount() >= maxManagedGuests()) {
        <p class="limit-hint">
          {{ i18n.pick('Osiągnięto limit zarządzanych gości (' + maxManagedGuests() + '). Przekaż opiekę nad częścią gości lub przejdź na PRO.',
                       'Managed guests limit reached (' + maxManagedGuests() + '). Transfer some guests or upgrade to PRO.') }}
        </p>
      }
    </section>
  `,
  styles: [`
    .card-header { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
    .guest-search-bar { margin-top: 0.65rem; }
    .guest-search-input { width: 100%; }
    .guest-list { list-style: none; padding: 0; margin: 0.75rem 0 0; display: flex; flex-direction: column; }
    .guest-row { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.6rem 0.25rem; border-bottom: 1px solid var(--border-color, rgba(0, 0, 0, 0.08)); }
    .guest-row:last-child { border-bottom: none; }
    .guest-main-line { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; min-width: 0; }
    .guest-info { display: flex; flex-direction: column; gap: 0.1rem; min-width: 0; flex: 1 1 auto; }
    .guest-name-line { display: flex; align-items: center; flex-wrap: wrap; gap: 0.35rem; min-width: 0; }
    .guest-name-line strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .guest-matches { font-size: 0.76rem; }
    .guest-actions { display: inline-flex; align-items: center; gap: 0.35rem; flex-shrink: 0; }
    .guest-action-btn {
      display: inline-flex; align-items: center; gap: 4px; padding: 5px 8px;
      border-radius: 8px; border: 1px solid var(--border-color, rgba(0, 0, 0, 0.12));
      background: var(--surface-bg, rgba(0, 0, 0, 0.04)); color: var(--text-dark, inherit);
      font-size: 0.72rem; font-weight: 700; white-space: nowrap; cursor: pointer;
    }
    .guest-action-btn--claim {
      background: var(--beer-gold-soft, rgba(245, 158, 11, 0.14));
      border-color: rgba(217, 119, 6, 0.32);
    }
    @media (max-width: 390px) {
      .guest-action-btn { padding: 4px 6px; font-size: 0.69rem; }
    }
    .guest-transfer-bar { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.6rem; border-radius: 8px; background: var(--surface-bg, rgba(0, 0, 0, 0.03)); }
    .transfer-choice-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.45rem; }
    .transfer-choice-btn {
      display: flex; flex-direction: column; align-items: flex-start; gap: 0.2rem; text-align: left;
      padding: 0.55rem 0.65rem; border-radius: 8px; border: 1px solid var(--border-color, rgba(0, 0, 0, 0.12));
      background: var(--card-bg, #fff); color: var(--text-dark, inherit); cursor: pointer;
    }
    .transfer-choice-btn strong { font-size: 0.8rem; }
    .transfer-choice-btn small { font-size: 0.72rem; color: var(--text-muted); line-height: 1.3; }
    .transfer-choice-btn--claim { border-color: rgba(217, 119, 6, 0.4); background: var(--beer-gold-soft, rgba(245, 158, 11, 0.1)); }
    .transfer-hint { font-size: 0.76rem; color: var(--text-muted); }
    .transfer-controls { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; }
    .guest-select { min-width: 160px; flex: 1 1 160px; padding: 0.35rem; }
    .btn-sm { padding: 0.3rem 0.6rem; font-size: 0.85rem; }
    .limit-badge { font-size: 0.85rem; padding: 0.2rem 0.6rem; border-radius: 999px; background: rgba(255,255,255,0.08); font-variant-numeric: tabular-nums; }
    .limit-badge.limit-reached { background: rgba(255,80,80,0.2); color: #ff8080; }
    .inherited-subsection { margin-top: 1rem; padding-top: 0.75rem; border-top: 1px dashed var(--border-color, rgba(255,255,255,0.12)); }
    .inherited-heading { margin: 0; font-size: 0.9rem; display: flex; align-items: center; flex-wrap: wrap; gap: 0.45rem; }
    .inherited-badge { font-size: 0.72rem; font-weight: 700; padding: 0.15rem 0.5rem; border-radius: 999px; background: rgba(59,130,246,0.15); color: #60a5fa; }
    .limit-hint { margin-top: 0.75rem; font-size: 0.85rem; color: #ffb366; }
    .guest-pager { display: flex; align-items: center; justify-content: center; gap: 0.5rem; margin-top: 0.65rem; padding-top: 0.55rem; border-top: 1px dashed var(--border-color, rgba(255,255,255,0.12)); }
    .guest-page-info { font-size: 0.8rem; opacity: 0.75; font-variant-numeric: tabular-nums; }
    .muted { opacity: 0.7; }
  `],
})
export class GuestManagementComponent implements OnInit {
  readonly i18n = inject(I18nService);
  private readonly claims = inject(PlayerClaimService);
  private readonly friendService = inject(FriendService);
  private readonly toast = inject(ToastService);

  readonly guests = signal<ManagedGuest[]>([]);
  readonly maxManagedGuests = signal(10);
  readonly managedGuestsCount = signal(0);
  readonly inheritedGuestsCount = signal(0);
  readonly unlimited = signal(false);
  readonly friends = signal<FriendUserSummary[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly transferId = signal<string | null>(null);
  readonly transferTo = signal('');
  readonly transferMode = signal<'transfer' | 'invite' | null>(null);
  readonly pageSize = 8;
  readonly searchQuery = signal('');
  readonly regularPage = signal(1);
  readonly inheritedPage = signal(1);

  readonly showSearch = computed(() => this.guests().length > 8);
  readonly filteredGuests = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return q ? this.guests().filter((g) => g.alias.toLowerCase().includes(q)) : this.guests();
  });
  readonly regularGuests = computed(() => this.filteredGuests().filter((g) => !g.inheritedGuest));
  readonly inheritedGuests = computed(() => this.filteredGuests().filter((g) => !!g.inheritedGuest));
  readonly regularTotalPages = computed(() => Math.max(1, Math.ceil(this.regularGuests().length / this.pageSize)));
  readonly inheritedTotalPages = computed(() => Math.max(1, Math.ceil(this.inheritedGuests().length / this.pageSize)));
  readonly pagedRegularGuests = computed(() => {
    const p = Math.min(this.regularPage(), this.regularTotalPages());
    return this.regularGuests().slice((p - 1) * this.pageSize, p * this.pageSize);
  });
  readonly pagedInheritedGuests = computed(() => {
    const p = Math.min(this.inheritedPage(), this.inheritedTotalPages());
    return this.inheritedGuests().slice((p - 1) * this.pageSize, p * this.pageSize);
  });

  onSearchChange(query: string): void {
    this.searchQuery.set(query);
    this.regularPage.set(1);
    this.inheritedPage.set(1);
  }

  ngOnInit(): void {
    this.claims.getManagedGuestsOverview().subscribe({
      next: (res) => {
        this.guests.set(res.guests);
        this.maxManagedGuests.set(res.maxManagedGuests);
        this.managedGuestsCount.set(res.managedGuestsCount);
        this.inheritedGuestsCount.set(res.inheritedGuestsCount);
        this.unlimited.set(res.unlimited);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    this.friendService.getOverview().subscribe({
      next: (ov) => this.friends.set(ov.friends),
    });
  }

  matchesLabel(count: number): string {
    if (this.i18n.lang() === 'en') {
      return count === 1 ? '1 match' : `${count} matches`;
    }
    if (count === 1) return '1 mecz';
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return `${count} mecze`;
    }
    return `${count} meczów`;
  }

  openTransferMenu(guest: ManagedGuest): void {
    this.transferTo.set('');
    this.transferMode.set(null);
    this.transferId.set(guest.id);
  }

  selectTransferMode(mode: 'transfer' | 'invite'): void {
    this.transferTo.set('');
    this.transferMode.set(mode);
  }

  cancelTransfer(): void {
    this.transferId.set(null);
    this.transferMode.set(null);
    this.transferTo.set('');
  }

  confirmTransfer(guest: ManagedGuest): void {
    const to = this.transferTo();
    if (!to) return;
    if (this.transferMode() === 'invite') {
      this.sendInvite(guest, to);
      return;
    }
    this.doTransfer(guest, to);
  }

  private sendInvite(guest: ManagedGuest, friendUserId: string): void {
    this.busy.set(true);
    this.claims.pushClaim(guest.id, friendUserId).subscribe({
      next: () => {
        this.busy.set(false);
        this.transferId.set(null);
        this.toast.show(this.i18n.pick('Zaproszenie wysłane (ważne 7 dni)', 'Invitation sent (valid for 7 days)'), 'success');
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.show(err?.error?.message ?? this.i18n.pick('Nie udało się wysłać zaproszenia', 'Failed to send invitation'), 'error');
      },
    });
  }

  private doTransfer(guest: ManagedGuest, to: string): void {
    this.busy.set(true);
    this.claims.transferManagement(guest.id, to).subscribe({
      next: () => {
        this.guests.update((list) => list.filter((g) => g.id !== guest.id));
        if (guest.inheritedGuest) {
          this.inheritedGuestsCount.update((c) => Math.max(0, c - 1));
        } else {
          this.managedGuestsCount.update((c) => Math.max(0, c - 1));
        }
        this.transferId.set(null);
        this.busy.set(false);
        this.toast.show(this.i18n.pick('Opieka przekazana', 'Management transferred'), 'success');
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.show(err?.error?.message ?? this.i18n.pick('Nie udało się przekazać', 'Transfer failed'), 'error');
      },
    });
  }
}
