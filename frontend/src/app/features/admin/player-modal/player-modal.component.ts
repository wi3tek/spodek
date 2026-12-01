import { Component, OnInit, inject, input, output, HostListener, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { LeagueService } from '../../../core/services/league.service';
import { ToastService } from '../../../core/services/toast.service';
import { Player } from '../../../core/models/player.model';
import { League } from '../../../core/models/league.model';

@Component({
  selector: 'app-player-modal',
  imports: [FormsModule, CommonModule],
  templateUrl: './player-modal.component.html',
  styleUrls: ['./../admin.component.scss'],
})
export class PlayerModalComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly leagueService = inject(LeagueService);
  private readonly toast = inject(ToastService);

  player = input<Player | null>(null);
  defaultLeagueId = input<string | null>(null);

  closeOut = output<void>();
  savedOut = output<void>();

  isEditMode = false;
  leagues = signal<League[]>([]);
  errorMsg = signal<string | null>(null);
  formData: Player = { id: '', name: '', alias: '', imageUrl: '', leagueId: null };

  @HostListener('document:keydown.escape')
  handleEscape() {
    this.close();
  }

  ngOnInit() {
    this.leagueService.getLeagues().subscribe((list) => {
      this.leagues.set(list.filter((l) => l.canManage));
    });

    const p = this.player();
    if (p) {
      this.isEditMode = true;
      this.formData = { ...p };
    } else {
      this.formData.leagueId = this.defaultLeagueId() ?? null;
    }
  }

  close() {
    this.closeOut.emit();
  }

  isAliasUnique(alias: string, leagueId?: string | null, excludeId?: string): boolean {
    const normalizedLeague = leagueId || null;
    return !this.adminService
      .players()
      .some(
        (p) =>
          p.alias.toLowerCase() === alias.toLowerCase() &&
          (p.leagueId || null) === normalizedLeague &&
          p.id !== excludeId,
      );
  }

  save() {
    this.errorMsg.set(null);
    if (!this.formData.name?.trim() || !this.formData.alias?.trim()) {
      this.errorMsg.set('Wypełnij imię i ksywkę gracza!');
      return;
    }

    if (!this.isAliasUnique(this.formData.alias.trim(), this.formData.leagueId, this.formData.id)) {
      this.errorMsg.set('Gracz o tej ksywce już istnieje w tej lidze.');
      return;
    }

    if (this.isEditMode) {
      this.adminService.updatePlayer(this.formData).subscribe({
        next: () => {
          this.toast.show('Zapisano zmiany gracza');
          this.savedOut.emit();
        },
        error: (err) => this.errorMsg.set(err?.error?.message || 'Błąd zapisu gracza'),
      });
    } else {
      const { id, ...newPlayer } = this.formData;
      this.adminService.addPlayer(newPlayer).subscribe({
        next: () => {
          this.toast.show('Dodano nowego gracza');
          this.savedOut.emit();
        },
        error: (err) => this.errorMsg.set(err?.error?.message || 'Błąd dodawania gracza'),
      });
    }
  }
}
