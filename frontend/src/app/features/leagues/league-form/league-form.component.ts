import { Router } from '@angular/router';
import { Component, inject, signal } from '@angular/core';
import { LeagueService } from '../../../core/services/league.service';
import { NonNullableFormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-league-form',
  imports: [ReactiveFormsModule, CommonModule],
  templateUrl: './league-form.component.html',
  styleUrl: './league-form.component.scss',
})
export class LeagueFormComponent {
  private fb = inject(NonNullableFormBuilder);
  private leagueService = inject(LeagueService);
  private router = inject(Router);

  errorMsg = signal<string | null>(null);

  leagueForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(3)]],
    visibility: ['PRIVATE' as 'PRIVATE' | 'PUBLIC'],
  });

  onSubmit() {
    if (this.leagueForm.valid) {
      this.errorMsg.set(null);
      this.leagueService.createLeague(this.leagueForm.getRawValue()).subscribe({
        next: () => {
          this.router.navigate(['/dashboard']);
        },
        error: (err) => {
          this.errorMsg.set(err?.error?.message || 'Nie udało się utworzyć ligi.');
        },
      });
    }
  }

  cancel() {
    this.router.navigate(['/dashboard']);
  }
}
