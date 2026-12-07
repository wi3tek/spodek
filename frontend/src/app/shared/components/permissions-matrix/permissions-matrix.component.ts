import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { I18nService } from '../../../core/services/i18n.service';
import { SpodaIconComponent, SpodaIconName } from '../spoda-icon/spoda-icon.component';

interface PermissionRow {
  action: string;
  hint?: string;
  pending: string;
  player: string;
  editor: string;
  owner: string;
  admin: string;
}

interface PlanLimitRow {
  feature: string;
  free: string;
  pro: string;
}

@Component({
  selector: 'app-permissions-matrix',
  standalone: true,
  imports: [CommonModule, SpodaIconComponent],
  template: `
    <div class="matrix-wrap">
      <div class="matrix-scroll">
        <table class="matrix-table" aria-label="Macierz ról i uprawnień w ŚPODA FC">
          <thead>
            <tr>
              <th>{{ i18n.pick('Uprawnienie / Akcja', 'Permission / Action') }}</th>
              <th>{{ i18n.pick('Oczekujący', 'Pending') }}</th>
              <th>{{ i18n.pick('Użytkownik (ROLE_USER)', 'User (ROLE_USER)') }}</th>
              <th>{{ i18n.pick('Edytor sezonu', 'Season Editor') }}</th>
              <th>{{ i18n.pick('Właściciel ligi', 'League Owner') }}</th>
              <th>{{ i18n.pick('Admin (ROLE_ADMIN)', 'Admin (ROLE_ADMIN)') }}</th>
            </tr>
          </thead>
          <tbody>
            @for (row of displayRows(); track row.action) {
              <tr>
                <td class="action-cell">
                  <strong>{{ row.action }}</strong>
                  @if (row.hint) {
                    <small class="action-hint">{{ row.hint }}</small>
                  }
                </td>
                <td><span [class]="cellClass(row.pending)"><app-spoda-icon [name]="cellIcon(row.pending)" [size]="12" /> {{ cellLabel(row.pending) }}</span></td>
                <td><span [class]="cellClass(row.player)"><app-spoda-icon [name]="cellIcon(row.player)" [size]="12" /> {{ cellLabel(row.player) }}</span></td>
                <td><span [class]="cellClass(row.editor)"><app-spoda-icon [name]="cellIcon(row.editor)" [size]="12" /> {{ cellLabel(row.editor) }}</span></td>
                <td><span [class]="cellClass(row.owner)"><app-spoda-icon [name]="cellIcon(row.owner)" [size]="12" /> {{ cellLabel(row.owner) }}</span></td>
                <td><span [class]="cellClass(row.admin)"><app-spoda-icon [name]="cellIcon(row.admin)" [size]="12" /> {{ cellLabel(row.admin) }}</span></td>
              </tr>
            }
          </tbody>
        </table>
      </div>

      <div class="plans-box">
        <h4><app-spoda-icon name="sliders" [size]="15" /> {{ i18n.pick('Plany konta: Konto FREE vs Konto PRO', 'Account plans: FREE Account vs PRO Account') }}</h4>
        <div class="matrix-scroll">
          <table class="matrix-table matrix-table--plans" aria-label="Porównanie planów konta">
            <thead>
              <tr>
                <th>{{ i18n.pick('Funkcja / Limit', 'Feature / Limit') }}</th>
                <th>{{ i18n.pick('Konto FREE', 'FREE Account') }}</th>
                <th>{{ i18n.pick('Konto PRO', 'PRO Account') }}</th>
              </tr>
            </thead>
            <tbody>
              @for (plan of displayPlanRows(); track plan.feature) {
                <tr>
                  <td class="action-cell"><strong>{{ plan.feature }}</strong></td>
                  <td><span [class]="cellClass(plan.free)"><app-spoda-icon [name]="cellIcon(plan.free)" [size]="12" /> {{ cellLabel(plan.free) }}</span></td>
                  <td><span [class]="cellClass(plan.pro)"><app-spoda-icon [name]="cellIcon(plan.pro)" [size]="12" /> {{ cellLabel(plan.pro) }}</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      <p class="matrix-legend">
        @if (i18n.lang() === 'en') {
          <strong><app-spoda-icon name="info" [size]="14" /> Tip:</strong> A new account starts as <strong>Pending</strong>.
          After onboarding it becomes an active <strong>User (ROLE_USER)</strong> and can create leagues, organize seasons,
          or link a 1:1 player profile. <strong>Administrator (ROLE_ADMIN)</strong> is a purely technical moderation role separated from gameplay.
        } @else {
          <strong><app-spoda-icon name="info" [size]="14" /> Wskazówka:</strong> Nowe konto zaczyna jako <strong>Oczekujący</strong>.
          Po zakończeniu pierwszych kroków działa jako aktywny <strong>Użytkownik (ROLE_USER)</strong> — może tworzyć ligi, prowadzić sezony lub powiązać profil gracza 1:1.
          <strong>Administrator (ROLE_ADMIN)</strong> to rola czysto techniczna, odseparowana od rozgrywki.
        }
      </p>
    </div>
  `,
  styles: [
    `
      .matrix-wrap {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .plans-box {
        display: flex;
        flex-direction: column;
        gap: 8px;

        h4 {
          margin: 2px 0 0;
          font-size: 0.92rem;
          color: var(--heading-color);
        }
      }

      .matrix-scroll {
        width: 100%;
        overflow-x: auto;
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: 12px;
        background: var(--card-bg, #ffffff);
      }

      .matrix-table {
        width: 100%;
        min-width: 680px;
        border-collapse: collapse;
        font-size: 0.85rem;
      }

      .matrix-table--plans {
        min-width: 460px;
      }

      .matrix-table thead th {
        text-align: center;
        padding: 10px 8px;
        background: var(--surface-bg, #f8fafc);
        color: var(--heading-color);
        border-bottom: 1px solid var(--border-color, #e2e8f0);
        font-weight: 700;
        line-height: 1.25;
      }

      .matrix-table thead th:first-child {
        text-align: left;
        padding-left: 14px;
        position: sticky;
        left: 0;
        z-index: 3;
        background: var(--surface-bg, #f8fafc);
        box-shadow: 2px 0 6px -2px rgba(15, 23, 42, 0.08);
      }

      .matrix-table tbody td {
        padding: 9px 8px;
        text-align: center;
        border-bottom: 1px solid var(--border-color, #e2e8f0);
        color: var(--text-dark);
        vertical-align: middle;
      }

      .matrix-table tbody td:first-child {
        position: sticky;
        left: 0;
        z-index: 2;
        background: var(--card-bg, #ffffff);
        box-shadow: 2px 0 6px -2px rgba(15, 23, 42, 0.08);
      }

      .matrix-table tbody tr:last-child td {
        border-bottom: none;
      }

      .action-cell {
        text-align: left !important;
        padding-left: 14px !important;
      }

      .action-cell strong {
        display: block;
        color: var(--heading-color);
        font-size: 0.86rem;
      }

      .action-hint {
        display: block;
        color: var(--text-muted);
        font-size: 0.76rem;
        margin-top: 2px;
      }

      .perm-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 8px;
        border-radius: 999px;
        font-size: 0.76rem;
        font-weight: 600;
        white-space: nowrap;
      }

      .perm-pill--yes {
        background: rgba(22, 163, 74, 0.14);
        color: #15803d;
      }

      .perm-pill--cond {
        background: rgba(217, 119, 6, 0.15);
        color: #b45309;
      }

      .perm-pill--no {
        background: rgba(148, 163, 184, 0.16);
        color: var(--text-muted);
      }

      :host-context(body.dark-mode) .perm-pill--yes {
        background: rgba(34, 197, 94, 0.18);
        color: #86efac;
      }

      :host-context(body.dark-mode) .perm-pill--cond {
        background: rgba(251, 191, 36, 0.18);
        color: #fde68a;
      }

      .matrix-legend {
        margin: 0;
        font-size: 0.84rem;
        line-height: 1.5;
        color: var(--text-muted);
      }
    `,
  ],
})
export class PermissionsMatrixComponent {
  public readonly i18n = inject(I18nService);

  private readonly rowsPl: PermissionRow[] = [
    {
      action: 'Widok Live / Kiosk (kod udostępniania)',
      hint: 'Tryb tylko do odczytu pod adresem /live/:code',
      pending: '✅ Tak',
      player: '✅ Tak',
      editor: '✅ Tak',
      owner: '✅ Tak',
      admin: '✅ Tak',
    },
    {
      action: 'Przeglądanie lig i statystyk',
      hint: 'Ligi, w których grasz, ligi publiczne lub obserwowane; Admin widzi wyłącznie publiczne',
      pending: '⚠️ Publiczne',
      player: '✅ Tak',
      editor: '✅ Tak',
      owner: '✅ Tak',
      admin: '⚠️ Publiczne',
    },
    {
      action: 'Własny profil gracza (zasada 1:1)',
      hint: 'Jeden profil gracza powiązany z kontem użytkownika',
      pending: '❌ Nie',
      player: '✅ Tak',
      editor: '✅ Tak',
      owner: '✅ Tak',
      admin: '❌ Nie',
    },
    {
      action: 'Komentarze w lidze oraz zapraszanie znajomych',
      hint: 'Komentowanie meczów wyłącznie w aktywnym sezonie (po zakończeniu sezonu zablokowane)',
      pending: '❌ Nie',
      player: '✅ Tak',
      editor: '✅ Tak',
      owner: '✅ Tak',
      admin: '❌ Nie',
    },
    {
      action: 'Dodawanie, edycja i usuwanie meczów oraz obecności',
      hint: 'Edytor wyłącznie w sezonach, do których przypisał go właściciel',
      pending: '❌ Nie',
      player: '❌ Nie',
      editor: '✅ Sezon',
      owner: '✅ Liga',
      admin: '❌ Nie',
    },
    {
      action: 'Dodawanie i edycja gości kanapowych (bez konta)',
      hint: 'Edytor edytuje tylko własnych gości; właściciel również gości ze swojej ligi',
      pending: '❌ Nie',
      player: '❌ Nie',
      editor: '⚠️ Właśni',
      owner: '✅ Liga',
      admin: '⚠️ Osieroceni',
    },
    {
      action: 'Tworzenie ligi i nowych sezonów',
      hint: 'Plan FREE: 1 liga i 3 sezony; twórca ligi zostaje automatycznie jej właścicielem',
      pending: '❌ Nie',
      player: '✅ Wg planu',
      editor: '✅ Wg planu',
      owner: '✅ Wg planu',
      admin: '❌ Nie',
    },
    {
      action: 'Nadawanie roli Edytora sezonu i własne drużyny/aliasy',
      pending: '❌ Nie',
      player: '❌ Nie',
      editor: '❌ Nie',
      owner: '✅ Liga',
      admin: '❌ Nie',
    },
    {
      action: 'Panel Administratora: wiązanie kont, globalne drużyny, zgłoszenia',
      pending: '❌ Nie',
      player: '❌ Nie',
      editor: '❌ Nie',
      owner: '❌ Nie',
      admin: '✅ Tak',
    },
  ];

  private readonly planRowsPl: PlanLimitRow[] = [
    {
      feature: 'Własny profil gracza (zasada 1:1)',
      free: '✅ 1 profil',
      pro: '✅ 1 profil',
    },
    {
      feature: 'Tworzenie własnych lig i prowadzenie sezonów',
      free: '⚠️ 1 liga / 3 sezony',
      pro: '✅ Rozszerzone',
    },
    {
      feature: 'Zarządzanie gośćmi bez konta',
      free: '⚠️ Maks. 10 gości',
      pro: '✅ Maks. 100 gości',
    },
    {
      feature: 'Gra w ligach innych osób, statystyki, znajomi i rola Edytora sezonu',
      free: '✅ Tak',
      pro: '✅ Tak',
    },
  ];

  private readonly rowsEn: PermissionRow[] = [
    {
      action: 'Live / Kiosk view (share code)',
      hint: 'Read-only mode at /live/:code',
      pending: '✅ Yes',
      player: '✅ Yes',
      editor: '✅ Yes',
      owner: '✅ Yes',
      admin: '✅ Yes',
    },
    {
      action: 'Viewing leagues and stats',
      hint: 'Leagues you participate in, public or followed leagues; Admin sees public only',
      pending: '⚠️ Public',
      player: '✅ Yes',
      editor: '✅ Yes',
      owner: '✅ Yes',
      admin: '⚠️ Public',
    },
    {
      action: 'Own player profile (1:1 rule)',
      hint: 'One player profile linked to your user account',
      pending: '❌ No',
      player: '✅ Yes',
      editor: '✅ Yes',
      owner: '✅ Yes',
      admin: '❌ No',
    },
    {
      action: 'League comments & inviting friends',
      hint: 'Match commenting is only available in active seasons',
      pending: '❌ No',
      player: '✅ Yes',
      editor: '✅ Yes',
      owner: '✅ Yes',
      admin: '❌ No',
    },
    {
      action: 'Adding, editing & deleting matches and attendance',
      hint: 'Season Editor only in seasons assigned by the League Owner',
      pending: '❌ No',
      player: '❌ No',
      editor: '✅ Season',
      owner: '✅ League',
      admin: '❌ No',
    },
    {
      action: 'Adding & editing couch guests (no account)',
      hint: 'Editor can edit only own guests; League Owner can edit league guests',
      pending: '❌ No',
      player: '❌ No',
      editor: '⚠️ Own',
      owner: '✅ League',
      admin: '⚠️ Orphans',
    },
    {
      action: 'Creating a league and new seasons',
      hint: 'FREE plan: 1 league and 3 seasons; creator automatically becomes League Owner',
      pending: '❌ No',
      player: '✅ By plan',
      editor: '✅ By plan',
      owner: '✅ By plan',
      admin: '❌ No',
    },
    {
      action: 'Assigning Season Editors & custom team aliases',
      pending: '❌ No',
      player: '❌ No',
      editor: '❌ No',
      owner: '✅ League',
      admin: '❌ No',
    },
    {
      action: 'Admin Panel: linking accounts, global teams, support inbox',
      pending: '❌ No',
      player: '❌ No',
      editor: '❌ No',
      owner: '❌ No',
      admin: '✅ Yes',
    },
  ];

  private readonly planRowsEn: PlanLimitRow[] = [
    {
      feature: 'Own player profile (1:1 rule)',
      free: '✅ 1 profile',
      pro: '✅ 1 profile',
    },
    {
      feature: 'Creating own leagues and running seasons',
      free: '⚠️ 1 league / 3 seasons',
      pro: '✅ Extended',
    },
    {
      feature: 'Managing couch guests (no account)',
      free: '⚠️ Max 10 guests',
      pro: '✅ Max 100 guests',
    },
    {
      feature: 'Playing in others’ leagues, stats, friends & Season Editor role',
      free: '✅ Yes',
      pro: '✅ Yes',
    },
  ];

  readonly displayRows = computed(() => (this.i18n.lang() === 'en' ? this.rowsEn : this.rowsPl));
  readonly displayPlanRows = computed(() => (this.i18n.lang() === 'en' ? this.planRowsEn : this.planRowsPl));

  cellClass(value: string): string {
    if (value.startsWith('✅')) return 'perm-pill perm-pill--yes';
    if (value.startsWith('⚠️')) return 'perm-pill perm-pill--cond';
    return 'perm-pill perm-pill--no';
  }

  cellIcon(value: string): SpodaIconName {
    if (value.startsWith('✅')) return 'check';
    if (value.startsWith('⚠️')) return 'alert';
    return 'x';
  }

  cellLabel(value: string): string {
    return value.replace(/^[✅❌⚠️]\s*/u, '');
  }
}
