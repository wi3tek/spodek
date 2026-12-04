import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18nService } from '../../core/services/i18n.service';
import { PlayerClaimService } from '../../core/services/player-claim.service';
import { ToastService } from '../../core/services/toast.service';
import { ManagedGuest } from '../../core/models/player-claim.model';

/** Skróty claimu przy znajomym: PUSH (mój gość -> znajomy) i PULL (gość znajomego -> ja). */
@Component({
  selector: 'app-friend-claim-actions',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="fca">
      <div class="fca-buttons">
        <button type="button" class="btn btn--secondary btn--sm" (click)="toggle('push')">
          🧍 {{ i18n.pick('Przypisz mojego gościa', 'Assign my guest') }}
        </button>
        <button type="button" class="btn btn--secondary btn--sm" (click)="toggle('pull')">
          🙋 {{ i18n.pick('Goście znajomego', 'Guests of friend') }}
        </button>
      </div>

      @if (mode() !== null) {
        @if (loading()) {
          <p class="fca-muted">{{ i18n.pick('Ładowanie…', 'Loading…') }}</p>
        } @else if (guests().length === 0) {
          <p class="fca-muted">
            {{ mode() === 'push'
              ? i18n.pick('Nie zarządzasz żadnym gościem.', 'You do not manage any guests.')
              : i18n.pick('Znajomy nie ma gości pod opieką.', 'This friend has no managed guests.') }}
          </p>
        } @else {
          <ul class="fca-list">
            @for (g of guests(); track g.id) {
              <li>
                <span>{{ g.alias || g.name }} <small>({{ g.matchesCount }} {{ i18n.pick('meczów', 'matches') }})</small></span>
                <button type="button" class="btn btn--primary btn--sm" [disabled]="busy()" (click)="send(g)">
                  {{ mode() === 'push' ? i18n.pick('Zaproś do przejęcia', 'Invite to claim') : i18n.pick('To ja – poproś o przejęcie', 'That is me – request claim') }}
                </button>
              </li>
            }
          </ul>
        }
      }
    </div>
  `,
  styles: [`
    .fca { margin-top: 8px; display: flex; flex-direction: column; gap: 8px; }
    .fca-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
    .fca-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .fca-list li { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .fca-muted { margin: 0; font-size: .85rem; opacity: .7; }
  `],
})
export class FriendClaimActionsComponent {
  readonly i18n = inject(I18nService);
  private readonly claims = inject(PlayerClaimService);
  private readonly toast = inject(ToastService);

  readonly friendUserId = input.required<string>();

  readonly mode = signal<'push' | 'pull' | null>(null);
  readonly guests = signal<ManagedGuest[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);

  toggle(next: 'push' | 'pull'): void {
    if (this.mode() === next) {
      this.mode.set(null);
      return;
    }
    this.mode.set(next);
    this.guests.set([]);
    this.loading.set(true);
    const source = next === 'push' ? this.claims.getManagedGuests() : this.claims.getFriendGuests(this.friendUserId());
    source.subscribe({
      next: (list) => { this.guests.set(list); this.loading.set(false); },
      error: (err) => {
        this.loading.set(false);
        this.toast.show(err?.error?.message ?? this.i18n.pick('Nie udało się pobrać gości', 'Failed to load guests'), 'error');
      },
    });
  }

  send(guest: ManagedGuest): void {
    this.busy.set(true);
    const request = this.mode() === 'push'
      ? this.claims.pushClaim(guest.id, this.friendUserId())
      : this.claims.pullClaim(guest.id);
    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.mode.set(null);
        this.toast.show(this.i18n.pick('Prośba wysłana (ważna 7 dni)', 'Request sent (valid for 7 days)'), 'success');
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.show(err?.error?.message ?? this.i18n.pick('Nie udało się wysłać prośby', 'Failed to send request'), 'error');
      },
    });
  }
}
