import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  inject,
  input,
  signal,
} from '@angular/core';

@Component({
  selector: 'app-info-tooltip',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './info-tooltip.component.html',
  styleUrl: './info-tooltip.component.scss',
})
export class InfoTooltipComponent {
  private static activeInstance: InfoTooltipComponent | null = null;
  private readonly hostRef = inject(ElementRef<HTMLElement>);

  readonly text = input.required<string>();
  readonly label = input<string>('');
  readonly ariaLabel = input<string>('');
  readonly size = input<number>(15);

  @ViewChild('triggerBtn', { static: false })
  private triggerBtn?: ElementRef<HTMLButtonElement>;

  readonly isOpen = signal(false);
  readonly popoverPos = signal<{ top: number; left: number; above: boolean } | null>(null);

  toggle(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isOpen()) {
      this.close();
      return;
    }
    this.open();
  }

  onMouseEnter(): void {
    if (!this.supportsHover()) return;
    this.open();
  }

  onMouseLeave(): void {
    if (!this.supportsHover()) return;
    this.close();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (!this.isOpen()) return;
    const target = event.target as Node | null;
    if (target && !this.hostRef.nativeElement.contains(target)) {
      this.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) {
      this.close();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.isOpen()) {
      this.updatePosition();
    }
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    if (this.isOpen()) {
      this.close();
    }
  }

  private open(): void {
    if (InfoTooltipComponent.activeInstance && InfoTooltipComponent.activeInstance !== this) {
      InfoTooltipComponent.activeInstance.close();
    }
    InfoTooltipComponent.activeInstance = this;
    this.isOpen.set(true);
    this.updatePosition();
  }

  private close(): void {
    if (InfoTooltipComponent.activeInstance === this) {
      InfoTooltipComponent.activeInstance = null;
    }
    this.isOpen.set(false);
    this.popoverPos.set(null);
  }

  private supportsHover(): boolean {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(hover: hover)').matches);
  }

  private updatePosition(): void {
    if (typeof window === 'undefined') return;
    const btnEl = this.triggerBtn?.nativeElement ?? this.hostRef.nativeElement;
    const rect = btnEl.getBoundingClientRect();
    const maxWidth = Math.min(272, window.innerWidth - 24);
    const halfW = maxWidth / 2;
    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.max(12, Math.min(centerX - halfW, window.innerWidth - maxWidth - 12));
    const showAbove = rect.top > 130;
    const top = showAbove ? rect.top - 8 : rect.bottom + 8;

    this.popoverPos.set({
      top,
      left: clampedLeft,
      above: showAbove,
    });
  }
}
