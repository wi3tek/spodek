// frontend/src/app/app.ts
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs';
import { LoadingSpinnerComponent } from './features/loading-spinner/loading-spinner.component';
import { HeaderComponent } from './shared/components/header/header.component';
import { HeaderService } from './core/services/header.service';
import { ThemeService } from './core/services/theme.service';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';
import { ConfirmDialogComponent } from './shared/components/confirm-dialog/confirm-dialog.component';
import { ConfirmDialogService } from './core/services/confirm-dialog.service';

interface AppUpdateData {
  version?: string;
  changelog?: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    LoadingSpinnerComponent,
    CommonModule,
    HeaderComponent,
    ToastContainerComponent,
    ConfirmDialogComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  protected readonly title = signal('fifowa-spoda-ui');
  private swUpdate = inject(SwUpdate);
  private confirmDialog = inject(ConfirmDialogService);
  protected headerService = inject(HeaderService);
  private _themeService = inject(ThemeService); // Inicjalizacja motywu przy starcie

  ngOnInit() {
    if (this.swUpdate.isEnabled) {
      this.swUpdate.versionUpdates
        .pipe(filter((evt): evt is VersionReadyEvent => evt.type === 'VERSION_READY'))
        .subscribe(async (evt) => {
          const appData = evt.latestVersion.appData as AppUpdateData | undefined;
          const versionNumber = appData?.version ? ` (wersja ${appData.version})` : '';

          const accepted = await this.confirmDialog.confirm({
            title: 'Nowa wersja ŚPODA•FC',
            message: `Dostępna jest nowa wersja aplikacji${versionNumber}. Czy chcesz przeładować teraz?`,
            confirmText: 'Aktualizuj',
            cancelText: 'Później',
          });
          if (accepted) {
            window.location.reload();
          }
        });
    }
  }
}
