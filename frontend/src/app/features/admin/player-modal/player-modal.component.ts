import { ChangeDetectorRef, Component, OnInit, inject, input, output, HostListener, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/services/i18n.service';
import { Player } from '../../../core/models/player.model';

@Component({
  selector: 'app-player-modal',
  imports: [FormsModule, CommonModule],
  templateUrl: './player-modal.component.html',
  styleUrls: ['./../admin.component.scss'],
})
export class PlayerModalComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly toast = inject(ToastService);
  private readonly cdr = inject(ChangeDetectorRef);
  public readonly i18n = inject(I18nService);

  player = input<Player | null>(null);
  defaultLeagueId = input<string | null>(null);

  closeOut = output<void>();
  savedOut = output<void>();

  isEditMode = false;
  errorMsg = signal<string | null>(null);
  failedAvatarUrl = signal<string | null>(null);
  formData: Player = { id: '', name: '', alias: '', imageUrl: '', leagueId: null };

  @HostListener('document:keydown.escape')
  handleEscape() {
    this.close();
  }

  ngOnInit() {
    const p = this.player();
    this.failedAvatarUrl.set(null);
    if (p) {
      this.isEditMode = true;
      this.formData = { ...p, leagueId: null };
    } else {
      this.formData.leagueId = null;
    }
  }

  onImageUrlChange(value: string) {
    const nextUrl = value ?? '';
    if (nextUrl.trim() !== (this.formData.imageUrl || '').trim()) {
      this.failedAvatarUrl.set(null);
    }
    this.formData.imageUrl = nextUrl;
  }

  onAvatarError() {
    this.failedAvatarUrl.set((this.formData.imageUrl || '').trim() || null);
    this.cdr.detectChanges();
  }

  close() {
    this.closeOut.emit();
  }

  isAliasUnique(alias: string, excludeId?: string): boolean {
    const normalized = alias.trim().toLowerCase();
    return !this.adminService
      .players()
      .some((p) => p.alias.trim().toLowerCase() === normalized && p.id !== excludeId);
  }

  save() {
    this.errorMsg.set(null);
    if (!this.formData.alias?.trim()) {
      this.errorMsg.set('Wypełnij ksywkę (alias) gracza!');
      return;
    }

    if (!this.isAliasUnique(this.formData.alias, this.formData.id)) {
      this.errorMsg.set('Gracz o tej ksywce już istnieje w systemie.');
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
