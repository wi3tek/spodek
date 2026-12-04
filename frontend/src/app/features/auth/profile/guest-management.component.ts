import { Component, OnInit, inject, input, signal } from '@angular/core';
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
        @if (!unlimited()) {
          <span class="limit-badge" [class.limit-reached]="guests().length >= limit">
            {{ guests().length }}/{{ limit }}
          </span>
        }
      </div>

      @if (loading()) {
        <p class="muted">{{ i18n.pick('Ładowanie…', 'Loading…') }}</p>
      } @else if (guests().length === 0) {
        <p class="muted">{{ i18n.pick('Nie zarządzasz jeszcze żadnym gościem.', 'You do not manage any guests yet.') }}</p>
      } @else {
        <ul class="guest-list">
          @for (guest of guests(); track guest.id) {
            <li class="guest-row">
              <div class="guest-info">
                <strong>{{ guest.alias || guest.name }}</strong>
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
          }
        </ul>
      }

      @if (!unlimited() && guests().length >= limit) {
        <p class="limit-hint">
          {{ i18n.pick('Limit planu FREE osiągnięty. Przekaż opiekę nad częścią gości lub przejdź na PRO.',
                       'FREE plan limit reached. Transfer some guests or upgrade to PRO.') }}
        </p>
      }
    </section>
  `,
  styles: [`
    .card-header { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
    .guest-list { list-style: none; padding: 0; margin: 0.75rem 0 0; display: flex; flex-direction: column; gap: 0.5rem; }
    .guest-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.5rem; }
    .guest-info { display: flex; flex-direction: column; }
    .guest-actions { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; }
    .guest-select { min-width: 160px; padding: 0.35rem; }
    .btn-sm { padding: 0.3rem 0.6rem; font-size: 0.85rem; }
    .limit-badge { font-size: 0.85rem; padding: 0.2rem 0.6rem; border-radius: 999px; background: rgba(255,255,255,0.08); }
    .limit-badge.limit-reached { background: rgba(255,80,80,0.2); color: #ff8080; }
    .limit-hint { margin-top: 0.75rem; font-size: 0.85rem; color: #ffb366; }
    .muted { opacity: 0.7; }
  `],
})
export class GuestManagementComponent implements OnInit {
  readonly i18n = inject(I18nService);
  private readonly claims = inject(PlayerClaimService);
  private readonly friendService = inject(FriendService);
  private readonly toast = inject(ToastService);

  readonly limit = 10;
  readonly guests = signal<ManagedGuest[]>([]);
  readonly friends = signal<FriendUserSummary[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly transferId = signal<string | null>(null);
  readonly transferTo = signal('');
  readonly transferMode = signal<'transfer' | 'invite'>('transfer');
  readonly unlimited = input(false);

  ngOnInit(): void {
    this.claims.getManagedGuests().subscribe({
      next: (list) => { this.guests.set(list); this.loading.set(false); },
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
