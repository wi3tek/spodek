import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  AuthService,
  DeleteAccountPreview,
} from '../../../core/services/auth.service';
import { HeaderService } from '../../../core/services/header.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="dashboard-container profile-page">
      <div class="profile-grid">
        <section class="card profile-card">
          <h2>👤 Mój Profil</h2>

          <div class="avatar-preview-row">
            <div class="avatar-circle">
              @if (avatarUrl().trim()) {
                <img [src]="avatarUrl().trim()" alt="Avatar" (error)="onAvatarError($event)" />
              } @else {
                <span>{{ (name().trim().charAt(0) || 'U').toUpperCase() }}</span>
              }
            </div>
            <div class="account-badges">
              <span class="spoda-badge spoda-badge--active">{{ authService.userRole() }}</span>
              <span class="spoda-badge spoda-badge--warn">Plan: {{ authService.userPlan() }}</span>
              <small class="email-hint">{{ authService.userEmail() }}</small>
            </div>
          </div>

          <div class="form-col">
            <label for="profileName">Wyświetlana nazwa</label>
            <input
              id="profileName"
              type="text"
              [ngModel]="name()"
              (ngModelChange)="name.set($event)"
              placeholder="Twoja nazwa"
            />

            <label for="profileAvatar">URL avatara / logo (opcjonalnie)</label>
            <input
              id="profileAvatar"
              type="url"
              [ngModel]="avatarUrl()"
              (ngModelChange)="avatarUrl.set($event)"
              placeholder="https://..."
            />

            @if (profileError()) {
              <div class="err-box">{{ profileError() }}</div>
            }

            <button
              class="btn btn--primary"
              [disabled]="saving() || name().trim().length < 2"
              (click)="saveProfile()"
            >
              {{ saving() ? 'Zapisywanie...' : '💾 Zapisz profil' }}
            </button>
          </div>
        </section>

        <section class="card danger-card">
          <h2>⚠️ Strefa bezpieczeństwa</h2>
          <p class="danger-desc">
            Usunięcie konta jest nieodwracalne. Twoje powiązane profile <strong>Player</strong> w ligach zostaną odpięte i pozostaną w historii jako profile bez konta (mecze i ELO nie zostaną skasowane).
          </p>

          <button class="btn btn--danger" (click)="openDeleteModal()">
            🗑️ Usuń moje konto
          </button>
        </section>
      </div>
    </div>

    @if (showDeleteModal()) {
      <div class="modal-overlay" (click)="showDeleteModal.set(false)">
        <div class="modal-content delete-modal" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>🗑️ Usuwanie konta</h3>
            <button class="btn btn--icon" (click)="showDeleteModal.set(false)">✕</button>
          </div>

          <div class="modal-body">
            @if (loadingPreview()) {
              <p>Sprawdzanie Twoich lig i powiązań...</p>
            } @else if (preview()) {
              <div class="summary-box">
                <div>• Powiązane profile gracza do odpięcia: <strong>{{ preview()!.linkedPlayersCount }}</strong></div>
                <div>• Puste własne ligi (zostaną usunięte automatycznie): <strong>{{ preview()!.emptyOwnedLeaguesCount }}</strong></div>
                <div>• Własne ligi z rozegranymi meczami: <strong>{{ preview()!.leaguesWithMatches.length }}</strong></div>
              </div>

              @if (preview()!.leaguesWithMatches.length > 0) {
                <div class="leagues-choice-box">
                  <h4>Co zrobić z Twoimi ligami zawierającymi rozegrane mecze?</h4>

                  <label class="radio-option">
                    <input
                      type="radio"
                      name="leagueAction"
                      value="TRANSFER_OWNER"
                      [ngModel]="leagueAction()"
                      (ngModelChange)="leagueAction.set($event)"
                      [disabled]="!canTransferAll()"
                    />
                    <div>
                      <strong>Przekaż własność wybranemu graczowi</strong>
                      <small>Wybrany gracz przejmie zarządzanie ligą, a Twój profil gracza zostanie odpięty z zachowaniem ksywki i meczów.</small>
                      @if (!canTransferAll()) {
                        <small class="warn-txt">Brak innego gracza z kontem w co najmniej jednej z Twoich lig.</small>
                      }
                    </div>
                  </label>

                  @if (leagueAction() === 'TRANSFER_OWNER') {
                    <div class="transfer-selects">
                      @for (l of preview()!.leaguesWithMatches; track l.leagueId) {
                        <div class="transfer-row">
                          <span>{{ l.leagueName }}:</span>
                          <select
                            [ngModel]="transferTargets()[l.leagueId] || ''"
                            (ngModelChange)="setTransferTarget(l.leagueId, $event)"
                          >
                            <option value="">-- Wybierz nowego właściciela --</option>
                            @for (c of l.transferCandidates; track c.userId) {
                              <option [value]="c.userId">{{ c.userName }} ({{ c.alias }})</option>
                            }
                          </select>
                        </div>
                      }
                    </div>
                  }

                  <label class="radio-option">
                    <input
                      type="radio"
                      name="leagueAction"
                      value="ARCHIVE_PUBLIC"
                      [ngModel]="leagueAction()"
                      (ngModelChange)="leagueAction.set($event)"
                    />
                    <div>
                      <strong>Zostaw ligi jako publiczne do wglądu</strong>
                      <small>Ligi zostaną zarchiwizowane jako PUBLIC (opieka Admina), bez utraty historii przez kolegów.</small>
                    </div>
                  </label>

                  <label class="radio-option danger">
                    <input
                      type="radio"
                      name="leagueAction"
                      value="DELETE_ALL"
                      [ngModel]="leagueAction()"
                      (ngModelChange)="leagueAction.set($event)"
                    />
                    <div>
                      <strong>Usuń moje ligi wraz ze wszystkimi meczami</strong>
                      <small>Skasuje trwale sezony, mecze, statystyki i graczy z Twoich lig.</small>
                    </div>
                  </label>
                </div>
              }

              <div class="confirm-box">
                <label for="confirmDeleteWord">Wpisz <strong>USUŃ</strong> aby potwierdzić:</label>
                <input
                  id="confirmDeleteWord"
                  type="text"
                  [ngModel]="confirmText()"
                  (ngModelChange)="confirmText.set($event)"
                  placeholder="USUŃ"
                />
              </div>

              @if (deleteError()) {
                <div class="err-box">{{ deleteError() }}</div>
              }

              <div class="modal-actions">
                <button class="btn btn--secondary" (click)="showDeleteModal.set(false)">Anuluj</button>
                <button
                  class="btn btn--danger"
                  [disabled]="deleting() || confirmText().trim().toUpperCase() !== 'USUŃ'"
                  (click)="confirmDelete()"
                >
                  {{ deleting() ? 'Usuwanie...' : 'Potwierdzam usunięcie konta' }}
                </button>
              </div>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .profile-grid {
        display: grid;
        grid-template-columns: 1.3fr 1fr;
        gap: 20px;
        align-items: start;
      }
      @media (max-width: 768px) {
        .profile-grid {
          grid-template-columns: 1fr;
        }
      }
      .avatar-preview-row {
        display: flex;
        align-items: center;
        gap: 16px;
        margin-bottom: 18px;
        flex-wrap: wrap;
      }
      .avatar-circle {
        width: 72px;
        height: 72px;
        border-radius: 50%;
        border: 3px solid var(--beer-gold, #f59e0b);
        background: var(--surface-bg, #f8fafc);
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        font-size: 1.6rem;
        font-weight: 800;
        color: var(--primary-brown, #4a3427);
        flex-shrink: 0;
      }
      .avatar-circle img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .account-badges {
        display: flex;
        flex-direction: column;
        gap: 6px;
        align-items: flex-start;
      }
      .email-hint {
        color: var(--text-muted, #64748b);
      }
      .form-col {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .form-col label {
        font-size: 0.85rem;
        font-weight: 700;
        color: var(--text-dark, #334155);
      }
      .form-col input,
      .confirm-box input,
      .transfer-row select {
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px;
        border-radius: 8px;
        border: 1px solid #cbd5e1;
        font-size: 0.95rem;
      }
      .danger-desc {
        font-size: 0.9rem;
        color: var(--text-muted, #475569);
        line-height: 1.5;
        margin-bottom: 16px;
      }
      .err-box {
        padding: 10px;
        border-radius: 8px;
        background: #fee2e2;
        color: #991b1b;
        font-size: 0.85rem;
        font-weight: 700;
      }
      .delete-modal {
        max-width: 560px;
        width: 94%;
        background: var(--card-bg, #fff);
        border-radius: 16px;
        padding: 20px;
        max-height: 90vh;
        overflow-y: auto;
      }
      .modal-overlay {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.55);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 3000;
      }
      .modal-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-bottom: 1px solid var(--border-color);
        padding-bottom: 10px;
        margin-bottom: 14px;
      }
      .summary-box {
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: 10px;
        padding: 12px;
        font-size: 0.88rem;
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-bottom: 14px;
      }
      .leagues-choice-box {
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin-bottom: 14px;
      }
      .leagues-choice-box h4 {
        margin: 0 0 4px;
        font-size: 0.92rem;
      }
      .radio-option {
        display: flex;
        gap: 10px;
        align-items: flex-start;
        padding: 10px;
        border: 1px solid var(--border-color);
        background: var(--surface-bg);
        border-radius: 10px;
        cursor: pointer;
      }
      .radio-option.danger {
        border-color: rgba(239, 68, 68, 0.45);
        background: rgba(220, 38, 38, 0.12);
      }
      .radio-option small {
        display: block;
        color: var(--text-muted);
        margin-top: 2px;
      }
      .warn-txt {
        color: #f59e0b !important;
        font-weight: 600;
      }
      .transfer-selects {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: 8px;
      }
      .transfer-row {
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 0.85rem;
        font-weight: 700;
      }
      .confirm-box {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin: 12px 0;
      }
      .modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: 10px;
        margin-top: 16px;
        flex-wrap: wrap;
      }
    `,
  ],
})
export class ProfileComponent implements OnInit {
  public authService = inject(AuthService);
  private headerService = inject(HeaderService);
  private toast = inject(ToastService);

  name = signal('');
  avatarUrl = signal('');
  saving = signal(false);
  profileError = signal<string | null>(null);

  showDeleteModal = signal(false);
  loadingPreview = signal(false);
  preview = signal<DeleteAccountPreview | null>(null);
  leagueAction = signal<'TRANSFER_OWNER' | 'ARCHIVE_PUBLIC' | 'DELETE_ALL'>('ARCHIVE_PUBLIC');
  transferTargets = signal<Record<string, string>>({});
  confirmText = signal('');
  deleting = signal(false);
  deleteError = signal<string | null>(null);

  canTransferAll = computed(() => {
    const p = this.preview();
    if (!p || p.leaguesWithMatches.length === 0) return false;
    return p.leaguesWithMatches.every((l) => l.transferCandidates.length > 0);
  });

  ngOnInit() {
    this.headerService.setState({
      title: 'Mój Profil',
      backLink: '/dashboard',
      backText: '← Centrum ligowe',
    });
    this.name.set(this.authService.userName() || '');
    this.avatarUrl.set(this.authService.userAvatarUrl() || '');
  }

  onAvatarError(event: Event) {
    (event.target as HTMLImageElement).style.display = 'none';
  }

  saveProfile() {
    this.profileError.set(null);
    this.saving.set(true);
    this.authService
      .updateMyProfile({
        name: this.name().trim(),
        avatarUrl: this.avatarUrl().trim() || null,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.show('✅ Zaktualizowano profil');
        },
        error: (err) => {
          this.saving.set(false);
          this.profileError.set(err?.error?.message || 'Nie udało się zapisać profilu.');
        },
      });
  }

  openDeleteModal() {
    this.showDeleteModal.set(true);
    this.loadingPreview.set(true);
    this.deleteError.set(null);
    this.confirmText.set('');

    this.authService.getDeletePreview().subscribe({
      next: (res) => {
        this.preview.set(res);
        this.loadingPreview.set(false);
        const canTransfer =
          res.leaguesWithMatches.length > 0 &&
          res.leaguesWithMatches.every((l) => l.transferCandidates.length > 0);
        this.leagueAction.set(canTransfer ? 'TRANSFER_OWNER' : 'ARCHIVE_PUBLIC');
      },
      error: (err) => {
        this.loadingPreview.set(false);
        this.deleteError.set(err?.error?.message || 'Nie udało się pobrać podsumowania konta.');
      },
    });
  }

  setTransferTarget(leagueId: string, userId: string) {
    this.transferTargets.update((m) => ({ ...m, [leagueId]: userId }));
  }

  confirmDelete() {
    if (this.confirmText().trim().toUpperCase() !== 'USUŃ') return;
    if (this.leagueAction() === 'TRANSFER_OWNER' && this.preview()?.leaguesWithMatches.length) {
      const missing = this.preview()!.leaguesWithMatches.find(
        (l) => !this.transferTargets()[l.leagueId],
      );
      if (missing) {
        this.deleteError.set(`Wybierz nowego właściciela dla ligi: ${missing.leagueName}`);
        return;
      }
    }

    this.deleting.set(true);
    this.deleteError.set(null);
    this.authService
      .deleteMyAccount({
        leagueAction: this.leagueAction(),
        transferTargets: this.transferTargets(),
      })
      .subscribe({
        next: () => {
          this.deleting.set(false);
          this.showDeleteModal.set(false);
          this.toast.show('Konto zostało usunięte.', 'info');
        },
        error: (err) => {
          this.deleting.set(false);
          this.deleteError.set(err?.error?.message || 'Nie udało się usunąć konta.');
        },
      });
  }
}
