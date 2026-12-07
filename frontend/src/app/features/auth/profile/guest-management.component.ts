import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FriendService, FriendUserSummary } from '../../../core/services/friend.service';
import { PlayerClaimService } from '../../../core/services/player-claim.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/services/i18n.service';
import { ManagedGuest } from '../../../core/models/player-claim.model';

@Component({
  selector: 'app-guest-management',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="card guest-management-card">
      <div class="card-header">
        <h2>🧍 {{ i18n.pick('Moi goście', 'My guests') }}</h2>
        @if (unlimited()) {
          <span class="limit-badge">{{ i18n.pick('Bez limitu', 'Unlimited') }}</span>
        } @else {
          <span class="limit-badge" [class.limit-reached]="managedGuestsCount() >= maxManagedGuests()">
            {{ managedGuestsCount() }}/{{ maxManagedGuests() }}
          </span>
        }
      </div>

      @if (loading()) {
        <p class="muted">{{ i18n.pick('Ładowanie…', 'Loading…') }}</p>
      } @else if (guests().length === 0) {
        <p class="muted">{{ i18n.pick('Nie zarządzasz jeszcze żadnym gościem.', 'You do not manage any guests yet.') }}</p>
      } @else {
        @if (regularGuests().length > 0) {
          <ul class="guest-list">
            @for (guest of regularGuests(); track guest.id) {
              <ng-container *ngTemplateOutlet="guestRowTpl; context: { $implicit: guest }" />
            }
          </ul>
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
              @for (guest of inheritedGuests(); track guest.id) {
                <ng-container *ngTemplateOutlet="guestRowTpl; context: { $implicit: guest }" />
              }
            </ul>
          </div>
        }
      }

      <ng-template #guestRowTpl let-guest>
        <li class="guest-row">
          <div class="guest-info">
            <div class="guest-name-line">
              <strong>{{ guest.alias }}</strong>
              @if (guest.inheritedGuest) {
                <span class="inherited-badge">{{ i18n.pick('Odziedziczony (nie zużywa limitu)', 'Inherited (excluded from limit)') }}</span>
              }
            </div>
            <span class="muted">{{ guest.matchesCount }} {{ i18n.pick('meczów', 'matches') }}</span>
          </div>
          <div class="guest-actions">
            @if (transferId() === guest.id) {
              <select [ngModel]="transferTo()" (ngModelChange)="transferTo.set($event)" class="guest-select">
                <option value="">{{ i18n.pick('Wybierz znajomego', 'Pick a friend') }}</option>
                @for (friend of friends(); track friend.userId) {
                  <option [value]="friend.userId">{{ friend.userName }}</option>
                }
              </select>
              <button type="button" class="btn-primary btn-sm" [disabled]="!transferTo() || busy()" (click)="confirmTransfer(guest)">
                {{ transferMode() === 'invite' ? i18n.pick('Zaproś', 'Invite') : i18n.pick('Przekaż', 'Transfer') }}
              </button>
              <button type="button" class="btn-secondary btn-sm" (click)="transferId.set(null)">
                {{ i18n.pick('Anuluj', 'Cancel') }}
              </button>
            } @else {
              <button type="button" class="btn-secondary btn-sm" (click)="startTransfer(guest, 'invite')">
                {{ i18n.pick('Zaproś do przejęcia', 'Invite to claim') }}
              </button>
              <button type="button" class="btn-secondary btn-sm" (click)="startTransfer(guest, 'transfer')">
                {{ i18n.pick('Przekaż opiekę', 'Transfer management') }}
              </button>
            }
          </div>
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
    .guest-list { list-style: none; padding: 0; margin: 0.75rem 0 0; display: flex; flex-direction: column; gap: 0.5rem; }
    .guest-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.5rem; }
    .guest-info { display: flex; flex-direction: column; gap: 0.15rem; }
    .guest-name-line { display: flex; align-items: center; flex-wrap: wrap; gap: 0.4rem; }
    .guest-actions { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; }
    .guest-select { min-width: 160px; padding: 0.35rem; }
    .btn-sm { padding: 0.3rem 0.6rem; font-size: 0.85rem; }
    .limit-badge { font-size: 0.85rem; padding: 0.2rem 0.6rem; border-radius: 999px; background: rgba(255,255,255,0.08); font-variant-numeric: tabular-nums; }
    .limit-badge.limit-reached { background: rgba(255,80,80,0.2); color: #ff8080; }
    .inherited-subsection { margin-top: 1rem; padding-top: 0.75rem; border-top: 1px dashed var(--border-color, rgba(255,255,255,0.12)); }
    .inherited-heading { margin: 0; font-size: 0.9rem; display: flex; align-items: center; flex-wrap: wrap; gap: 0.45rem; }
    .inherited-badge { font-size: 0.72rem; font-weight: 700; padding: 0.15rem 0.5rem; border-radius: 999px; background: rgba(59,130,246,0.15); color: #60a5fa; }
    .limit-hint { margin-top: 0.75rem; font-size: 0.85rem; color: #ffb366; }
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
  readonly transferMode = signal<'transfer' | 'invite'>('transfer');

  readonly regularGuests = computed(() => this.guests().filter((g) => !g.inheritedGuest));
  readonly inheritedGuests = computed(() => this.guests().filter((g) => !!g.inheritedGuest));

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

  startTransfer(guest: ManagedGuest, mode: 'transfer' | 'invite'): void {
    this.transferTo.set('');
    this.transferMode.set(mode);
    this.transferId.set(guest.id);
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
