import { CommonModule } from '@angular/common';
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
import { FormsModule } from '@angular/forms';
import {
  CupBracketMode,
  CupBracketPairingMethod,
  CupBracketSlot,
  CupConfig,
  CupCrossGroupRankingMethod,
  CupEntry,
  CupGroupConfig,
  CupGroupTieBreaker,
  CupPlayerFormat,
  CupPlayerTableSortBy,
  CupStageStructure,
  Season,
} from '../../../core/models/season.model';
import { League, LeagueMatchFormat } from '../../../core/models/league.model';
import { Player } from '../../../core/models/player.model';
import { AdminService } from '../../../core/services/admin.service';
import { CommonService } from '../../../core/services/common.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { I18nService } from '../../../core/services/i18n.service';
import { LeagueService } from '../../../core/services/league.service';
import { SeasonService, EditorCandidate } from '../../../core/services/season.service';
import { StatsService } from '../../../core/services/stats.service';
import { ToastService } from '../../../core/services/toast.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { PlayerPickerPanelComponent } from '../../../shared/components/player-picker-panel/player-picker-panel.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';
import {
  CupQualificationPlan,
  computeCupQualificationPlan,
  distributeParticipantsIntoGroups,
} from '../../../shared/utils/cup-qualification.util';

export interface CupPresetDefinition {
  id: string;
  labelPl: string;
  labelEn: string;
  subtitlePl: string;
  subtitleEn: string;
  stageStructure: CupStageStructure;
  knockoutTargetSize: number;
  thirdPlaceMatch: boolean;
  twoLeggedKnockout: boolean;
  singleMatchFinal: boolean;
  groupTieBreaker: CupGroupTieBreaker;
  crossGroupRankingMethod: CupCrossGroupRankingMethod;
  groupCount: number;
  groupSize: number;
  swissSize?: number;
}

export const CUP_PRESETS: CupPresetDefinition[] = [
  {
    id: 'WC_2026',
    labelPl: 'MŚ 2026',
    labelEn: 'World Cup 2026',
    subtitlePl: '48 drużyn • 12×4 → 1/16',
    subtitleEn: '48 teams • 12×4 → R32',
    stageStructure: 'GROUPS_PLUS_BRACKET',
    knockoutTargetSize: 32,
    thirdPlaceMatch: true,
    twoLeggedKnockout: false,
    singleMatchFinal: true,
    groupTieBreaker: 'FIFA_GD_FIRST',
    crossGroupRankingMethod: 'UEFA_DROP_LAST',
    groupCount: 12,
    groupSize: 4,
  },
  {
    id: 'WC_1998_2022',
    labelPl: 'MŚ 1998–2022',
    labelEn: 'World Cup 1998–2022',
    subtitlePl: '32 drużyny • 8×4 → 1/8',
    subtitleEn: '32 teams • 8×4 → R16',
    stageStructure: 'GROUPS_PLUS_BRACKET',
    knockoutTargetSize: 16,
    thirdPlaceMatch: true,
    twoLeggedKnockout: false,
    singleMatchFinal: true,
    groupTieBreaker: 'FIFA_GD_FIRST',
    crossGroupRankingMethod: 'UEFA_DROP_LAST',
    groupCount: 8,
    groupSize: 4,
  },
  {
    id: 'EURO_2016_2024',
    labelPl: 'EURO 2016–2024',
    labelEn: 'EURO 2016–2024',
    subtitlePl: '24 drużyny • 6×4 → 1/8',
    subtitleEn: '24 teams • 6×4 → R16',
    stageStructure: 'GROUPS_PLUS_BRACKET',
    knockoutTargetSize: 16,
    thirdPlaceMatch: false,
    twoLeggedKnockout: false,
    singleMatchFinal: true,
    groupTieBreaker: 'UEFA_H2H_FIRST',
    crossGroupRankingMethod: 'UEFA_DROP_LAST',
    groupCount: 6,
    groupSize: 4,
  },
  {
    id: 'UCL_2003_2024',
    labelPl: 'Liga Mistrzów 2003–2024',
    labelEn: 'Champions League 2003–2024',
    subtitlePl: '32 drużyny • 8×4 • dwumecze + finał 1 mecz',
    subtitleEn: '32 teams • 8×4 • 2-legged + 1-match final',
    stageStructure: 'GROUPS_PLUS_BRACKET',
    knockoutTargetSize: 16,
    thirdPlaceMatch: false,
    twoLeggedKnockout: true,
    singleMatchFinal: true,
    groupTieBreaker: 'UEFA_H2H_FIRST',
    crossGroupRankingMethod: 'UEFA_DROP_LAST',
    groupCount: 8,
    groupSize: 4,
  },
  {
    id: 'UCL_2024_SWISS',
    labelPl: 'Liga Mistrzów 2024+ Swiss',
    labelEn: 'Champions League 2024+ Swiss',
    subtitlePl: '36 drużyn • 1–8 do 1/8, 9–24 baraże',
    subtitleEn: '36 teams • 1–8 to R16, 9–24 play-offs',
    stageStructure: 'SWISS_PLUS_BRACKET',
    knockoutTargetSize: 16,
    thirdPlaceMatch: false,
    twoLeggedKnockout: true,
    singleMatchFinal: true,
    groupTieBreaker: 'UEFA_H2H_FIRST',
    crossGroupRankingMethod: 'UEFA_DROP_LAST',
    groupCount: 1,
    groupSize: 36,
    swissSize: 36,
  },
  {
    id: 'BRACKET_ONLY',
    labelPl: 'Czysta drabinka',
    labelEn: 'Bracket only',
    subtitlePl: 'Bez fazy grupowej • szybki turniej',
    subtitleEn: 'No group stage • direct knockout',
    stageStructure: 'BRACKET_ONLY',
    knockoutTargetSize: 8,
    thirdPlaceMatch: false,
    twoLeggedKnockout: false,
    singleMatchFinal: true,
    groupTieBreaker: 'UEFA_H2H_FIRST',
    crossGroupRankingMethod: 'UEFA_DROP_LAST',
    groupCount: 0,
    groupSize: 0,
  },
];

interface UnmatchedCsvRow {
  entryId: string;
  groupName: string;
  rawName: string;
  searchQuery: string;
}

@Component({
  selector: 'app-cup-form-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent, PlayerPickerPanelComponent, TeamCrestComponent],
  templateUrl: './cup-form-modal.component.html',
  styleUrls: ['./cup-form-modal.component.scss'],
})
export class CupFormModalComponent implements OnInit {
  private seasonService = inject(SeasonService);
  private leagueService = inject(LeagueService);
  private adminService = inject(AdminService);
  private confirmDialog = inject(ConfirmDialogService);
  private statsService = inject(StatsService);
  private toast = inject(ToastService);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);

  leagueId = input.required<string>();
  league = input<League | null>(null);
  cup = input<Season | null>(null);
  editorCandidates = input<EditorCandidate[]>([]);

  closeOut = output<void>();
  savedOut = output<Season>();

  readonly presets = CUP_PRESETS;
  readonly isEdit = computed(() => Boolean(this.cup()?.id));

  activeSection = signal<'basics' | 'rules' | 'participants'>('basics');
  saving = signal(false);
  error = signal<string | null>(null);

  // Stany zwijanych sekcji (Progressive Disclosure)
  presetsExpanded = signal(false);
  csvExpanded = signal(false);
  drawExpanded = signal(false);

  readonly activePresetLabel = computed(() => {
    const id = this.presetId();
    const found = this.presets.find((p) => p.id === id);
    if (!found) {
      return this.i18n.pick('Własna konfiguracja', 'Custom setup');
    }
    return this.i18n.pick(found.labelPl, found.labelEn);
  });

  readonly canProceedFromBasics = computed(
    () => this.name().trim().length > 0 && this.plannedParticipantsCount() >= 2,
  );

  readonly canProceedFromRules = computed(() => {
    if (this.stageStructure() === 'GROUPS_PLUS_BRACKET' && this.cupGroups().length === 0) {
      return false;
    }
    return this.qualificationPlan().valid;
  });

  readonly isRosterFull = computed(
    () => this.totalEntriesCount() >= this.expectedEntriesCount(),
  );

  readonly isStructureLocked = computed(() => {
    const existing = this.cup();
    if (!existing?.id) return false;
    if (existing.hasPlayedMatches) return true;
    const cfg = existing.cupConfig;
    if (!cfg) return false;
    const hasFixtureActivity = (cfg.groupFixtures ?? []).some(
      (f) => f.status === 'PLAYED' || f.status === 'WALKOVER' || f.playedSeq != null,
    );
    if (hasFixtureActivity) return true;
    return (cfg.cupBracketSlots ?? []).some(
      (s) => Boolean((s as any).walkover) || (s as any).playedSeq != null,
    );
  });

  readonly participantPresets = [2, 3, 4, 5, 6, 7, 8, 10, 12, 16, 24, 32, 48, 64];
  showCustomParticipantsInput = signal(false);

  readonly allowedGroupCounts = computed<number[]>(() => {
    const total = Math.max(3, this.plannedParticipantsCount());
    const maxGroups = Math.min(16, Math.floor(total / 3));
    if (maxGroups < 1) return [];
    const result: number[] = [];
    for (let g = 1; g <= maxGroups; g++) {
      result.push(g);
    }
    return result;
  });

  readonly allowedSwissRounds = computed<number[]>(() => {
    const total = Math.max(2, this.plannedParticipantsCount());
    const candidates = [2, 3, 4, 5, 6, 8, 10, 12];
    const filtered = candidates.filter((r) => r < total);
    return filtered.length > 0 ? filtered : [1];
  });

  readonly knockoutSizeOptions = [
    { value: 2, labelPl: '2 (Finał)', labelEn: '2 (Final)' },
    { value: 4, labelPl: '4 (1/2)', labelEn: '4 (SF)' },
    { value: 8, labelPl: '8 (1/4)', labelEn: '8 (QF)' },
    { value: 16, labelPl: '16 (1/8)', labelEn: '16 (R16)' },
    { value: 32, labelPl: '32 (1/16)', labelEn: '32 (R32)' },
  ];

  readonly groupSizeOptions = [3, 4, 5, 6, 8];

  // Podstawowe metadane turnieju
  name = signal('');
  logoUrl = signal('');
  status = signal<'ACTIVE' | 'FINISHED'>('ACTIVE');
  endDate = signal<string | null>(null);
  uniqueTeams = signal(true);
  minPlayerMatchAmount = signal(0);
  editorUserIds = signal<string[]>([]);

  // Konfiguracja CupConfig
  presetId = signal<string>('WC_1998_2022');
  bracketMode = signal<CupBracketMode>('CLUB_TEAMS');
  cupMatchFormat = signal<LeagueMatchFormat>('TWO_VS_TWO');
  stageStructure = signal<CupStageStructure>('GROUPS_PLUS_BRACKET');
  bracketPairingMethod = signal<CupBracketPairingMethod>('CLASSIC');
  knockoutTargetSize = signal<number>(16);
  swissRounds = signal<number>(8);
  thirdPlaceMatch = signal<boolean>(true);
  twoLeggedKnockout = signal<boolean>(false);
  singleMatchFinal = signal<boolean>(true);
  groupTieBreaker = signal<CupGroupTieBreaker>('FIFA_GD_FIRST');
  crossGroupRankingMethod = signal<CupCrossGroupRankingMethod>('UEFA_DROP_LAST');
  eloEnabled = signal<boolean>(false);
  playerTableEnabled = signal<boolean>(true);
  playerTableSortBy = signal<CupPlayerTableSortBy>('ELO');

  cupGroups = signal<CupGroupConfig[]>([]);
  entries = signal<CupEntry[]>([]);
  plannedParticipantsCount = signal<number>(32);

  readonly qualificationPlan = computed<CupQualificationPlan>(() =>
    computeCupQualificationPlan({
      stageStructure: this.stageStructure(),
      groupSizes: this.cupGroups().map((g) => Math.max(0, Number(g.maxSize) || 0)),
      knockoutTargetSize: this.knockoutTargetSize(),
      swissRounds: this.swissRounds(),
      swissSize:
        this.stageStructure() === 'SWISS_PLUS_BRACKET'
          ? (this.cupGroups()[0]?.maxSize ?? this.plannedParticipantsCount())
          : this.plannedParticipantsCount(),
      entriesCount: this.entries().length,
    }),
  );

  // Dane referencyjne do automatycznego mapowania i formularzy
  allTeams = signal<any[]>([]);
  allPlayers = signal<Player[]>([]);
  leagueTeamAliases = signal<Record<string, string>>({});

  // Dodawanie ręczne i dopasowywanie CSV
  newEntryDraftByGroup = signal<Record<string, { name: string; teamId: string }>>({});
  newBracketEntryName = signal('');
  newBracketEntryTeamId = signal('');
  activePlayerPickerEntryId = signal<string | null>(null);
  activeParticipantPickerKey = signal<string | null>('__BRACKET__');
  pendingPairPlayerIdsByKey = signal<Record<string, string[]>>({});
  pickerRefreshTrigger = signal(0);
  bracketTeamSearchQuery = signal('');
  showBracketTeamDropdown = signal(false);
  groupTeamSearchByGroup = signal<Record<string, string>>({});
  activeGroupTeamDropdown = signal<string | null>(null);
  unmatchedRows = signal<UnmatchedCsvRow[]>([]);
  csvSummary = signal<string | null>(null);
  fieldErrors = signal<{ name?: string; logoUrl?: string; groups?: string; entries?: string }>({});

  readonly playersPerSide = computed<number>(() => {
    const fmt = this.cupMatchFormat();
    if (fmt === 'ONE_VS_ONE') return 1;
    if (fmt === 'TWO_VS_TWO') return 2;
    return Math.max(1, this.league()?.maxPlayersPerSide ?? 2);
  });

  readonly addedTeamIds = computed<Set<string>>(() => {
    const ids = new Set<string>();
    for (const e of this.allCurrentEntries()) {
      if (e.teamId) ids.add(e.teamId);
    }
    return ids;
  });

  readonly assignedPlayerIds = computed<Set<string>>(() => {
    const ids = new Set<string>();
    for (const e of this.allCurrentEntries()) {
      for (const pid of e.playerIds ?? []) {
        if (pid) ids.add(pid);
      }
    }
    return ids;
  });

  readonly assignedPlayerIdsList = computed<string[]>(() => Array.from(this.assignedPlayerIds()));

  // Koszyki i losowanie (FIFA/UEFA)
  potsEnabled = signal(false);
  potCount = signal(4);
  potByEntryId = signal<Record<string, number | null>>({});
  playerEloById = signal<Record<string, number>>({});
  loadingEloPots = signal(false);
  drawPreview = signal<{
    mode: 'GROUPS' | 'PAIRS';
    warning?: string;
    groups?: {
      groupId: string;
      name: string;
      maxSize: number;
      entries: { entryId: string; displayName: string; pot: number | null }[];
    }[];
    pairs?: {
      pairIndex: number;
      home: { entryId: string; displayName: string; pot: number | null } | null;
      away: { entryId: string; displayName: string; pot: number | null } | null;
    }[];
  } | null>(null);

  readonly BYE_VALUE = '__BYE__';
  manualPairs = signal<{ home: string; away: string }[]>([]);

  readonly finalTwoLegged = computed<boolean>(
    () => this.twoLeggedKnockout() && !this.singleMatchFinal(),
  );

  readonly manualBracketSize = computed<number>(() =>
    this.nextPowerOfTwo(Math.max(2, this.entries().length || this.plannedParticipantsCount())),
  );

  readonly manualPairCount = computed<number>(() => Math.max(1, this.manualBracketSize() / 2));

  readonly manualPairingValidation = computed(() => {
    const entries = this.entries();
    const n = entries.length;
    const s = this.manualBracketSize();
    const expectedPairs = Math.max(1, s / 2);
    const expectedByes = Math.max(0, s - n);
    const pairs = this.manualPairs();

    if (n < 2) {
      return {
        valid: false,
        byeCount: 0,
        expectedByes,
        errorPl: 'Dodaj co najmniej 2 uczestników, aby ułożyć pary.',
        errorEn: 'Add at least 2 participants to arrange pairs.',
      };
    }

    if (pairs.length !== expectedPairs) {
      return {
        valid: false,
        byeCount: 0,
        expectedByes,
        errorPl: `Uzupełnij wszystkie ${expectedPairs} pary 1. rundy.`,
        errorEn: `Complete all ${expectedPairs} first-round pairs.`,
      };
    }

    const validEntryIds = new Set(entries.map((e) => e.entryId));
    const seen = new Set<string>();
    let byeCount = 0;

    for (const pair of pairs) {
      const h = pair.home || '';
      const a = pair.away || '';
      if (!h || !a) {
        return {
          valid: false,
          byeCount,
          expectedByes,
          errorPl: 'Każdy slot w 1. rundzie musi mieć wybranego uczestnika lub Wolny los (BYE).',
          errorEn: 'Every first-round slot must have a participant or BYE selected.',
        };
      }
      if (h === this.BYE_VALUE && a === this.BYE_VALUE) {
        return {
          valid: false,
          byeCount,
          expectedByes,
          errorPl: 'Jedna para nie może mieć dwóch wolnych losów (BYE vs BYE).',
          errorEn: 'A single pair cannot have two BYEs (BYE vs BYE).',
        };
      }
      for (const side of [h, a]) {
        if (side === this.BYE_VALUE) {
          byeCount++;
        } else {
          if (!validEntryIds.has(side)) {
            return {
              valid: false,
              byeCount,
              expectedByes,
              errorPl: 'Wybrano nieaktualnego uczestnika w parze.',
              errorEn: 'Selected an invalid participant in a pair.',
            };
          }
          if (seen.has(side)) {
            return {
              valid: false,
              byeCount,
              expectedByes,
              errorPl: 'Ta sama drużyna nie może występować w dwóch slotach 1. rundy.',
              errorEn: 'The same team cannot appear twice in the 1st round.',
            };
          }
          seen.add(side);
        }
      }
    }

    if (byeCount !== expectedByes) {
      return {
        valid: false,
        byeCount,
        expectedByes,
        errorPl: `Nieprawidłowa liczba wolnych losów (BYE): wybrano ${byeCount}, wymagane ${expectedByes}.`,
        errorEn: `Invalid BYE count: selected ${byeCount}, required ${expectedByes}.`,
      };
    }

    if (seen.size !== n) {
      return {
        valid: false,
        byeCount,
        expectedByes,
        errorPl: 'Wszyscy dodani uczestnicy muszą być przypisani do par 1. rundy.',
        errorEn: 'All added participants must be assigned to first-round pairs.',
      };
    }

    return {
      valid: true,
      byeCount,
      expectedByes,
      errorPl: undefined,
      errorEn: undefined,
    };
  });

  allCurrentEntries = computed<CupEntry[]>(() => {
    if (this.stageStructure() === 'BRACKET_ONLY') {
      return this.entries();
    }
    return this.cupGroups().flatMap((g) => g.entries ?? []);
  });

  potNumbers = computed<number[]>(() =>
    Array.from({ length: this.potCount() }, (_, i) => i + 1),
  );

  private originalRulesSignature = '';

  totalEntriesCount = computed(() => {
    if (this.stageStructure() === 'BRACKET_ONLY') {
      return this.entries().length;
    }
    return this.cupGroups().reduce((sum, g) => sum + (g.entries?.length ?? 0), 0);
  });

  expectedEntriesCount = computed(() => {
    if (this.stageStructure() === 'BRACKET_ONLY') {
      return Math.max(0, Number(this.plannedParticipantsCount()) || 0);
    }
    return this.cupGroups().reduce((sum, g) => sum + Math.max(0, Number(g.maxSize) || 0), 0);
  });

  isRosterComplete = computed(() => {
    const expected = this.expectedEntriesCount();
    const added = this.totalEntriesCount();
    return expected >= 2 && added === expected;
  });

  isValidHttpLogoUrl = computed(() => {
    const trimmed = this.logoUrl().trim();
    if (!trimmed) return false;
    return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed) && this.commonService.isSafeImageUrl(trimmed);
  });

  sortedTeams = computed(() => {
    const aliases = this.leagueTeamAliases();
    return [...this.allTeams()].sort((a, b) => {
      const ovrA = Number(a?.overallRating ?? 0);
      const ovrB = Number(b?.overallRating ?? 0);
      if (ovrA !== ovrB) return ovrB - ovrA;
      const nameA = this.resolveTeamLabel(a, aliases);
      const nameB = this.resolveTeamLabel(b, aliases);
      return nameA.localeCompare(nameB, 'pl', { sensitivity: 'base' });
    });
  });

  ngOnInit(): void {
    const lid = this.leagueId();
    this.adminService.getTeams().subscribe((t) => this.allTeams.set(t || []));
    this.adminService.getPlayers(lid).subscribe((p) => this.allPlayers.set(p || []));
    this.leagueService.getLeagueTeamAliases(lid).subscribe((map) => this.leagueTeamAliases.set(map || {}));

    const existing = this.cup();
    if (existing) {
      this.hydrateFromExisting(existing);
    } else {
      this.cupMatchFormat.set(this.resolveDefaultCupMatchFormat());
      this.applyPreset('WC_1998_2022', true);
    }
    this.originalRulesSignature = this.computeRulesSignature();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeOut.emit();
  }

  goToStep(step: 'basics' | 'rules' | 'participants'): void {
    if (!this.isEdit() && step !== 'basics' && !this.canProceedFromBasics()) {
      if (!this.name().trim()) {
        this.fieldErrors.update((e) => ({
          ...e,
          name: this.i18n.pick('Podaj nazwę pucharu.', 'Enter cup name.'),
        }));
      }
      return;
    }
    if (!this.isEdit() && step === 'participants' && !this.canProceedFromRules()) {
      this.toast.show(
        this.i18n.pick(
          'Popraw niezgodności w zasadach turnieju przed przejściem do składu.',
          'Fix tournament rule conflicts before proceeding to roster.',
        ),
        'error',
      );
      return;
    }
    this.activeSection.set(step);
  }

  prevStep(): void {
    const current = this.activeSection();
    if (current === 'participants') {
      this.activeSection.set('rules');
    } else if (current === 'rules') {
      this.activeSection.set('basics');
    }
  }

  nextStep(): void {
    const current = this.activeSection();
    if (current === 'basics') {
      if (!this.canProceedFromBasics()) {
        if (!this.name().trim()) {
          this.fieldErrors.update((e) => ({
            ...e,
            name: this.i18n.pick('Podaj nazwę pucharu.', 'Enter cup name.'),
          }));
        }
        return;
      }
      this.activeSection.set('rules');
    } else if (current === 'rules') {
      if (!this.canProceedFromRules()) {
        this.toast.show(
          this.i18n.pick(
            'Popraw niezgodności w zasadach turnieju przed przejściem dalej.',
            'Fix tournament rule conflicts before continuing.',
          ),
          'error',
        );
        return;
      }
      this.activeSection.set('participants');
    }
  }

  private hydrateFromExisting(existing: Season): void {
    this.name.set(existing.name ?? '');
    this.logoUrl.set((existing.logoUrl || existing.image || '').trim());
    this.status.set(existing.status === 'FINISHED' ? 'FINISHED' : 'ACTIVE');
    this.endDate.set(existing.endDate ?? null);
    this.uniqueTeams.set(Boolean(existing.uniqueTeams));
    this.minPlayerMatchAmount.set(existing.minPlayerMatchAmount ?? 0);
    this.editorUserIds.set([...(existing.editorUserIds ?? [])]);

    const cfg = existing.cupConfig;
    if (!cfg) {
      this.applyPreset('WC_1998_2022', true);
      return;
    }

    this.presetId.set(cfg.presetId || 'CUSTOM');
    this.bracketMode.set(cfg.bracketMode || 'CLUB_TEAMS');
    const resolvedFmt = cfg.matchFormat
      ?? (cfg.playerFormat === 'ONE_VS_ONE' || cfg.playerFormat === 'TWO_VS_TWO' ? cfg.playerFormat : undefined)
      ?? this.resolveDefaultCupMatchFormat();
    this.cupMatchFormat.set(resolvedFmt);
    this.stageStructure.set(cfg.stageStructure || 'GROUPS_PLUS_BRACKET');
    this.bracketPairingMethod.set(cfg.bracketPairingMethod || 'CLASSIC');
    this.knockoutTargetSize.set(cfg.knockoutTargetSize || 16);
    this.swissRounds.set(cfg.swissRounds || 8);
    this.thirdPlaceMatch.set(Boolean(cfg.thirdPlaceMatch));
    this.twoLeggedKnockout.set(Boolean(cfg.twoLeggedKnockout));
    this.singleMatchFinal.set(cfg.singleMatchFinal !== false);
    this.groupTieBreaker.set(cfg.groupTieBreaker || 'UEFA_H2H_FIRST');
    this.crossGroupRankingMethod.set(cfg.crossGroupRankingMethod || 'UEFA_DROP_LAST');
    this.eloEnabled.set(false);
    this.playerTableEnabled.set(this.bracketMode() === 'CLUB_TEAMS');
    this.playerTableSortBy.set(cfg.playerTableSortBy || 'ELO');
    this.cupGroups.set(this.cloneGroups(cfg.cupGroups ?? []));
    this.entries.set(this.cloneEntries(cfg.entries ?? []));
    if (cfg.stageStructure === 'BRACKET_ONLY') {
      const count = Math.max(2, cfg.entries?.length || cfg.knockoutTargetSize || 8);
      this.plannedParticipantsCount.set(count);
      if (cfg.bracketPairingMethod === 'MANUAL' && cfg.cupBracketSlots?.length) {
        const s = this.nextPowerOfTwo(count);
        const firstRound = this.resolveRoundNameForSize(s);
        const initial = cfg.cupBracketSlots
          .filter((sl) => sl.round === firstRound)
          .sort((a, b) => a.slotIndex - b.slotIndex)
          .map((sl) => ({
            home: sl.homeBye ? this.BYE_VALUE : (sl.homeEntryId || ''),
            away: sl.awayBye ? this.BYE_VALUE : (sl.awayEntryId || ''),
          }));
        if (initial.length > 0) {
          this.manualPairs.set(initial);
        }
      }
    } else {
      const sumSizes = (cfg.cupGroups ?? []).reduce((sum, g) => sum + (g.maxSize || 0), 0);
      this.plannedParticipantsCount.set(sumSizes > 0 ? sumSizes : cfg.knockoutTargetSize || 16);
    }
  }

  async applyPreset(id: string, skipEntryWarning = false): Promise<void> {
    const preset = this.presets.find((p) => p.id === id);
    if (!preset) return;

    const presetParticipants =
      preset.stageStructure === 'BRACKET_ONLY'
        ? preset.knockoutTargetSize
        : preset.stageStructure === 'SWISS_PLUS_BRACKET'
          ? (preset.swissSize ?? 36)
          : preset.groupCount * preset.groupSize;

    let targetParticipants = Math.max(2, this.plannedParticipantsCount());

    if (skipEntryWarning) {
      targetParticipants = presetParticipants;
      this.plannedParticipantsCount.set(targetParticipants);
    } else if (targetParticipants !== presetParticipants) {
      const adjustCount = await this.confirmDialog.confirm({
        title: this.i18n.pick('Dopasowanie liczby drużyn', 'Adjust team count'),
        message: this.i18n.pick(
          `Wybrano szablon „${preset.labelPl}” (${presetParticipants} drużyn), ale wcześniej ustawiono ${targetParticipants}. Czy chcesz dopasować liczbę drużyn do turnieju?`,
          `Selected "${preset.labelEn}" (${presetParticipants} teams), while ${targetParticipants} was set earlier. Do you want to adjust the team count to match the tournament?`,
        ),
        confirmText: this.i18n.pick('Tak, dopasuj', 'Yes, adjust'),
        cancelText: this.i18n.pick('Nie, zostaw ' + targetParticipants, 'No, keep ' + targetParticipants),
      });
      if (adjustCount) {
        targetParticipants = presetParticipants;
        this.plannedParticipantsCount.set(targetParticipants);
      }
    }

    this.presetId.set(preset.id);
    this.stageStructure.set(preset.stageStructure);
    this.drawPreview.set(null);
    this.thirdPlaceMatch.set(preset.thirdPlaceMatch);
    this.twoLeggedKnockout.set(preset.twoLeggedKnockout);
    this.singleMatchFinal.set(preset.singleMatchFinal);
    this.groupTieBreaker.set(preset.groupTieBreaker);
    this.crossGroupRankingMethod.set(preset.crossGroupRankingMethod);

    const existingPool = this.collectAllCurrentEntries();

    if (preset.stageStructure === 'BRACKET_ONLY') {
      this.cupGroups.set([]);
      this.knockoutTargetSize.set(
        targetParticipants === presetParticipants
          ? preset.knockoutTargetSize
          : this.nextPowerOfTwo(targetParticipants),
      );
      if (this.knockoutTargetSize() === 2) {
        this.thirdPlaceMatch.set(false);
      }
      if (existingPool.length > 0 && !skipEntryWarning) {
        this.entries.set(existingPool);
      } else if (skipEntryWarning) {
        this.entries.set([]);
      }
      this.syncManualPairsIfActive();
    } else if (preset.stageStructure === 'SWISS_PLUS_BRACKET') {
      this.knockoutTargetSize.set(
        Math.min(preset.knockoutTargetSize, this.nextPowerOfTwo(targetParticipants)),
      );
      this.swissRounds.set(Math.max(1, Math.min(8, targetParticipants - 1)));
      const swissGroup: CupGroupConfig = {
        groupId: 'SWISS',
        name: this.i18n.pick('Faza ligowa Swiss', 'Swiss League Phase'),
        maxSize: targetParticipants,
        entries: !skipEntryWarning ? existingPool : [],
      };
      this.cupGroups.set([swissGroup]);
      this.entries.set([]);
    } else {
      const effectiveGroupCount = Math.min(preset.groupCount, Math.max(1, Math.floor(targetParticipants / 3)));
      const sizes = distributeParticipantsIntoGroups(targetParticipants, Math.max(1, effectiveGroupCount));
      const maxValidKnockout = this.nextPowerOfTwo(targetParticipants);
      const fittedKnockout =
        preset.knockoutTargetSize <= targetParticipants
          ? preset.knockoutTargetSize
          : Math.max(2, maxValidKnockout / 2);
      this.knockoutTargetSize.set(fittedKnockout);

      const groups: CupGroupConfig[] = [];
      let cursor = 0;
      for (let i = 0; i < Math.max(1, effectiveGroupCount); i++) {
        const letter = this.indexToGroupCode(i);
        const cap = Math.max(3, sizes[i]);
        const groupEntries: CupEntry[] = [];
        if (!skipEntryWarning && existingPool.length > 0) {
          for (let j = 0; j < cap && cursor < existingPool.length; j++) {
            groupEntries.push(existingPool[cursor++]);
          }
        }
        groups.push({
          groupId: letter,
          name: `${this.i18n.pick('Grupa', 'Group')} ${letter}`,
          maxSize: cap,
          entries: groupEntries,
        });
      }
      this.cupGroups.set(groups);
      this.entries.set([]);
    }

    if (!skipEntryWarning) {
      this.presetsExpanded.set(false);
    }
  }

  onStageStructureChange(next: CupStageStructure): void {
    const prev = this.stageStructure();
    if (prev === next) return;
    const pool = this.collectAllCurrentEntries();
    const fixedCount = Math.max(2, this.plannedParticipantsCount());
    this.stageStructure.set(next);
    this.presetId.set('CUSTOM');
    this.drawPreview.set(null);

    if (next === 'BRACKET_ONLY') {
      this.cupGroups.set([]);
      this.entries.set(pool);
      this.knockoutTargetSize.set(this.nextPowerOfTwo(fixedCount));
      if (this.knockoutTargetSize() === 2) {
        this.thirdPlaceMatch.set(false);
      }
      this.syncManualPairsIfActive();
    } else if (next === 'SWISS_PLUS_BRACKET') {
      this.cupGroups.set([
        {
          groupId: 'SWISS',
          name: this.i18n.pick('Faza ligowa Swiss', 'Swiss League Phase'),
          maxSize: fixedCount,
          entries: pool,
        },
      ]);
      this.entries.set([]);
      this.swissRounds.set(Math.max(1, Math.min(6, fixedCount - 1)));
    } else {
      const effectiveCount = Math.max(3, fixedCount);
      if (effectiveCount !== fixedCount) {
        this.plannedParticipantsCount.set(effectiveCount);
      }
      const maxValidGroups = Math.max(1, Math.floor(effectiveCount / 3));
      const groupCount = Math.min(Math.max(1, Math.floor(effectiveCount / 4)), maxValidGroups);
      const sizes = distributeParticipantsIntoGroups(effectiveCount, groupCount);
      const groups: CupGroupConfig[] = [];
      let cursor = 0;
      for (let i = 0; i < groupCount; i++) {
        const code = this.indexToGroupCode(i);
        const cap = Math.max(3, sizes[i]);
        const groupEntries: CupEntry[] = [];
        for (let j = 0; j < cap && cursor < pool.length; j++) {
          groupEntries.push(pool[cursor++]);
        }
        groups.push({
          groupId: code,
          name: `${this.i18n.pick('Grupa', 'Group')} ${code}`,
          maxSize: cap,
          entries: groupEntries,
        });
      }
      this.cupGroups.set(groups);
      this.entries.set([]);
    }
  }

  private resolveDefaultCupMatchFormat(): LeagueMatchFormat {
    return this.league()?.matchFormat === 'ONE_VS_ONE' ? 'ONE_VS_ONE' : 'TWO_VS_TWO';
  }

  onCupMatchFormatChange(format: LeagueMatchFormat): void {
    this.cupMatchFormat.set(format === 'ONE_VS_ONE' ? 'ONE_VS_ONE' : 'TWO_VS_TWO');
    this.pendingPairPlayerIdsByKey.set({});
  }

  onBracketModeChange(mode: CupBracketMode): void {
    this.bracketMode.set(mode);
    this.eloEnabled.set(false);
    this.playerTableEnabled.set(mode === 'CLUB_TEAMS');
    this.pendingPairPlayerIdsByKey.set({});
  }

  onPlannedParticipantsChange(rawValue: number | string): void {
    if (this.isStructureLocked()) return;
    const maxAllowed = this.stageStructure() === 'BRACKET_ONLY' ? 32 : 128;
    const count = Math.max(2, Math.min(maxAllowed, Math.floor(Number(rawValue) || 2)));
    this.plannedParticipantsCount.set(count);
    this.presetId.set('CUSTOM');
    if (count < 6 && this.stageStructure() === 'GROUPS_PLUS_BRACKET') {
      if (count >= 3) {
        this.applyBalancedGroupSizes(count, 1);
      } else {
        this.onStageStructureChange('BRACKET_ONLY');
        this.plannedParticipantsCount.set(2);
        this.knockoutTargetSize.set(2);
        this.thirdPlaceMatch.set(false);
        this.syncManualPairsIfActive();
      }
    } else if (this.stageStructure() === 'BRACKET_ONLY') {
      this.knockoutTargetSize.set(this.nextPowerOfTwo(count));
      if (this.knockoutTargetSize() === 2) {
        this.thirdPlaceMatch.set(false);
      }
      this.syncManualPairsIfActive();
    } else if (this.stageStructure() === 'GROUPS_PLUS_BRACKET') {
      const maxValidGroups = Math.max(1, Math.floor(count / 3));
      const gCount = Math.min(Math.max(1, this.cupGroups().length), maxValidGroups);
      if (gCount !== this.cupGroups().length) {
        this.onGroupCountChange(gCount);
      } else {
        this.applyBalancedGroupSizes(count, gCount);
      }
    } else if (this.stageStructure() === 'SWISS_PLUS_BRACKET') {
      this.cupGroups.update((list) =>
        list.map((g, idx) => (idx === 0 ? { ...g, maxSize: count } : g)),
      );
      if (this.swissRounds() >= count) {
        this.swissRounds.set(Math.max(1, count - 1));
      }
    }
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  onKnockoutTargetSizeChange(rawSize: number | string): void {
    const size = Math.max(2, Math.floor(Number(rawSize) || 2));
    this.presetId.set('CUSTOM');
    this.knockoutTargetSize.set(size);
    if (size === 2) {
      this.thirdPlaceMatch.set(false);
    }
    this.syncManualPairsIfActive();
    this.fieldErrors.update((e) => ({ ...e, groups: undefined, entries: undefined }));
  }

  onSwissRoundsChange(rawRounds: number | string): void {
    const val = Math.max(1, Math.min(30, Math.floor(Number(rawRounds) || 1)));
    this.swissRounds.set(val);
    this.presetId.set('CUSTOM');
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  private assertCanAddMoreParticipants(countToAdd = 1): boolean {
    const expected = this.expectedEntriesCount();
    const current = this.totalEntriesCount();
    if (current + countToAdd > expected) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto zdefiniowany limit uczestników (${expected}).`,
          `Reached the configured participants limit (${expected}).`,
        ),
        'error',
      );
      return false;
    }
    return true;
  }

  onFinalTwoLeggedChange(checked: boolean): void {
    this.twoLeggedKnockout.set(checked);
    this.singleMatchFinal.set(!checked);
  }

  setBracketPairingMethod(method: CupBracketPairingMethod): void {
    this.bracketPairingMethod.set(method);
    if (method === 'MANUAL') {
      this.drawPreview.set(null);
      this.syncManualPairsToCurrentEntries(true);
    }
  }

  updateManualPairSlot(pairIndex: number, side: 'home' | 'away', value: string): void {
    this.manualPairs.update((list) =>
      list.map((p, idx) => (idx === pairIndex ? { ...p, [side]: value } : p)),
    );
  }

  autoFillManualPairs(): void {
    this.syncManualPairsToCurrentEntries(true, true);
  }

  clearManualPairs(): void {
    const count = this.manualPairCount();
    this.manualPairs.set(Array.from({ length: count }, () => ({ home: '', away: '' })));
  }

  private syncManualPairsIfActive(): void {
    if (this.stageStructure() === 'BRACKET_ONLY' && this.bracketPairingMethod() === 'MANUAL') {
      this.syncManualPairsToCurrentEntries(true);
    }
  }

  private syncManualPairsToCurrentEntries(autoFillIfEmpty = false, forceOverwrite = false): void {
    const entries = this.entries();
    const s = this.manualBracketSize();
    const pairCount = Math.max(1, s / 2);
    const validIds = new Set(entries.map((e) => e.entryId));
    const current = this.manualPairs();
    const hasAnyValue = current.some((p) => p.home || p.away);

    if (!forceOverwrite && current.length === pairCount && (!autoFillIfEmpty || hasAnyValue)) {
      this.manualPairs.set(
        current.map((p) => ({
          home: p.home === this.BYE_VALUE || validIds.has(p.home) ? p.home : '',
          away: p.away === this.BYE_VALUE || validIds.has(p.away) ? p.away : '',
        })),
      );
      return;
    }

    if (entries.length < 2) {
      this.manualPairs.set(Array.from({ length: pairCount }, () => ({ home: '', away: '' })));
      return;
    }

    const pairIndices = this.buildSeededPairIndices(pairCount);
    const pairs = pairIndices.map((i) => {
      const h = entries[i]?.entryId ?? this.BYE_VALUE;
      const awayIdx = s - 1 - i;
      const a = awayIdx < entries.length && awayIdx !== i ? entries[awayIdx].entryId : this.BYE_VALUE;
      return { home: h, away: a };
    });
    this.manualPairs.set(pairs);
  }

  nextPowerOfTwo(n: number): number {
    const clamped = Math.max(2, Math.min(32, Math.floor(n || 2)));
    let size = 2;
    while (size < clamped && size < 32) {
      size *= 2;
    }
    return size;
  }

  private resolveRoundNameForSize(size: number): string {
    switch (size) {
      case 2:
        return 'FINAL';
      case 4:
        return 'SEMI_FINAL';
      case 8:
        return 'QUARTER_FINAL';
      case 32:
        return 'ROUND_OF_32';
      default:
        return 'ROUND_OF_16';
    }
  }

  private buildSeededPairIndices(pairCount: number): number[] {
    if (pairCount <= 1) return [0];
    let order = [0];
    let currentSize = 1;
    while (currentSize < pairCount) {
      const nextSize = currentSize * 2;
      const nextOrder: number[] = [];
      for (const seed of order) {
        nextOrder.push(seed);
        nextOrder.push(nextSize - 1 - seed);
      }
      order = nextOrder;
      currentSize = nextSize;
    }
    return order;
  }

  onGroupCountChange(rawCount: number | string): void {
    if (this.isStructureLocked() || this.stageStructure() !== 'GROUPS_PLUS_BRACKET') return;
    const total = Math.max(3, this.plannedParticipantsCount());
    const maxValidGroups = Math.max(1, Math.floor(total / 3));
    const nextCount = Math.max(1, Math.min(maxValidGroups, Math.floor(Number(rawCount) || 1)));
    this.presetId.set('CUSTOM');
    const current = this.cloneGroups(this.cupGroups());
    let nextGroups: CupGroupConfig[];

    if (nextCount > current.length) {
      nextGroups = [...current];
      while (nextGroups.length < nextCount) {
        const code = this.nextAvailableGroupCode(nextGroups);
        nextGroups.push({
          groupId: code,
          name: `${this.i18n.pick('Grupa', 'Group')} ${code}`,
          maxSize: 3,
          entries: [],
        });
      }
    } else if (nextCount < current.length) {
      const kept = current.slice(0, nextCount);
      const removedEntries = current.slice(nextCount).flatMap((g) => g.entries ?? []);
      if (removedEntries.length > 0 && kept.length > 0) {
        for (const entry of removedEntries) {
          kept[kept.length - 1].entries.push(entry);
        }
      }
      nextGroups = kept;
    } else {
      nextGroups = current;
    }

    const sizes = distributeParticipantsIntoGroups(total, nextCount);
    this.cupGroups.set(
      nextGroups.map((g, i) => ({
        ...g,
        maxSize: Math.max(3, sizes[i]),
      })),
    );
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  autoBalanceGroupSizes(): void {
    if (this.stageStructure() !== 'GROUPS_PLUS_BRACKET') return;
    const gCount = Math.max(1, this.cupGroups().length);
    const total = Math.max(gCount * 3, this.plannedParticipantsCount());
    this.plannedParticipantsCount.set(total);
    this.applyBalancedGroupSizes(total, gCount);
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  private applyBalancedGroupSizes(totalParticipants: number, groupCount: number): void {
    const sizes = distributeParticipantsIntoGroups(totalParticipants, groupCount);
    this.cupGroups.update((list) =>
      list.map((g, idx) => ({
        ...g,
        maxSize: Math.max(3, sizes[idx] ?? g.maxSize),
      })),
    );
  }

  updateGroupName(groupId: string, name: string): void {
    this.cupGroups.update((list) =>
      list.map((g) => (g.groupId === groupId ? { ...g, name } : g)),
    );
  }

  updateGroupMaxSize(groupId: string, size: number): void {
    if (this.isStructureLocked()) return;
    const clamped = Math.max(3, Math.min(128, Number(size) || 3));
    this.presetId.set('CUSTOM');
    this.cupGroups.update((list) =>
      list.map((g) => (g.groupId === groupId ? { ...g, maxSize: clamped } : g)),
    );
    this.syncPlannedParticipantsFromGroups();
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  private syncPlannedParticipantsFromGroups(): void {
    const sum = this.cupGroups().reduce((acc, g) => acc + Math.max(3, Number(g.maxSize) || 3), 0);
    if (sum > 0) {
      this.plannedParticipantsCount.set(sum);
    }
  }

  getGroupDraft(groupId: string): { name: string; teamId: string } {
    return this.newEntryDraftByGroup()[groupId] ?? { name: '', teamId: '' };
  }

  setGroupDraftField(
    groupId: string,
    field: 'name' | 'teamId',
    value: string,
  ): void {
    const current = this.getGroupDraft(groupId);
    const updated = { ...current, [field]: value };
    if (field === 'teamId' && value) {
      const team = this.allTeams().find((t) => t.id === value);
      if (team) {
        updated.name = this.resolveTeamLabel(team, this.leagueTeamAliases());
      }
    }
    this.newEntryDraftByGroup.update((map) => ({ ...map, [groupId]: updated }));
  }

  private resolveTargetGroupId(preferredGroupId: string): string {
    const groups = this.cupGroups();
    const startIdx = groups.findIndex((g) => g.groupId === preferredGroupId);
    if (startIdx === -1) return preferredGroupId;
    if ((groups[startIdx].entries?.length ?? 0) < (groups[startIdx].maxSize ?? 1)) {
      return preferredGroupId;
    }
    for (let offset = 1; offset < groups.length; offset++) {
      const candidate = groups[(startIdx + offset) % groups.length];
      if ((candidate.entries?.length ?? 0) < (candidate.maxSize ?? 1)) {
        return candidate.groupId;
      }
    }
    return preferredGroupId;
  }

  addEntryToGroup(groupId: string): void {
    if (!this.assertCanAddMoreParticipants(1)) return;
    const draft = this.getGroupDraft(groupId);
    const trimmedName = draft.name.trim();
    if (!trimmedName && !draft.teamId) return;

    const team = draft.teamId ? this.allTeams().find((t) => t.id === draft.teamId) : null;
    if (team?.id && this.addedTeamIds().has(team.id)) {
      this.toast.show(
        this.i18n.pick('Ten klub jest już dodany do turnieju.', 'This club is already in the tournament.'),
        'error',
      );
      return;
    }

    const displayName =
      trimmedName || (team ? this.resolveTeamLabel(team, this.leagueTeamAliases()) : '');
    if (!displayName) return;

    const targetGroupId = this.resolveTargetGroupId(groupId);
    const entry: CupEntry = {
      entryId: this.generateEntryId(),
      teamId: team?.id ?? null,
      displayName,
      playerIds: [],
      seed: null,
      groupOrder: null,
    };

    if (this.bracketMode() === 'PARTICIPANTS') {
      const matchedPlayer = this.findMatchingPlayer(displayName);
      if (matchedPlayer?.id) {
        entry.playerIds = [matchedPlayer.id];
      }
    }

    this.appendEntryToGroup(targetGroupId, entry);

    this.newEntryDraftByGroup.update((map) => ({
      ...map,
      [groupId]: { name: '', teamId: '' },
    }));
  }

  private appendEntryToGroup(targetGroupId: string, entry: CupEntry): void {
    this.drawPreview.set(null);
    this.cupGroups.update((list) =>
      list.map((g) => {
        if (g.groupId !== targetGroupId) return g;
        if (g.entries.length >= g.maxSize) return g;
        const nextEntries = [...g.entries, { ...entry, groupOrder: g.entries.length + 1 }];
        return {
          ...g,
          entries: nextEntries,
        };
      }),
    );
  }

  removeEntryFromGroup(groupId: string, entryId: string): void {
    this.drawPreview.set(null);
    this.cupGroups.update((list) =>
      list.map((g) =>
        g.groupId === groupId
          ? { ...g, entries: g.entries.filter((e) => e.entryId !== entryId) }
          : g,
      ),
    );
    this.refreshUnmatchedRows();
  }

  addBracketEntry(): void {
    if (!this.assertCanAddMoreParticipants(1)) return;
    const team = this.newBracketEntryTeamId()
      ? this.allTeams().find((t) => t.id === this.newBracketEntryTeamId())
      : null;
    if (team?.id && this.addedTeamIds().has(team.id)) {
      this.toast.show(
        this.i18n.pick('Ten klub jest już dodany do turnieju.', 'This club is already in the tournament.'),
        'error',
      );
      return;
    }
    const trimmed = this.newBracketEntryName().trim();
    const displayName =
      trimmed || (team ? this.resolveTeamLabel(team, this.leagueTeamAliases()) : '');
    if (!displayName) return;

    const entry: CupEntry = {
      entryId: this.generateEntryId(),
      teamId: team?.id ?? null,
      displayName,
      playerIds: [],
      seed: null,
      groupOrder: this.entries().length + 1,
    };

    if (this.bracketMode() === 'PARTICIPANTS') {
      const matchedPlayer = this.findMatchingPlayer(displayName);
      if (matchedPlayer?.id) {
        entry.playerIds = [matchedPlayer.id];
      }
    }

    this.entries.update((list) => [...list, entry]);
    this.newBracketEntryName.set('');
    this.newBracketEntryTeamId.set('');
    this.bracketTeamSearchQuery.set('');
    this.syncManualPairsIfActive();
  }

  onBracketTeamSelect(teamId: string): void {
    this.newBracketEntryTeamId.set(teamId);
    if (teamId) {
      const team = this.allTeams().find((t) => t.id === teamId);
      if (team) {
        this.newBracketEntryName.set(this.resolveTeamLabel(team, this.leagueTeamAliases()));
      }
    }
  }

  isTeamAlreadyAdded(teamId: string | null | undefined): boolean {
    return Boolean(teamId && this.addedTeamIds().has(teamId));
  }

  selectBracketTeam(team: any): void {
    if (!team?.id || this.isTeamAlreadyAdded(team.id)) return;
    this.onBracketTeamSelect(team.id);
    this.addBracketEntry();
    this.showBracketTeamDropdown.set(false);
  }

  getGroupTeamSearch(groupId: string): string {
    return this.groupTeamSearchByGroup()[groupId] ?? '';
  }

  setGroupTeamSearch(groupId: string, q: string): void {
    this.groupTeamSearchByGroup.update((map) => ({ ...map, [groupId]: q }));
  }

  selectGroupTeam(groupId: string, team: any): void {
    if (!team?.id || this.isTeamAlreadyAdded(team.id)) return;
    this.setGroupDraftField(groupId, 'teamId', team.id);
    this.addEntryToGroup(groupId);
    this.setGroupTeamSearch(groupId, '');
    this.activeGroupTeamDropdown.set(null);
  }

  toggleParticipantPickerForGroup(key: string): void {
    this.activeParticipantPickerKey.update((cur) => (cur === key ? null : key));
  }

  onParticipantSingleClick(player: { id: string; alias: string }, groupId: string | null): void {
    if (!this.assertCanAddMoreParticipants(1)) return;
    if (!player?.id || this.assignedPlayerIds().has(player.id)) return;
    const entry: CupEntry = {
      entryId: this.generateEntryId(),
      teamId: null,
      displayName: player.alias,
      playerIds: [player.id],
      seed: null,
      groupOrder: null,
    };
    if (this.stageStructure() === 'BRACKET_ONLY' || !groupId) {
      this.entries.update((list) => [...list, { ...entry, groupOrder: list.length + 1 }]);
      this.syncManualPairsIfActive();
    } else {
      const targetGroupId = this.resolveTargetGroupId(groupId);
      this.appendEntryToGroup(targetGroupId, entry);
    }
  }

  getPendingPairPlayerIds(key: string): string[] {
    return this.pendingPairPlayerIdsByKey()[key] ?? [];
  }

  togglePendingPairPlayer(key: string, playerId: string, selected: boolean): void {
    if (selected && this.assignedPlayerIds().has(playerId)) return;
    this.pendingPairPlayerIdsByKey.update((map) => {
      const current = map[key] ?? [];
      if (selected) {
        if (current.includes(playerId) || current.length >= this.playersPerSide()) return map;
        return { ...map, [key]: [...current, playerId] };
      }
      return { ...map, [key]: current.filter((id) => id !== playerId) };
    });
  }

  addPendingPairEntry(key: string, groupId: string | null): void {
    if (!this.assertCanAddMoreParticipants(1)) return;
    const ids = this.getPendingPairPlayerIds(key).filter((id) => !this.assignedPlayerIds().has(id));
    if (ids.length !== this.playersPerSide()) return;
    const displayName = ids.map((id) => this.getPlayerAliasById(id)).join(' / ');
    const entry: CupEntry = {
      entryId: this.generateEntryId(),
      teamId: null,
      displayName,
      playerIds: ids,
      seed: null,
      groupOrder: null,
    };
    if (this.stageStructure() === 'BRACKET_ONLY' || !groupId) {
      this.entries.update((list) => [...list, { ...entry, groupOrder: list.length + 1 }]);
      this.syncManualPairsIfActive();
    } else {
      const targetGroupId = this.resolveTargetGroupId(groupId);
      this.appendEntryToGroup(targetGroupId, entry);
    }
    this.pendingPairPlayerIdsByKey.update((map) => ({ ...map, [key]: [] }));
  }

  excludedPlayerIdsForEntry(entryId: string): string[] {
    const excluded = new Set<string>();
    for (const e of this.allCurrentEntries()) {
      if (e.entryId === entryId) continue;
      for (const pid of e.playerIds ?? []) {
        if (pid) excluded.add(pid);
      }
    }
    return Array.from(excluded);
  }

  toggleEntryPlayerPicker(entryId: string): void {
    this.activePlayerPickerEntryId.update((cur) => (cur === entryId ? null : entryId));
  }

  getPlayerAliasById(playerId: string): string {
    return this.allPlayers().find((p) => p.id === playerId)?.alias || playerId;
  }

  removeBracketEntry(entryId: string): void {
    this.drawPreview.set(null);
    this.entries.update((list) => list.filter((e) => e.entryId !== entryId));
    this.refreshUnmatchedRows();
    this.syncManualPairsIfActive();
  }

  toggleParticipantPlayer(entryId: string, playerId: string, checked: boolean): void {
    if (checked && this.assignedPlayerIds().has(playerId)) return;
    const updateEntry = (e: CupEntry): CupEntry => {
      if (e.entryId !== entryId) return e;
      const set = new Set(e.playerIds ?? []);
      if (checked) set.add(playerId);
      else set.delete(playerId);
      const nextIds = Array.from(set);
      const nextName =
        this.bracketMode() === 'PARTICIPANTS' && nextIds.length > 0
          ? nextIds.map((id) => this.getPlayerAliasById(id)).join(' / ')
          : e.displayName;
      return { ...e, playerIds: nextIds, displayName: nextName };
    };

    if (this.stageStructure() === 'BRACKET_ONLY') {
      this.entries.update((list) => list.map(updateEntry));
    } else {
      this.cupGroups.update((groups) =>
        groups.map((g) => ({ ...g, entries: g.entries.map(updateEntry) })),
      );
    }
  }

  // ==================== KOSZYKI I LOSOWANIE (FIFA/UEFA) ====================

  getEntryPot(entryId: string): number | null {
    const pot = this.potByEntryId()[entryId] ?? null;
    if (pot == null || pot < 1 || pot > this.potCount()) return null;
    return pot;
  }

  setEntryPot(entryId: string, value: number | string | null): void {
    const parsed =
      value !== null && value !== undefined && value !== '' && Number(value) > 0
        ? Math.min(this.potCount(), Math.floor(Number(value)))
        : null;
    this.potByEntryId.update((map) => ({ ...map, [entryId]: parsed }));
  }

  onPotCountChange(value: number | string): void {
    const clamped = Math.max(2, Math.min(16, Math.floor(Number(value) || 4)));
    this.potCount.set(clamped);
    this.potByEntryId.update((map) => {
      const next: Record<string, number | null> = {};
      for (const [id, pot] of Object.entries(map)) {
        next[id] = pot != null && pot <= clamped ? pot : null;
      }
      return next;
    });
  }

  autoAssignPotsByRating(): void {
    if (this.bracketMode() !== 'CLUB_TEAMS') return;
    const all = [...this.allCurrentEntries()];
    if (all.length === 0) return;
    const ratingByTeamId = new Map<string, number>();
    for (const t of this.allTeams()) {
      if (t?.id) ratingByTeamId.set(t.id, Number(t.overallRating ?? 0));
    }
    all.sort((a, b) => {
      const ovrA = a.teamId ? (ratingByTeamId.get(a.teamId) ?? 0) : 0;
      const ovrB = b.teamId ? (ratingByTeamId.get(b.teamId) ?? 0) : 0;
      if (ovrA !== ovrB) return ovrB - ovrA;
      return (a.groupOrder ?? Number.MAX_SAFE_INTEGER) - (b.groupOrder ?? Number.MAX_SAFE_INTEGER);
    });
    const pots = this.potCount();
    const map: Record<string, number | null> = {};
    all.forEach((entry, idx) => {
      map[entry.entryId] = Math.min(pots, Math.floor((idx * pots) / all.length) + 1);
    });
    this.potByEntryId.set(map);
  }

  autoAssignPotsByElo(): void {
    if (this.bracketMode() !== 'PARTICIPANTS' || this.loadingEloPots()) return;
    const all = this.allCurrentEntries();
    if (all.length === 0) return;

    const cached = this.playerEloById();
    if (Object.keys(cached).length > 0) {
      this.assignPotsFromEloMap(cached);
      return;
    }

    const lid = this.leagueId();
    const existingCupId = this.cup()?.id;
    if (existingCupId) {
      this.fetchEloAndAssignPots(lid, existingCupId);
      return;
    }

    this.loadingEloPots.set(true);
    this.seasonService.getSeasonsByLeague(lid).subscribe({
      next: (seasons) => {
        const refSeasonId = (seasons || []).find((s) => Boolean(s.id))?.id;
        if (!refSeasonId) {
          this.loadingEloPots.set(false);
          this.assignPotsFromEloMap({});
          return;
        }
        this.fetchEloAndAssignPots(lid, refSeasonId);
      },
      error: () => {
        this.loadingEloPots.set(false);
        this.assignPotsFromEloMap({});
      },
    });
  }

  private fetchEloAndAssignPots(leagueId: string, seasonId: string): void {
    this.loadingEloPots.set(true);
    this.statsService.getStats(leagueId, seasonId, false, 'ALL_TIME').subscribe({
      next: (stats) => {
        const eloMap: Record<string, number> = {};
        for (const form of stats?.forms ?? []) {
          if (form.playerId) {
            eloMap[form.playerId] = Number(form.currentElo ?? 1000);
          }
        }
        this.playerEloById.set(eloMap);
        this.loadingEloPots.set(false);
        this.assignPotsFromEloMap(eloMap);
      },
      error: () => {
        this.loadingEloPots.set(false);
        this.toast.show(
          this.i18n.pick('Nie udało się pobrać rankingu ELO ligi.', 'Failed to load league ELO ratings.'),
          'error',
        );
      },
    });
  }

  private assignPotsFromEloMap(eloMap: Record<string, number>): void {
    const all = [...this.allCurrentEntries()];
    if (all.length === 0) return;

    const getEntryElo = (entry: CupEntry): number => {
      const ids = entry.playerIds ?? [];
      if (ids.length === 0) return 0;
      const sum = ids.reduce((acc, pid) => acc + (eloMap[pid] ?? 1000), 0);
      return sum / ids.length;
    };

    all.sort((a, b) => {
      const eloDiff = getEntryElo(b) - getEntryElo(a);
      if (eloDiff !== 0) return eloDiff;
      return (a.groupOrder ?? Number.MAX_SAFE_INTEGER) - (b.groupOrder ?? Number.MAX_SAFE_INTEGER);
    });

    const pots = this.potCount();
    const map: Record<string, number | null> = {};
    all.forEach((entry, idx) => {
      map[entry.entryId] = Math.min(pots, Math.floor((idx * pots) / all.length) + 1);
    });
    this.potByEntryId.set(map);
  }

  clearPots(): void {
    this.potByEntryId.set({});
  }

  drawGroups(): void {
    if (this.stageStructure() !== 'GROUPS_PLUS_BRACKET') return;
    const all = this.collectAllCurrentEntries();
    const groups = this.cloneGroups(this.cupGroups());
    if (all.length < 2 || groups.length === 0) return;

    const capacities = groups.map((g) => Math.max(3, g.maxSize || 4));
    const totalCapacity = capacities.reduce((s, c) => s + c, 0);
    const buckets: CupEntry[][] = groups.map(() => []);
    const warnings: string[] = [];

    if (all.length > totalCapacity) {
      warnings.push(
        this.i18n.pick(
          `Liczba uczestników (${all.length}) przekracza sumę rozmiarów grup (${totalCapacity}) — grupy zostały automatycznie powiększone.`,
          `Participants (${all.length}) exceed total group capacity (${totalCapacity}) — groups were expanded automatically.`,
        ),
      );
    }

    const pickGroupIndex = (candidates: number[]): number => {
      let bestRemaining = -Infinity;
      for (const idx of candidates) {
        const rem = capacities[idx] - buckets[idx].length;
        if (rem > bestRemaining) bestRemaining = rem;
      }
      const best = candidates.filter((idx) => capacities[idx] - buckets[idx].length === bestRemaining);
      return best[Math.floor(Math.random() * best.length)];
    };

    const allIndices = groups.map((_, i) => i);

    if (this.potsEnabled()) {
      const byPot = new Map<number, CupEntry[]>();
      const unassigned: CupEntry[] = [];
      for (const entry of all) {
        const pot = this.getEntryPot(entry.entryId);
        if (pot != null) {
          const list = byPot.get(pot) ?? [];
          list.push(entry);
          byPot.set(pot, list);
        } else {
          unassigned.push(entry);
        }
      }

      const potKeys = Array.from(byPot.keys()).sort((a, b) => a - b);
      for (const potNum of potKeys) {
        const potEntries = this.shuffleArray(byPot.get(potNum) ?? []);
        if (potEntries.length > groups.length) {
          warnings.push(
            this.i18n.pick(
              `Koszyk ${potNum} ma ${potEntries.length} uczestników przy ${groups.length} grupach — część grup otrzyma więcej niż 1 drużynę z tego koszyka.`,
              `Pot ${potNum} has ${potEntries.length} entries for ${groups.length} groups — some groups received more than 1 team from this pot.`,
            ),
          );
        }
        const usedGroups = new Set<number>();
        for (const entry of potEntries) {
          const unusedWithCap = allIndices.filter(
            (i) => !usedGroups.has(i) && buckets[i].length < capacities[i],
          );
          const unusedAny = allIndices.filter((i) => !usedGroups.has(i));
          const anyWithCap = allIndices.filter((i) => buckets[i].length < capacities[i]);
          const pool =
            unusedWithCap.length > 0
              ? unusedWithCap
              : unusedAny.length > 0
                ? unusedAny
                : anyWithCap.length > 0
                  ? anyWithCap
                  : allIndices;
          const chosen = pickGroupIndex(pool);
          buckets[chosen].push(entry);
          usedGroups.add(chosen);
        }
      }

      for (const entry of this.shuffleArray(unassigned)) {
        const withCap = allIndices.filter((i) => buckets[i].length < capacities[i]);
        const chosen = pickGroupIndex(withCap.length > 0 ? withCap : allIndices);
        buckets[chosen].push(entry);
      }
    } else {
      for (const entry of this.shuffleArray(all)) {
        const withCap = allIndices.filter((i) => buckets[i].length < capacities[i]);
        const chosen = pickGroupIndex(withCap.length > 0 ? withCap : allIndices);
        buckets[chosen].push(entry);
      }
    }

    const updatedGroups: CupGroupConfig[] = groups.map((g, i) => ({
      ...g,
      maxSize: Math.max(g.maxSize, buckets[i].length),
      entries: buckets[i].map((e, idx) => ({ ...e, groupOrder: idx + 1 })),
    }));

    this.cupGroups.set(updatedGroups);
    this.drawExpanded.set(true);
    this.drawPreview.set({
      mode: 'GROUPS',
      warning: warnings.length > 0 ? warnings.join(' ') : undefined,
      groups: updatedGroups.map((g) => ({
        groupId: g.groupId,
        name: g.name,
        maxSize: g.maxSize,
        entries: g.entries.map((e) => ({
          entryId: e.entryId,
          displayName: e.displayName,
          pot: this.potsEnabled() ? this.getEntryPot(e.entryId) : null,
        })),
      })),
    });
  }

  drawPairs(): void {
    const structure = this.stageStructure();
    if (structure === 'GROUPS_PLUS_BRACKET') return;
    const all = this.collectAllCurrentEntries();
    if (all.length < 2) return;

    let ordered: CupEntry[];
    if (this.potsEnabled()) {
      const byPot = new Map<number, CupEntry[]>();
      const unassigned: CupEntry[] = [];
      for (const entry of all) {
        const pot = this.getEntryPot(entry.entryId);
        if (pot != null) {
          const list = byPot.get(pot) ?? [];
          list.push(entry);
          byPot.set(pot, list);
        } else {
          unassigned.push(entry);
        }
      }
      ordered = [];
      const potKeys = Array.from(byPot.keys()).sort((a, b) => a - b);
      for (const potNum of potKeys) {
        ordered.push(...this.shuffleArray(byPot.get(potNum) ?? []));
      }
      ordered.push(...this.shuffleArray(unassigned));
      ordered = ordered.map((e, idx) => ({
        ...e,
        groupOrder: idx + 1,
      }));
    } else {
      ordered = this.shuffleArray(all).map((e, idx) => ({
        ...e,
        groupOrder: idx + 1,
      }));
    }

    this.drawExpanded.set(true);

    if (structure === 'BRACKET_ONLY') {
      this.bracketPairingMethod.set('RANDOM');
      this.entries.set(ordered);
      const slotSize = this.nextPowerOfTwo(Math.max(2, ordered.length));
      this.knockoutTargetSize.set(slotSize);
      const pairCount = Math.max(1, slotSize / 2);
      const pairOrder = this.buildSeededPairIndices(pairCount);
      const pairs = pairOrder.map((i, idx) => {
        const home = ordered[i] ?? null;
        const awayIdx = slotSize - 1 - i;
        const away = awayIdx < ordered.length && awayIdx !== i ? ordered[awayIdx] : null;
        return {
          pairIndex: idx + 1,
          home: home
            ? {
              entryId: home.entryId,
              displayName: home.displayName,
              pot: this.potsEnabled() ? this.getEntryPot(home.entryId) : null,
            }
            : null,
          away: away
            ? {
              entryId: away.entryId,
              displayName: away.displayName,
              pot: this.potsEnabled() ? this.getEntryPot(away.entryId) : null,
            }
            : null,
        };
      });
      this.drawPreview.set({ mode: 'PAIRS', pairs });
    } else {
      const swiss = this.cupGroups()[0];
      if (!swiss) return;
      this.cupGroups.set([{ ...swiss, maxSize: Math.max(swiss.maxSize, ordered.length), entries: ordered }]);
      const pairCount = Math.ceil(ordered.length / 2);
      const pairs = Array.from({ length: pairCount }, (_, i) => {
        const home = ordered[i * 2] ?? null;
        const away = ordered[i * 2 + 1] ?? null;
        return {
          pairIndex: i + 1,
          home: home
            ? {
              entryId: home.entryId,
              displayName: home.displayName,
              pot: this.potsEnabled() ? this.getEntryPot(home.entryId) : null,
            }
            : null,
          away: away
            ? {
              entryId: away.entryId,
              displayName: away.displayName,
              pot: this.potsEnabled() ? this.getEntryPot(away.entryId) : null,
            }
            : null,
        };
      });
      this.drawPreview.set({ mode: 'PAIRS', pairs });
    }
  }

  private shuffleArray<T>(items: T[]): T[] {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ==================== CSV (POLSKI EXCEL ';') ====================

  downloadCsvTemplate(): void {
    const rows: string[] = ['Grupa;Drużyna'];

    if (this.stageStructure() === 'BRACKET_ONLY') {
      const count = Math.max(2, this.plannedParticipantsCount() || this.knockoutTargetSize());
      for (let i = 1; i <= count; i++) {
        rows.push('Drabinka;');
      }
    } else if (this.stageStructure() === 'SWISS_PLUS_BRACKET') {
      const size = this.cupGroups()[0]?.maxSize || 36;
      for (let i = 1; i <= size; i++) {
        rows.push('Swiss;');
      }
    } else {
      const groups = this.cupGroups().length > 0
        ? this.cupGroups()
        : [{ groupId: 'A', name: 'Grupa A', maxSize: 4, entries: [] }];
      for (const g of groups) {
        const size = Math.max(3, g.maxSize || 4);
        for (let i = 1; i <= size; i++) {
          rows.push(`${this.escapeCsvCell(g.groupId || g.name)};`);
        }
      }
    }

    this.triggerCsvDownload(rows.join('\r\n'), 'szablon-puchar.csv');
    this.toast.show(
      this.i18n.pick(
        'Pobrano szablon CSV pod polski Excel (;).',
        'Downloaded CSV template for Polish Excel (;).',
      ),
    );
  }

  exportCsv(): void {
    const rows: string[] = ['Grupa;Drużyna'];

    if (this.stageStructure() === 'BRACKET_ONLY') {
      for (const entry of this.entries()) {
        rows.push(
          [
            this.escapeCsvCell('Drabinka'),
            this.escapeCsvCell(entry.displayName),
          ].join(';'),
        );
      }
    } else {
      for (const group of this.cupGroups()) {
        for (const entry of group.entries) {
          rows.push(
            [
              this.escapeCsvCell(group.groupId || group.name),
              this.escapeCsvCell(entry.displayName),
            ].join(';'),
          );
        }
      }
    }

    const safeName = (this.name().trim() || 'puchar')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '-');
    this.triggerCsvDownload(rows.join('\r\n'), `${safeName}.csv`);
    this.toast.show(this.i18n.pick('Wyeksportowano listę do CSV.', 'Exported list to CSV.'));
  }

  onCsvFileSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement | null;
    const file = inputEl?.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      this.importCsvText(content);
      if (inputEl) inputEl.value = '';
    };
    reader.readAsText(file, 'UTF-8');
  }

  importCsvText(rawText: string): void {
    const cleanText = rawText.replace(/^\uFEFF/, '');
    const lines = cleanText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) {
      this.toast.show(this.i18n.pick('Plik CSV jest pusty.', 'CSV file is empty.'), 'error');
      return;
    }

    const delimiter = this.detectDelimiter(lines[0]);
    const parsedRows: { group: string; team: string }[] = [];

    for (let i = 0; i < lines.length; i++) {
      const cells = this.parseCsvLine(lines[i], delimiter);
      if (i === 0 && this.isHeaderRow(cells)) {
        continue;
      }
      const groupRaw = (cells[0] ?? '').trim();
      const teamRaw = (cells[1] ?? '').trim();
      if (!teamRaw) continue;
      parsedRows.push({ group: groupRaw, team: teamRaw });
    }

    if (parsedRows.length === 0) {
      this.toast.show(
        this.i18n.pick(
          'Nie znaleziono żadnych drużyn w pliku CSV (sprawdź kolumnę „Drużyna”).',
          'No teams found in CSV file (check the "Drużyna" column).',
        ),
        'error',
      );
      return;
    }

    const expectedLimit = this.expectedEntriesCount();
    if (expectedLimit > 0 && parsedRows.length > expectedLimit) {
      this.toast.show(
        this.i18n.pick(
          `Plik CSV zawiera ${parsedRows.length} pozycji, ale limit turnieju to ${expectedLimit}. Zaimportowano pierwsze ${expectedLimit}.`,
          `CSV contains ${parsedRows.length} rows, but tournament limit is ${expectedLimit}. Imported first ${expectedLimit}.`,
        ),
        'error',
      );
      parsedRows.splice(expectedLimit);
    }
    this.drawPreview.set(null);

    let matchedCount = 0;
    const unmatched: UnmatchedCsvRow[] = [];

    const buildEntry = (row: { group: string; team: string }): CupEntry => {
      const entryId = this.generateEntryId();
      if (this.bracketMode() === 'CLUB_TEAMS') {
        const matchedTeam = this.findMatchingTeam(row.team);
        if (matchedTeam) {
          matchedCount++;
          return {
            entryId,
            teamId: matchedTeam.id,
            displayName: this.resolveTeamLabel(matchedTeam, this.leagueTeamAliases()),
            playerIds: [],
            seed: null,
            groupOrder: null,
          };
        }
        unmatched.push({
          entryId,
          groupName: row.group || '-',
          rawName: row.team,
          searchQuery: row.team,
        });
        return {
          entryId,
          teamId: null,
          displayName: row.team,
          playerIds: [],
          seed: null,
          groupOrder: null,
        };
      }

      const matchedPlayer = this.findMatchingPlayer(row.team);
      if (matchedPlayer?.id) {
        matchedCount++;
        return {
          entryId,
          teamId: null,
          displayName: matchedPlayer.alias,
          playerIds: [matchedPlayer.id],
          seed: null,
          groupOrder: null,
        };
      }
      unmatched.push({
        entryId,
        groupName: row.group || '-',
        rawName: row.team,
        searchQuery: row.team,
      });
      return {
        entryId,
        teamId: null,
        displayName: row.team,
        playerIds: [],
        seed: null,
        groupOrder: null,
      };
    };

    if (this.stageStructure() === 'BRACKET_ONLY') {
      const imported = parsedRows.map((r, idx) => ({ ...buildEntry(r), groupOrder: idx + 1 }));
      this.entries.set(imported);
    } else if (this.stageStructure() === 'SWISS_PLUS_BRACKET') {
      const imported = parsedRows.map((r, idx) => ({ ...buildEntry(r), groupOrder: idx + 1 }));
      const currentSize = this.cupGroups()[0]?.maxSize || 36;
      this.cupGroups.set([
        {
          groupId: 'SWISS',
          name: this.cupGroups()[0]?.name || this.i18n.pick('Faza ligowa Swiss', 'Swiss League Phase'),
          maxSize: Math.max(currentSize, imported.length),
          entries: imported,
        },
      ]);
    } else {
      const existingGroups = this.cloneGroups(this.cupGroups());
      for (const g of existingGroups) {
        g.entries = [];
      }
      const groupByKey = new Map<string, CupGroupConfig>();
      for (const g of existingGroups) {
        groupByKey.set(this.normalizeLookup(g.groupId), g);
        groupByKey.set(this.normalizeLookup(g.name), g);
      }

      for (const row of parsedRows) {
        const rawKey = row.group || 'A';
        const normKey = this.normalizeLookup(rawKey);
        const strippedKey = this.normalizeLookup(rawKey.replace(/^grupa\s+/i, '').replace(/^group\s+/i, ''));
        let targetGroup = groupByKey.get(normKey) ?? groupByKey.get(strippedKey);

        if (!targetGroup) {
          const cleanCode = rawKey.replace(/^grupa\s+/i, '').replace(/^group\s+/i, '').trim() || this.nextAvailableGroupCode(existingGroups);
          targetGroup = {
            groupId: cleanCode.slice(0, 40),
            name: cleanCode.length <= 3 ? `${this.i18n.pick('Grupa', 'Group')} ${cleanCode}` : cleanCode.slice(0, 80),
            maxSize: 4,
            entries: [],
          };
          existingGroups.push(targetGroup);
          groupByKey.set(this.normalizeLookup(targetGroup.groupId), targetGroup);
          groupByKey.set(this.normalizeLookup(targetGroup.name), targetGroup);
        }

        const entry = buildEntry(row);
        entry.groupOrder = targetGroup.entries.length + 1;
        targetGroup.entries.push(entry);
        if (targetGroup.entries.length > targetGroup.maxSize) {
          targetGroup.maxSize = targetGroup.entries.length;
        }
      }
      this.cupGroups.set(existingGroups);
    }

    this.unmatchedRows.set(unmatched);
    this.csvExpanded.set(unmatched.length > 0);
    this.csvSummary.set(
      this.i18n.pick(
        `Zaimportowano ${parsedRows.length} pozycji (dopasowano z bazy: ${matchedCount}, do ręcznego sprawdzenia: ${unmatched.length}).`,
        `Imported ${parsedRows.length} rows (auto-matched: ${matchedCount}, needs review: ${unmatched.length}).`,
      ),
    );
    this.activeSection.set('participants');
  }

  assignMatchedTeamToEntry(entryId: string, teamId: string): void {
    if (!teamId) return;
    const team = this.allTeams().find((t) => t.id === teamId);
    if (!team) return;
    const resolvedName = this.resolveTeamLabel(team, this.leagueTeamAliases());

    const patch = (e: CupEntry): CupEntry =>
      e.entryId === entryId ? { ...e, teamId: team.id, displayName: resolvedName } : e;

    if (this.stageStructure() === 'BRACKET_ONLY') {
      this.entries.update((list) => list.map(patch));
    } else {
      this.cupGroups.update((groups) =>
        groups.map((g) => ({ ...g, entries: g.entries.map(patch) })),
      );
    }
    this.unmatchedRows.update((rows) => rows.filter((r) => r.entryId !== entryId));
  }

  keepUnmatchedAsCustom(entryId: string): void {
    this.unmatchedRows.update((rows) => rows.filter((r) => r.entryId !== entryId));
  }

  updateUnmatchedSearch(entryId: string, q: string): void {
    this.unmatchedRows.update((rows) =>
      rows.map((r) => (r.entryId === entryId ? { ...r, searchQuery: q } : r)),
    );
  }

  filterTeamsForQuery(query: string): any[] {
    const q = this.normalizeLookup(query);
    const teams = this.sortedTeams();
    if (!q) return teams.slice(0, 40);
    const aliases = this.leagueTeamAliases();
    return teams
      .filter((t) => {
        const hay = [t.name, t.namePl, t.nameEn, t.alias, aliases[t.id]]
          .filter(Boolean)
          .map((v) => this.normalizeLookup(String(v)));
        return hay.some((h) => h.includes(q));
      })
      .slice(0, 40);
  }

  // ==================== EDYTORZY & ZAPIS ====================

  isEditorSelected(userId: string): boolean {
    return this.editorUserIds().includes(userId);
  }

  isEditorLimitReached(): boolean {
    const maxEditors = this.league()?.maxEditorsPerSeason;
    if (!maxEditors) return false;
    return this.editorUserIds().length >= maxEditors;
  }

  toggleEditor(userId: string, checked: boolean): void {
    const set = new Set(this.editorUserIds());
    const maxEditors = this.league()?.maxEditorsPerSeason;
    if (checked && maxEditors && !set.has(userId) && set.size >= maxEditors) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto limit ${maxEditors} edytorów na sezon.`,
          `Reached limit of ${maxEditors} editors per season.`,
        ),
        'error',
      );
      return;
    }
    if (checked) set.add(userId);
    else set.delete(userId);
    this.editorUserIds.set(Array.from(set));
  }

  updateEndDate(dateString: string): void {
    this.endDate.set(dateString ? new Date(dateString).toISOString() : null);
  }

  async submit(): Promise<void> {
    const errors: { name?: string; logoUrl?: string; groups?: string; entries?: string } = {};
    const trimmedName = this.name().trim();
    if (!trimmedName) {
      errors.name = this.i18n.pick('Podaj nazwę pucharu.', 'Enter cup name.');
    }

    const trimmedLogo = this.logoUrl().trim();
    if (trimmedLogo && !this.isValidHttpLogoUrl()) {
      errors.logoUrl = this.i18n.pick(
        'Nieprawidłowy adres URL loga (wymagane http:// lub https://).',
        'Invalid logo URL (http:// or https:// required).',
      );
    }

    const plan = this.qualificationPlan();
    let qualificationErrorInRules = false;
    if (this.stageStructure() === 'BRACKET_ONLY') {
      if (!plan.valid) {
        errors.entries = this.i18n.pick(plan.errorsPl[0], plan.errorsEn[0]);
      } else if (this.bracketPairingMethod() === 'MANUAL') {
        const mpv = this.manualPairingValidation();
        if (!mpv.valid) {
          errors.entries = this.i18n.pick(
            mpv.errorPl || 'Popraw ręczne parowanie drabinki.',
            mpv.errorEn || 'Fix manual bracket pairing.',
          );
        }
      }
    } else {
      const groups = this.cupGroups();
      if (groups.length === 0) {
        errors.groups = this.i18n.pick('Dodaj co najmniej jedną grupę.', 'Add at least one group.');
        qualificationErrorInRules = true;
      } else if (groups.some((g) => !g.name?.trim())) {
        errors.groups = this.i18n.pick('Każda grupa musi mieć nazwę.', 'Every group must have a name.');
      } else if (!plan.valid) {
        errors.groups = this.i18n.pick(plan.errorsPl[0], plan.errorsEn[0]);
        qualificationErrorInRules = true;
      }
    }

    this.fieldErrors.set(errors);
    if (Object.keys(errors).length > 0) {
      this.error.set(Object.values(errors)[0] ?? null);
      if (errors.name || errors.logoUrl) {
        this.activeSection.set('basics');
      } else if (qualificationErrorInRules) {
        this.activeSection.set('rules');
      } else {
        this.activeSection.set('participants');
      }
      setTimeout(() => {
        const el = document.querySelector('.cup-modal-body .spoda-control--error, .cup-modal-body .spoda-field-error');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 20);
      return;
    }

    if (
      this.isEdit() &&
      this.cup()?.hasPlayedMatches &&
      this.originalRulesSignature !== this.computeRulesSignature()
    ) {
      const confirmed = await this.confirmDialog.confirm({
        title: this.i18n.pick('Zmiana zasad trwającego pucharu', 'Change ongoing cup rules'),
        message: this.i18n.pick(
          'Ten puchar ma już rozegrane mecze. Zapisanie zmian w zasadach turnieju wyśle powiadomienie do wszystkich zarejestrowanych graczy tej ligi. Czy kontynuować?',
          'This cup already has played matches. Saving rule changes will notify all registered players in this league. Continue?',
        ),
        confirmText: this.i18n.pick('Zapisz i powiadom ligę', 'Save & notify league'),
        variant: 'danger',
      });
      if (!confirmed) return;
    }

    this.error.set(null);
    this.saving.set(true);

    const isClubTeams = this.bracketMode() === 'CLUB_TEAMS';
    const seedByEntryId = new Map<string, number>();
    if (isClubTeams) {
      const ratingByTeamId = new Map<string, number>();
      for (const t of this.allTeams()) {
        if (t?.id) ratingByTeamId.set(t.id, Number(t.overallRating ?? 0));
      }
      const ranked = [...this.collectAllCurrentEntries()].sort((a, b) => {
        const ovrA = a.teamId ? (ratingByTeamId.get(a.teamId) ?? 0) : 0;
        const ovrB = b.teamId ? (ratingByTeamId.get(b.teamId) ?? 0) : 0;
        if (ovrA !== ovrB) return ovrB - ovrA;
        return (a.displayName || '').localeCompare(b.displayName || '', 'pl', { sensitivity: 'base' });
      });
      ranked.forEach((e, idx) => seedByEntryId.set(e.entryId, idx + 1));
    }

    const applyComputedSeeds = (list: CupEntry[]): CupEntry[] =>
      list.map((e) => ({
        ...e,
        seed: isClubTeams ? (seedByEntryId.get(e.entryId) ?? null) : null,
      }));

    const normalizedGroups =
      this.stageStructure() === 'BRACKET_ONLY'
        ? []
        : this.cupGroups().map((g) => ({
          ...g,
          entries: applyComputedSeeds(g.entries ?? []),
        }));
    const normalizedEntries =
      this.stageStructure() === 'BRACKET_ONLY' ? applyComputedSeeds(this.entries()) : [];

    let initialBracketSlots: CupBracketSlot[] = this.cup()?.cupConfig?.cupBracketSlots ?? [];
    if (this.stageStructure() === 'BRACKET_ONLY' && !(this.isEdit() && this.cup()?.hasPlayedMatches)) {
      if (this.bracketPairingMethod() === 'MANUAL') {
        initialBracketSlots = this.buildBracketSlotsFromPairIds(this.manualPairs(), normalizedEntries);
      } else if (
        this.bracketPairingMethod() === 'RANDOM' &&
        this.drawPreview()?.mode === 'PAIRS' &&
        (this.drawPreview()?.pairs?.length ?? 0) > 0
      ) {
        const previewPairs = (this.drawPreview()?.pairs ?? []).map((p) => ({
          home: p.home?.entryId ?? this.BYE_VALUE,
          away: p.away?.entryId ?? this.BYE_VALUE,
        }));
        initialBracketSlots = this.buildBracketSlotsFromPairIds(previewPairs, normalizedEntries);
      } else {
        initialBracketSlots = [];
      }
    }

    const cupConfig: CupConfig = {
      presetId: this.presetId(),
      bracketMode: this.bracketMode(),
      matchFormat: this.cupMatchFormat(),
      playerFormat: this.cupMatchFormat() as CupPlayerFormat,
      stageStructure: this.stageStructure(),
      bracketPairingMethod: this.bracketPairingMethod(),
      knockoutTargetSize:
        this.stageStructure() === 'BRACKET_ONLY'
          ? this.nextPowerOfTwo(Math.max(2, normalizedEntries.length || this.knockoutTargetSize()))
          : this.knockoutTargetSize(),
      swissRounds: this.swissRounds(),
      thirdPlaceMatch: this.knockoutTargetSize() === 2 ? false : this.thirdPlaceMatch(),
      twoLeggedKnockout: this.twoLeggedKnockout(),
      singleMatchFinal: this.singleMatchFinal(),
      groupTieBreaker: this.groupTieBreaker(),
      crossGroupRankingMethod: this.crossGroupRankingMethod(),
      eloEnabled: false,
      playerTableEnabled: isClubTeams,
      playerTableSortBy: this.playerTableSortBy(),
      cupGroups: normalizedGroups,
      cupBracketSlots: initialBracketSlots,
      entries: normalizedEntries,
    };

    const payload: Partial<Season> = {
      name: trimmedName,
      leagueId: this.leagueId(),
      competitionType: 'CUP',
      image: trimmedLogo || null,
      logoUrl: trimmedLogo || undefined,
      uniqueTeams: this.bracketMode() === 'CLUB_TEAMS' ? this.uniqueTeams() : false,
      minPlayerMatchAmount: isClubTeams
        ? Math.max(0, Number(this.minPlayerMatchAmount()) || 0)
        : 0,
      matchmakingMode: 'FAIR_MIX',
      status: this.isEdit() ? this.status() : 'ACTIVE',
      endDate: this.isEdit() ? (this.endDate() ?? undefined) : undefined,
      editorUserIds: this.isEdit() ? this.editorUserIds() : undefined,
      cupConfig,
    };

    const existingId = this.cup()?.id;
    const req$ = existingId
      ? this.seasonService.updateSeason(existingId, payload)
      : this.seasonService.createSeason(payload);

    req$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.savedOut.emit(saved);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(
          err?.error?.message ||
          this.i18n.pick('Nie udało się zapisać pucharu.', 'Failed to save cup.'),
        );
      },
    });
  }

  // ==================== HELPERS ====================

  private buildBracketSlotsFromPairIds(
    pairs: { home: string; away: string }[],
    entries: CupEntry[],
  ): CupBracketSlot[] {
    const byId = new Map(entries.map((e) => [e.entryId, e]));
    const slotSize = Math.max(2, pairs.length * 2);
    const round = this.resolveRoundNameForSize(slotSize);

    return pairs.map((p, idx) => {
      const homeBye = !p.home || p.home === this.BYE_VALUE;
      const awayBye = !p.away || p.away === this.BYE_VALUE;
      const he = !homeBye ? byId.get(p.home) : undefined;
      const ae = !awayBye ? byId.get(p.away) : undefined;
      const slotId = `${round}-${idx + 1}`;
      return {
        slotId,
        round,
        slotIndex: idx,
        homeEntryId: he?.entryId ?? null,
        awayEntryId: ae?.entryId ?? null,
        homeTeamId: he?.teamId ?? null,
        awayTeamId: ae?.teamId ?? null,
        homeName: he?.displayName ?? null,
        awayName: ae?.displayName ?? null,
        homePlayerIds: he?.playerIds ?? [],
        awayPlayerIds: ae?.playerIds ?? [],
        homeBye,
        awayBye,
        winnerEntryId: awayBye && he ? he.entryId : homeBye && ae ? ae.entryId : null,
        tieId: slotId,
      };
    });
  }

  private collectAllCurrentEntries(): CupEntry[] {
    if (this.stageStructure() === 'BRACKET_ONLY') {
      return this.cloneEntries(this.entries());
    }
    return this.cloneEntries(this.cupGroups().flatMap((g) => g.entries ?? []));
  }

  private refreshUnmatchedRows(): void {
    const currentIds = new Set(this.collectAllCurrentEntries().map((e) => e.entryId));
    this.unmatchedRows.update((rows) => rows.filter((r) => currentIds.has(r.entryId)));
  }

  private findMatchingTeam(rawName: string): any | null {
    const needle = this.normalizeLookup(rawName);
    if (!needle) return null;
    const aliases = this.leagueTeamAliases();
    for (const t of this.allTeams()) {
      const candidates = [t.name, t.namePl, t.nameEn, t.alias, aliases[t.id]]
        .filter(Boolean)
        .map((v) => this.normalizeLookup(String(v)));
      if (candidates.includes(needle)) {
        return t;
      }
    }
    return null;
  }

  private findMatchingPlayer(rawName: string): Player | null {
    const needle = this.normalizeLookup(rawName);
    if (!needle) return null;
    for (const p of this.allPlayers()) {
      if (this.normalizeLookup(p.alias) === needle) {
        return p;
      }
    }
    return null;
  }

  resolveTeamLabel(team: any, aliases: Record<string, string>): string {
    if (!team) return '';
    return aliases[team.id] || this.i18n.resolveTeamName(team, null, team.name || team.alias || '');
  }

  private normalizeLookup(value: string | null | undefined): string {
    return (value ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  private detectDelimiter(headerLine: string): string {
    const semiCount = (headerLine.match(/;/g) || []).length;
    const commaCount = (headerLine.match(/,/g) || []).length;
    return semiCount >= commaCount ? ';' : ',';
  }

  private isHeaderRow(cells: string[]): boolean {
    const first = this.normalizeLookup(cells[0]);
    const second = this.normalizeLookup(cells[1]);
    return (
      first === 'grupa' ||
      first === 'group' ||
      second === 'druzyna' ||
      second === 'drużyna' ||
      second === 'team'
    );
  }

  private parseCsvLine(line: string, delimiter: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result;
  }

  private escapeCsvCell(value: string | null | undefined): string {
    const str = (value ?? '').toString();
    if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  private triggerCsvDownload(content: string, filename: string): void {
    const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  private indexToGroupCode(index: number): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (index < alphabet.length) return alphabet[index];
    return `G${index + 1}`;
  }

  private nextAvailableGroupCode(groups: CupGroupConfig[]): string {
    const used = new Set(groups.map((g) => g.groupId.toUpperCase()));
    for (let i = 0; i < 40; i++) {
      const code = this.indexToGroupCode(i);
      if (!used.has(code)) return code;
    }
    return `G${groups.length + 1}`;
  }

  private generateEntryId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `entry-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  private cloneEntries(list: CupEntry[]): CupEntry[] {
    return list.map((e) => ({
      ...e,
      playerIds: [...(e.playerIds ?? [])],
    }));
  }

  private cloneGroups(groups: CupGroupConfig[]): CupGroupConfig[] {
    return groups.map((g) => ({
      ...g,
      entries: this.cloneEntries(g.entries ?? []),
    }));
  }

  private computeRulesSignature(): string {
    return JSON.stringify({
      uniqueTeams: this.uniqueTeams(),
      minPlayerMatchAmount: this.minPlayerMatchAmount(),
      bracketMode: this.bracketMode(),
      matchFormat: this.cupMatchFormat(),
      playerFormat: this.cupMatchFormat(),
      stageStructure: this.stageStructure(),
      bracketPairingMethod: this.bracketPairingMethod(),
      knockoutTargetSize: this.knockoutTargetSize(),
      swissRounds: this.swissRounds(),
      thirdPlaceMatch: this.thirdPlaceMatch(),
      twoLeggedKnockout: this.twoLeggedKnockout(),
      singleMatchFinal: this.singleMatchFinal(),
      groupTieBreaker: this.groupTieBreaker(),
      crossGroupRankingMethod: this.crossGroupRankingMethod(),
      eloEnabled: this.eloEnabled(),
      playerTableEnabled: this.playerTableEnabled(),
      playerTableSortBy: this.playerTableSortBy(),
      cupGroups: this.cupGroups(),
      entries: this.entries(),
    });
  }
}
