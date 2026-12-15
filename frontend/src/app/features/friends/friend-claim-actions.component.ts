import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import { PlayerClaimService } from '../../core/services/player-claim.service';
import { ToastService } from '../../core/services/toast.service';
import { ManagedGuest } from '../../core/models/player-claim.model';

/** Skróty przekazywania profilu przy znajomym: Przekaż profil (PUSH) i Przejmij profil (PULL). */
@Component({
  selector: 'app-friend-claim-actions',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="fca">
      <div class="fca-buttons">
        <button type="button" class="btn btn--secondary btn--sm" [class.is-open]="mode() === 'push'" (click)="toggle('push')">
          🤝 {{ i18n.pick('Przekaż profil', 'Transfer profile') }}
        </button>
        <button type="button" class="btn btn--secondary btn--sm" [class.is-open]="mode() === 'pull'" (click)="toggle('pull')">
          🙋 {{ i18n.pick('Przejmij profil od znajomego', 'Claim friend’s guest') }}
        </button>
      </div>

      @if (mode() !== null) {
        <div class="fca-panel">
          <p class="fca-explain">
            {{
              mode() === 'push'
                ? i18n.pick(
                    'Przekaż profil = wybrany gość stanie się stałym profilem gracza tego znajomego. Uwaga: operacja jest jednorazowa i możliwa tylko, gdy znajomy nie rozegrał jeszcze żadnego meczu na swoim koncie.',
                    'Transfer profile = selected guest becomes this friend’s permanent player profile. Note: this is a one-time action and requires an account with no matches played.'
                  )
                : i18n.pick(
                    'Jeśli wcześniej grałeś jako gość pod opieką znajomego, poproś o przejęcie jego profilu na swoje konto. Uwaga: operacja jest jednorazowa i możliwa tylko, gdy nie rozegrałeś jeszcze żadnego meczu na swoim koncie.',
                    'If you played earlier as a guest managed by this friend, request to link that profile to your account. Note: this is a one-time action and requires an account with no matches played.'
                  )
            }}
          </p>

          @if (loading()) {
            <p class="fca-muted">{{ i18n.pick('Ładowanie…', 'Loading…') }}</p>
          } @else if (guests().length === 0) {
            <p class="fca-muted">
              {{ mode() === 'push'
                ? i18n.pick('Nie zarządzasz żadnym gościem.', 'You do not manage any guests.')
                : i18n.pick('Znajomy nie ma gości pod opieką.', 'This friend has no managed guests.') }}
            </p>
          } @else {
            @if (guests().length > pageSize) {
              <input
                type="search"
                class="spoda-control fca-search"
                [ngModel]="searchQuery()"
                (ngModelChange)="onSearchChange($event)"
                [placeholder]="i18n.pick('Szukaj gościa po nazwie…', 'Search guest by name…')"
              />
            }

            @if (filteredGuests().length === 0) {
              <p class="fca-muted">{{ i18n.pick('Brak gości pasujących do wyszukiwania.', 'No matching guests.') }}</p>
            } @else {
              <ul class="fca-list">
                @for (g of pagedGuests(); track g.id) {
                  <li>
                    <div class="fca-row">
                      <span class="fca-guest-name">{{ g.alias }} <small>({{ g.matchesCount }} {{ i18n.pick('m.', 'm.') }})</small></span>
                      @if (mode() === 'push') {
                        <button type="button" class="btn btn--primary btn--sm" [disabled]="busy()" (click)="sendPush(g)">
                          {{ i18n.pick('Przekaż profil', 'Transfer profile') }}
                        </button>
                      } @else {
                        <button type="button" class="btn btn--primary btn--sm" [disabled]="busy()" (click)="startPull(g)">
                          {{ i18n.pick('To ja – przejmij', 'That is me – claim') }}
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

              @if (totalPages() > 1) {
                <div class="fca-pager">
                  <button type="button" class="btn btn--secondary btn--sm" [disabled]="page() <= 1" (click)="page.set(page() - 1)">←</button>
                  <span class="fca-page-info">{{ page() }} / {{ totalPages() }} ({{ filteredGuests().length }})</span>
                  <button type="button" class="btn btn--secondary btn--sm" [disabled]="page() >= totalPages()" (click)="page.set(page() + 1)">→</button>
                </div>
              }
            }
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .fca { margin-top: 6px; display: flex; flex-direction: column; gap: 6px; }
    .fca-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
    .fca-buttons .is-open { border-color: var(--beer-gold); }
    .fca-panel { display: flex; flex-direction: column; gap: 8px; padding: 8px 10px; border-radius: 10px; background: var(--card-bg); border: 1px solid var(--border-color); }
    .fca-explain { margin: 0; font-size: 0.78rem; color: var(--text-muted); line-height: 1.35; }
    .fca-search { width: 100%; font-size: 0.84rem; padding: 6px 10px; }
    .fca-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .fca-list li { display: flex; flex-direction: column; gap: 6px; }
    .fca-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .fca-guest-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.86rem; font-weight: 600; }
    .fca-pager { display: flex; align-items: center; justify-content: center; gap: 8px; padding-top: 4px; border-top: 1px dashed var(--border-color); }
    .fca-page-info { font-size: 0.78rem; color: var(--text-muted); font-variant-numeric: tabular-nums; }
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

  readonly pageSize = 6;
  readonly mode = signal<'push' | 'pull' | null>(null);
  readonly guests = signal<ManagedGuest[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly searchQuery = signal('');
  readonly page = signal(1);
  readonly pendingPullGuest = signal<ManagedGuest | null>(null);
  readonly pullNameChoice = signal<'guest' | 'claimant'>('guest');

  readonly filteredGuests = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return q ? this.guests().filter((g) => g.alias.toLowerCase().includes(q)) : this.guests();
  });
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredGuests().length / this.pageSize)));
  readonly pagedGuests = computed(() => {
    const p = Math.min(this.page(), this.totalPages());
    const start = (p - 1) * this.pageSize;
    return this.filteredGuests().slice(start, start + this.pageSize);
  });

  onSearchChange(val: string): void {
    this.searchQuery.set(val);
    this.page.set(1);
  }

  toggle(next: 'push' | 'pull'): void {
    if (this.mode() === next) {
      this.mode.set(null);
      this.pendingPullGuest.set(null);
      return;
    }
    this.mode.set(next);
    this.pendingPullGuest.set(null);
    this.searchQuery.set('');
    this.page.set(1);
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
