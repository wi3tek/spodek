import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlayerModalComponent } from '../player-modal/player-modal.component';
import { AdminService } from '../../../core/services/admin.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/services/i18n.service';
import { Player } from '../../../core/models/player.model';

@Component({
  selector: 'app-admin-players',
  standalone: true,
  imports: [CommonModule, FormsModule, PlayerModalComponent],
  templateUrl: './admin-players.component.html',
  styleUrls: ['./../admin.component.scss'],
})
export class AdminPlayersComponent {
  public adminService = inject(AdminService);
  public i18n = inject(I18nService);
  private confirmDialog = inject(ConfirmDialogService);
  private toast = inject(ToastService);

  playerSearchTerm = signal('');
  playerCurrentPage = signal(1);
  pageSizePlayers = 10;

  // Stan Modala
  isModalOpen = signal(false);
  editingPlayer = signal<Player | null>(null);
  failedAvatarIds = signal<Set<string>>(new Set());

  markAvatarFailed(playerId?: string) {
    if (!playerId) return;
    this.failedAvatarIds.update((prev) => {
      const next = new Set(prev);
      next.add(playerId);
      return next;
    });
  }

  filteredPlayers = computed(() => {
    const term = this.playerSearchTerm().toLowerCase();
    return this.adminService
      .players()
      .filter((p) => p.name.toLowerCase().includes(term) || p.alias.toLowerCase().includes(term));
  });

  paginatedPlayers = computed(() => {
    const start = (this.playerCurrentPage() - 1) * this.pageSizePlayers;
    return this.filteredPlayers().slice(start, start + this.pageSizePlayers);
  });

  totalPlayerPages = computed(() =>
    Math.ceil(this.filteredPlayers().length / this.pageSizePlayers),
  );

  openModal(player: Player | null) {
    this.editingPlayer.set(player);
    this.isModalOpen.set(true);
  }

  closeModal() {
    this.isModalOpen.set(false);
    this.editingPlayer.set(null);
  }

  handleModalSaved() {
    this.closeModal();
    // Lista zaktualizuje się automatycznie, bo AdminService wysyła nową paczkę do sygnału 'players'
  }

  goToPage(event: any) {
    const target = Number.parseInt(event.target.value, 10);
    if (!Number.isNaN(target) && target >= 1 && target <= this.totalPlayerPages()) {
      this.playerCurrentPage.set(target);
    } else {
      event.target.value = this.playerCurrentPage();
    }
  }

  async deletePlayer(id: string) {
    const ok = await this.confirmDialog.confirm({
      title: 'Usuwanie gracza',
      message: 'Czy na pewno chcesz usunąć tego gracza? (Operacja możliwa tylko bez rozegranych meczów).',
      confirmText: 'Usuń gracza',
      variant: 'danger',
    });
    if (!ok) return;

    this.adminService.deletePlayer(id).subscribe({
      next: () => this.toast.show('Gracz został usunięty.'),
      error: (err) =>
        this.toast.show(
          err?.error?.message || (typeof err.error === 'string' ? err.error : 'Nie udało się usunąć gracza.'),
          'error',
        ),
    });
  }
}
