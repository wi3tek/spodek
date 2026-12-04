import { Component, HostListener, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { I18nService } from '../../../core/services/i18n.service';
import { PlayerClaimService } from '../../../core/services/player-claim.service';
import { ToastService } from '../../../core/services/toast.service';
import { PlayerClaim } from '../../../core/models/player-claim.model';

@Component({
  selector: 'app-claim-dialog',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="cd-overlay" role="dialog" aria-modal="true" (click)="close()">
      <div class="cd-card animate-in" (click)="$event.stopPropagation()">
        <div class="cd-head">
          <h3>
            @if (blocked()) {
              {{ i18n.pick('Wspólne mecze – wybierz rozwiązanie', 'Shared matches – choose a resolution') }}
            } @else {
              {{ i18n.pick('Przejęcie profilu', 'Profile claim') }}: {{ current().playerAlias }}
            }
          </h3>
          <button type="button" class="btn btn--icon" aria-label="Zamknij" (click)="close()">✕</button>
        </div>

        <p class="cd-meta">
          {{ i18n.pick('Opiekun', 'Manager') }}: <strong>{{ current().managerName }}</strong> ·
          {{ i18n.pick('Przejmujący', 'Claimant') }}: <strong>{{ current().claimantName }}</strong>
        </p>

        @if (blocked()) {
          <div class="cd-warning">
            {{ i18n.pick(
              'Profil gościa i dotychczasowy profil przejmującego wystąpili razem w tym samym meczu – nie można ich scalić, bo zniekształciłoby to historię i ELO.',
              'The guest profile and the current profile of the claimant played in the same match – they cannot be merged without corrupting history and ELO.') }}
          </div>
          <ul class="cd-options">
            <li>
              <strong>{{ i18n.pick('Zamień profile', 'Swap profiles') }}</strong> –
              {{ i18n.pick(
                'profil gościa staje się profilem konta, a dotychczasowy profil konta zostaje gościem pod opieką właściciela konta.',
                'the guest profile becomes the account profile, and the current account profile turns into a guest managed by the account owner.') }}
            </li>
            <li>
              <strong>{{ i18n.pick('Odrzuć', 'Reject') }}</strong> –
              {{ i18n.pick('nic się nie zmienia, prośba zostaje zamknięta.', 'nothing changes, the request is closed.') }}
            </li>
          </ul>
        } @else {
          <div class="cd-warning cd-warning--danger" role="alert">
            ⚠️ {{ i18n.pick(
              'Uwaga: scalenie profili jest NIEODWRACALNE. Historia meczów, statystyki i ELO zostaną połączone w jeden profil, a profil gościa zostanie usunięty. Nie da się tego cofnąć (7-dniowe cofnięcie działa tylko przy zwykłym przypisaniu bez scalania).',
              'Warning: merging profiles is IRREVERSIBLE. Match history, stats and ELO will be combined into one profile and the guest profile will be deleted. This cannot be undone (the 7-day undo only works for a plain link without a merge).') }}
          </div>

          @if (iAmClaimant() && aliasConflict()) {
            <label class="cd-field">
              <span>{{ i18n.pick('Ten alias jest już zajęty – wybierz nowy:', 'This alias is taken – choose a new one:') }}</span>
              <input type="text" maxlength="40" [ngModel]="alias()" (ngModelChange)="alias.set($event)" />
              <small>{{ i18n.pick('W dotychczasowych ligach nadal będziesz widoczny pod starym aliasem.', 'In existing leagues you will still appear under the old alias.') }}</small>
            </label>
          }

          @if (canAccept()) {
            <label class="cd-confirm">
              <input type="checkbox" [ngModel]="understood()" (ngModelChange)="understood.set($event)" />
              {{ i18n.pick('Rozumiem, że tej operacji nie można cofnąć.', 'I understand this cannot be undone.') }}
            </label>
          }
        }

        @if (error()) {
          <div class="err-box">{{ error() }}</div>
        }

        <div class="cd-actions">
          <button type="button" class="btn btn--secondary" [disabled]="busy()" (click)="close()">
            {{ i18n.pick('Zamknij', 'Close') }}
          </button>
          @if (canReject()) {
            <button type="button" class="btn btn--danger" [disabled]="busy()" (click)="reject()">
              {{ i18n.pick('Odrzuć', 'Reject') }}
            </button>
          }
          @if (blocked() && iAmClaimant()) {
            <button type="button" class="btn btn--primary" [disabled]="busy()" (click)="swap()">
              {{ i18n.pick('Zamień profile', 'Swap profiles') }}
            </button>
          } @else if (canAccept()) {
            <button type="button" class="btn btn--primary" [disabled]="busy() || !understood()" (click)="accept()">
              {{ i18n.pick('Zaakceptuj i przejmij', 'Accept and claim') }}
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    .cd-overlay { position: fixed; inset: 0; background: rgba(15,10,6,.58); backdrop-filter: blur(4px); z-index: 12000; display: flex; align-items: center; justify-content: center; padding: 16px; }
    .cd-card { width: min(520px, 100%); max-height: 90vh; overflow: auto; background: var(--card-bg); color: var(--text-dark); border: 1px solid var(--border-color); border-radius: var(--radius-lg); box-shadow: var(--shadow-lg); padding: 20px; }
    .cd-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
    .cd-head h3 { margin: 0; font-size: 1.05rem; color: var(--heading-color); }
    .cd-meta { margin: 0 0 12px; font-size: .85rem; color: var(--text-muted); }
    .cd-warning { padding: 10px 12px; border-radius: 8px; background: rgba(255,170,60,.15); font-size: .88rem; line-height: 1.5; margin-bottom: 12px; }
    .cd-warning--danger { background: rgba(255,80,80,.15); border: 1px solid rgba(255,80,80,.4); }
    .cd-options { margin: 0 0 12px; padding-left: 18px; font-size: .88rem; line-height: 1.5; }
    .cd-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; font-size: .88rem; }
    .cd-field input { padding: 8px; }
    .cd-confirm { display: flex; gap: 8px; align-items: center; font-size: .88rem; margin-bottom: 12px; }
    .cd-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; }
  `],
})
export class ClaimDialogComponent {
  readonly i18n = inject(I18nService);
  private readonly claims = inject(PlayerClaimService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly claim = input.required<PlayerClaim>();
  readonly closed = output<boolean>();

  private readonly updated = signal<PlayerClaim | null>(null);
  readonly current = computed(() => this.updated() ?? this.claim());
  readonly busy = signal(false);
  readonly error = signal('');
  readonly understood = signal(false);
  readonly aliasConflict = signal(false);
  readonly alias = signal('');
  private changed = false;

  readonly blocked = computed(() => this.current().status === 'BLOCKED');
  readonly iAmClaimant = computed(() => this.current().claimantUserId === this.auth.userId());
  readonly canAccept = computed(() => {
    const c = this.current();
    if (c.status !== 'PENDING' && c.status !== 'MERGING') return false;
    const receiver = c.direction === 'PUSH' ? c.claimantUserId : c.managerUserId;
    return receiver === this.auth.userId();
  });
  readonly canReject = computed(() => this.canAccept() || (this.blocked() && this.iAmClaimant()));

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  close(): void {
    this.closed.emit(this.changed);
  }

  accept(): void {
    this.run(this.claims.acceptClaim(this.current().id, this.alias().trim() || undefined));
  }

  swap(): void {
    this.run(this.claims.swapClaim(this.current().id));
  }

  reject(): void {
    this.run(this.claims.rejectClaim(this.current().id));
  }

  private run(request: Observable<PlayerClaim>): void {
    this.busy.set(true);
    this.error.set('');
    request.subscribe({
      next: (res) => {
        this.busy.set(false);
        this.changed = true;
        this.updated.set(res);
        if (res.status === 'BLOCKED') {
          return;
        }
        this.toast.show(
          res.status === 'ACCEPTED'
            ? this.i18n.pick('Profil przejęty', 'Profile claimed')
            : this.i18n.pick('Prośba odrzucona', 'Request rejected'),
          res.status === 'ACCEPTED' ? 'success' : 'info',
        );
        this.close();
      },
      error: (err) => {
        this.busy.set(false);
        if (err?.error?.code === 'ALIAS_TAKEN') {
          this.aliasConflict.set(true);
        }
        this.error.set(err?.error?.message ?? this.i18n.pick('Operacja nie powiodła się', 'Operation failed'));
      },
    });
  }
}
