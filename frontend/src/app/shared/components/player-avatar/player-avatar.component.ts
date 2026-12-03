import { Component, effect, input, signal } from '@angular/core';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-player-avatar',
  standalone: true,
  imports: [SpodaIconComponent],
  template: `
    <div class="player-avatar-wrapper" [style.font-size]="fontSize()">
      @if (imageUrl() && !imageFailed()) {
        <img [src]="imageUrl()" alt="Avatar gracza" class="avatar-img" (error)="imageFailed.set(true)" />
      } @else {
        <div class="avatar-placeholder"><app-spoda-icon name="user" [size]="13" /></div>
      }
      <strong class="player-alias">{{ alias() }}</strong>
    </div>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        max-width: 100%;
        min-width: 0;
      }

      .player-avatar-wrapper {
        display: inline-flex;
        align-items: center;
        gap: 0.4em;
        flex-direction: row; /* Forces horizontal layout */
        white-space: nowrap; /* Prevents text from wrapping to the next line */
        max-width: 100%;
        min-width: 0;
        /* Rozmiar czcionki będzie przekazywany z zewnątrz przez input() i sterował wielkością obrazka w 'em' */
      }

      .avatar-img {
        width: 1.8em;
        height: 1.8em;
        border-radius: 50%;
        object-fit: cover;
        flex-shrink: 0;
        border: 1px solid #e2e8f0;
      }

      .avatar-placeholder {
        width: 1.2em;
        height: 1.2em;
        border-radius: 50%;
        background: #f1f5f9;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 1.2em; /* Zwiększamy nieco samą emotkę względem kółka */
        flex-shrink: 0;
        border: 1px solid #e2e8f0;
        color: #94a3b8;
      }

      .player-alias {
        font-size: 1em;
        margin: 0;
        padding: 0;
        color: var(--text-dark, #1e293b);
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .avatar-container {
        display: flex;
        flex-direction: row; /* Forces horizontal layout */
        align-items: center; /* Vertically centers the image and text */
        gap: 8px; /* Adds space between the image and the text */
        white-space: nowrap; /* Prevents text from wrapping to the next line */
      }
    `,
  ],
})
export class PlayerAvatarComponent {
  // Wymagane dane wejściowe
  alias = input.required<string>();
  imageUrl = input<string | null | undefined>(null);

  // Opcjonalny rozmiar fontu (domyślnie 'inherit' dziedziczy z rodzica)
  fontSize = input<string>('inherit');

  imageFailed = signal(false);

  constructor() {
    effect(() => {
      this.imageUrl();
      this.imageFailed.set(false);
    });
  }
}
