import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TeamModalComponent } from '../team-modal/team-modal.component';
import { AdminService } from '../../../core/services/admin.service';
import { TeamShieldComponent } from '../../../shared/components/team-shield/team-shield.component';
import { CommonService } from '../../../core/services/common.service';
import { I18nService } from '../../../core/services/i18n.service';
import { Team } from '../../../core/models/team.model';

@Component({
  selector: 'app-admin-teams',
  imports: [TeamShieldComponent, TeamModalComponent, FormsModule, CommonModule],
  templateUrl: './admin-teams.component.html',
  styleUrls: ['./../admin.component.scss'],
})
export class AdminTeamsComponent {
  public adminService = inject(AdminService);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);

  teamSearchTerm = signal('');
  teamCurrentPage = signal(1);
  pageSizeTeams = 10;

  isModalOpen = signal(false);
  editingTeam = signal<Team | null>(null);

  filteredTeams = computed(() => {
    const term = this.teamSearchTerm().toLowerCase();
    return this.adminService
      .teams()
      .filter((t) => t.name.toLowerCase().includes(term) || t.alias?.toLowerCase().includes(term));
  });

  paginatedTeams = computed(() => {
    const start = (this.teamCurrentPage() - 1) * this.pageSizeTeams;
    return this.filteredTeams().slice(start, start + this.pageSizeTeams);
  });

  totalTeamPages = computed(() => Math.ceil(this.filteredTeams().length / this.pageSizeTeams));

  openModal(team: Team | null) {
    this.editingTeam.set(team);
    this.isModalOpen.set(true);
  }

  closeModal() {
    this.isModalOpen.set(false);
    this.editingTeam.set(null);
  }

  handleModalSaved() {
    this.closeModal();
  }

  goToPage(event: any) {
    const target = Number.parseInt(event.target.value, 10);
    if (!Number.isNaN(target) && target >= 1 && target <= this.totalTeamPages()) {
      this.teamCurrentPage.set(target);
    } else {
      event.target.value = this.teamCurrentPage();
    }
  }
}
