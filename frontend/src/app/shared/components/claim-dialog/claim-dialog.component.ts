import { Component, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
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
          {{ i18n.pick('Opiekun', 'Manager') }}: <strong>{{ current().managerName }}</strong>@if (current().managerEmail) { <span class="cd-meta-email">({{ current().managerEmail }})</span> } ·
          {{ i18n.pick('Przejmujący', 'Claimant') }}: <strong>{{ current().claimantName }}</strong>@if (current().claimantEmail) { <span class="cd-meta-email">({{ current().claimantEmail }})</span> }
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
          <div class="cd-info">
            @if (iAmClaimant()) {
              {{ i18n.pick(
                'Przejmujesz mecze, statystyki i ranking ELO profilu ' + current().playerAlias + ' (od: ' + current().managerName + ') na swoje konto. W ciągu 7 dni były opiekun może cofnąć omyłkowe przypisanie.',
                'You are claiming matches, stats and ELO rating of ' + current().playerAlias + ' (from: ' + current().managerName + ') onto your account. Within 7 days, the former manager can undo a mistaken assignment.') }}
            } @else {
              {{ i18n.pick(
                current().claimantName + (current().claimantEmail ? ' (' + current().claimantEmail + ')' : '') + ' prosi o przejęcie meczów i statystyk gościa ' + current().playerAlias + ' na swoje konto.',
                current().claimantName + (current().claimantEmail ? ' (' + current().claimantEmail + ')' : '') + ' requests to claim matches and stats of guest ' + current().playerAlias + ' onto their account.') }}
            }
          </div>
        }

        @if (showNameChoice()) {
          <fieldset class="cd-choice-group">
            <legend>{{ i18n.pick('Pod jaką nazwą chcesz grać dalej?', 'Which name do you want to play under?') }}</legend>

            <label class="cd-radio-card" [class.selected]="nameChoice() === 'guest'">
              <input
                type="radio"
                name="claimNameChoice"
                value="guest"
                [checked]="nameChoice() === 'guest'"
                (change)="selectMode('guest')"
              />
              <div class="cd-radio-body">
                <div class="cd-radio-title">
                  <strong>{{ i18n.pick('Użyj nazwy gościa', 'Use guest name') }}: {{ effectiveSelectedGuestAlias() }}</strong>
                  <span class="cd-rec-badge">{{ i18n.pick('Zalecane', 'Recommended') }}</span>
                </div>
                <small>{{ i18n.pick('Stanie się Twoją główną nazwą w aplikacji.', 'It will become your main name in the app.') }}</small>

                @if (nameChoice() === 'guest') {
                  @if (guestAliasCandidates().length > 1) {
                    <div class="cd-alias-chips" (click)="$event.stopPropagation()">
                      @for (cand of guestAliasCandidates(); track cand) {
                        <button
                          type="button"
                          class="cd-alias-chip"
                          [class.active]="effectiveSelectedGuestAlias() === cand"
                          (click)="pickGuestAlias(cand)"
                        >
                          {{ cand }}
                          @if (cand === guestBaseAlias()) {
                            <small>({{ i18n.pick('bazowy', 'base') }})</small>
                          } @else {
                            <small>({{ i18n.pick('ligowy', 'league') }})</small>
                          }
                        </button>
                      }
                    </div>
                  } @else if (guestBaseAlias()) {
                    <div class="cd-selected-pill">{{ guestBaseAlias() }}</div>
                  }
                }
              </div>
            </label>

            <label class="cd-radio-card" [class.selected]="nameChoice() === 'claimant'">
              <input
                type="radio"
                name="claimNameChoice"
                value="claimant"
                [checked]="nameChoice() === 'claimant'"
                (change)="selectMode('claimant')"
              />
              <div class="cd-radio-body">
                <strong>{{ i18n.pick('Zostań przy obecnej nazwie', 'Keep current name') }}: {{ current().claimantName }}</strong>
                <small>{{ i18n.pick('W starych ligach tego gościa zostanie jego dotychczasowa nazwa.', 'In the guest’s existing leagues, their previous name will be preserved.') }}</small>
              </div>
            </label>
          </fieldset>
        } @else if (canAccept() && !iAmClaimant()) {
          <div class="cd-readonly-name">
            {{ i18n.pick('Docelowa nazwa konta po przejęciu:', 'Target account name after claim:') }}
            <strong>{{ current().chosenAlias || guestBaseAlias() }}</strong>
          </div>
        }

        @if (iAmClaimant() && aliasConflict()) {
          <label class="cd-field">
            <span>{{ i18n.pick('Wybrana nazwa jest już zajęta przez inne konto – podaj inną:', 'Selected name is already taken by another account – enter another:') }}</span>
            <input
              type="text"
              class="spoda-control spoda-control--error"
              maxlength="24"
              [ngModel]="customConflictAlias()"
              (ngModelChange)="customConflictAlias.set($event)"
            />
            <small>{{ i18n.pick('Historyczne aliasy gościa w jego dotychczasowych ligach zostaną bezpiecznie zachowane.', 'Historical guest aliases in existing leagues will be safely preserved.') }}</small>
          </label>
        }

        @if (!blocked() && canAccept()) {
          <label class="cd-confirm">
            <input type="checkbox" [ngModel]="understood()" (ngModelChange)="understood.set($event)" />
            @if (iAmClaimant()) {
              {{ i18n.pick(
                'Potwierdzam, że ' + current().playerAlias + ' to ja i chcę przejąć jego mecze.',
                'I confirm that ' + current().playerAlias + ' is me and I want to claim their matches.') }}
            } @else {
              {{ i18n.pick(
                'Potwierdzam przekazanie profilu ' + current().playerAlias + ' temu graczowi.',
                'I confirm transferring the profile ' + current().playerAlias + ' to this player.') }}
            }
          </label>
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
            <button
              type="button"
              class="btn btn--primary"
              [disabled]="busy() || !resolvedChosenAlias()"
              (click)="swap()"
            >
              {{ i18n.pick('Zamień profile', 'Swap profiles') }}
            </button>
          } @else if (canAccept()) {
            <button
              type="button"
              class="btn btn--primary"
              [disabled]="busy() || !understood() || (iAmClaimant() && !resolvedChosenAlias())"
              (click)="accept()"
            >
              {{ iAmClaimant()
                ? i18n.pick('Potwierdzam i przejmuję', 'Confirm and claim')
                : i18n.pick('Przekaż profil', 'Transfer profile') }}
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    .cd-overlay { position: fixed; inset: 0; background: rgba(15,10,6,.58); backdrop-filter: blur(4px); z-index: 12000; display: flex; align-items: center; justify-content: center; padding: 16px; }
    .cd-card { width: min(540px, 100%); max-height: 90vh; overflow: auto; background: var(--card-bg); color: var(--text-dark); border: 1px solid var(--border-color); border-radius: var(--radius-lg); box-shadow: var(--shadow-lg); padding: 20px; }
    .cd-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
    .cd-head h3 { margin: 0; font-size: 1.05rem; color: var(--heading-color); }
    .cd-meta { margin: 0 0 12px; font-size: .85rem; color: var(--text-muted); }
    .cd-meta-email { opacity: .85; font-size: .8rem; word-break: break-all; }
    .cd-warning { padding: 10px 12px; border-radius: 8px; background: rgba(255,170,60,.15); font-size: .88rem; line-height: 1.5; margin-bottom: 12px; }
    .cd-info { padding: 10px 12px; border-radius: 8px; background: var(--surface-bg); border: 1px solid var(--border-color); font-size: .88rem; line-height: 1.5; margin-bottom: 12px; }
    .cd-options { margin: 0 0 12px; padding-left: 18px; font-size: .88rem; line-height: 1.5; }
    .cd-choice-group { border: 1px solid var(--border-color); border-radius: 10px; padding: 10px 12px; margin: 0 0 12px; display: flex; flex-direction: column; gap: 8px; background: var(--surface-bg); }
    .cd-choice-group legend { padding: 0 6px; font-size: .82rem; font-weight: 700; color: var(--heading-color); }
    .cd-radio-card { display: flex; align-items: flex-start; gap: 10px; padding: 10px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--card-bg); cursor: pointer; }
    .cd-radio-card.selected { border-color: var(--beer-gold); background: var(--beer-gold-soft); }
    .cd-radio-card input[type="radio"] { margin-top: 3px; flex-shrink: 0; }
    .cd-radio-body { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1; font-size: .86rem; }
    .cd-radio-body small { color: var(--text-muted); line-height: 1.35; }
    .cd-radio-title { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .cd-rec-badge { font-size: .7rem; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: var(--beer-gold); color: #1f140a; }
    .cd-alias-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
    .cd-alias-chip { display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--border-color); background: var(--surface-bg); color: var(--text-dark); font-size: .8rem; font-weight: 700; cursor: pointer; }
    .cd-alias-chip.active { border-color: var(--beer-gold); background: var(--card-bg); box-shadow: inset 0 0 0 1px var(--beer-gold); }
    .cd-alias-chip small { font-weight: 500; opacity: .7; }
    .cd-selected-pill { display: inline-flex; align-self: flex-start; margin-top: 4px; padding: 3px 10px; border-radius: 999px; background: var(--card-bg); border: 1px solid var(--beer-gold); font-size: .82rem; font-weight: 700; }
    .cd-readonly-name { padding: 9px 12px; border-radius: 8px; background: var(--surface-bg); border: 1px solid var(--border-color); font-size: .86rem; margin-bottom: 12px; }
    .cd-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; font-size: .88rem; }
    .cd-field input { padding: 8px; }
    .cd-confirm { display: flex; gap: 8px; align-items: center; font-size: .88rem; margin-bottom: 12px; }
    .cd-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; }
    @media (max-width: 520px) {
      .cd-actions .btn--primary { order: -1; flex: 1 0 100%; }
      .cd-actions .btn:not(.btn--primary) { flex: 1 1 0; }
    }
  `],
})
export class ClaimDialogComponent implements OnInit {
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
  readonly nameChoice = signal<'guest' | 'claimant'>('guest');
  readonly selectedGuestAlias = signal('');
  readonly customConflictAlias = signal('');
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
  readonly showNameChoice = computed(
    () => this.iAmClaimant() && (this.canAccept() || this.blocked()),
  );

  readonly guestBaseAlias = computed(() =>
    (this.current().guestBaseAlias || this.current().playerAlias || '').trim(),
  );

  readonly guestAliasCandidates = computed(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const push = (raw?: string | null) => {
      const trimmed = (raw ?? '').trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(trimmed);
      }
    };
    push(this.guestBaseAlias());
    for (const a of this.current().guestLeagueAliases ?? []) {
      push(a);
    }
    return list;
  });

  readonly effectiveSelectedGuestAlias = computed(
    () => this.selectedGuestAlias() || this.guestAliasCandidates()[0] || '',
  );

  readonly resolvedChosenAlias = computed(() => {
    if (this.aliasConflict()) {
      return this.customConflictAlias().trim();
    }
    if (this.nameChoice() === 'claimant') {
      return (this.current().claimantName || '').trim();
    }
    return this.effectiveSelectedGuestAlias();
  });

  ngOnInit(): void {
    const c = this.claim();
    const preset = (c.chosenAlias ?? '').trim();
    const claimant = (c.claimantName ?? '').trim();
    if (preset && claimant && preset.toLowerCase() === claimant.toLowerCase() && preset.toLowerCase() !== this.guestBaseAlias().toLowerCase()) {
      this.nameChoice.set('claimant');
    } else if (preset) {
      this.nameChoice.set('guest');
      this.selectedGuestAlias.set(preset);
    }
  }

  selectMode(mode: 'guest' | 'claimant'): void {
    this.nameChoice.set(mode);
    this.aliasConflict.set(false);
    this.error.set('');
  }

  pickGuestAlias(alias: string): void {
    this.nameChoice.set('guest');
    this.selectedGuestAlias.set(alias);
    this.aliasConflict.set(false);
    this.error.set('');
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  close(): void {
    this.closed.emit(this.changed);
  }

  accept(): void {
    const chosen = this.iAmClaimant() ? (this.resolvedChosenAlias() || undefined) : undefined;
    this.run(this.claims.acceptClaim(this.current().id, chosen));
  }

  swap(): void {
    const chosen = this.resolvedChosenAlias() || undefined;
    this.run(this.claims.swapClaim(this.current().id, chosen));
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
        if (res.status === 'ACCEPTED' && this.iAmClaimant()) {
          this.auth.trySilentRefresh().subscribe();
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
          if (!this.customConflictAlias().trim()) {
            this.customConflictAlias.set(this.effectiveSelectedGuestAlias());
          }
        }
        this.error.set(err?.error?.message ?? this.i18n.pick('Operacja nie powiodła się', 'Operation failed'));
      },
    });
  }
}
