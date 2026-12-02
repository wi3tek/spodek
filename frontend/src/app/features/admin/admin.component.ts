import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../core/services/admin.service';
import { HeaderService } from '../../core/services/header.service';
import { I18nService } from '../../core/services/i18n.service';
import { AdminPlayersComponent } from './admin-players/admin-players.component';
import { AdminTeamsComponent } from './admin-teams/admin-teams.component';
import { AdminUsersComponent } from './admin-users/admin-users.component';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, AdminPlayersComponent, AdminTeamsComponent, AdminUsersComponent],
  templateUrl: './admin.component.html',
  styleUrls: ['./admin.component.scss'],
})
export class AdminComponent implements OnInit {
  private readonly headerService = inject(HeaderService);
  private readonly adminService = inject(AdminService);
  public readonly i18n = inject(I18nService);

  activeTab = signal<'players' | 'teams' | 'users'>('players');

  ngOnInit() {
    this.headerService.setState({ title: this.i18n.t('nav.adminPanel') });
    this.adminService.loadPlayers();
    this.adminService.loadTeams();
  }
}
