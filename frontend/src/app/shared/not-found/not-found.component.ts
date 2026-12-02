import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TeamShieldComponent } from '../components/team-shield/team-shield.component';
import { AuthService } from '../../core/services/auth.service';
import { HeaderService } from '../../core/services/header.service';
import { I18nService } from '../../core/services/i18n.service';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [CommonModule, RouterLink, TeamShieldComponent],
  templateUrl: './not-found.component.html',
  styleUrls: ['./not-found.component.scss'],
})
export class NotFoundComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly headerService = inject(HeaderService);
  public readonly i18n = inject(I18nService);

  errorMessage: string = 'Nie możesz tak...';

  ngOnInit() {
    this.headerService.setState({
      title: 'ŚPODA•FC',
      backLink: null,
      backText: undefined,
      isReadOnly: !this.authService.isTokenValid(),
      isVisible: this.authService.isTokenValid(),
    });
  }
}
