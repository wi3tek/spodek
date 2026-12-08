import { CommonModule } from '@angular/common';
import {
  Component,
  HostListener,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  CupBracketResponse,
  CupTiedEntryDto,
} from '../../../core/models/season.model';
import { I18nService } from '../../../core/services/i18n.service';
import { SeasonService } from '../../../core/services/season.service';
import { ToastService } from '../../../core/services/toast.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';

interface TieResolutionGroup {
  tieContext: string;
  tieContextLabel: string;
  fromPosition: number;
  toPosition: number;
  qualifyingCutoff: number;
  entries: CupTiedEntryDto[];
}

@Component({
  selector: 'app-cup-tie-resolution-modal',
  standalone: true,
  imports: [CommonModule, SpodaIconComponent, TeamCrestComponent],
  templateUrl: './cup-tie-resolution-modal.component.html',
  styleUrls: ['./cup-tie-resolution-modal.component.scss'],
})
export class CupTieResolutionModalComponent {
  private readonly seasonService = inject(SeasonService);
  private readonly toast = inject(ToastService);
  public readonly i18n = inject(I18nService);

  seasonId = input.required<string>();
  tiedEntries = input.required<CupTiedEntryDto[]>();
  overwriteExisting = input<boolean>(false);

  closeOut = output<void>();
  resolvedOut = output<CupBracketResponse>();

  groups = signal<TieResolutionGroup[]>([]);
  submitting = signal<boolean>(false);
  error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const entries = this.tiedEntries() ?? [];
      this.groups.set(this.groupEntries(entries));
      this.error.set(null);
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.submitting()) {
      this.closeOut.emit();
    }
  }

  private groupEntries(entries: CupTiedEntryDto[]): TieResolutionGroup[] {
    const map = new Map<string, TieResolutionGroup>();
    for (const item of entries) {
      let group = map.get(item.tieContext);
      if (!group) {
        group = {
          tieContext: item.tieContext,
          tieContextLabel: item.tieContextLabel,
          fromPosition: item.fromPosition,
          toPosition: item.toPosition,
          qualifyingCutoff: item.qualifyingCutoff,
          entries: [],
        };
        map.set(item.tieContext, group);
      }
      group.entries.push(item);
    }
    return Array.from(map.values());
  }

  moveEntry(tieContext: string, index: number, delta: -1 | 1): void {
    if (this.submitting()) return;
    this.groups.update((list) =>
      list.map((g) => {
        if (g.tieContext !== tieContext) return g;
        const target = index + delta;
        if (target < 0 || target >= g.entries.length) return g;
        const copy = [...g.entries];
        [copy[index], copy[target]] = [copy[target], copy[index]];
        return { ...g, entries: copy };
      }),
    );
  }

  promoteToTop(tieContext: string, index: number): void {
    if (this.submitting() || index <= 0) return;
    this.groups.update((list) =>
      list.map((g) => {
        if (g.tieContext !== tieContext) return g;
        const copy = [...g.entries];
        const [picked] = copy.splice(index, 1);
        copy.unshift(picked);
        return { ...g, entries: copy };
      }),
    );
  }

  isQualifyingPosition(group: TieResolutionGroup, index: number): boolean {
    const pos = group.fromPosition + index;
    return pos <= group.qualifyingCutoff;
  }

  submit(): void {
    if (this.submitting()) return;
    const entryIds = this.groups().flatMap((g) => g.entries.map((e) => e.entryId));
    if (entryIds.length === 0) return;

    this.submitting.set(true);
    this.error.set(null);

    this.seasonService
      .resolveCupTie(this.seasonId(), {
        entryIds,
        overwriteExisting: this.overwriteExisting(),
      })
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          if (res.requiresTieResolution && res.tiedEntries?.length) {
            this.groups.set(this.groupEntries(res.tiedEntries));
            this.toast.show(
              this.i18n.pick(
                'Kolejność zapisana. Rozstrzygnij kolejny remis na granicy awansu.',
                'Order saved. Please resolve the next tie on the qualification cutoff.',
              ),
            );
            return;
          }
          this.resolvedOut.emit(res);
        },
        error: (err) => {
          this.submitting.set(false);
          this.error.set(
            err?.error?.message ||
              this.i18n.pick(
                'Nie udało się zapisać rozstrzygnięcia remisu.',
                'Failed to save tie resolution.',
              ),
          );
        },
      });
  }
}
