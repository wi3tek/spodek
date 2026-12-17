import {
  Component,
  HostListener,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  TEAM_NO_COUNTRY_FILTER,
  Team,
  TeamCategoryFilter,
  TeamContinentFilter,
  extractTeamContinentFilterOptions,
  extractTeamCountryFilterOptions,
  getTeamCategoryFilterOptions,
  getTeamContinentLabel,
  getTeamContinentValue,
  getTeamCountryLabel,
  isNationalCategoryFilter,
  matchesTeamFilters,
  matchesTeamSearch,
} from '../../../core/models/team.model';
import { I18nService } from '../../../core/services/i18n.service';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../team-crest/team-crest.component';

@Component({
  selector: 'app-team-picker-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent, TeamCrestComponent],
  templateUrl: './team-picker-modal.html',
  styleUrls: ['./team-picker-modal.scss'],
})
export class TeamPickerModalComponent implements OnInit {
  public readonly i18n = inject(I18nService);

  readonly PAGE_SIZE = 60;
  readonly noCountryFilterValue = TEAM_NO_COUNTRY_FILTER;

  mode = input<'multi' | 'single'>('single');
  teams = input<Team[]>([]);
  leagueAliases = input<Record<string, string>>({});
  initialSelectedIds = input<string[]>([]);
  disabledTeamIds = input<string[]>([]);
  maxSelected = input<number | null>(null);
  title = input<string>('');

  closeOut = output<void>();
  teamSelected = output<Team>();
  selectionConfirmed = output<Team[]>();

  selectedCategory = signal<TeamCategoryFilter>('ALL');
  selectedContinent = signal<TeamContinentFilter>('ALL');
  selectedCountry = signal<string>('ALL');
  searchQuery = signal<string>('');
  showOnlySelected = signal<boolean>(false);
  visibleLimit = signal<number>(this.PAGE_SIZE);
  selectedIds = signal<string[]>([]);

  readonly resolvedTitle = computed(() => {
    const custom = this.title().trim();
    if (custom) return custom;
    return this.mode() === 'multi'
      ? this.i18n.pick('Wybierz drużyny', 'Select teams')
      : this.i18n.pick('Wybierz drużynę', 'Select team');
  });

  readonly selectedIdSet = computed<Set<string>>(() => new Set(this.selectedIds()));
  readonly disabledIdSet = computed<Set<string>>(
    () => new Set(this.disabledTeamIds().filter(Boolean)),
  );
  readonly selectedCount = computed<number>(() => this.selectedIds().length);

  readonly isLimitReached = computed<boolean>(() => {
    const max = this.maxSelected();
    return this.mode() === 'multi' && max !== null && this.selectedIds().length >= max;
  });

  readonly showCountryFilter = computed<boolean>(
    () => !isNationalCategoryFilter(this.selectedCategory()),
  );

  readonly sortedTeams = computed<Team[]>(() => {
    const aliases = this.leagueAliases();
    const collator = new Intl.Collator(this.i18n.lang(), { sensitivity: 'base' });
    return [...this.teams()].sort((a, b) => {
      const ovrA = a.overallRating != null && a.overallRating > 0 ? Number(a.overallRating) : -1;
      const ovrB = b.overallRating != null && b.overallRating > 0 ? Number(b.overallRating) : -1;
      if (ovrA !== ovrB) return ovrB - ovrA;
      return collator.compare(this.getDisplayName(a, aliases), this.getDisplayName(b, aliases));
    });
  });

  readonly categoryCounts = computed<Record<TeamCategoryFilter, number>>(() => {
    const counts: Record<TeamCategoryFilter, number> = {
      ALL: 0,
      '0': 0,
      '1': 0,
      '2': 0,
      '3': 0,
    };
    for (const t of this.teams()) {
      counts.ALL++;
      const key = String(t.type ?? 0) as TeamCategoryFilter;
      if (key in counts) {
        counts[key]++;
      }
    }
    return counts;
  });

  readonly categoryOptions = computed(() => {
    const counts = this.categoryCounts();
    return getTeamCategoryFilterOptions(this.i18n.lang()).map((opt) => ({
      ...opt,
      count: counts[opt.value] ?? 0,
    }));
  });

  readonly continentOptions = computed(() =>
    extractTeamContinentFilterOptions(
      this.sortedTeams(),
      this.i18n.lang(),
      this.selectedCategory(),
    ),
  );

  readonly countryOptions = computed(() => {
    if (!this.showCountryFilter()) {
      return { countries: [], noCountryCount: 0 };
    }
    return extractTeamCountryFilterOptions(
      this.sortedTeams(),
      this.i18n.lang(),
      this.selectedCategory(),
      this.selectedContinent(),
    );
  });

  readonly hasActiveFilters = computed<boolean>(
    () =>
      this.selectedCategory() !== 'ALL' ||
      this.selectedContinent() !== 'ALL' ||
      this.selectedCountry() !== 'ALL' ||
      this.searchQuery().trim().length > 0,
  );

  readonly filteredTeams = computed<Team[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const aliases = this.leagueAliases();

    if (this.mode() === 'multi' && this.showOnlySelected()) {
      const selectedSet = this.selectedIdSet();
      return this.sortedTeams().filter(
        (t) =>
          Boolean(t.id && selectedSet.has(t.id)) &&
          matchesTeamSearch(t, query, t.id ? aliases[t.id] : null),
      );
    }

    const category = this.selectedCategory();
    const continent = this.selectedContinent();
    const country = this.showCountryFilter() ? this.selectedCountry() : 'ALL';

    return this.sortedTeams().filter(
      (t) =>
        matchesTeamFilters(t, category, country, continent) &&
        matchesTeamSearch(t, query, t.id ? aliases[t.id] : null),
    );
  });

  readonly visibleTeams = computed<Team[]>(() =>
    this.filteredTeams().slice(0, this.visibleLimit()),
  );

  readonly hasMoreTeams = computed<boolean>(
    () => this.filteredTeams().length > this.visibleLimit(),
  );

  readonly remainingTeamsCount = computed<number>(() =>
    Math.max(0, this.filteredTeams().length - this.visibleLimit()),
  );

  ngOnInit(): void {
    if (this.mode() === 'multi') {
      const uniqueInitial = Array.from(new Set(this.initialSelectedIds().filter(Boolean)));
      this.selectedIds.set(uniqueInitial);
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    event.stopPropagation();
    this.closeOut.emit();
  }

  setCategory(category: TeamCategoryFilter): void {
    this.selectedCategory.set(category);
    this.showOnlySelected.set(false);
    this.visibleLimit.set(this.PAGE_SIZE);

    if (isNationalCategoryFilter(category)) {
      this.selectedCountry.set('ALL');
    }

    const currentContinent = this.selectedContinent();
    if (
      currentContinent !== 'ALL' &&
      !this.continentOptions().some((o) => o.value === currentContinent)
    ) {
      this.selectedContinent.set('ALL');
    }

    this.ensureValidCountrySelection();
  }

  setContinent(continent: TeamContinentFilter): void {
    this.selectedContinent.set(continent);
    this.visibleLimit.set(this.PAGE_SIZE);
    this.ensureValidCountrySelection();
  }

  setCountry(country: string): void {
    this.selectedCountry.set(country);
    this.visibleLimit.set(this.PAGE_SIZE);
  }

  setSearchQuery(query: string): void {
    this.searchQuery.set(query);
    this.visibleLimit.set(this.PAGE_SIZE);
  }

  toggleShowOnlySelected(): void {
    this.showOnlySelected.update((v) => !v);
    this.visibleLimit.set(this.PAGE_SIZE);
  }

  resetFilters(): void {
    this.selectedCategory.set('ALL');
    this.selectedContinent.set('ALL');
    this.selectedCountry.set('ALL');
    this.searchQuery.set('');
    this.showOnlySelected.set(false);
    this.visibleLimit.set(this.PAGE_SIZE);
  }

  clearSelection(): void {
    this.selectedIds.set([]);
  }

  showMore(): void {
    this.visibleLimit.update((limit) => limit + this.PAGE_SIZE);
  }

  isSelected(team: Team): boolean {
    return Boolean(team.id && this.selectedIdSet().has(team.id));
  }

  isTileDisabled(team: Team): boolean {
    if (!team.id) return true;
    if (this.disabledIdSet().has(team.id)) return true;
    if (this.mode() === 'multi' && !this.isSelected(team) && this.isLimitReached()) {
      return true;
    }
    return false;
  }

  onTileClick(team: Team): void {
    if (this.isTileDisabled(team) || !team.id) return;

    if (this.mode() === 'single') {
      this.teamSelected.emit(team);
      return;
    }

    const id = team.id;
    this.selectedIds.update((current) => {
      if (current.includes(id)) {
        return current.filter((item) => item !== id);
      }
      const max = this.maxSelected();
      if (max !== null && current.length >= max) {
        return current;
      }
      return [...current, id];
    });
  }

  confirmSelection(): void {
    if (this.mode() !== 'multi') return;
    const byId = new Map<string, Team>();
    for (const t of this.teams()) {
      if (t.id) byId.set(t.id, t);
    }
    const result: Team[] = [];
    for (const id of this.selectedIds()) {
      const team = byId.get(id);
      if (team) result.push(team);
    }
    this.selectionConfirmed.emit(result);
  }

  getDisplayName(team: Team, aliases: Record<string, string> = this.leagueAliases()): string {
    const alias = team.id ? (aliases[team.id] ?? null) : null;
    return this.i18n.resolveTeamName(team, alias, team.name || team.alias || '');
  }

  getSubLabel(team: Team): string {
    if (isNationalCategoryFilter(String(team.type ?? 0) as TeamCategoryFilter)) {
      return getTeamContinentLabel(getTeamContinentValue(team), this.i18n.lang());
    }
    return getTeamCountryLabel(team, this.i18n.lang());
  }

  getOvrDisplay(team: Team): string {
    return team.overallRating != null && team.overallRating > 0 ? String(team.overallRating) : '—';
  }

  private ensureValidCountrySelection(): void {
    if (!this.showCountryFilter()) {
      this.selectedCountry.set('ALL');
      return;
    }
    const current = this.selectedCountry();
    if (current === 'ALL') return;
    const opts = this.countryOptions();
    if (current === TEAM_NO_COUNTRY_FILTER) {
      if (opts.noCountryCount === 0) {
        this.selectedCountry.set('ALL');
      }
    } else if (!opts.countries.some((c) => c.key === current)) {
      this.selectedCountry.set('ALL');
    }
  }
}
