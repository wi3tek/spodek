import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { I18nService } from '../../../core/services/i18n.service';
import { PlayerClaimService } from '../../../core/services/player-claim.service';
import { ToastService } from '../../../core/services/toast.service';
import { PlayerClaim, UndoableClaim } from '../../../core/models/player-claim.model';
import { ClaimDialogComponent } from '../../../shared/components/claim-dialog/claim-dialog.component';

@Component({
  selector: 'app-claims-panel',
  standalone: true,
  imports: [DatePipe, ClaimDialogComponent],
  template: `
    @if (actionable().length > 0 || outgoing().length > 0 || undoable().length > 0) {
      <section class="card claims-card">
        <h2>🔗 {{ i18n.pick('Przejęcia profili', 'Profile claims') }}</h2>
        <p class="claims-note muted">
          {{ i18n.pick(
            'Uwaga: przejęcie profilu jest jednorazowe i możliwe tylko na koncie bez rozegranych meczów.',
            'Note: claiming a profile is a one-time action and requires an account with no matches played.'
          ) }}
        </p>

        @if (actionable().length > 0) {
          <h3>{{ i18n.pick('Do rozpatrzenia', 'Awaiting your decision') }}</h3>
          <ul class="claim-list">
            @for (c of actionable(); track c.id) {
              <li>
                <div>
                  <strong>{{ c.playerAlias }}</strong>
                  <small class="muted">
                    @if (c.status === 'BLOCKED') {
                      {{ i18n.pick('– wspólne mecze, wymagana decyzja', '– shared matches, decision required') }}
                    } @else if (c.direction === 'PUSH') {
                      {{ i18n.pick('– zaproszenie od', '– invitation from') }} {{ c.managerName }}
                    } @else {
                      {{ i18n.pick('– prośba od', '– request from') }} {{ c.claimantName }}
                    }
                    @if (c.expiresAt) { · {{ i18n.pick('do', 'until') }} {{ c.expiresAt | date: 'dd.MM.yyyy' }} }
                  </small>
                </div>
                <button type="button" class="btn btn--primary btn--sm" (click)="open(c)">
                  {{ i18n.pick('Rozpatrz', 'Review') }}
                </button>
              </li>
            }
          </ul>
        }

        @if (outgoing().length > 0) {
          <h3>{{ i18n.pick('Wysłane', 'Sent') }}</h3>
          <ul class="claim-list">
            @for (c of outgoing(); track c.id) {
              <li>
                <div>
                  <strong>{{ c.playerAlias }}</strong>
                  <small class="muted">
                    → {{ c.direction === 'PUSH' ? c.claimantName : c.managerName }}
                    @if (c.expiresAt) { · {{ i18n.pick('do', 'until') }} {{ c.expiresAt | date: 'dd.MM.yyyy' }} }
                  </small>
                </div>
                <button type="button" class="btn btn--secondary btn--sm" [disabled]="busyId() === c.id" (click)="cancel(c)">
                  {{ i18n.pick('Anuluj', 'Cancel') }}
                </button>
              </li>
            }
          </ul>
        }

        @if (undoable().length > 0) {
          <h3>{{ i18n.pick('Cofnij przypisanie (7 dni)', 'Undo assignment (7 days)') }}</h3>
          <ul class="claim-list">
            @for (u of undoable(); track u.playerId) {
              <li>
                <div>
                  <strong>{{ u.playerAlias }}</strong>
                  <small class="muted">
                    → {{ u.claimantName }} · {{ i18n.pick('cofnięcie możliwe do', 'undo possible until') }} {{ u.undoUntil | date: 'dd.MM.yyyy HH:mm' }}
                  </small>
                </div>
                <button type="button" class="btn btn--danger btn--sm" [disabled]="busyId() === u.playerId" (click)="undo(u)">
                  {{ i18n.pick('Cofnij', 'Undo') }}
                </button>
              </li>
            }
          </ul>
        }
      </section>
    } @else {
      <section class="card claims-card">
        <h2>🔗 {{ i18n.pick('Przejęcia profili', 'Profile claims') }}</h2>
        <p class="claims-note muted">
          {{ i18n.pick(
            'Uwaga: przejęcie profilu jest jednorazowe i możliwe tylko na koncie bez rozegranych meczów.',
            'Note: claiming a profile is a one-time action and requires an account with no matches played.'
          ) }}
        </p>
        <p class="muted">{{ i18n.pick('Brak oczekujących przekazań ani zaproszeń.', 'No pending claims or invitations.') }}</p>
      </section>
    }

    @if (dialogClaim(); as dc) {
      <app-claim-dialog [claim]="dc" (closed)="onDialogClosed($event)" />
    }
  `,
  styles: [`
    h3 { margin: 1rem 0 .4rem; font-size: .95rem; }
    .claim-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: .5rem; }
    .claim-list li { display: flex; justify-content: space-between; align-items: center; gap: .5rem; flex-wrap: wrap; }
    .claim-list div { display: flex; flex-direction: column; }
    .claims-note { margin: 0.25rem 0 0.75rem; font-size: 0.82rem; }
    .muted { opacity: .7; }
  `],
})
export class ClaimsPanelComponent implements OnInit {
  readonly i18n = inject(I18nService);
  private readonly claimService = inject(PlayerClaimService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly claims = signal<PlayerClaim[]>([]);
  readonly undoable = signal<UndoableClaim[]>([]);
  readonly dialogClaim = signal<PlayerClaim | null>(null);
  readonly busyId = signal<string | null>(null);
  readonly changed = output<void>();

  readonly actionable = computed(() => {
    const me = this.auth.userId();
    return this.claims().filter((c) => {
      if (c.status === 'BLOCKED') return c.claimantUserId === me;
      if (c.status !== 'PENDING' && c.status !== 'MERGING') return false;
      return (c.direction === 'PUSH' ? c.claimantUserId : c.managerUserId) === me;
    });
  });

  readonly outgoing = computed(() => {
    const me = this.auth.userId();
    return this.claims().filter(
      (c) => c.status === 'PENDING' && (c.direction === 'PUSH' ? c.managerUserId : c.claimantUserId) === me,
    );
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.claimService.getClaims().subscribe({ next: (list) => this.claims.set(list) });
    this.claimService.getUndoable().subscribe({ next: (list) => this.undoable.set(list) });
  }

  open(claim: PlayerClaim): void {
    this.dialogClaim.set(claim);
  }

  onDialogClosed(changed: boolean): void {
    this.dialogClaim.set(null);
    if (changed) {
      this.reload();
      this.changed.emit();
    }
  }

  cancel(claim: PlayerClaim): void {
    this.busyId.set(claim.id);
    this.claimService.cancelClaim(claim.id).subscribe({
      next: () => { this.busyId.set(null); this.reload(); this.changed.emit(); },
      error: (err) => this.fail(err),
    });
  }

  async undo(item: UndoableClaim): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Cofnąć przypisanie?', 'Undo assignment?'),
      message: this.i18n.pick(
        `Profil „${item.playerAlias}” wróci do gości pod Twoją opieką, a konto ${item.claimantName ?? ''} straci ten profil.`,
        `Profile "${item.playerAlias}" will return to your guests and ${item.claimantName ?? 'the user'} will lose it.`,
      ),
      confirmText: this.i18n.pick('Cofnij', 'Undo'),
      variant: 'danger',
    });
    if (!ok) return;

    this.busyId.set(item.playerId);
    this.claimService.undoClaim(item.playerId).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.show(this.i18n.pick('Przypisanie cofnięte', 'Assignment undone'), 'success');
        this.reload();
        this.changed.emit();
      },
      error: (err) => this.fail(err),
    });
  }

  private fail(err: { error?: { message?: string } }): void {
    this.busyId.set(null);
    this.toast.show(err?.error?.message ?? this.i18n.pick('Operacja nie powiodła się', 'Operation failed'), 'error');
  }
}
