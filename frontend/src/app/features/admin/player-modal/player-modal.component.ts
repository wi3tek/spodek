import { Component, OnInit, inject, input, output, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { Player } from '../../../core/models/player.model';

@Component({
  selector: 'app-player-modal',
  imports: [FormsModule, CommonModule],
  templateUrl: './player-modal.component.html',
  styleUrls: ['./../admin.component.scss'],
})
export class PlayerModalComponent implements OnInit {
  private readonly adminService = inject(AdminService);

  player = input<Player | null>(null);

  // Angular 19 Output syntax
  closeOut = output<void>();
  savedOut = output<void>();

  isEditMode = false;
  formData: Player = { id: '', name: '', alias: '', imageUrl: '' };

  @HostListener('document:keydown.escape', ['$event'])
  handleEscape() {
    this.close();
  }

  ngOnInit() {
    const p = this.player();
    if (p) {
      this.isEditMode = true;
      this.formData = { ...p };
    }
  }

  close() {
    this.closeOut.emit();
  }

  isAliasUnique(alias: string, excludeId?: string): boolean {
    return !this.adminService
      .players()
      .some((p) => p.alias.toLowerCase() === alias.toLowerCase() && p.id !== excludeId);
  }

  save() {
    if (!this.formData.name || !this.formData.alias) {
      alert('Wypełnij imię i ksywkę!');
      return;
    }

    if (!this.isAliasUnique(this.formData.alias, this.formData.id)) {
      alert('BŁĄD: Nazwa gracza (ksywka) jest już zajęta!');
      return;
    }

    if (this.isEditMode) {
      this.adminService.updatePlayer(this.formData).subscribe(() => this.savedOut.emit());
    } else {
      const { id, ...newPlayer } = this.formData;
      this.adminService.addPlayer(newPlayer).subscribe(() => this.savedOut.emit());
    }
  }
}
