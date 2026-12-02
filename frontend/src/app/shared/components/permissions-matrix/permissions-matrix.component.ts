import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';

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
  imports: [CommonModule],
  template: `
    <div class="matrix-wrap">
      <div class="matrix-scroll">
        <table class="matrix-table" aria-label="Macierz ról i uprawnień w ŚPODA FC">
          <thead>
            <tr>
              <th>Uprawnienie / Akcja</th>
              <th>Oczekujący</th>
              <th>Gracz</th>
              <th>Edytor sezonu</th>
              <th>Właściciel ligi</th>
              <th>Administrator</th>
            </tr>
          </thead>
          <tbody>
            @for (row of rows; track row.action) {
              <tr>
                <td class="action-cell">
                  <strong>{{ row.action }}</strong>
                  @if (row.hint) {
                    <small class="action-hint">{{ row.hint }}</small>
                  }
                </td>
                <td><span [class]="cellClass(row.pending)">{{ row.pending }}</span></td>
                <td><span [class]="cellClass(row.player)">{{ row.player }}</span></td>
                <td><span [class]="cellClass(row.editor)">{{ row.editor }}</span></td>
                <td><span [class]="cellClass(row.owner)">{{ row.owner }}</span></td>
                <td><span [class]="cellClass(row.admin)">{{ row.admin }}</span></td>
              </tr>
            }
          </tbody>
        </table>
      </div>

      <div class="plans-box">
        <h4>💳 Plany konta: Konto darmowe vs Konto PRO</h4>
        <div class="matrix-scroll">
          <table class="matrix-table matrix-table--plans" aria-label="Porównanie planów konta">
            <thead>
              <tr>
                <th>Funkcja / Limit</th>
                <th>Konto darmowe</th>
                <th>Konto PRO</th>
              </tr>
            </thead>
            <tbody>
              @for (plan of planRows; track plan.feature) {
                <tr>
                  <td class="action-cell"><strong>{{ plan.feature }}</strong></td>
                  <td><span [class]="cellClass(plan.free)">{{ plan.free }}</span></td>
                  <td><span [class]="cellClass(plan.pro)">{{ plan.pro }}</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      <p class="matrix-legend">
        <strong>ℹ️ Wskazówka:</strong> Nowe konto zaczyna jako <strong>Oczekujący</strong>.
        Po weryfikacji przez Administratora i podpięciu profilu gracza rola zmienia się automatycznie na
        <strong>Gracz</strong>, a ligi tego gracza pojawiają się w <em>Moich ligach</em>.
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
      }

      .matrix-table tbody td {
        padding: 9px 8px;
        text-align: center;
        border-bottom: 1px solid var(--border-color, #e2e8f0);
        color: var(--text-dark);
        vertical-align: middle;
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
        display: inline-block;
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
  readonly rows: PermissionRow[] = [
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
      action: 'Przeglądanie swoich lig i statystyk',
      hint: 'Ligi, w których gra Twój gracz, ligi publiczne lub obserwowane',
      pending: '⚠️ Publiczne',
      player: '✅ Tak',
      editor: '✅ Tak',
      owner: '✅ Tak',
      admin: '✅ Tak',
    },
    {
      action: 'Tworzenie własnego gracza (Wolny Strzelec)',
      hint: 'Usuwanie możliwe wyłącznie, gdy gracz nie ma rozegranych meczów',
      pending: '❌ Nie',
      player: '✅ Wg planu',
      editor: '✅ Wg planu',
      owner: '✅ Wg planu',
      admin: '✅ Tak',
    },
    {
      action: 'Komentarze w lidze oraz zapraszanie znajomych',
      hint: 'Komentowanie meczów wyłącznie w aktywnym sezonie (po zakończeniu sezonu zablokowane)',
      pending: '❌ Nie',
      player: '✅ Tak',
      editor: '✅ Tak',
      owner: '✅ Tak',
      admin: '✅ Tak',
    },
    {
      action: 'Dodawanie, edycja i usuwanie meczów oraz obecności',
      hint: 'Edytor wyłącznie w sezonach, do których przypisał go właściciel',
      pending: '❌ Nie',
      player: '❌ Nie',
      editor: '✅ Sezon',
      owner: '✅ Liga',
      admin: '✅ Wszędzie',
    },
    {
      action: 'Dodawanie i edycja gości kanapowych (bez konta)',
      hint: 'Edytor edytuje tylko własnych gości; właściciel również gości ze swojej ligi',
      pending: '❌ Nie',
      player: '❌ Nie',
      editor: '⚠️ Właśni',
      owner: '✅ Liga',
      admin: '✅ Wszędzie',
    },
    {
      action: 'Tworzenie ligi i nowych sezonów',
      hint: 'Wymaga Konta PRO; twórca ligi zostaje automatycznie jej właścicielem',
      pending: '❌ Nie',
      player: '⚠️ Konto PRO',
      editor: '❌ Nie',
      owner: '✅ Tak',
      admin: '✅ Tak',
    },
    {
      action: 'Nadawanie roli Edytora sezonu i własne drużyny/aliasy',
      pending: '❌ Nie',
      player: '❌ Nie',
      editor: '❌ Nie',
      owner: '✅ Liga',
      admin: '✅ Wszędzie',
    },
    {
      action: 'Panel Administratora: wiązanie kont, globalne drużyny, migracje',
      pending: '❌ Nie',
      player: '❌ Nie',
      editor: '❌ Nie',
      owner: '❌ Nie',
      admin: '✅ Tak',
    },
  ];

  readonly planRows: PlanLimitRow[] = [
    {
      feature: 'Liczba własnych graczy (Wolny Strzelec)',
      free: '⚠️ Maks. 1 gracz',
      pro: '✅ Bez limitu',
    },
    {
      feature: 'Tworzenie własnych lig i prowadzenie sezonów',
      free: '❌ Niedostępne',
      pro: '✅ Tak',
    },
    {
      feature: 'Gra w ligach innych osób, statystyki, znajomi i rola Edytora sezonu',
      free: '✅ Tak',
      pro: '✅ Tak',
    },
  ];

  cellClass(value: string): string {
    if (value.startsWith('✅')) return 'perm-pill perm-pill--yes';
    if (value.startsWith('⚠️')) return 'perm-pill perm-pill--cond';
    return 'perm-pill perm-pill--no';
  }
}
