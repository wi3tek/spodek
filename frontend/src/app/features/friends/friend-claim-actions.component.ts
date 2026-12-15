import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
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
                <div class="fca-row">
                  <span>{{ g.alias }} <small>({{ g.matchesCount }} {{ i18n.pick('meczów', 'matches') }})</small></span>
                  @if (mode() === 'push') {
                    <button type="button" class="btn btn--primary btn--sm" [disabled]="busy()" (click)="sendPush(g)">
                      {{ i18n.pick('Zaproś do przejęcia', 'Invite to claim') }}
                    </button>
                  } @else {
                    <button type="button" class="btn btn--primary btn--sm" [disabled]="busy()" (click)="startPull(g)">
                      {{ i18n.pick('To ja – poproś o przejęcie', 'That is me – request claim') }}
                    </button>
                  }
                </div>
                @if (mode() === 'pull' && pendingPullGuest()?.id === g.id) {
                  <div class="fca-pull-choice">
                    <label class="fca-radio">
                      <input
                        type="radio"
                        name="pullAliasChoice"
                        value="guest"
                        [checked]="pullNameChoice() === 'guest'"
                        (change)="pullNameChoice.set('guest')"
                      />
                      <span>
                        {{ i18n.pick('Przejmij nazwę gościa (zalecane):', 'Keep guest name (recommended):') }}
                        <strong>{{ g.alias }}</strong>
                      </span>
                    </label>
                    <label class="fca-radio">
                      <input
                        type="radio"
                        name="pullAliasChoice"
                        value="claimant"
                        [checked]="pullNameChoice() === 'claimant'"
                        (change)="pullNameChoice.set('claimant')"
                      />
                      <span>
                        {{ i18n.pick('Zostań przy mojej obecnej nazwie:', 'Keep my current name:') }}
                        <strong>{{ auth.userName() }}</strong>
                      </span>
                    </label>
                    <div class="fca-pull-actions">
                      <button type="button" class="btn btn--secondary btn--sm" [disabled]="busy()" (click)="pendingPullGuest.set(null)">
                        {{ i18n.t('common.cancel') }}
                      </button>
                      <button type="button" class="btn btn--primary btn--sm" [disabled]="busy()" (click)="confirmPull(g)">
                        {{ i18n.pick('Wyślij prośbę', 'Send request') }}
                      </button>
                    </div>
                  </div>
                }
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
    .fca-list li { display: flex; flex-direction: column; gap: 6px; }
    .fca-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .fca-pull-choice { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border-radius: 8px; background: var(--surface-bg); border: 1px solid var(--border-color); font-size: .82rem; }
    .fca-radio { display: flex; align-items: center; gap: 6px; cursor: pointer; }
    .fca-pull-actions { display: flex; justify-content: flex-end; gap: 6px; }
    .fca-muted { margin: 0; font-size: .85rem; opacity: .7; }
  `],
})
export class FriendClaimActionsComponent {
  readonly i18n = inject(I18nService);
  readonly auth = inject(AuthService);
  private readonly claims = inject(PlayerClaimService);
  private readonly toast = inject(ToastService);

  readonly friendUserId = input.required<string>();

  readonly mode = signal<'push' | 'pull' | null>(null);
  readonly guests = signal<ManagedGuest[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly pendingPullGuest = signal<ManagedGuest | null>(null);
  readonly pullNameChoice = signal<'guest' | 'claimant'>('guest');

  toggle(next: 'push' | 'pull'): void {
    if (this.mode() === next) {
      this.mode.set(null);
      this.pendingPullGuest.set(null);
      return;
    }
    this.mode.set(next);
    this.pendingPullGuest.set(null);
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

  sendPush(guest: ManagedGuest): void {
    this.submit(this.claims.pushClaim(guest.id, this.friendUserId()));
  }

  startPull(guest: ManagedGuest): void {
    this.pullNameChoice.set('guest');
    this.pendingPullGuest.set(guest);
  }

  confirmPull(guest: ManagedGuest): void {
    const chosenAlias = this.pullNameChoice() === 'claimant'
      ? (this.auth.userName() || guest.alias)
      : guest.alias;
    this.submit(this.claims.pullClaim(guest.id, chosenAlias));
  }

  private submit(request: ReturnType<PlayerClaimService['pullClaim']>): void {
    this.busy.set(true);
    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.pendingPullGuest.set(null);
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
