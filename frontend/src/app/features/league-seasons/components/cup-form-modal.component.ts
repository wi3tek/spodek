import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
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
import { League, LeagueMatchFormat, LeaguePlayerEntry } from '../../../core/models/league.model';
import { Team, matchesTeamSearch } from '../../../core/models/team.model';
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
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';
import { InfoTooltipComponent } from '../../../shared/components/info-tooltip/info-tooltip.component';
import {
  CupQualificationPlan,
  computeCupQualificationPlan,
  distributeParticipantsIntoGroups,
} from '../../../shared/utils/cup-qualification.util';
import { TeamPickerModalComponent } from '../../../shared/components/team-picker-modal/team-picker-modal';
import { PlayerPickerModalComponent } from '../../../shared/components/player-picker-modal/player-picker-modal';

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
    labelPl: 'Liga Mistrzów (od 2024 — system ligowy)',
    labelEn: 'Champions League (2024+ league phase)',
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
    labelPl: 'Szybka faza pucharowa',
    labelEn: 'Quick knockout bracket',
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

type CupWizardStep = 'basics' | 'pool' | 'pairing' | 'rules' | 'allocation';
type CupAllocationMethod = 'MANUAL' | 'RANDOM' | 'POTS';
type CupPotSortCriterion = 'ELO' | 'WIN_RATIO' | 'SEASON_RANK';
type CupPotEloFormatSource = 'AUTO' | 'TWO_VS_TWO' | 'ONE_VS_ONE';
type PlayerImportSource = 'LEAGUE' | 'SEASON' | 'CUP';

interface ImportedPlayerCandidate {
  playerId: string;
  alias: string;
  sourceRank: number;
  sourceWinRatio: number;
  sourceWinPercentage?: number;
  sourcePoints: number;
  elo: number;
}

export interface PotEntryMetricDisplay {
  value: number | null;
  label: string;
  sortKey: number;
  hasData: boolean;
}

@Component({
  selector: 'app-cup-form-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    SpodaIconComponent,
    TeamCrestComponent,
    TeamPickerModalComponent,
    PlayerPickerModalComponent,
    InfoTooltipComponent,
  ],
  templateUrl: './cup-form-modal.component.html',
  styleUrls: ['./cup-form-modal.component.scss'],
})
export class CupFormModalComponent implements OnInit {
  private elRef = inject(ElementRef<HTMLElement>);
  private seasonService = inject(SeasonService);
  private leagueService = inject(LeagueService);
  private adminService = inject(AdminService);
  private confirmDialog = inject(ConfirmDialogService);
  private statsService = inject(StatsService);
  private toast = inject(ToastService);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);

  readonly Math = Math;

  leagueId = input.required<string>();
  league = input<League | null>(null);
  cup = input<Season | null>(null);
  editorCandidates = input<EditorCandidate[]>([]);
  deleting = input<boolean>(false);

  closeOut = output<void>();
  savedOut = output<Season>();
  deleteOut = output<Season>();

  readonly presets = CUP_PRESETS;
  readonly isEdit = computed(() => Boolean(this.cup()?.id));

  activeSection = signal<CupWizardStep>('basics');
  saving = signal(false);
  error = signal<string | null>(null);

  // Stany zwijanych sekcji
  presetsExpanded = signal(false);
  advancedRulesExpanded = signal(false);
  csvExpanded = signal(false);
  potsExpanded = signal(true);
  playerImportExpanded = signal(false);

  readonly hasUnequalGroupSizes = computed<boolean>(() => {
    const groups = this.cupGroups();
    if (groups.length <= 1) return false;
    return new Set(groups.map((g) => Math.max(0, Number(g.maxSize) || 0))).size > 1;
  });

  readonly advancedRulesSummary = computed<string>(() => {
    const parts: string[] = [];
    const structure = this.stageStructure();

    if (structure !== 'BRACKET_ONLY') {
      parts.push(
        this.bracketPairingMethod() === 'CLASSIC'
          ? this.i18n.pick('Krzyżowy', 'Crossover')
          : this.i18n.pick('Losowy', 'Random'),
      );
      parts.push(
        this.groupTieBreaker() === 'UEFA_H2H_FIRST'
          ? this.i18n.pick('Mecze bezp.', 'H2H')
          : this.i18n.pick('Bilans goli', 'GD'),
      );
      if (structure === 'GROUPS_PLUS_BRACKET') {
        parts.push(
          this.crossGroupRankingMethod() === 'UEFA_DROP_LAST'
            ? this.i18n.pick('Odrzuć ost.', 'Drop last')
            : this.i18n.pick('Śr. pkt/mecz', 'PPG'),
        );
      }
    }

    if (this.bracketMode() === 'CLUB_TEAMS') {
      const sort = this.playerTableSortBy();
      const sortLabel =
        sort === 'ELO'
          ? 'ELO'
          : sort === 'WIN_RATIO'
            ? this.i18n.pick('Śr. pkt', 'Avg pts')
            : this.i18n.pick('Punkty', 'Pts');
      parts.push(sortLabel);
      if (this.minPlayerMatchAmount() > 0) {
        parts.push(`${this.i18n.pick('Min.', 'Min')} ${this.minPlayerMatchAmount()} m.`);
      }
    }

    return parts.join(' • ');
  });

  readonly activePresetLabel = computed(() => {
    const id = this.presetId();
    const found = this.presets.find((p) => p.id === id);
    if (!found) {
      return this.i18n.pick('Własna konfiguracja', 'Custom setup');
    }
    return this.i18n.pick(found.labelPl, found.labelEn);
  });

  // Docelowy rozmiar wymuszony przez wybrany szablon w Kroku 3 (null = rozmiar swobodny wynikający z puli)
  targetParticipantsCount = signal<number | null>(null);
  poolSizeConfirmed = signal<boolean>(true);

  readonly poolNeedsWarningBadge = computed<boolean>(() => {
    const target = this.targetParticipantsCount();
    if (target === null) return false;
    const currentUnits = this.isTwoVsTwoParticipants() ? this.expectedPairsCount() : this.totalPoolCount();
    return currentUnits !== target && !this.poolSizeConfirmed();
  });

  readonly canProceedFromBasics = computed(() => this.name().trim().length > 0);

  readonly canProceedFromPool = computed(() => {
    if (this.isTwoVsTwoParticipants()) {
      const count = this.selectedSinglePlayerIds().length;
      if (count < 4 || count % 2 !== 0) return false;
      const target = this.targetParticipantsCount();
      if (target !== null && count !== target * 2) return false;
      return true;
    }
    if (this.poolEntries().length < 2) return false;
    if (this.targetParticipantsCount() !== null && !this.isPoolComplete()) return false;
    return true;
  });

  readonly canProceedFromPairing = computed(() => {
    if (!this.isTwoVsTwoParticipants()) return true;
    const expectedPairs = this.expectedPairsCount();
    if (expectedPairs < 2) return false;
    if (this.unpairedPlayerIds().length > 0) return false;
    if (this.poolEntries().length !== expectedPairs) return false;
    if (this.poolEntries().some((e) => (e.playerIds?.length ?? 0) !== 2)) return false;
    const target = this.targetParticipantsCount();
    if (target !== null && this.poolEntries().length !== target) return false;
    return true;
  });

  readonly canProceedFromRules = computed(() => {
    if (this.stageStructure() === 'GROUPS_PLUS_BRACKET' && this.cupGroups().length === 0) {
      return false;
    }
    return this.qualificationPlan().valid;
  });

  readonly isStructureLocked = computed(() => {
    const existing = this.cup();
    if (!existing?.id) return false;
    if (existing.hasPlayedMatches) return true;
    const cfg = existing.cupConfig;
    if (!cfg) return false;
    if (cfg.drawStatus === 'IN_PROGRESS') return true;
    if (cfg.drawStatus === 'COMPLETED' && (cfg.drawnEntryIds?.length ?? 0) > 0) return true;
    const hasFixtureActivity = (cfg.groupFixtures ?? []).some(
      (f) => f.status === 'PLAYED' || f.status === 'WALKOVER' || f.playedSeq != null,
    );
    if (hasFixtureActivity) return true;
    return (cfg.cupBracketSlots ?? []).some(
      (s) => Boolean(s.walkover) || s.playedSeq != null,
    );
  });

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
  readonly potCountOptions = [2, 3, 4, 5, 6, 7, 8];

  readonly potNumbers = computed(() =>
    Array.from({ length: this.potCount() }, (_, idx) => idx + 1),
  );

  // Podstawowe metadane turnieju
  name = signal('');
  logoUrl = signal('');
  status = signal<'ACTIVE' | 'FINISHED'>('ACTIVE');
  endDate = signal<string | null>(null);
  uniqueTeams = signal(true);
  minPlayerMatchAmount = signal(0);
  editorUserIds = signal<string[]>([]);

  // Konfiguracja CupConfig
  presetId = signal<string>('CUSTOM');
  bracketMode = signal<CupBracketMode>('CLUB_TEAMS');
  cupMatchFormat = signal<LeagueMatchFormat>('TWO_VS_TWO');
  stageStructure = signal<CupStageStructure>('GROUPS_PLUS_BRACKET');
  bracketPairingMethod = signal<CupBracketPairingMethod>('CLASSIC');
  knockoutTargetSize = signal<number>(8);
  swissRounds = signal<number>(6);
  thirdPlaceMatch = signal<boolean>(false);
  twoLeggedKnockout = signal<boolean>(false);
  singleMatchFinal = signal<boolean>(true);
  groupTieBreaker = signal<CupGroupTieBreaker>('UEFA_H2H_FIRST');
  crossGroupRankingMethod = signal<CupCrossGroupRankingMethod>('UEFA_DROP_LAST');
  eloEnabled = signal<boolean>(true);
  playerTableEnabled = signal<boolean>(true);
  playerTableSortBy = signal<CupPlayerTableSortBy>('ELO');

  cupGroups = signal<CupGroupConfig[]>([]);
  plannedParticipantsCount = signal<number>(8);

  // KROK 2: Wspólna pula uczestników
  poolEntries = signal<CupEntry[]>([]);
  selectedSinglePlayerIds = signal<string[]>([]);
  candidateMetricsByPlayerId = signal<Record<string, ImportedPlayerCandidate>>({});
  draggedPairingPlayerId = signal<string | null>(null);
  dragOverPairingPlayerId = signal<string | null>(null);
  showTeamPickerModal = signal(false);
  private teamPickerEscGuard = false;
  playerPickerState = signal<
    | { mode: 'pool' }
    | { mode: 'entry'; entryId: string }
    | null
  >(null);
  private playerPickerEscGuard = false;
  pendingPairPlayerIds = signal<string[]>([]);
  pickerRefreshTrigger = signal(0);

  // Import graczy dla trybu PARTICIPANTS
  playerImportSource = signal<PlayerImportSource>('LEAGUE');
  leagueSeasonsList = signal<Season[]>([]);
  selectedImportSeasonId = signal<string>('');
  importCandidates = signal<ImportedPlayerCandidate[]>([]);
  loadingImportCandidates = signal<boolean>(false);

  readonly availableSeasonSources = computed(() =>
    this.sortSeasonsNewestFirst(
      this.leagueSeasonsList().filter((s) => s.competitionType !== 'CUP' && Boolean(s.id)),
    ),
  );

  readonly availableCupSources = computed(() =>
    this.sortSeasonsNewestFirst(
      this.leagueSeasonsList().filter(
        (s) =>
          s.competitionType === 'CUP' &&
          Boolean(s.id) &&
          s.id !== this.cup()?.id &&
          s.cupConfig?.bracketMode === 'PARTICIPANTS',
      ),
    ),
  );

  // KROK 4: Metoda przydziału, Drag & Drop oraz koszyki
  allocationMethod = signal<CupAllocationMethod>('MANUAL');
  potSortCriterion = signal<CupPotSortCriterion>('ELO');
  potEloFormatSource = signal<CupPotEloFormatSource>('AUTO');
  potWinRatioSource = signal<string>('GLOBAL');
  potRankSourceId = signal<string>('');
  potMetricByEntryId = signal<Record<string, PotEntryMetricDisplay>>({});
  potMetricCaption = signal<string | null>(null);
  mobileSelectedPot = signal<number | 'ALL'>('ALL');

  draggedEntryId = signal<string | null>(null);
  dragOverGroupId = signal<string | null>(null);
  dragOverPotNumber = signal<number | null>(null);
  dragOverBracketSlot = signal<string | null>(null);

  potCount = signal(4);
  potByEntryId = signal<Record<string, number | null>>({});
  drawnPots = signal<number[]>([]);
  isDrawingAnimation = signal(false);
  drawWarning = signal<string | null>(null);
  liveDrawPending = signal(false);
  playerEloById = signal<Record<string, number>>({});
  private eloCacheByFormat: Partial<Record<LeagueMatchFormat, Record<string, number>>> = {};
  loadingEloPots = signal(false);

  readonly BYE_VALUE = '__BYE__';
  manualPairs = signal<{ home: string; away: string }[]>([]);

  readonly canSplitParticipantPots = computed<boolean>(() => {
    if (this.loadingEloPots() || this.poolEntries().length === 0) return false;
    if (this.potSortCriterion() === 'SEASON_RANK') {
      return Boolean(this.potRankSourceId());
    }
    return true;
  });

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
      entriesCount: this.poolEntries().length,
    }),
  );

  readonly estimatedMatchBreakdown = computed<{
    total: number;
    phaseMatches: number;
    knockoutMatches: number;
    structure: CupStageStructure;
  }>(() => {
    const structure = this.stageStructure();
    const k = Math.max(2, this.knockoutTargetSize());
    const legMult = this.twoLeggedKnockout() ? 2 : 1;
    const finalLegs = this.twoLeggedKnockout() && !this.singleMatchFinal() ? 2 : 1;
    const thirdPlaceLegs = k > 2 && this.thirdPlaceMatch() ? legMult : 0;

    if (structure === 'GROUPS_PLUS_BRACKET') {
      const phaseMatches = this.cupGroups().reduce((sum, g) => {
        const n = Math.max(0, Number(g.maxSize) || 0);
        return sum + (n >= 2 ? (n * (n - 1)) / 2 : 0);
      }, 0);
      const knockoutMatches = Math.max(0, k - 2) * legMult + finalLegs + thirdPlaceLegs;
      return {
        total: phaseMatches + knockoutMatches,
        phaseMatches,
        knockoutMatches,
        structure,
      };
    }

    if (structure === 'SWISS_PLUS_BRACKET') {
      const n = Math.max(
        0,
        Number(this.cupGroups()[0]?.maxSize ?? this.plannedParticipantsCount()) || this.poolEntries().length,
      );
      const effectiveRounds = n >= 2 ? Math.min(this.swissRounds(), n % 2 === 0 ? n - 1 : n) : 0;
      const leagueMatches = Math.floor(n / 2) * effectiveRounds;
      const directLimit = Math.max(1, Math.floor(k / 2));
      const playoffPoolSize = n > directLimit ? Math.max(0, Math.min(n, directLimit + k) - directLimit) : 0;
      const playoffPairsCount = Math.max(1, Math.floor(k / 2));
      const realPlayoffTies = playoffPoolSize > 0 ? Math.max(0, playoffPoolSize - playoffPairsCount) : 0;
      const playoffMatches = realPlayoffTies * legMult;
      const bracketTeams = Math.min(n, k);
      const mainBracketTies =
        bracketTeams >= 2
          ? Math.max(0, bracketTeams - 2) * legMult +
            finalLegs +
            (k > 2 && this.thirdPlaceMatch() && bracketTeams >= 4 ? legMult : 0)
          : 0;
      const knockoutMatches = playoffMatches + mainBracketTies;
      return {
        total: leagueMatches + knockoutMatches,
        phaseMatches: leagueMatches,
        knockoutMatches,
        structure,
      };
    }

    const n = Math.max(0, this.poolEntries().length || Number(this.plannedParticipantsCount()) || 0);
    const knockoutMatches =
      n >= 2
        ? Math.max(0, n - 2) * legMult + finalLegs + (k > 2 && this.thirdPlaceMatch() && n >= 4 ? legMult : 0)
        : 0;
    return {
      total: knockoutMatches,
      phaseMatches: 0,
      knockoutMatches,
      structure,
    };
  });

  // Dane referencyjne
  allTeams = signal<any[]>([]);
  allPlayers = signal<Player[]>([]);
  leagueTeamAliases = signal<Record<string, string>>({});

  unmatchedRows = signal<UnmatchedCsvRow[]>([]);
  csvSummary = signal<string | null>(null);
  fieldErrors = signal<{ name?: string; logoUrl?: string; groups?: string; entries?: string }>({});

  readonly teamByIdMap = computed(() => {
    const map = new Map<string, any>();
    for (const t of this.allTeams()) {
      if (t?.id) map.set(t.id, t);
    }
    return map;
  });

  readonly playersPerSide = computed<number>(() => {
    const fmt = this.cupMatchFormat();
    if (fmt === 'ONE_VS_ONE') return 1;
    if (fmt === 'TWO_VS_TWO') return 2;
    return Math.max(1, this.league()?.maxPlayersPerSide ?? 2);
  });

  readonly isTwoVsTwoParticipants = computed<boolean>(
    () => this.bracketMode() === 'PARTICIPANTS' && this.cupMatchFormat() === 'TWO_VS_TWO',
  );

  readonly pairedPlayerIds = computed<Set<string>>(() => {
    const ids = new Set<string>();
    for (const e of this.poolEntries()) {
      for (const pid of e.playerIds ?? []) {
        if (pid) ids.add(pid);
      }
    }
    return ids;
  });

  readonly unpairedPlayerIds = computed<string[]>(() => {
    if (!this.isTwoVsTwoParticipants()) return [];
    const paired = this.pairedPlayerIds();
    return this.selectedSinglePlayerIds().filter((id) => !paired.has(id));
  });

  readonly expectedPairsCount = computed<number>(() =>
    Math.floor(this.selectedSinglePlayerIds().length / 2),
  );

  readonly addedTeamIds = computed<Set<string>>(() => {
    const ids = new Set<string>();
    for (const e of this.poolEntries()) {
      if (e.teamId) ids.add(e.teamId);
    }
    return ids;
  });

  readonly selectedPoolTeamIds = computed<string[]>(() =>
    Array.from(this.addedTeamIds()),
  );

  readonly maxSelectablePoolTeams = computed<number | null>(() => {
    const target = this.targetParticipantsCount();
    if (target === null) return null;
    const customEntriesCount = this.poolEntries().filter((e) => !e.teamId).length;
    return Math.max(0, target - customEntriesCount);
  });

  readonly maxSelectablePoolPlayers = computed<number | null>(() => {
    const target = this.targetParticipantsCount();
    if (target === null) return null;
    if (this.isTwoVsTwoParticipants()) {
      return target * 2;
    }
    const customEntriesCount = this.poolEntries().filter((e) => (e.playerIds?.length ?? 0) === 0).length;
    return Math.max(0, target - customEntriesCount);
  });

  readonly playerPickerTitle = computed<string>(() => {
    const state = this.playerPickerState();
    if (!state) return '';
    if (state.mode === 'entry') {
      return this.i18n.pick('Wybierz gracza dla pozycji', 'Select player for entry');
    }
    return this.isTwoVsTwoParticipants()
      ? this.i18n.pick('Wybierz graczy do pucharu (2v2)', 'Select players for cup (2v2)')
      : this.i18n.pick('Wybierz graczy do pucharu', 'Select players for cup');
  });

  readonly playerPickerInitialSelectedIds = computed<string[]>(() => {
    const state = this.playerPickerState();
    if (!state || state.mode !== 'pool') return [];
    return this.isTwoVsTwoParticipants()
      ? this.selectedSinglePlayerIds()
      : this.assignedPlayerIdsList();
  });

  readonly playerPickerExcludedIds = computed<string[]>(() => {
    const state = this.playerPickerState();
    if (!state || state.mode !== 'entry') return [];
    return this.excludedPlayerIdsForEntry(state.entryId);
  });

  readonly playerPickerMaxSelected = computed<number | null>(() => {
    const state = this.playerPickerState();
    if (!state || state.mode !== 'pool') return null;
    return this.maxSelectablePoolPlayers();
  });

  readonly assignedPlayerIds = computed<Set<string>>(() => {
    const ids = new Set<string>();
    for (const e of this.poolEntries()) {
      for (const pid of e.playerIds ?? []) {
        if (pid) ids.add(pid);
      }
    }
    return ids;
  });

  readonly assignedPlayerIdsList = computed<string[]>(() => Array.from(this.assignedPlayerIds()));

  readonly totalPoolCount = computed(() => this.poolEntries().length);

  readonly expectedEntriesCount = computed(() => {
    const target = this.targetParticipantsCount();
    if (target !== null) {
      return target;
    }
    if (this.stageStructure() === 'GROUPS_PLUS_BRACKET') {
      const sum = this.cupGroups().reduce((s, g) => s + Math.max(0, Number(g.maxSize) || 0), 0);
      return sum > 0 ? sum : Math.max(2, this.poolEntries().length);
    }
    return Math.max(2, this.poolEntries().length || Number(this.plannedParticipantsCount()) || 2);
  });

  readonly isPoolComplete = computed(() => {
    const added = this.totalPoolCount();
    if (added < 2) return false;
    const target = this.targetParticipantsCount();
    if (target !== null) {
      return added === target;
    }
    return true;
  });

  readonly unassignedPoolEntries = computed<CupEntry[]>(() => {
    const structure = this.stageStructure();
    const pool = this.poolEntries();
    if (structure === 'SWISS_PLUS_BRACKET') {
      return [];
    }
    const assignedIds = new Set<string>();
    if (structure === 'GROUPS_PLUS_BRACKET') {
      for (const g of this.cupGroups()) {
        for (const e of g.entries ?? []) {
          assignedIds.add(e.entryId);
        }
      }
    } else {
      for (const p of this.manualPairs()) {
        if (p.home && p.home !== this.BYE_VALUE) assignedIds.add(p.home);
        if (p.away && p.away !== this.BYE_VALUE) assignedIds.add(p.away);
      }
    }
    return pool.filter((e) => !assignedIds.has(e.entryId));
  });

  readonly isAllocationComplete = computed<boolean>(() => {
    if (!this.isPoolComplete() || this.poolNeedsWarningBadge()) return false;
    const structure = this.stageStructure();
    if (structure === 'SWISS_PLUS_BRACKET') {
      return true;
    }
    if (this.liveDrawPending()) {
      return true;
    }
    if (structure === 'GROUPS_PLUS_BRACKET') {
      return (
        this.unassignedPoolEntries().length === 0 &&
        this.cupGroups().every((g) => (g.entries?.length ?? 0) === g.maxSize)
      );
    }
    return this.manualPairingValidation().valid;
  });

  readonly potsBuckets = computed<{ potNumber: number; entries: CupEntry[] }[]>(() => {
    const count = this.potCount();
    const pool = this.poolEntries();
    const map = this.potByEntryId();
    const metrics = this.potMetricByEntryId();
    const isClubs = this.bracketMode() === 'CLUB_TEAMS';
    const teamMap = this.teamByIdMap();

    const getSortMeta = (entry: CupEntry): { sortKey: number; hasData: boolean } => {
      const m = metrics[entry.entryId];
      if (m) return { sortKey: m.sortKey, hasData: m.hasData };
      if (isClubs && entry.teamId) {
        const ovr = Number(teamMap.get(entry.teamId)?.overallRating ?? 0);
        if (ovr > 0) return { sortKey: -ovr, hasData: true };
      }
      return { sortKey: Number.MAX_SAFE_INTEGER, hasData: false };
    };

    return Array.from({ length: count }, (_, idx) => {
      const potNumber = idx + 1;
      const entries = pool
        .filter((e) => map[e.entryId] === potNumber)
        .sort((a, b) => {
          const mA = getSortMeta(a);
          const mB = getSortMeta(b);
          if (mA.sortKey !== mB.sortKey) return mA.sortKey - mB.sortKey;
          if (mA.hasData !== mB.hasData) return mA.hasData ? -1 : 1;
          return (a.displayName || '').localeCompare(b.displayName || '', 'pl', { sensitivity: 'base' });
        });
      return { potNumber, entries };
    });
  });

  readonly unassignedPotEntries = computed<CupEntry[]>(() => {
    const count = this.potCount();
    const map = this.potByEntryId();
    return this.poolEntries().filter((e) => {
      const p = map[e.entryId];
      return p == null || p < 1 || p > count;
    });
  });

  readonly currentDrawPot = computed<number | null>(() => {
    const drawn = new Set(this.drawnPots());
    for (const bucket of this.potsBuckets()) {
      if (bucket.entries.length > 0 && !drawn.has(bucket.potNumber)) {
        return bucket.potNumber;
      }
    }
    return null;
  });

  readonly finalTwoLegged = computed<boolean>(
    () => this.twoLeggedKnockout() && !this.singleMatchFinal(),
  );

  readonly manualBracketSize = computed<number>(() =>
    this.nextPowerOfTwo(Math.max(2, this.poolEntries().length || this.plannedParticipantsCount())),
  );

  readonly manualPairCount = computed<number>(() => Math.max(1, this.manualBracketSize() / 2));

  readonly manualPairingValidation = computed(() => {
    const entries = this.poolEntries();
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
        errorPl: 'Dodaj co najmniej 2 uczestników do puli.',
        errorEn: 'Add at least 2 participants to the pool.',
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
          errorPl: 'Każde miejsce w 1. rundzie musi mieć wybranego uczestnika lub Wolny los (bez gry).',
          errorEn: 'Every first-round pair must have a participant or Bye (auto-advance) selected.',
        };
      }
      if (h === this.BYE_VALUE && a === this.BYE_VALUE) {
        return {
          valid: false,
          byeCount,
          expectedByes,
          errorPl: 'Jedna para nie może mieć dwóch wolnych losów (pusta para bez gry).',
          errorEn: 'A single pair cannot have two byes (empty pair).',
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
              errorPl: 'Ta sama drużyna nie może występować w dwóch miejscach 1. rundy.',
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
        errorPl: `Nieprawidłowa liczba wolnych losów: wybrano ${byeCount}, wymagane ${expectedByes}.`,
        errorEn: `Invalid bye count: selected ${byeCount}, required ${expectedByes}.`,
      };
    }

    if (seen.size !== n) {
      return {
        valid: false,
        byeCount,
        expectedByes,
        errorPl: 'Wszyscy uczestnicy z puli muszą być przypisani do par 1. rundy.',
        errorEn: 'All pool participants must be assigned to first-round pairs.',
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

  private originalRulesSignature = '';

  isValidHttpLogoUrl = computed(() => {
    const trimmed = this.logoUrl().trim();
    if (!trimmed) return false;
    return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed) && this.commonService.isSafeImageUrl(trimmed);
  });

  sortedTeams = computed(() => {
    const aliases = this.leagueTeamAliases();
    const collator = new Intl.Collator(this.i18n.lang(), { sensitivity: 'base' });
    return [...this.allTeams()].sort((a, b) => {
      const ovrA = Number(a?.overallRating ?? 0);
      const ovrB = Number(b?.overallRating ?? 0);
      if (ovrA !== ovrB) return ovrB - ovrA;
      const nameA = this.resolveTeamLabel(a, aliases);
      const nameB = this.resolveTeamLabel(b, aliases);
      return collator.compare(nameA, nameB);
    });
  });

  ngOnInit(): void {
    const lid = this.leagueId();
    this.adminService.getTeams().subscribe((t) => this.allTeams.set(t || []));
    this.adminService.getPlayers(lid).subscribe((p) => this.allPlayers.set(p || []));
    this.leagueService.getLeagueTeamAliases(lid).subscribe((map) => this.leagueTeamAliases.set(map || {}));
    this.seasonService.getSeasonsByLeague(lid).subscribe((seasons) => {
      this.leagueSeasonsList.set(seasons || []);
      if (!this.potRankSourceId()) {
        const defaultSource =
          this.availableSeasonSources()[0]?.id ?? this.availableCupSources()[0]?.id ?? '';
        if (defaultSource) {
          this.potRankSourceId.set(defaultSource);
        }
      }
    });

    const existing = this.cup();
    if (existing) {
      this.hydrateFromExisting(existing);
    } else {
      this.cupMatchFormat.set(this.resolveDefaultCupMatchFormat());
      this.presetId.set('CUSTOM');
      this.stageStructure.set('GROUPS_PLUS_BRACKET');
      this.knockoutTargetSize.set(8);
      this.cupGroups.set([
        { groupId: 'A', name: `${this.i18n.pick('Grupa', 'Group')} A`, maxSize: 4, entries: [] },
        { groupId: 'B', name: `${this.i18n.pick('Grupa', 'Group')} B`, maxSize: 4, entries: [] },
      ]);
      this.plannedParticipantsCount.set(8);
    }
    this.originalRulesSignature = this.computeRulesSignature();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (
      this.showTeamPickerModal() ||
      this.teamPickerEscGuard ||
      this.playerPickerState() ||
      this.playerPickerEscGuard
    ) {
      return;
    }
    this.closeOut.emit();
  }

  getTeamById(teamId: string | null | undefined): any | null {
    if (!teamId) return null;
    return this.teamByIdMap().get(teamId) ?? null;
  }

  getEntryPotMetric(entry: CupEntry): PotEntryMetricDisplay | null {
    const stored = this.potMetricByEntryId()[entry.entryId];
    if (stored) return stored;
    if (this.bracketMode() === 'CLUB_TEAMS' && entry.teamId) {
      const ovr = Number(this.getTeamById(entry.teamId)?.overallRating ?? 0);
      if (ovr > 0) {
        return { value: ovr, label: `OVR ${ovr}`, sortKey: -ovr, hasData: true };
      }
    }
    return null;
  }

  // ==================== NAWIGACJA STEPPERA ====================

  goToStep(step: CupWizardStep): void {
    if (!this.isEdit() && step !== 'basics' && !this.canProceedFromBasics()) {
      if (!this.name().trim()) {
        this.fieldErrors.update((e) => ({
          ...e,
          name: this.i18n.pick('Podaj nazwę pucharu.', 'Enter cup name.'),
        }));
      }
      return;
    }
    if (!this.isEdit() && (step === 'pairing' || step === 'rules' || step === 'allocation') && !this.canProceedFromPool()) {
      this.toast.show(
        this.isTwoVsTwoParticipants()
          ? this.i18n.pick(
              'Wybierz parzystą liczbę graczy (min. 4) przed przejściem dalej.',
              'Select an even number of players (min. 4) before continuing.',
            )
          : this.i18n.pick(
              'Uzupełnij pulę uczestników (min. 2) przed przejściem dalej.',
              'Complete participant pool (min. 2) before continuing.',
            ),
        'error',
      );
      return;
    }
    if (!this.isEdit() && this.isTwoVsTwoParticipants() && (step === 'rules' || step === 'allocation') && !this.canProceedFromPairing()) {
      this.toast.show(
        this.i18n.pick(
          'Połącz wszystkich wybranych graczy w stałe pary 2v2 przed przejściem dalej.',
          'Pair all selected players into fixed 2v2 duos before continuing.',
        ),
        'error',
      );
      return;
    }
    if (!this.isEdit() && step === 'allocation' && (!this.canProceedFromRules() || this.poolNeedsWarningBadge())) {
      this.toast.show(
        this.i18n.pick(
          'Popraw niezgodności w zasadach lub zatwierdź liczbę uczestników przed przejściem dalej.',
          'Fix rule conflicts or confirm participant count before continuing.',
        ),
        'error',
      );
      return;
    }
    if (step === 'rules' && !this.isEdit()) {
      this.syncRulesToPoolCount();
    }
    if (step === 'allocation' && this.stageStructure() === 'BRACKET_ONLY') {
      this.syncManualPairsToPool(false);
    }
    this.activeSection.set(step);
    this.scrollModalBodyToTop();
  }

  prevStep(): void {
    const current = this.activeSection();
    if (current === 'allocation') {
      this.activeSection.set('rules');
    } else if (current === 'rules') {
      this.activeSection.set(this.isTwoVsTwoParticipants() ? 'pairing' : 'pool');
    } else if (current === 'pairing') {
      this.activeSection.set('pool');
    } else if (current === 'pool') {
      this.activeSection.set('basics');
    }
    this.scrollModalBodyToTop();
  }

  nextStep(): void {
    const current = this.activeSection();
    if (current === 'basics') {
      this.goToStep('pool');
    } else if (current === 'pool') {
      this.goToStep(this.isTwoVsTwoParticipants() ? 'pairing' : 'rules');
    } else if (current === 'pairing') {
      this.goToStep('rules');
    } else if (current === 'rules') {
      this.goToStep('allocation');
    }
  }

  private scrollModalBodyToTop(): void {
    const bodyEl = this.elRef.nativeElement.querySelector('.cup-modal-body');
    if (bodyEl) {
      bodyEl.scrollTop = 0;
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
    const resolvedFmt =
      cfg.matchFormat ??
      (cfg.playerFormat === 'ONE_VS_ONE' || cfg.playerFormat === 'TWO_VS_TWO'
        ? cfg.playerFormat
        : undefined) ??
      this.resolveDefaultCupMatchFormat();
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
    this.eloEnabled.set(cfg.eloEnabled ?? true);
    this.playerTableEnabled.set(this.bracketMode() === 'CLUB_TEAMS');
    this.playerTableSortBy.set(cfg.playerTableSortBy || 'ELO');

    const isPendingDraw = cfg.drawStatus === 'PENDING';
    this.liveDrawPending.set(isPendingDraw);

    const savedPotCount =
      cfg.potCount != null ? Math.max(2, Math.min(8, Math.floor(Number(cfg.potCount)))) : 4;
    this.potCount.set(savedPotCount);
    const restoredPots: Record<string, number | null> = {};
    if (cfg.potByEntryId) {
      for (const [entryId, pot] of Object.entries(cfg.potByEntryId)) {
        if (pot != null && pot >= 1 && pot <= savedPotCount) {
          restoredPots[entryId] = pot;
        }
      }
    }
    this.potByEntryId.set(restoredPots);
    if (Object.keys(restoredPots).length > 0) {
      this.allocationMethod.set('POTS');
      this.potsExpanded.set(true);
    } else if (isPendingDraw) {
      this.allocationMethod.set('RANDOM');
    }

    const clonedGroups = this.cloneGroups(cfg.cupGroups ?? []);
    this.cupGroups.set(clonedGroups);

    if (cfg.stageStructure === 'BRACKET_ONLY') {
      const clonedEntries = this.cloneEntries(cfg.entries ?? []);
      this.poolEntries.set(clonedEntries);
      const count = Math.max(2, clonedEntries.length || cfg.knockoutTargetSize || 8);
      this.plannedParticipantsCount.set(count);

      const s = this.nextPowerOfTwo(count);
      const firstRound = this.resolveRoundNameForSize(s);
      const existingFirstRoundSlots = (cfg.cupBracketSlots ?? [])
        .filter((sl) => sl.round === firstRound)
        .sort((a, b) => a.slotIndex - b.slotIndex);

      if (existingFirstRoundSlots.length > 0) {
        this.manualPairs.set(
          existingFirstRoundSlots.map((sl) => ({
            home: sl.homeBye ? this.BYE_VALUE : (sl.homeEntryId || ''),
            away: sl.awayBye ? this.BYE_VALUE : (sl.awayEntryId || ''),
          })),
        );
      } else {
        this.syncManualPairsToPool(true);
      }
    } else {
      const groupEntries = clonedGroups.flatMap((g) => g.entries ?? []);
      const fallbackEntries = cfg.entries ?? [];
      const mergedMap = new Map<string, CupEntry>();
      for (const e of [...groupEntries, ...fallbackEntries]) {
        if (e?.entryId && !mergedMap.has(e.entryId)) {
          mergedMap.set(e.entryId, e);
        }
      }
      const pooled = this.cloneEntries(Array.from(mergedMap.values()));
      this.poolEntries.set(pooled);
      const sumSizes = clonedGroups.reduce((sum, g) => sum + (g.maxSize || 0), 0);
      this.plannedParticipantsCount.set(sumSizes > 0 ? sumSizes : cfg.knockoutTargetSize || 16);
    }

    if (this.isTwoVsTwoParticipants()) {
      const singleIds = Array.from(
        new Set(this.poolEntries().flatMap((e) => e.playerIds ?? []).filter(Boolean)),
      );
      this.selectedSinglePlayerIds.set(singleIds);
    }
  }

  // ==================== KROK 1 & 3: SZABLONY I STRUKTURA ====================

  private syncRulesToPoolCount(): void {
    const poolCount = Math.max(2, this.poolEntries().length);
    if (this.targetParticipantsCount() === null) {
      this.plannedParticipantsCount.set(poolCount);
    }

    if (this.stageStructure() === 'GROUPS_PLUS_BRACKET') {
      const currentSum = this.cupGroups().reduce((acc, g) => acc + (g.maxSize || 0), 0);
      if (currentSum !== poolCount && this.targetParticipantsCount() === null) {
        const groupCount = Math.max(1, Math.min(this.cupGroups().length || 2, Math.floor(poolCount / 3)));
        const sizes = distributeParticipantsIntoGroups(poolCount, groupCount);
        const groups: CupGroupConfig[] = [];
        for (let i = 0; i < groupCount; i++) {
          const code = this.indexToGroupCode(i);
          groups.push({
            groupId: code,
            name: `${this.i18n.pick('Grupa', 'Group')} ${code}`,
            maxSize: Math.max(3, sizes[i]),
            entries: [],
          });
        }
        this.cupGroups.set(groups);
        const maxKo = this.nextPowerOfTwo(poolCount);
        if (this.knockoutTargetSize() >= poolCount) {
          this.knockoutTargetSize.set(Math.max(2, maxKo / 2));
        }
      }
    } else if (this.stageStructure() === 'SWISS_PLUS_BRACKET') {
      this.cupGroups.update((list) =>
        list.map((g, idx) => (idx === 0 ? { ...g, maxSize: poolCount } : g)),
      );
      if (this.swissRounds() >= poolCount) {
        this.swissRounds.set(Math.max(1, poolCount - 1));
      }
    } else {
      this.knockoutTargetSize.set(this.nextPowerOfTwo(poolCount));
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

    const currentPoolCount = this.poolEntries().length;

    if (skipEntryWarning) {
      this.plannedParticipantsCount.set(presetParticipants);
      this.targetParticipantsCount.set(null);
      this.poolSizeConfirmed.set(true);
    } else if (presetParticipants > currentPoolCount) {
      this.targetParticipantsCount.set(presetParticipants);
      this.plannedParticipantsCount.set(presetParticipants);
      this.poolSizeConfirmed.set(false);
    } else {
      this.targetParticipantsCount.set(null);
      this.plannedParticipantsCount.set(Math.max(2, currentPoolCount || presetParticipants));
      this.poolSizeConfirmed.set(true);
    }

    const targetParticipants = this.plannedParticipantsCount();

    this.presetId.set(preset.id);
    this.stageStructure.set(preset.stageStructure);
    this.thirdPlaceMatch.set(preset.thirdPlaceMatch);
    this.twoLeggedKnockout.set(preset.twoLeggedKnockout);
    this.singleMatchFinal.set(preset.singleMatchFinal);
    this.groupTieBreaker.set(preset.groupTieBreaker);
    this.crossGroupRankingMethod.set(preset.crossGroupRankingMethod);
    this.drawnPots.set([]);
    this.drawWarning.set(null);

    if (skipEntryWarning) {
      this.poolEntries.set([]);
    }

    if (preset.stageStructure === 'BRACKET_ONLY') {
      this.cupGroups.set([]);
      this.knockoutTargetSize.set(this.nextPowerOfTwo(targetParticipants));
      if (this.knockoutTargetSize() === 2) {
        this.thirdPlaceMatch.set(false);
      }
      this.syncManualPairsToPool(false);
    } else if (preset.stageStructure === 'SWISS_PLUS_BRACKET') {
      this.knockoutTargetSize.set(
        Math.min(preset.knockoutTargetSize, this.nextPowerOfTwo(targetParticipants)),
      );
      this.swissRounds.set(Math.max(1, Math.min(8, targetParticipants - 1)));
      this.cupGroups.set([
        {
          groupId: 'SWISS',
          name: this.i18n.pick('Faza ligowa', 'League Phase'),
          maxSize: targetParticipants,
          entries: [],
        },
      ]);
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
      for (let i = 0; i < Math.max(1, effectiveGroupCount); i++) {
        const letter = this.indexToGroupCode(i);
        groups.push({
          groupId: letter,
          name: `${this.i18n.pick('Grupa', 'Group')} ${letter}`,
          maxSize: Math.max(3, sizes[i]),
          entries: [],
        });
      }
      this.cupGroups.set(groups);
    }

    if (!skipEntryWarning) {
      this.presetsExpanded.set(false);
    }
  }

  confirmCurrentPoolCount(): void {
    const count = this.isTwoVsTwoParticipants()
      ? Math.max(2, this.expectedPairsCount() || this.poolEntries().length)
      : Math.max(2, this.poolEntries().length);
    this.targetParticipantsCount.set(null);
    this.poolSizeConfirmed.set(true);
    this.plannedParticipantsCount.set(count);
    this.syncRulesToPoolCount();
    this.toast.show(
      this.i18n.pick(
        `Zatwierdzono obecną liczbę uczestników (${count}) i dopasowano strukturę turnieju.`,
        `Confirmed current participant count (${count}) and adjusted tournament structure.`,
      ),
    );
  }

  onStageStructureChange(next: CupStageStructure): void {
    const prev = this.stageStructure();
    if (prev === next) return;
    const fixedCount = Math.max(2, this.plannedParticipantsCount());
    this.stageStructure.set(next);
    this.presetId.set('CUSTOM');
    this.drawnPots.set([]);
    this.drawWarning.set(null);

    if (next === 'BRACKET_ONLY') {
      this.cupGroups.set([]);
      this.knockoutTargetSize.set(this.nextPowerOfTwo(fixedCount));
      if (this.knockoutTargetSize() === 2) {
        this.thirdPlaceMatch.set(false);
      }
      this.syncManualPairsToPool(false);
    } else if (next === 'SWISS_PLUS_BRACKET') {
      this.cupGroups.set([
        {
          groupId: 'SWISS',
          name: this.i18n.pick('Faza ligowa', 'League Phase'),
          maxSize: fixedCount,
          entries: [],
        },
      ]);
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
      for (let i = 0; i < groupCount; i++) {
        const code = this.indexToGroupCode(i);
        groups.push({
          groupId: code,
          name: `${this.i18n.pick('Grupa', 'Group')} ${code}`,
          maxSize: Math.max(3, sizes[i]),
          entries: [],
        });
      }
      this.cupGroups.set(groups);
    }
  }

  private resolveDefaultCupMatchFormat(): LeagueMatchFormat {
    return 'TWO_VS_TWO';
  }

  onCupMatchFormatChange(format: LeagueMatchFormat): void {
    if (this.isStructureLocked()) return;
    const nextFormat: LeagueMatchFormat = format === 'ONE_VS_ONE' ? 'ONE_VS_ONE' : 'TWO_VS_TWO';
    if (this.cupMatchFormat() === nextFormat) return;

    this.cupMatchFormat.set(nextFormat);
    this.pendingPairPlayerIds.set([]);
    this.playerEloById.set(this.eloCacheByFormat[nextFormat] ?? {});
    this.potMetricByEntryId.set({});
    this.potMetricCaption.set(null);

    if (this.bracketMode() === 'PARTICIPANTS') {
      if (nextFormat === 'TWO_VS_TWO') {
        const existingPlayerIds = Array.from(
          new Set(this.poolEntries().flatMap((e) => e.playerIds ?? []).filter(Boolean)),
        );
        this.selectedSinglePlayerIds.set(existingPlayerIds);
        this.poolEntries.set([]);
        this.potByEntryId.set({});
        this.drawnPots.set([]);
      } else {
        this.selectedSinglePlayerIds.set([]);
        if (this.poolEntries().some((e) => (e.playerIds?.length ?? 0) !== 1)) {
          this.clearPool();
        }
      }
      if (this.activeSection() === 'pairing') {
        this.activeSection.set('pool');
      }
    }
  }

  async onBracketModeChange(mode: CupBracketMode): Promise<void> {
    if (this.isStructureLocked() || this.bracketMode() === mode) return;
    if (this.poolEntries().length > 0 || this.selectedSinglePlayerIds().length > 0) {
      const confirmed = await this.confirmDialog.confirm({
        title: this.i18n.pick('Zmiana kategorii turnieju', 'Change tournament category'),
        message: this.i18n.pick(
          'Zmiana kategorii turnieju wyczyści obecną listę wybranych uczestników/drużyn z Kroku 2. Kontynuować?',
          'Changing the tournament category will clear the current list of selected participants/teams from Step 2. Continue?',
        ),
        confirmText: this.i18n.pick('Zmień i wyczyść listę', 'Change & clear list'),
        variant: 'danger',
      });
      if (!confirmed) return;
      this.clearPool();
    }
    this.showTeamPickerModal.set(false);
    this.playerPickerState.set(null);
    this.bracketMode.set(mode);
    this.playerTableEnabled.set(mode === 'CLUB_TEAMS');
    this.pendingPairPlayerIds.set([]);
    this.importCandidates.set([]);
    this.potMetricByEntryId.set({});
    this.potMetricCaption.set(null);
    if (this.activeSection() === 'pairing') {
      this.activeSection.set('pool');
    }
  }

  onKnockoutTargetSizeChange(rawSize: number | string): void {
    const size = Math.max(2, Math.floor(Number(rawSize) || 2));
    this.presetId.set('CUSTOM');
    this.knockoutTargetSize.set(size);
    if (size === 2) {
      this.thirdPlaceMatch.set(false);
    }
    this.fieldErrors.update((e) => ({ ...e, groups: undefined, entries: undefined }));
  }

  onSwissRoundsChange(rawRounds: number | string): void {
    const val = Math.max(1, Math.min(30, Math.floor(Number(rawRounds) || 1)));
    this.swissRounds.set(val);
    this.presetId.set('CUSTOM');
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  onFinalTwoLeggedChange(checked: boolean): void {
    this.twoLeggedKnockout.set(checked);
    this.singleMatchFinal.set(!checked);
  }

  setBracketPairingMethod(method: CupBracketPairingMethod): void {
    this.bracketPairingMethod.set(method);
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
      nextGroups = current.slice(0, nextCount);
    } else {
      nextGroups = current;
    }

    const sizes = distributeParticipantsIntoGroups(total, nextCount);
    this.cupGroups.set(
      nextGroups.map((g, i) => {
        const cap = Math.max(3, sizes[i]);
        return {
          ...g,
          maxSize: cap,
          entries: g.entries.slice(0, cap),
        };
      }),
    );
    this.drawnPots.set([]);
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  autoBalanceGroupSizes(): void {
    if (this.stageStructure() !== 'GROUPS_PLUS_BRACKET') return;
    const gCount = Math.max(1, this.cupGroups().length);
    const total = Math.max(gCount * 3, this.plannedParticipantsCount());
    this.applyBalancedGroupSizes(total, gCount);
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  private applyBalancedGroupSizes(totalParticipants: number, groupCount: number): void {
    const sizes = distributeParticipantsIntoGroups(totalParticipants, groupCount);
    this.cupGroups.update((list) =>
      list.map((g, idx) => {
        const cap = Math.max(3, sizes[idx] ?? g.maxSize);
        return {
          ...g,
          maxSize: cap,
          entries: g.entries.slice(0, cap),
        };
      }),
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
      list.map((g) =>
        g.groupId === groupId
          ? { ...g, maxSize: clamped, entries: g.entries.slice(0, clamped) }
          : g,
      ),
    );
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  setAllGroupsMaxSize(size: number): void {
    if (this.isStructureLocked() || this.stageStructure() !== 'GROUPS_PLUS_BRACKET') return;
    const clamped = Math.max(3, Math.min(128, Number(size) || 3));
    this.presetId.set('CUSTOM');
    this.cupGroups.update((list) =>
      list.map((g) => ({
        ...g,
        maxSize: clamped,
        entries: g.entries.slice(0, clamped),
      })),
    );
    this.fieldErrors.update((e) => ({ ...e, groups: undefined }));
  }

  // ==================== KROK 2: WSPÓLNA PULA UCZESTNIKÓW ====================

  private assertCanAddToPool(countToAdd = 1): boolean {
    const target = this.targetParticipantsCount();
    if (target === null) return true;
    const current = this.totalPoolCount();
    if (current + countToAdd > target) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto limit uczestników wymuszony przez szablon (${target}).`,
          `Reached template participant limit (${target}).`,
        ),
        'error',
      );
      return false;
    }
    return true;
  }

  openTeamPickerModal(): void {
    if (this.isStructureLocked()) return;
    this.showTeamPickerModal.set(true);
  }

  onTeamPickerClosed(): void {
    this.teamPickerEscGuard = true;
    this.showTeamPickerModal.set(false);
    queueMicrotask(() => {
      this.teamPickerEscGuard = false;
    });
  }

  onTeamPickerSelectionConfirmed(selectedTeams: Team[]): void {
    this.onTeamPickerClosed();
    if (this.isStructureLocked() || this.bracketMode() !== 'CLUB_TEAMS') return;

    const selectedById = new Map<string, Team>();
    for (const t of selectedTeams) {
      if (t?.id) selectedById.set(t.id, t);
    }
    const selectedIdSet = new Set(selectedById.keys());
    const aliases = this.leagueTeamAliases();
    const currentEntries = this.poolEntries();
    const customCount = currentEntries.filter((e) => !e.teamId).length;
    const target = this.targetParticipantsCount();
    const maxTeamsAllowed = target !== null ? Math.max(0, target - customCount) : Number.MAX_SAFE_INTEGER;

    const nextEntries: CupEntry[] = [];
    const keptTeamIds = new Set<string>();
    const removedEntryIds = new Set<string>();

    for (const entry of currentEntries) {
      if (!entry.teamId) {
        nextEntries.push(entry);
      } else if (selectedIdSet.has(entry.teamId)) {
        nextEntries.push(entry);
        keptTeamIds.add(entry.teamId);
      } else {
        removedEntryIds.add(entry.entryId);
      }
    }

    let addedCount = 0;
    let currentTeamCount = keptTeamIds.size;
    for (const t of selectedTeams) {
      if (!t?.id || keptTeamIds.has(t.id)) continue;
      if (currentTeamCount >= maxTeamsAllowed) break;
      nextEntries.push({
        entryId: this.generateEntryId(),
        teamId: t.id,
        displayName: this.resolveTeamLabel(t, aliases),
        playerIds: [],
        seed: null,
        groupOrder: nextEntries.length + 1,
      });
      keptTeamIds.add(t.id);
      currentTeamCount++;
      addedCount++;
    }

    if (addedCount === 0 && removedEntryIds.size === 0) return;

    const reordered = nextEntries.map((e, idx) => ({ ...e, groupOrder: idx + 1 }));
    this.poolEntries.set(reordered);

    if (removedEntryIds.size > 0) {
      this.cupGroups.update((groups) =>
        groups.map((g) => ({
          ...g,
          entries: g.entries.filter((e) => !removedEntryIds.has(e.entryId)),
        })),
      );
      this.manualPairs.update((pairs) =>
        pairs.map((p) => ({
          home: removedEntryIds.has(p.home) ? '' : p.home,
          away: removedEntryIds.has(p.away) ? '' : p.away,
        })),
      );
      this.potByEntryId.update((map) => {
        const next = { ...map };
        for (const id of removedEntryIds) {
          delete next[id];
        }
        return next;
      });
      this.potMetricByEntryId.update((map) => {
        const next = { ...map };
        for (const id of removedEntryIds) {
          delete next[id];
        }
        return next;
      });
      this.refreshUnmatchedRows();
    }

    this.toast.show(
      this.i18n.pick(
        `Zaktualizowano pulę drużyn (${reordered.length}).`,
        `Updated team pool (${reordered.length}).`,
      ),
    );
  }

  openPoolPlayerPickerModal(): void {
    if (this.isStructureLocked()) return;
    this.playerPickerState.set({ mode: 'pool' });
  }

  openEntryPlayerPickerModal(entryId: string): void {
    if (this.isStructureLocked() || !entryId) return;
    this.playerPickerState.set({ mode: 'entry', entryId });
  }

  onPlayerPickerClosed(): void {
    this.playerPickerEscGuard = true;
    this.playerPickerState.set(null);
    queueMicrotask(() => {
      this.playerPickerEscGuard = false;
    });
  }

  private mergeSelectedPlayersIntoCache(players: LeaguePlayerEntry[]): void {
    const existingIds = new Set(this.allPlayers().map((p) => p.id).filter(Boolean));
    const missing: Player[] = [];
    for (const p of players) {
      if (p?.id && !existingIds.has(p.id)) {
        missing.push({ id: p.id, alias: p.alias, imageUrl: p.imageUrl } as Player);
        existingIds.add(p.id);
      }
    }
    if (missing.length > 0) {
      this.allPlayers.update((list) => [...list, ...missing]);
    }
  }

  onPlayerPickerSingleSelected(player: LeaguePlayerEntry): void {
    const state = this.playerPickerState();
    this.onPlayerPickerClosed();
    if (this.isStructureLocked() || !state || state.mode !== 'entry' || !player?.id) return;
    if (this.excludedPlayerIdsForEntry(state.entryId).includes(player.id)) return;

    this.mergeSelectedPlayersIntoCache([player]);

    const patch = (e: CupEntry): CupEntry =>
      e.entryId === state.entryId
        ? { ...e, playerIds: [player.id], displayName: player.alias }
        : e;

    this.poolEntries.update((list) => list.map(patch));
    this.cupGroups.update((groups) =>
      groups.map((g) => ({ ...g, entries: g.entries.map(patch) })),
    );
    this.unmatchedRows.update((rows) => rows.filter((r) => r.entryId !== state.entryId));
  }

  onPlayerPickerMultiConfirmed(selectedPlayers: LeaguePlayerEntry[]): void {
    const state = this.playerPickerState();
    this.onPlayerPickerClosed();
    if (this.isStructureLocked() || !state || state.mode !== 'pool' || this.bracketMode() !== 'PARTICIPANTS') {
      return;
    }

    this.mergeSelectedPlayersIntoCache(selectedPlayers);

    if (this.isTwoVsTwoParticipants()) {
      const target = this.targetParticipantsCount();
      const maxPlayers = target !== null ? target * 2 : Number.MAX_SAFE_INTEGER;
      const nextIds = Array.from(
        new Set(selectedPlayers.map((p) => p?.id).filter((id): id is string => Boolean(id))),
      ).slice(0, maxPlayers);
      const nextIdSet = new Set(nextIds);
      const prevIds = this.selectedSinglePlayerIds();
      const removedIds = prevIds.filter((id) => !nextIdSet.has(id));

      this.selectedSinglePlayerIds.set(nextIds);

      if (removedIds.length > 0) {
        this.pendingPairPlayerIds.update((list) => list.filter((id) => nextIdSet.has(id)));
        const affectedPairs = this.poolEntries().filter((e) =>
          (e.playerIds ?? []).some((pid) => !nextIdSet.has(pid)),
        );
        for (const pair of affectedPairs) {
          this.removePoolEntry(pair.entryId);
        }
      }

      this.toast.show(
        this.i18n.pick(
          `Zaktualizowano pulę graczy (${nextIds.length}).`,
          `Updated player pool (${nextIds.length}).`,
        ),
      );
      return;
    }

    // Tryb 1v1 PARTICIPANTS
    const selectedById = new Map<string, LeaguePlayerEntry>();
    for (const p of selectedPlayers) {
      if (p?.id) selectedById.set(p.id, p);
    }
    const selectedIdSet = new Set(selectedById.keys());
    const currentEntries = this.poolEntries();
    const customCount = currentEntries.filter((e) => (e.playerIds?.length ?? 0) === 0).length;
    const target = this.targetParticipantsCount();
    const maxPlayersAllowed = target !== null ? Math.max(0, target - customCount) : Number.MAX_SAFE_INTEGER;

    const nextEntries: CupEntry[] = [];
    const keptPlayerIds = new Set<string>();
    const removedEntryIds = new Set<string>();

    for (const entry of currentEntries) {
      const pid = entry.playerIds?.[0];
      if (!pid) {
        nextEntries.push(entry);
      } else if (selectedIdSet.has(pid)) {
        nextEntries.push(entry);
        keptPlayerIds.add(pid);
      } else {
        removedEntryIds.add(entry.entryId);
      }
    }

    const metricsMap = this.candidateMetricsByPlayerId();
    let addedCount = 0;
    let currentPlayerCount = keptPlayerIds.size;

    for (const p of selectedPlayers) {
      if (!p?.id || keptPlayerIds.has(p.id)) continue;
      if (currentPlayerCount >= maxPlayersAllowed) break;
      const m = metricsMap[p.id];
      nextEntries.push({
        entryId: this.generateEntryId(),
        teamId: null,
        displayName: p.alias,
        playerIds: [p.id],
        seed: null,
        groupOrder: nextEntries.length + 1,
        sourceRank: m?.sourceRank ?? null,
        sourceWinRatio: m?.sourceWinRatio ?? null,
        sourcePoints: m?.sourcePoints ?? null,
      });
      keptPlayerIds.add(p.id);
      currentPlayerCount++;
      addedCount++;
    }

    if (addedCount === 0 && removedEntryIds.size === 0) return;

    const reordered = nextEntries.map((e, idx) => ({ ...e, groupOrder: idx + 1 }));
    this.poolEntries.set(reordered);

    if (removedEntryIds.size > 0) {
      this.cupGroups.update((groups) =>
        groups.map((g) => ({
          ...g,
          entries: g.entries.filter((e) => !removedEntryIds.has(e.entryId)),
        })),
      );
      this.manualPairs.update((pairs) =>
        pairs.map((p) => ({
          home: removedEntryIds.has(p.home) ? '' : p.home,
          away: removedEntryIds.has(p.away) ? '' : p.away,
        })),
      );
      this.potByEntryId.update((map) => {
        const next = { ...map };
        for (const id of removedEntryIds) {
          delete next[id];
        }
        return next;
      });
      this.potMetricByEntryId.update((map) => {
        const next = { ...map };
        for (const id of removedEntryIds) {
          delete next[id];
        }
        return next;
      });
      this.refreshUnmatchedRows();
    }

    this.toast.show(
      this.i18n.pick(
        `Zaktualizowano pulę uczestników (${reordered.length}).`,
        `Updated participant pool (${reordered.length}).`,
      ),
    );
  }

  togglePendingPairPlayer(playerId: string, selected: boolean): void {
    if (selected && this.assignedPlayerIds().has(playerId)) return;
    this.pendingPairPlayerIds.update((current) => {
      if (selected) {
        if (current.includes(playerId) || current.length >= this.playersPerSide()) return current;
        return [...current, playerId];
      }
      return current.filter((id) => id !== playerId);
    });
  }

  addPendingPairToPool(): void {
    if (!this.assertCanAddToPool(1)) return;
    const ids = this.pendingPairPlayerIds().filter((id) => !this.assignedPlayerIds().has(id));
    if (ids.length !== this.playersPerSide()) return;

    const byId = new Map(this.importCandidates().map((c) => [c.playerId, c]));
    const m1 = byId.get(ids[0]);
    const m2 = ids.length > 1 ? byId.get(ids[1]) : undefined;

    const avgOrNull = (v1?: number | null, v2?: number | null): number | null => {
      if (v1 == null && v2 == null) return null;
      if (v1 != null && v2 != null) return Number(((v1 + v2) / 2).toFixed(2));
      return v1 ?? v2 ?? null;
    };

    const displayName = ids.map((id) => this.getPlayerAliasById(id)).join(' / ');
    const entry: CupEntry = {
      entryId: this.generateEntryId(),
      teamId: null,
      displayName,
      playerIds: ids,
      seed: null,
      groupOrder: this.poolEntries().length + 1,
      sourceRank: avgOrNull(m1?.sourceRank, m2?.sourceRank),
      sourceWinRatio: avgOrNull(m1?.sourceWinRatio, m2?.sourceWinRatio),
      sourcePoints: avgOrNull(m1?.sourcePoints, m2?.sourcePoints),
    };

    this.poolEntries.update((list) => [...list, entry]);
    this.pendingPairPlayerIds.set([]);
  }

  // ==================== IMPORT GRACZY Z LIGI / SEZONU / PUCHARU (PARTICIPANTS) ====================

  onPlayerImportSourceChange(source: PlayerImportSource): void {
    this.playerImportSource.set(source);
    this.importCandidates.set([]);
    if (source === 'LEAGUE') {
      this.selectedImportSeasonId.set('');
      this.loadImportCandidates();
    } else if (source === 'SEASON') {
      const firstSeason = this.availableSeasonSources()[0]?.id ?? '';
      this.selectedImportSeasonId.set(firstSeason);
      if (firstSeason) this.loadImportCandidates();
    } else {
      const firstCup = this.availableCupSources()[0]?.id ?? '';
      this.selectedImportSeasonId.set(firstCup);
      if (firstCup) this.loadImportCandidates();
    }
  }

  onImportSeasonSelect(seasonId: string): void {
    this.selectedImportSeasonId.set(seasonId);
    if (seasonId) {
      this.loadImportCandidates();
    } else {
      this.importCandidates.set([]);
    }
  }

  loadImportCandidates(): void {
    const lid = this.leagueId();
    const source = this.playerImportSource();
    const targetId = this.selectedImportSeasonId();

    if (source !== 'LEAGUE' && !targetId) {
      this.importCandidates.set([]);
      return;
    }

    this.loadingImportCandidates.set(true);

    if (source === 'LEAGUE') {
      this.statsService.getStats(lid, '', false, 'ALL_TIME', null, 'ALL', 'ALL').subscribe({
        next: (stats) => {
          const tableByPlayerId = new Map<
            string,
            { points: number; matchesPlayed: number; winRatio: number; winPercentage: number }
          >();
          for (const row of stats?.table ?? []) {
            if (!row.playerId) continue;
            const ratio =
              row.matchesPlayed > 0 ? Number((row.points / row.matchesPlayed).toFixed(2)) : 0;
            tableByPlayerId.set(row.playerId, {
              points: row.points,
              matchesPlayed: row.matchesPlayed,
              winRatio: ratio,
              winPercentage: row.winPercentage,
            });
          }

          const candidateMap = new Map<string, ImportedPlayerCandidate>();
          for (const f of stats?.forms ?? []) {
            if (!f.playerId) continue;
            const tbl = tableByPlayerId.get(f.playerId);
            candidateMap.set(f.playerId, {
              playerId: f.playerId,
              alias: f.alias,
              sourceRank: 0,
              sourceWinRatio: tbl?.winRatio ?? 0,
              sourceWinPercentage: tbl?.winPercentage ?? 0,
              sourcePoints: tbl?.points ?? 0,
              elo: Number(f.currentElo ?? 1000),
            });
          }

          for (const p of this.allPlayers()) {
            if (p.id && !candidateMap.has(p.id)) {
              const tbl = tableByPlayerId.get(p.id);
              candidateMap.set(p.id, {
                playerId: p.id,
                alias: p.alias,
                sourceRank: 0,
                sourceWinRatio: tbl?.winRatio ?? 0,
                sourceWinPercentage: tbl?.winPercentage ?? 0,
                sourcePoints: tbl?.points ?? 0,
                elo: 1000,
              });
            }
          }

          const sorted = Array.from(candidateMap.values())
            .sort((a, b) => {
              if (b.elo !== a.elo) return b.elo - a.elo;
              if (b.sourceWinRatio !== a.sourceWinRatio) return b.sourceWinRatio - a.sourceWinRatio;
              return a.alias.localeCompare(b.alias, 'pl', { sensitivity: 'base' });
            })
            .map((c, idx) => ({ ...c, sourceRank: idx + 1 }));

          this.importCandidates.set(sorted);
          this.loadingImportCandidates.set(false);
        },
        error: () => {
          this.loadingImportCandidates.set(false);
          this.toast.show(
            this.i18n.pick('Nie udało się pobrać listy graczy ligi.', 'Failed to load league players.'),
            'error',
          );
        },
      });
      return;
    }

    if (source === 'SEASON') {
      this.seasonService.getSeasonTable(targetId, true).subscribe({
        next: (rows) => {
          const candidates: ImportedPlayerCandidate[] = (rows || [])
            .map((raw, idx): ImportedPlayerCandidate | null => {
              const r = raw as unknown as Record<string, unknown>;
              const playerId = String(r['playerId'] ?? r['id'] ?? '');
              if (!playerId) return null;
              const alias = String(
                r['alias'] ?? r['playerAlias'] ?? r['playerName'] ?? r['name'] ?? this.getPlayerAliasById(playerId),
              );
              const matchesPlayed = Number(r['matchesPlayed'] ?? r['played'] ?? 0);
              const wins = Number(r['wins'] ?? r['won'] ?? 0);
              const points = Number(r['points'] ?? r['pts'] ?? wins ?? 0);
              const wspW =
                r['winRatio'] != null
                  ? Number(Number(r['winRatio']).toFixed(2))
                  : matchesPlayed > 0
                    ? Number((points / matchesPlayed).toFixed(2))
                    : 0;
              const winPct =
                r['winPercentage'] != null || r['winRate'] != null
                  ? (() => {
                      const rawPct = Number(r['winPercentage'] ?? r['winRate'] ?? 0);
                      return rawPct > 0 && rawPct <= 1
                        ? Number((rawPct * 100).toFixed(1))
                        : Number(rawPct.toFixed(1));
                    })()
                  : matchesPlayed > 0
                    ? Number(((wins / matchesPlayed) * 100).toFixed(1))
                    : 0;
              const rawRank = Number(r['rank'] ?? r['position'] ?? 0);
              return {
                playerId,
                alias,
                sourceRank: rawRank > 0 ? rawRank : idx + 1,
                sourceWinRatio: wspW,
                sourceWinPercentage: winPct,
                sourcePoints: points,
                elo: Number(r['elo'] ?? r['currentElo'] ?? r['endElo'] ?? this.playerEloById()[playerId] ?? 1000),
              };
            })
            .filter((item): item is ImportedPlayerCandidate => item !== null);

          this.importCandidates.set(candidates);
          this.loadingImportCandidates.set(false);
        },
        error: () => {
          this.loadingImportCandidates.set(false);
          this.toast.show(
            this.i18n.pick('Nie udało się pobrać tabeli sezonu.', 'Failed to load season table.'),
            'error',
          );
        },
      });
      return;
    }

    // source === 'CUP'
    this.seasonService.getCupStandings(targetId, null, null, true).subscribe({
      next: (standings) => {
        const extracted = this.extractCupStandingsPlayerMetrics(targetId, standings);
        const candidates: ImportedPlayerCandidate[] = Array.from(extracted.entries())
          .map(([playerId, m]) => ({
            playerId,
            alias: this.getPlayerAliasById(playerId),
            sourceRank: m.rank ?? 999,
            sourceWinRatio: m.winRatio ?? 0,
            sourcePoints: m.points,
            elo: this.playerEloById()[playerId] ?? 1000,
          }))
          .sort((a, b) => a.sourceRank - b.sourceRank);

        this.importCandidates.set(candidates);
        this.loadingImportCandidates.set(false);
      },
      error: () => {
        this.loadingImportCandidates.set(false);
        this.toast.show(
          this.i18n.pick('Nie udało się pobrać danych pucharu.', 'Failed to load cup data.'),
          'error',
        );
      },
    });
  }

  importCandidateToPool(candidate: ImportedPlayerCandidate): void {
    this.candidateMetricsByPlayerId.update((map) => ({ ...map, [candidate.playerId]: candidate }));

    if (this.isTwoVsTwoParticipants()) {
      this.toggleSinglePlayerInPool(candidate.playerId, true);
      return;
    }

    if (this.assignedPlayerIds().has(candidate.playerId)) return;

    if (this.playersPerSide() === 1) {
      if (!this.assertCanAddToPool(1)) return;
      const entry: CupEntry = {
        entryId: this.generateEntryId(),
        teamId: null,
        displayName: candidate.alias,
        playerIds: [candidate.playerId],
        seed: null,
        groupOrder: this.poolEntries().length + 1,
        sourceRank: candidate.sourceRank,
        sourceWinRatio: candidate.sourceWinRatio,
        sourcePoints: candidate.sourcePoints,
      };
      this.poolEntries.update((list) => [...list, entry]);
      return;
    }

    this.pendingPairPlayerIds.update((cur) => {
      if (cur.includes(candidate.playerId) || cur.length >= 2) return cur;
      return [...cur, candidate.playerId];
    });

    if (this.pendingPairPlayerIds().length === 2) {
      this.addPendingPairToPool();
    }
  }

  importAllCandidatesToPool(): void {
    const metricsPatch: Record<string, ImportedPlayerCandidate> = {};
    for (const c of this.importCandidates()) {
      metricsPatch[c.playerId] = c;
    }
    this.candidateMetricsByPlayerId.update((map) => ({ ...map, ...metricsPatch }));

    if (this.isTwoVsTwoParticipants()) {
      const selected = new Set(this.selectedSinglePlayerIds());
      const available = this.importCandidates().filter((c) => !selected.has(c.playerId));
      if (available.length === 0) return;
      const targetLimit = this.targetParticipantsCount() !== null ? this.targetParticipantsCount()! * 2 : null;
      const addedIds: string[] = [];
      for (const c of available) {
        if (targetLimit !== null && selected.size + addedIds.length >= targetLimit) break;
        addedIds.push(c.playerId);
      }
      if (addedIds.length > 0) {
        this.selectedSinglePlayerIds.update((list) => [...list, ...addedIds]);
        this.toast.show(
          this.i18n.pick(
            `Dodano ${addedIds.length} graczy do puli.`,
            `Added ${addedIds.length} players to pool.`,
          ),
        );
      }
      return;
    }

    const available = this.importCandidates().filter((c) => !this.assignedPlayerIds().has(c.playerId));
    if (available.length === 0) return;

    const targetLimit = this.targetParticipantsCount();
    const currentCount = this.poolEntries().length;
    const perSide = this.playersPerSide();
    const newEntries: CupEntry[] = [];

    if (perSide === 1) {
      for (const c of available) {
        if (targetLimit !== null && currentCount + newEntries.length >= targetLimit) break;
        newEntries.push({
          entryId: this.generateEntryId(),
          teamId: null,
          displayName: c.alias,
          playerIds: [c.playerId],
          seed: null,
          groupOrder: currentCount + newEntries.length + 1,
          sourceRank: c.sourceRank,
          sourceWinRatio: c.sourceWinRatio,
          sourcePoints: c.sourcePoints,
        });
      }
    } else {
      for (let i = 0; i + 1 < available.length; i += 2) {
        if (targetLimit !== null && currentCount + newEntries.length >= targetLimit) break;
        const p1 = available[i];
        const p2 = available[i + 1];
        newEntries.push({
          entryId: this.generateEntryId(),
          teamId: null,
          displayName: `${p1.alias} / ${p2.alias}`,
          playerIds: [p1.playerId, p2.playerId],
          seed: null,
          groupOrder: currentCount + newEntries.length + 1,
          sourceRank: Number(((p1.sourceRank + p2.sourceRank) / 2).toFixed(2)),
          sourceWinRatio: Number(((p1.sourceWinRatio + p2.sourceWinRatio) / 2).toFixed(2)),
          sourcePoints: Number(((p1.sourcePoints + p2.sourcePoints) / 2).toFixed(2)),
        });
      }
    }

    if (newEntries.length > 0) {
      this.poolEntries.update((list) => [...list, ...newEntries]);
      this.toast.show(
        this.i18n.pick(
          `Zaimportowano ${newEntries.length} pozycji do puli.`,
          `Imported ${newEntries.length} entries to pool.`,
        ),
      );
    }
  }

  removePoolEntry(entryId: string): void {
    this.poolEntries.update((list) => list.filter((e) => e.entryId !== entryId));
    this.cupGroups.update((groups) =>
      groups.map((g) => ({
        ...g,
        entries: g.entries.filter((e) => e.entryId !== entryId),
      })),
    );
    this.manualPairs.update((pairs) =>
      pairs.map((p) => ({
        home: p.home === entryId ? '' : p.home,
        away: p.away === entryId ? '' : p.away,
      })),
    );
    this.potByEntryId.update((map) => {
      const next = { ...map };
      delete next[entryId];
      return next;
    });
    this.potMetricByEntryId.update((map) => {
      const next = { ...map };
      delete next[entryId];
      return next;
    });
    this.refreshUnmatchedRows();
  }

  clearPool(): void {
    this.selectedSinglePlayerIds.set([]);
    this.poolEntries.set([]);
    this.pendingPairPlayerIds.set([]);
    this.potByEntryId.set({});
    this.potMetricByEntryId.set({});
    this.potMetricCaption.set(null);
    this.drawnPots.set([]);
    this.drawWarning.set(null);
    this.unmatchedRows.set([]);
    this.resetAllocation();
  }

  // ==================== KROK 2 & 3 (2v2): POJEDYNCZY GRACZE I PAROWANIE ====================

  toggleSinglePlayerInPool(playerId: string, selected: boolean): void {
    if (!playerId) return;
    if (selected) {
      if (this.selectedSinglePlayerIds().includes(playerId)) return;
      const target = this.targetParticipantsCount();
      if (target !== null && this.selectedSinglePlayerIds().length >= target * 2) {
        this.toast.show(
          this.i18n.pick(
            `Osiągnięto limit graczy wymuszony przez szablon (${target * 2}).`,
            `Reached template player limit (${target * 2}).`,
          ),
          'error',
        );
        return;
      }
      this.selectedSinglePlayerIds.update((list) => [...list, playerId]);
    } else {
      this.removeSinglePlayerFromPool(playerId);
    }
  }

  removeSinglePlayerFromPool(playerId: string): void {
    this.selectedSinglePlayerIds.update((list) => list.filter((id) => id !== playerId));
    this.pendingPairPlayerIds.update((list) => list.filter((id) => id !== playerId));
    const affectedPairs = this.poolEntries().filter((e) => (e.playerIds ?? []).includes(playerId));
    for (const pair of affectedPairs) {
      this.removePoolEntry(pair.entryId);
    }
  }

  private buildPairCupEntry(p1Id: string, p2Id: string, groupOrder: number): CupEntry {
    const metricsMap = this.candidateMetricsByPlayerId();
    const byId = new Map(this.importCandidates().map((c) => [c.playerId, c]));
    const m1 = metricsMap[p1Id] ?? byId.get(p1Id);
    const m2 = metricsMap[p2Id] ?? byId.get(p2Id);

    const avgOrNull = (v1?: number | null, v2?: number | null): number | null => {
      if (v1 == null && v2 == null) return null;
      if (v1 != null && v2 != null) return Number(((v1 + v2) / 2).toFixed(2));
      return v1 ?? v2 ?? null;
    };

    return {
      entryId: this.generateEntryId(),
      teamId: null,
      displayName: `${this.getPlayerAliasById(p1Id)} / ${this.getPlayerAliasById(p2Id)}`,
      playerIds: [p1Id, p2Id],
      seed: null,
      groupOrder,
      sourceRank: avgOrNull(m1?.sourceRank, m2?.sourceRank),
      sourceWinRatio: avgOrNull(m1?.sourceWinRatio, m2?.sourceWinRatio),
      sourcePoints: avgOrNull(m1?.sourcePoints, m2?.sourcePoints),
    };
  }

  onPairingPlayerClick(playerId: string): void {
    if (this.pairedPlayerIds().has(playerId)) return;
    const current = this.pendingPairPlayerIds();
    if (current.includes(playerId)) {
      this.pendingPairPlayerIds.set(current.filter((id) => id !== playerId));
      return;
    }
    if (current.length === 0) {
      this.pendingPairPlayerIds.set([playerId]);
      return;
    }
    this.pairTwoPlayers(current[0], playerId);
    this.pendingPairPlayerIds.set([]);
  }

  onPairingDragStart(event: DragEvent, playerId: string): void {
    this.draggedPairingPlayerId.set(playerId);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', playerId);
    }
  }

  onPairingChipDragOver(event: DragEvent, targetPlayerId: string): void {
    const dragged = this.draggedPairingPlayerId();
    if (!dragged || dragged === targetPlayerId) return;
    event.preventDefault();
    this.dragOverPairingPlayerId.set(targetPlayerId);
  }

  onPairingChipDrop(event: DragEvent, targetPlayerId: string): void {
    event.preventDefault();
    const dragged = this.draggedPairingPlayerId() || event.dataTransfer?.getData('text/plain') || '';
    this.draggedPairingPlayerId.set(null);
    this.dragOverPairingPlayerId.set(null);
    if (!dragged || dragged === targetPlayerId) return;
    if (this.pairedPlayerIds().has(dragged) || this.pairedPlayerIds().has(targetPlayerId)) return;
    this.pairTwoPlayers(dragged, targetPlayerId);
    this.pendingPairPlayerIds.set([]);
  }

  pairTwoPlayers(p1Id: string, p2Id: string): void {
    if (!p1Id || !p2Id || p1Id === p2Id) return;
    if (this.pairedPlayerIds().has(p1Id) || this.pairedPlayerIds().has(p2Id)) return;
    const entry = this.buildPairCupEntry(p1Id, p2Id, this.poolEntries().length + 1);
    this.poolEntries.update((list) => [...list, entry]);
  }

  breakPairEntry(entryId: string): void {
    this.removePoolEntry(entryId);
  }

  clearAllPairs(): void {
    this.poolEntries.set([]);
    this.pendingPairPlayerIds.set([]);
    this.potByEntryId.set({});
    this.potMetricByEntryId.set({});
    this.potMetricCaption.set(null);
    this.drawnPots.set([]);
    this.drawWarning.set(null);
    this.resetAllocation();
  }

  pairAllRandomly(): void {
    const players = this.shuffleArray([...this.selectedSinglePlayerIds()]);
    if (players.length < 4 || players.length % 2 !== 0) return;

    this.clearAllPairs();
    const nextPairs: CupEntry[] = [];
    for (let i = 0; i + 1 < players.length; i += 2) {
      nextPairs.push(this.buildPairCupEntry(players[i], players[i + 1], nextPairs.length + 1));
    }
    this.poolEntries.set(nextPairs);
    this.toast.show(
      this.i18n.pick(
        `Wylosowano ${nextPairs.length} par 2v2.`,
        `Randomly paired ${nextPairs.length} 2v2 duos.`,
      ),
    );
  }

  pairByEloBuckets(): void {
    const players = [...this.selectedSinglePlayerIds()];
    if (players.length < 4 || players.length % 2 !== 0) return;

    this.resolvePlayerEloMap('TWO_VS_TWO', players, (eloMap) => {
      this.playerEloById.set(eloMap);
      const sorted = [...players].sort((a, b) => (eloMap[b] ?? 1000) - (eloMap[a] ?? 1000));
      const half = sorted.length / 2;
      const strongBucket = sorted.slice(0, half);
      const weakBucket = sorted.slice(half);

      this.clearAllPairs();
      const nextPairs: CupEntry[] = [];
      for (let i = 0; i < half; i++) {
        const strongId = strongBucket[i];
        const weakId = weakBucket[half - 1 - i];
        nextPairs.push(this.buildPairCupEntry(strongId, weakId, nextPairs.length + 1));
      }
      this.poolEntries.set(nextPairs);
      this.toast.show(
        this.i18n.pick(
          `Utworzono ${nextPairs.length} zbalansowanych par wg koszyków ELO.`,
          `Created ${nextPairs.length} balanced duos by ELO buckets.`,
        ),
      );
    });
  }

  excludedPlayerIdsForEntry(entryId: string): string[] {
    const excluded = new Set<string>();
    for (const e of this.poolEntries()) {
      if (e.entryId === entryId) continue;
      for (const pid of e.playerIds ?? []) {
        if (pid) excluded.add(pid);
      }
    }
    return Array.from(excluded);
  }

  getPlayerAliasById(playerId: string): string {
    return this.allPlayers().find((p) => p.id === playerId)?.alias || playerId;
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

    this.poolEntries.update((list) => list.map(updateEntry));
    this.cupGroups.update((groups) =>
      groups.map((g) => ({ ...g, entries: g.entries.map(updateEntry) })),
    );
  }

  // ==================== KROK 4: METODY PRZYDZIAŁU & DRAG & DROP ====================

  setAllocationMethod(method: CupAllocationMethod): void {
    this.allocationMethod.set(method);
    this.drawWarning.set(null);
    if (method === 'MANUAL') {
      this.liveDrawPending.set(false);
    }
    if (method === 'POTS') {
      this.potsExpanded.set(true);
    }
    if (this.stageStructure() === 'BRACKET_ONLY') {
      this.bracketPairingMethod.set(method === 'MANUAL' ? 'MANUAL' : 'RANDOM');
      this.syncManualPairsToPool(false);
    }
  }

  toggleLiveDrawPending(enabled: boolean): void {
    this.liveDrawPending.set(enabled);
    this.drawWarning.set(null);
    if (enabled) {
      if (this.allocationMethod() === 'MANUAL') {
        this.allocationMethod.set('POTS');
        this.potsExpanded.set(true);
      }
      this.resetAllocation();
    }
  }

  resetAllocation(): void {
    this.drawnPots.set([]);
    this.drawWarning.set(null);
    this.cupGroups.update((groups) => groups.map((g) => ({ ...g, entries: [] })));
    if (this.stageStructure() === 'BRACKET_ONLY') {
      const count = this.manualPairCount();
      this.manualPairs.set(Array.from({ length: count }, () => ({ home: '', away: '' })));
    }
  }

  shuffleSwissPool(): void {
    this.poolEntries.update((list) =>
      this.shuffleArray(list).map((e, idx) => ({ ...e, groupOrder: idx + 1 })),
    );
    this.toast.show(
      this.i18n.pick('Przetasowano kolejność startową fazy ligowej.', 'Shuffled league phase entry order.'),
    );
  }

  seedSwissPool(): void {
    if (this.bracketMode() === 'CLUB_TEAMS') {
      const ratingByTeamId = new Map<string, number>();
      for (const t of this.allTeams()) {
        if (t?.id) ratingByTeamId.set(t.id, Number(t.overallRating ?? 0));
      }
      this.poolEntries.update((list) =>
        [...list]
          .sort((a, b) => {
            const ovrA = a.teamId ? (ratingByTeamId.get(a.teamId) ?? 0) : 0;
            const ovrB = b.teamId ? (ratingByTeamId.get(b.teamId) ?? 0) : 0;
            if (ovrA !== ovrB) return ovrB - ovrA;
            return (a.displayName || '').localeCompare(b.displayName || '', 'pl', { sensitivity: 'base' });
          })
          .map((e, idx) => ({ ...e, groupOrder: idx + 1 })),
      );
      this.toast.show(
        this.i18n.pick('Rozstawiono uczestników wg siły drużyn.', 'Seeded participants by club rating.'),
      );
      return;
    }

    const poolPlayerIds = this.poolEntries().flatMap((e) => e.playerIds ?? []);
    this.resolvePlayerEloMap('AUTO', poolPlayerIds, (eloMap, resolvedFormat) => {
      const getEntryElo = (entry: CupEntry): number => {
        const ids = entry.playerIds ?? [];
        if (ids.length === 0) return 0;
        return ids.reduce((acc, pid) => acc + (eloMap[pid] ?? 1000), 0) / ids.length;
      };
      this.poolEntries.update((list) =>
        [...list]
          .sort((a, b) => {
            const diff = getEntryElo(b) - getEntryElo(a);
            if (diff !== 0) return diff;
            return (a.displayName || '').localeCompare(b.displayName || '', 'pl', { sensitivity: 'base' });
          })
          .map((e, idx) => ({ ...e, groupOrder: idx + 1 })),
      );
      const fmtLabel = resolvedFormat === 'ONE_VS_ONE' ? '1v1' : '2v2';
      this.toast.show(
        this.i18n.pick(
          `Rozstawiono uczestników wg rankingu ELO (${fmtLabel}).`,
          `Seeded participants by ELO rating (${fmtLabel}).`,
        ),
      );
    });
  }

  onPoolDragStart(event: DragEvent, entryId: string): void {
    this.draggedEntryId.set(entryId);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', entryId);
    }
  }

  onGroupDragOver(event: DragEvent, groupId: string): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    this.dragOverGroupId.set(groupId);
  }

  onGroupDrop(event: DragEvent, groupId: string): void {
    event.preventDefault();
    this.dragOverGroupId.set(null);
    const entryId = event.dataTransfer?.getData('text/plain') || this.draggedEntryId();
    this.draggedEntryId.set(null);
    if (!entryId) return;
    this.assignPoolEntryToGroup(entryId, groupId);
  }

  assignPoolEntryToGroup(entryId: string, targetGroupId: string): void {
    const entry = this.poolEntries().find((e) => e.entryId === entryId);
    if (!entry) return;

    const targetGroup = this.cupGroups().find((g) => g.groupId === targetGroupId);
    if (!targetGroup) return;

    if (targetGroup.entries.some((e) => e.entryId === entryId)) return;
    if (targetGroup.entries.length >= targetGroup.maxSize) {
      this.toast.show(
        this.i18n.pick(
          `Grupa ${targetGroup.name} jest już pełna (${targetGroup.maxSize}/${targetGroup.maxSize}).`,
          `Group ${targetGroup.name} is already full (${targetGroup.maxSize}/${targetGroup.maxSize}).`,
        ),
        'error',
      );
      return;
    }

    this.cupGroups.update((groups) =>
      groups.map((g) => {
        const filtered = g.entries.filter((e) => e.entryId !== entryId);
        if (g.groupId !== targetGroupId) {
          return { ...g, entries: filtered };
        }
        const nextEntries = [...filtered, { ...entry, groupOrder: filtered.length + 1 }];
        return { ...g, entries: nextEntries };
      }),
    );
  }

  assignPoolEntryToFirstAvailableGroup(entryId: string): void {
    const freeGroup = this.cupGroups().find((g) => g.entries.length < g.maxSize);
    if (!freeGroup) {
      this.toast.show(
        this.i18n.pick('Wszystkie grupy są już pełne.', 'All groups are already full.'),
        'error',
      );
      return;
    }
    this.assignPoolEntryToGroup(entryId, freeGroup.groupId);
  }

  assignPoolEntryToFirstAvailableBracketSlot(entryId: string): void {
    const pairs = this.manualPairs();
    for (let i = 0; i < pairs.length; i++) {
      if (!pairs[i].home) {
        this.updateManualPairSlot(i, 'home', entryId);
        return;
      }
      if (!pairs[i].away) {
        this.updateManualPairSlot(i, 'away', entryId);
        return;
      }
    }
    this.toast.show(
      this.i18n.pick('Wszystkie miejsca w 1. rundzie są już zajęte.', 'All 1st-round pairs are already filled.'),
      'error',
    );
  }

  autoFillGroupsSequentially(): void {
    const remaining = [...this.unassignedPoolEntries()];
    if (remaining.length === 0) return;

    this.cupGroups.update((groups) =>
      groups.map((g) => {
        const next = [...g.entries];
        while (next.length < g.maxSize && remaining.length > 0) {
          const item = remaining.shift()!;
          next.push({ ...item, groupOrder: next.length + 1 });
        }
        return { ...g, entries: next };
      }),
    );
  }

  removeEntryFromGroup(groupId: string, entryId: string): void {
    this.cupGroups.update((list) =>
      list.map((g) =>
        g.groupId === groupId
          ? { ...g, entries: g.entries.filter((e) => e.entryId !== entryId) }
          : g,
      ),
    );
  }

  // ==================== DRABINKA 1. RUNDY (PARY & DRAG & DROP) ====================

  onBracketSlotDragOver(event: DragEvent, pairIndex: number, side: 'home' | 'away'): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    this.dragOverBracketSlot.set(`${pairIndex}-${side}`);
  }

  onBracketSlotDrop(event: DragEvent, pairIndex: number, side: 'home' | 'away'): void {
    event.preventDefault();
    this.dragOverBracketSlot.set(null);
    const entryId = event.dataTransfer?.getData('text/plain') || this.draggedEntryId();
    this.draggedEntryId.set(null);
    if (!entryId) return;
    this.updateManualPairSlot(pairIndex, side, entryId);
  }

  updateManualPairSlot(pairIndex: number, side: 'home' | 'away', value: string): void {
    this.manualPairs.update((list) =>
      list.map((p, idx) => {
        let nextHome = p.home;
        let nextAway = p.away;
        if (value && value !== this.BYE_VALUE) {
          if (nextHome === value) nextHome = '';
          if (nextAway === value) nextAway = '';
        }
        if (idx === pairIndex) {
          if (side === 'home') nextHome = value;
          else nextAway = value;
        }
        return { home: nextHome, away: nextAway };
      }),
    );
  }

  autoFillManualPairs(): void {
    this.syncManualPairsToPool(true, true);
  }

  clearManualPairs(): void {
    const count = this.manualPairCount();
    this.manualPairs.set(Array.from({ length: count }, () => ({ home: '', away: '' })));
  }

  private syncManualPairsToPool(autoFillIfEmpty = false, forceOverwrite = false): void {
    const entries = this.poolEntries();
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

  // ==================== SZYBKIE LOSOWANIE (RANDOM) ====================

  drawGroups(): void {
    if (this.stageStructure() !== 'GROUPS_PLUS_BRACKET') return;
    const all = this.cloneEntries(this.poolEntries());
    const groups = this.cloneGroups(this.cupGroups());
    if (all.length < 2 || groups.length === 0) return;

    this.drawWarning.set(null);
    const capacities = groups.map((g) => Math.max(3, g.maxSize || 4));
    const buckets: CupEntry[][] = groups.map(() => []);
    const allIndices = groups.map((_, i) => i);

    const pickGroupIndex = (candidates: number[]): number => {
      let bestRemaining = -Infinity;
      for (const idx of candidates) {
        const rem = capacities[idx] - buckets[idx].length;
        if (rem > bestRemaining) bestRemaining = rem;
      }
      const best = candidates.filter((idx) => capacities[idx] - buckets[idx].length === bestRemaining);
      return best[Math.floor(Math.random() * best.length)];
    };

    for (const entry of this.shuffleArray(all)) {
      const withCap = allIndices.filter((i) => buckets[i].length < capacities[i]);
      const chosen = pickGroupIndex(withCap.length > 0 ? withCap : allIndices);
      buckets[chosen].push(entry);
    }

    this.cupGroups.set(
      groups.map((g, i) => ({
        ...g,
        entries: buckets[i].map((e, idx) => ({ ...e, groupOrder: idx + 1 })),
      })),
    );
  }

  drawPairs(): void {
    if (this.stageStructure() !== 'BRACKET_ONLY') return;
    const all = this.cloneEntries(this.poolEntries());
    if (all.length < 2) return;

    this.drawWarning.set(null);
    this.bracketPairingMethod.set('RANDOM');
    const shuffled = this.shuffleArray(all);
    const slotSize = this.nextPowerOfTwo(Math.max(2, shuffled.length));
    this.knockoutTargetSize.set(slotSize);
    const pairCount = Math.max(1, slotSize / 2);
    const pairOrder = this.buildSeededPairIndices(pairCount);

    const pairs = pairOrder.map((i) => {
      const home = shuffled[i]?.entryId ?? this.BYE_VALUE;
      const awayIdx = slotSize - 1 - i;
      const away = awayIdx < shuffled.length && awayIdx !== i ? shuffled[awayIdx].entryId : this.BYE_VALUE;
      return { home, away };
    });

    this.manualPairs.set(pairs);
  }

  // ==================== KOSZYKI LOSOWANIA (SEEDS & POTS) ====================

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

  assignEntryToNextPot(entryId: string): void {
    const buckets = this.potsBuckets();
    if (buckets.length === 0) return;
    let targetPot = buckets[0].potNumber;
    let minLen = buckets[0].entries.length;
    for (const b of buckets) {
      if (b.entries.length < minLen) {
        minLen = b.entries.length;
        targetPot = b.potNumber;
      }
    }
    this.setEntryPot(entryId, targetPot);
  }

  onPotCountChange(value: number | string): void {
    const clamped = Math.max(2, Math.min(8, Math.floor(Number(value) || 4)));
    this.potCount.set(clamped);
    this.drawnPots.update((list) => list.filter((p) => p <= clamped));
    const currentMobile = this.mobileSelectedPot();
    if (currentMobile !== 'ALL' && currentMobile > clamped) {
      this.mobileSelectedPot.set('ALL');
    }
    this.potByEntryId.update((map) => {
      const next: Record<string, number | null> = {};
      for (const [id, pot] of Object.entries(map)) {
        next[id] = pot != null && pot <= clamped ? pot : null;
      }
      return next;
    });
  }

  onPotSortCriterionChange(criterion: CupPotSortCriterion): void {
    this.potSortCriterion.set(criterion);
    if (criterion === 'SEASON_RANK' && !this.potRankSourceId()) {
      const firstId = this.availableSeasonSources()[0]?.id ?? this.availableCupSources()[0]?.id ?? '';
      if (firstId) {
        this.potRankSourceId.set(firstId);
      }
    }
  }

  onBallDragStart(event: DragEvent, entryId: string): void {
    this.draggedEntryId.set(entryId);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', entryId);
    }
  }

  onPotBowlDragOver(event: DragEvent, potNumber: number): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    this.dragOverPotNumber.set(potNumber);
  }

  onPotBowlDrop(event: DragEvent, potNumber: number): void {
    event.preventDefault();
    this.dragOverPotNumber.set(null);
    const entryId = event.dataTransfer?.getData('text/plain') || this.draggedEntryId();
    this.draggedEntryId.set(null);
    if (!entryId) return;
    this.setEntryPot(entryId, potNumber);
  }

  private assignSortedEntriesToPots(
    sortedEntries: CupEntry[],
    metrics: Record<string, PotEntryMetricDisplay>,
    caption: string,
  ): void {
    const pots = this.potCount();
    const total = sortedEntries.length;
    const base = Math.floor(total / pots);
    const rem = total % pots;
    const map: Record<string, number | null> = {};

    let cursor = 0;
    for (let p = 1; p <= pots; p++) {
      const size = base + (p <= rem ? 1 : 0);
      for (let i = 0; i < size && cursor < total; i++, cursor++) {
        map[sortedEntries[cursor].entryId] = p;
      }
    }

    this.potMetricByEntryId.set(metrics);
    this.potMetricCaption.set(caption);
    this.potByEntryId.set(map);
    this.potsExpanded.set(true);
    this.mobileSelectedPot.set('ALL');
    this.resetPotDraw();
  }

  autoAssignPotsByRating(): void {
    if (this.bracketMode() !== 'CLUB_TEAMS') return;
    const all = [...this.poolEntries()];
    if (all.length === 0) return;

    const ratingByTeamId = new Map<string, number>();
    for (const t of this.allTeams()) {
      if (t?.id) ratingByTeamId.set(t.id, Number(t.overallRating ?? 0));
    }

    const metrics: Record<string, PotEntryMetricDisplay> = {};
    for (const entry of all) {
      const ovr = entry.teamId ? (ratingByTeamId.get(entry.teamId) ?? 0) : 0;
      const hasData = ovr > 0;
      metrics[entry.entryId] = {
        value: hasData ? ovr : null,
        label: hasData ? `OVR ${ovr}` : '—',
        sortKey: hasData ? -ovr : Number.MAX_SAFE_INTEGER,
        hasData,
      };
    }

    all.sort((a, b) => {
      const diff = metrics[a.entryId].sortKey - metrics[b.entryId].sortKey;
      if (diff !== 0) return diff;
      return (a.displayName || '').localeCompare(b.displayName || '', 'pl', { sensitivity: 'base' });
    });

    this.assignSortedEntriesToPots(
      all,
      metrics,
      this.i18n.pick('Siła drużyny (OVR)', 'Team rating (OVR)'),
    );
  }

  autoAssignPotsForParticipants(onComplete?: () => void): void {
    if (this.bracketMode() !== 'PARTICIPANTS' || this.loadingEloPots()) return;
    const all = [...this.poolEntries()];
    if (all.length === 0) return;

    const criterion = this.potSortCriterion();

    if (criterion === 'ELO') {
      const poolPlayerIds = all.flatMap((e) => e.playerIds ?? []);
      this.resolvePlayerEloMap(
        this.potEloFormatSource(),
        poolPlayerIds,
        (eloMap, resolvedFormat, usedFallback) => {
          this.assignPotsFromEloMap(eloMap, resolvedFormat, usedFallback);
          onComplete?.();
        },
      );
      return;
    }

    if (criterion === 'WIN_RATIO') {
      this.loadWinRatioMapAndAssignPots(onComplete);
      return;
    }

    this.loadSeasonRankMapAndAssignPots(onComplete);
  }

  private resolvePlayerEloMap(
    source: CupPotEloFormatSource,
    relevantPlayerIds: string[],
    onReady: (
      eloMap: Record<string, number>,
      resolvedFormat: LeagueMatchFormat,
      usedFallback: boolean,
    ) => void,
  ): void {
    if (source === 'TWO_VS_TWO' || source === 'ONE_VS_ONE') {
      this.fetchEloForFormat(source, (eloMap) => {
        onReady(eloMap, source, false);
      });
      return;
    }

    // AUTO: najpierw format pucharu; jeśli żaden uczestnik nie ma w nim historii, dociągnij drugi format
    const primary: LeagueMatchFormat =
      this.cupMatchFormat() === 'ONE_VS_ONE' ? 'ONE_VS_ONE' : 'TWO_VS_TWO';
    const fallback: LeagueMatchFormat = primary === 'ONE_VS_ONE' ? 'TWO_VS_TWO' : 'ONE_VS_ONE';

    const hasRelevantData = (map: Record<string, number>): boolean => {
      if (relevantPlayerIds.length === 0) return Object.keys(map).length > 0;
      return relevantPlayerIds.some((pid) => map[pid] != null);
    };

    this.fetchEloForFormat(primary, (primaryMap) => {
      if (hasRelevantData(primaryMap)) {
        onReady(primaryMap, primary, false);
        return;
      }

      this.fetchEloForFormat(fallback, (fallbackMap) => {
        if (hasRelevantData(fallbackMap)) {
          onReady(fallbackMap, fallback, true);
        } else {
          onReady(primaryMap, primary, false);
        }
      });
    });
  }

  private fetchEloForFormat(
    format: LeagueMatchFormat,
    onReady: (eloMap: Record<string, number>) => void,
  ): void {
    const cached = this.eloCacheByFormat[format];
    if (cached !== undefined) {
      onReady(cached);
      return;
    }

    const lid = this.leagueId();
    this.loadingEloPots.set(true);

    this.statsService.getEloTimeline(lid, 'ALL', format).subscribe({
      next: (timeline) => {
        const eloMap: Record<string, number> = {};
        for (const line of timeline?.lines ?? []) {
          if (line.playerId && line.points && line.points.length > 0) {
            const latest = line.points[line.points.length - 1];
            if (latest?.elo != null) {
              eloMap[line.playerId] = Number(latest.elo);
            }
          }
        }
        this.eloCacheByFormat[format] = eloMap;
        if (format === this.cupMatchFormat() || Object.keys(this.playerEloById()).length === 0) {
          this.playerEloById.set(eloMap);
        }
        this.loadingEloPots.set(false);
        onReady(eloMap);
      },
      error: () => {
        this.statsService.getStats(lid, '', false, 'ALL_TIME', null, 'ALL', format).subscribe({
          next: (stats) => {
            const eloMap: Record<string, number> = {};
            for (const form of stats?.forms ?? []) {
              if (form.playerId && form.currentElo != null) {
                eloMap[form.playerId] = Number(form.currentElo);
              }
            }
            this.eloCacheByFormat[format] = eloMap;
            if (format === this.cupMatchFormat() || Object.keys(this.playerEloById()).length === 0) {
              this.playerEloById.set(eloMap);
            }
            this.loadingEloPots.set(false);
            onReady(eloMap);
          },
          error: () => {
            this.loadingEloPots.set(false);
            this.toast.show(
              this.i18n.pick('Nie udało się pobrać rankingu ELO ligi.', 'Failed to load league ELO ratings.'),
              'error',
            );
            onReady({});
          },
        });
      },
    });
  }

  private assignPotsFromEloMap(
    eloMap: Record<string, number>,
    resolvedFormat: LeagueMatchFormat,
    usedFallback: boolean,
  ): void {
    const all = [...this.poolEntries()];
    if (all.length === 0) return;

    const metrics: Record<string, PotEntryMetricDisplay> = {};
    let withHistoryCount = 0;

    for (const entry of all) {
      const ids = entry.playerIds ?? [];
      if (ids.length === 0) {
        metrics[entry.entryId] = {
          value: null,
          label: '—',
          sortKey: Number.MAX_SAFE_INTEGER,
          hasData: false,
        };
        continue;
      }
      const hasAnyHistory = ids.some((pid) => eloMap[pid] != null);
      if (hasAnyHistory) withHistoryCount++;
      const avgElo = ids.reduce((acc, pid) => acc + (eloMap[pid] ?? 1000), 0) / ids.length;
      const rounded = Math.round(avgElo);
      metrics[entry.entryId] = {
        value: avgElo,
        label: hasAnyHistory ? `${rounded} ELO` : `${rounded}*`,
        sortKey: -avgElo,
        hasData: hasAnyHistory,
      };
    }

    all.sort((a, b) => {
      const diff = metrics[a.entryId].sortKey - metrics[b.entryId].sortKey;
      if (diff !== 0) return diff;
      if (metrics[a.entryId].hasData !== metrics[b.entryId].hasData) {
        return metrics[a.entryId].hasData ? -1 : 1;
      }
      return (a.displayName || '').localeCompare(b.displayName || '', 'pl', { sensitivity: 'base' });
    });

    const fmtLabel = resolvedFormat === 'ONE_VS_ONE' ? '1v1' : '2v2';
    const caption = usedFallback
      ? `${this.i18n.pick('ELO ligowe', 'League ELO')} (${fmtLabel})`
      : `${this.i18n.pick('ELO ligowe', 'League ELO')} (${fmtLabel})`;

    this.assignSortedEntriesToPots(all, metrics, caption);

    if (usedFallback) {
      const missingFmt = this.cupMatchFormat() === 'ONE_VS_ONE' ? '1v1' : '2v2';
      this.toast.show(
        this.i18n.pick(
          `Brak historii ELO ${missingFmt} — użyto rankingu ELO ${fmtLabel}.`,
          `No ${missingFmt} ELO history — used ${fmtLabel} ELO instead.`,
        ),
      );
    } else if (withHistoryCount === 0) {
      this.toast.show(
        this.i18n.pick(
          `Brak historii ELO ${fmtLabel} dla wybranych graczy (przypisano bazowe 1000).`,
          `No ${fmtLabel} ELO history for selected players (default 1000 assigned).`,
        ),
        'error',
      );
    }
  }

  private loadWinRatioMapAndAssignPots(onComplete?: () => void): void {
    const source = this.potWinRatioSource() || 'GLOBAL';
    const lid = this.leagueId();

    this.loadingEloPots.set(true);

    if (source === 'GLOBAL' || source === 'GLOBAL_FORMAT') {
      const formatFilter = source === 'GLOBAL_FORMAT' ? this.cupMatchFormat() : 'ALL';
      const sourceLabel =
        source === 'GLOBAL_FORMAT'
          ? `${this.i18n.pick('Współczynnik globalny', 'Global avg pts')} (${this.cupMatchFormat() === 'ONE_VS_ONE' ? '1v1' : '2v2'})`
          : this.i18n.pick('Współczynnik globalny (cała liga)', 'Global avg pts (all league)');

      this.statsService.getStats(lid, '', false, 'ALL_TIME', null, 'ALL', formatFilter).subscribe({
        next: (stats) => {
          const ratioByPlayer = new Map<string, number>();
          for (const row of stats?.table ?? []) {
            if (row.playerId && row.matchesPlayed > 0) {
              ratioByPlayer.set(row.playerId, Number((row.points / row.matchesPlayed).toFixed(3)));
            }
          }
          this.loadingEloPots.set(false);
          this.applyWinRatioSeeding(ratioByPlayer, sourceLabel);
          onComplete?.();
        },
        error: () => {
          this.loadingEloPots.set(false);
          this.toast.show(
            this.i18n.pick('Nie udało się pobrać globalnego współczynnika ligi.', 'Failed to load global league average points.'),
            'error',
          );
        },
      });
      return;
    }

    const isCupSource = this.availableCupSources().some((c) => c.id === source);
    const sourceName =
      this.leagueSeasonsList().find((s) => s.id === source)?.name ||
      this.i18n.pick('Wybrany sezon', 'Selected season');

    if (isCupSource) {
      this.seasonService.getCupStandings(source, null, null, true).subscribe({
        next: (standings) => {
          const extracted = this.extractCupStandingsPlayerMetrics(source, standings);
          const ratioByPlayer = new Map<string, number>();
          for (const [pid, m] of extracted.entries()) {
            if (m.winRatio != null) {
              ratioByPlayer.set(pid, m.winRatio);
            }
          }
          this.loadingEloPots.set(false);
          this.applyWinRatioSeeding(
            ratioByPlayer,
            `${this.i18n.pick('Współczynnik', 'Avg pts')} • ${sourceName}`,
          );
          onComplete?.();
        },
        error: () => {
          this.loadingEloPots.set(false);
          this.toast.show(
            this.i18n.pick('Nie udało się pobrać statystyk wybranego pucharu.', 'Failed to load selected cup stats.'),
            'error',
          );
        },
      });
      return;
    }

    this.seasonService.getSeasonTable(source, true).subscribe({
      next: (rows) => {
        const ratioByPlayer = new Map<string, number>();
        for (const raw of rows || []) {
          const r = raw as unknown as Record<string, unknown>;
          const playerId = String(r['playerId'] ?? r['id'] ?? '');
          if (!playerId) continue;
          const matchesPlayed = Number(r['matchesPlayed'] ?? r['played'] ?? 0);
          const points = Number(r['points'] ?? r['pts'] ?? 0);
          if (r['winRatio'] != null && (matchesPlayed > 0 || Number(r['winRatio']) > 0)) {
            ratioByPlayer.set(playerId, Number(r['winRatio']));
          } else if (matchesPlayed > 0) {
            ratioByPlayer.set(playerId, Number((points / matchesPlayed).toFixed(3)));
          }
        }
        this.loadingEloPots.set(false);
        this.applyWinRatioSeeding(
          ratioByPlayer,
          `${this.i18n.pick('Współczynnik', 'Avg pts')} • ${sourceName}`,
        );
        onComplete?.();
      },
      error: () => {
        this.loadingEloPots.set(false);
        this.toast.show(
          this.i18n.pick('Nie udało się pobrać tabeli wybranego sezonu.', 'Failed to load selected season table.'),
          'error',
        );
      },
    });
  }

  private applyWinRatioSeeding(ratioByPlayer: Map<string, number>, caption: string): void {
    const all = [...this.poolEntries()];
    const metrics: Record<string, PotEntryMetricDisplay> = {};
    let missingCount = 0;

    for (const entry of all) {
      const ids = entry.playerIds ?? [];
      const values = ids
        .map((pid) => ratioByPlayer.get(pid))
        .filter((v): v is number => v != null && Number.isFinite(v));

      if (values.length === 0) {
        missingCount++;
        metrics[entry.entryId] = {
          value: null,
          label: '—',
          sortKey: Number.MAX_SAFE_INTEGER,
          hasData: false,
        };
      } else {
        const avg = values.reduce((a, b) => a + b, 0) / values.length;
        metrics[entry.entryId] = {
          value: avg,
          label: `${avg.toFixed(2)}`,
          sortKey: -avg,
          hasData: true,
        };
      }
    }

    all.sort((a, b) => {
      const diff = metrics[a.entryId].sortKey - metrics[b.entryId].sortKey;
      if (diff !== 0) return diff;
      return (a.displayName || '').localeCompare(b.displayName || '', 'pl', { sensitivity: 'base' });
    });

    this.assignSortedEntriesToPots(all, metrics, caption);

    if (missingCount > 0 && missingCount === all.length) {
      this.toast.show(
        this.i18n.pick(
          'Brak rozegranych meczów dla obecnych graczy w wybranym źródle — sprawdź wybór sezonu.',
          'No played matches found for current players in the selected source — check season selection.',
        ),
        'error',
      );
    } else if (missingCount > 0) {
      this.toast.show(
        this.i18n.pick(
          `Podzielono na koszyki (${missingCount} bez danych w tym źródle — dodani na koniec).`,
          `Split into pots (${missingCount} without data in this source — placed last).`,
        ),
      );
    }
  }

  private loadSeasonRankMapAndAssignPots(onComplete?: () => void): void {
    const sourceId = this.potRankSourceId();
    if (!sourceId) {
      this.toast.show(
        this.i18n.pick('Wybierz sezon źródłowy, aby podzielić wg pozycji.', 'Select a source season to split by rank.'),
        'error',
      );
      return;
    }

    const isCupSource = this.availableCupSources().some((c) => c.id === sourceId);
    const sourceName =
      this.leagueSeasonsList().find((s) => s.id === sourceId)?.name ||
      this.i18n.pick('Wybrany sezon', 'Selected season');

    this.loadingEloPots.set(true);

    if (isCupSource) {
      this.seasonService.getCupStandings(sourceId, null, null, true).subscribe({
        next: (standings) => {
          const extracted = this.extractCupStandingsPlayerMetrics(sourceId, standings);
          const rankByPlayer = new Map<string, number>();
          let maxRank = 0;
          for (const [pid, m] of extracted.entries()) {
            if (m.rank != null && m.rank > 0) {
              rankByPlayer.set(pid, m.rank);
              if (m.rank > maxRank) maxRank = m.rank;
            }
          }
          this.loadingEloPots.set(false);
          this.applySeasonRankSeeding(
            rankByPlayer,
            maxRank,
            `${this.i18n.pick('Pozycja', 'Rank')} • ${sourceName}`,
          );
          onComplete?.();
        },
        error: () => {
          this.loadingEloPots.set(false);
          this.toast.show(
            this.i18n.pick('Nie udało się pobrać klasyfikacji wybranego pucharu.', 'Failed to load selected cup standings.'),
            'error',
          );
        },
      });
      return;
    }

    this.seasonService.getSeasonTable(sourceId, true).subscribe({
      next: (rows) => {
        const rankByPlayer = new Map<string, number>();
        const unrankedRows: string[] = [];
        let maxRank = 0;

        for (const raw of rows || []) {
          const r = raw as unknown as Record<string, unknown>;
          const playerId = String(r['playerId'] ?? r['id'] ?? '');
          if (!playerId) continue;
          const qualified = r['qualified'] !== false;
          const rawRank = Number(r['rank'] ?? r['position'] ?? 0);
          if (qualified && rawRank > 0) {
            rankByPlayer.set(playerId, rawRank);
            if (rawRank > maxRank) maxRank = rawRank;
          } else {
            unrankedRows.push(playerId);
          }
        }

        let tailRank = maxRank;
        for (const pid of unrankedRows) {
          if (!rankByPlayer.has(pid)) {
            tailRank += 1;
            rankByPlayer.set(pid, tailRank);
          }
        }

        this.loadingEloPots.set(false);
        this.applySeasonRankSeeding(
          rankByPlayer,
          tailRank,
          `${this.i18n.pick('Pozycja', 'Rank')} • ${sourceName}`,
        );
        onComplete?.();
      },
      error: () => {
        this.loadingEloPots.set(false);
        this.toast.show(
          this.i18n.pick('Nie udało się pobrać tabeli wybranego sezonu.', 'Failed to load selected season table.'),
          'error',
        );
      },
    });
  }

  private applySeasonRankSeeding(
    rankByPlayer: Map<string, number>,
    maxAssignedRank: number,
    caption: string,
  ): void {
    const all = [...this.poolEntries()];
    const metrics: Record<string, PotEntryMetricDisplay> = {};
    const fallbackUnrankedPos = Math.max(1, maxAssignedRank + 1);
    let missingCount = 0;

    for (const entry of all) {
      const ids = entry.playerIds ?? [];
      const resolvedRanks = ids.map((pid) => rankByPlayer.get(pid) ?? null);
      const presentRanks = resolvedRanks.filter((r): r is number => r != null);

      if (presentRanks.length === 0) {
        missingCount++;
        metrics[entry.entryId] = {
          value: null,
          label: '—',
          sortKey: Number.MAX_SAFE_INTEGER,
          hasData: false,
        };
      } else if (ids.length === 1) {
        const r = presentRanks[0];
        metrics[entry.entryId] = {
          value: r,
          label: `#${r}`,
          sortKey: r,
          hasData: true,
        };
      } else {
        const effectiveAvg =
          resolvedRanks.reduce<number>((sum, r) => sum + (r ?? fallbackUnrankedPos), 0) /
          resolvedRanks.length;
        const label =
          presentRanks.length === ids.length
            ? `#${Number.isInteger(effectiveAvg) ? effectiveAvg : effectiveAvg.toFixed(1)}`
            : `#${presentRanks[0]} / —`;
        metrics[entry.entryId] = {
          value: effectiveAvg,
          label,
          sortKey: effectiveAvg,
          hasData: true,
        };
      }
    }

    all.sort((a, b) => {
      const diff = metrics[a.entryId].sortKey - metrics[b.entryId].sortKey;
      if (diff !== 0) return diff;
      return (a.displayName || '').localeCompare(b.displayName || '', 'pl', { sensitivity: 'base' });
    });

    this.assignSortedEntriesToPots(all, metrics, caption);

    if (missingCount > 0 && missingCount === all.length) {
      this.toast.show(
        this.i18n.pick(
          'Żaden z obecnych uczestników nie występował w wybranym sezonie.',
          'None of the current participants played in the selected season.',
        ),
        'error',
      );
    } else if (missingCount > 0) {
      this.toast.show(
        this.i18n.pick(
          `Podzielono na koszyki wg pozycji (${missingCount} nie grało w wybranym sezonie — dodani na koniec).`,
          `Split into pots by rank (${missingCount} did not play in selected season — placed last).`,
        ),
      );
    }
  }

  private extractCupStandingsPlayerMetrics(
    cupId: string,
    standings: unknown,
  ): Map<string, { rank: number | null; winRatio: number | null; points: number }> {
    const map = new Map<string, { rank: number | null; winRatio: number | null; points: number }>();
    const st = standings as Record<string, unknown> | null;
    const groups = Array.isArray(st?.['groups']) ? (st!['groups'] as Record<string, unknown>[]) : [];
    const extractRows = (obj: Record<string, unknown> | null): Record<string, unknown>[] => {
      if (!obj) return [];
      const list = obj['rows'] ?? obj['standings'] ?? obj['entries'] ?? obj['table'];
      return Array.isArray(list) ? (list as Record<string, unknown>[]) : [];
    };

    const allRows: Record<string, unknown>[] = [
      ...groups.flatMap((g) => extractRows(g)),
      ...extractRows(st),
    ];

    allRows.forEach((row, idx) => {
      const playerIds = Array.isArray(row['playerIds'])
        ? (row['playerIds'] as string[])
        : row['playerId']
          ? [String(row['playerId'])]
          : [];
      const rawPlayed = Number(row['played'] ?? row['matchesPlayed'] ?? 0);
      const points = Number(row['points'] ?? row['pts'] ?? 0);
      const rawRank = Number(row['position'] ?? row['rank'] ?? 0);
      const winRatio = rawPlayed > 0 ? Number((points / rawPlayed).toFixed(3)) : null;

      for (const pid of playerIds) {
        if (!pid || map.has(pid)) continue;
        map.set(pid, {
          rank: rawRank > 0 ? rawRank : idx + 1,
          winRatio,
          points,
        });
      }
    });

    if (map.size === 0) {
      const sourceCup = this.availableCupSources().find((c) => c.id === cupId);
      const cupEntries = [
        ...(sourceCup?.cupConfig?.entries ?? []),
        ...(sourceCup?.cupConfig?.cupGroups ?? []).flatMap((g) => g.entries ?? []),
      ];
      cupEntries.forEach((e, idx) => {
        for (const pid of e.playerIds ?? []) {
          if (!pid || map.has(pid)) continue;
          map.set(pid, {
            rank: e.sourceRank ?? idx + 1,
            winRatio: e.sourceWinRatio ?? null,
            points: e.sourcePoints ?? 0,
          });
        }
      });
    }

    return map;
  }

  clearPots(): void {
    this.potByEntryId.set({});
    this.potMetricByEntryId.set({});
    this.potMetricCaption.set(null);
    this.mobileSelectedPot.set('ALL');
    this.potsExpanded.set(true);
    this.resetPotDraw();
  }

  resetPotDraw(): void {
    this.drawnPots.set([]);
    this.drawWarning.set(null);
    this.cupGroups.update((groups) => groups.map((g) => ({ ...g, entries: [] })));
    if (this.stageStructure() === 'BRACKET_ONLY') {
      const count = this.manualPairCount();
      this.manualPairs.set(Array.from({ length: count }, () => ({ home: '', away: '' })));
    }
  }

  drawNextPot(): void {
    const potNumber = this.currentDrawPot();
    if (potNumber == null || this.isDrawingAnimation()) return;

    this.isDrawingAnimation.set(true);
    setTimeout(() => {
      this.executeDrawForPot(potNumber);
      this.isDrawingAnimation.set(false);
    }, 220);
  }

  drawAllPots(): void {
    if (this.isDrawingAnimation()) return;

    const hasAnyPotAssigned = this.poolEntries().some((e) => this.getEntryPot(e.entryId) != null);
    if (!hasAnyPotAssigned) {
      if (this.bracketMode() === 'CLUB_TEAMS') {
        this.autoAssignPotsByRating();
        this.runFullPotDrawSequence();
      } else {
        this.autoAssignPotsForParticipants(() => this.runFullPotDrawSequence());
      }
      return;
    }

    this.runFullPotDrawSequence();
  }

  private runFullPotDrawSequence(): void {
    this.isDrawingAnimation.set(true);
    this.resetPotDraw();

    setTimeout(() => {
      const pots = this.potCount();
      for (let p = 1; p <= pots; p++) {
        const hasEntries = this.poolEntries().some((e) => this.getEntryPot(e.entryId) === p);
        if (hasEntries) {
          this.executeDrawForPot(p);
        }
      }
      const leftover = this.unassignedPotEntries();
      if (leftover.length > 0) {
        this.distributeLeftoverEntries(leftover);
      }
      this.isDrawingAnimation.set(false);
    }, 220);
  }

  private executeDrawForPot(potNumber: number): void {
    const bucket = this.potsBuckets().find((b) => b.potNumber === potNumber);
    if (!bucket || bucket.entries.length === 0) return;

    const potEntries = this.shuffleArray(this.cloneEntries(bucket.entries));
    const potEntryIds = new Set(potEntries.map((e) => e.entryId));

    if (this.stageStructure() === 'GROUPS_PLUS_BRACKET') {
      const groups = this.cloneGroups(this.cupGroups()).map((g) => ({
        ...g,
        entries: g.entries.filter((e) => !potEntryIds.has(e.entryId)),
      }));
      const capacities = groups.map((g) => Math.max(3, g.maxSize || 4));
      const allIndices = groups.map((_, i) => i);
      const usedGroups = new Set<number>();

      if (potEntries.length > groups.length) {
        this.drawWarning.set(
          this.i18n.pick(
            `Koszyk ${potNumber} zawiera ${potEntries.length} kul przy ${groups.length} grupach — część grup otrzymała więcej niż 1 kulę z tego koszyka.`,
            `Pot ${potNumber} has ${potEntries.length} balls for ${groups.length} groups — some groups received more than 1 ball from this pot.`,
          ),
        );
      }

      const pickGroupIndex = (candidates: number[]): number => {
        let bestRemaining = -Infinity;
        for (const idx of candidates) {
          const rem = capacities[idx] - groups[idx].entries.length;
          if (rem > bestRemaining) bestRemaining = rem;
        }
        const best = candidates.filter((idx) => capacities[idx] - groups[idx].entries.length === bestRemaining);
        return best[Math.floor(Math.random() * best.length)];
      };

      for (const entry of potEntries) {
        const unusedWithCap = allIndices.filter(
          (i) => !usedGroups.has(i) && groups[i].entries.length < capacities[i],
        );
        const unusedAny = allIndices.filter((i) => !usedGroups.has(i));
        const anyWithCap = allIndices.filter((i) => groups[i].entries.length < capacities[i]);
        const pool =
          unusedWithCap.length > 0
            ? unusedWithCap
            : unusedAny.length > 0
              ? unusedAny
              : anyWithCap.length > 0
                ? anyWithCap
                : allIndices;
        const chosen = pickGroupIndex(pool);
        groups[chosen].entries.push({
          ...entry,
          groupOrder: groups[chosen].entries.length + 1,
        });
        usedGroups.add(chosen);
      }

      this.cupGroups.set(groups);
    } else if (this.stageStructure() === 'BRACKET_ONLY') {
      const pairs = this.manualPairs().map((p) => ({
        home: potEntryIds.has(p.home) || p.home === this.BYE_VALUE ? '' : p.home,
        away: potEntryIds.has(p.away) || p.away === this.BYE_VALUE ? '' : p.away,
      }));
      this.placeEntriesIntoFreeBracketSlots(potEntries, pairs);
      this.manualPairs.set(pairs);
    }

    this.drawnPots.update((prev) => (prev.includes(potNumber) ? prev : [...prev, potNumber]));
  }

  private distributeLeftoverEntries(entries: CupEntry[]): void {
    const shuffled = this.shuffleArray(this.cloneEntries(entries));
    if (this.stageStructure() === 'GROUPS_PLUS_BRACKET') {
      this.cupGroups.update((groups) =>
        groups.map((g) => {
          const next = [...g.entries];
          while (next.length < g.maxSize && shuffled.length > 0) {
            const item = shuffled.shift()!;
            next.push({ ...item, groupOrder: next.length + 1 });
          }
          return { ...g, entries: next };
        }),
      );
    } else if (this.stageStructure() === 'BRACKET_ONLY') {
      const pairs = this.manualPairs().map((p) => ({
        home: p.home === this.BYE_VALUE ? '' : p.home,
        away: p.away === this.BYE_VALUE ? '' : p.away,
      }));
      this.placeEntriesIntoFreeBracketSlots(shuffled, pairs);
      this.manualPairs.set(pairs);
    }
  }

  private placeEntriesIntoFreeBracketSlots(
    entries: CupEntry[],
    pairs: { home: string; away: string }[],
  ): void {
    const emptyPairSlots: { pairIndex: number; side: 'home' | 'away' }[] = [];
    const halfFilledPairSlots: { pairIndex: number; side: 'home' | 'away' }[] = [];

    pairs.forEach((p, idx) => {
      const hasHome = Boolean(p.home && p.home !== this.BYE_VALUE);
      const hasAway = Boolean(p.away && p.away !== this.BYE_VALUE);
      if (!hasHome && !hasAway) {
        emptyPairSlots.push({ pairIndex: idx, side: 'home' });
      } else if (!hasHome) {
        halfFilledPairSlots.push({ pairIndex: idx, side: 'home' });
      } else if (!hasAway) {
        halfFilledPairSlots.push({ pairIndex: idx, side: 'away' });
      }
    });

    const orderedSlots = [
      ...this.shuffleArray(emptyPairSlots),
      ...this.shuffleArray(halfFilledPairSlots),
    ];

    for (const entry of entries) {
      const slot = orderedSlots.shift();
      if (!slot) break;
      pairs[slot.pairIndex][slot.side] = entry.entryId;
    }

    const assignedIds = new Set<string>();
    for (const p of pairs) {
      if (p.home && p.home !== this.BYE_VALUE) assignedIds.add(p.home);
      if (p.away && p.away !== this.BYE_VALUE) assignedIds.add(p.away);
    }

    const totalParticipants = this.poolEntries().length;
    if (assignedIds.size === totalParticipants) {
      const s = this.manualBracketSize();
      const expectedByes = Math.max(0, s - totalParticipants);
      let currentByes = pairs.reduce(
        (acc, p) => acc + (p.home === this.BYE_VALUE ? 1 : 0) + (p.away === this.BYE_VALUE ? 1 : 0),
        0,
      );
      for (const p of pairs) {
        if (!p.home && currentByes < expectedByes) {
          p.home = this.BYE_VALUE;
          currentByes++;
        }
        if (!p.away && currentByes < expectedByes) {
          p.away = this.BYE_VALUE;
          currentByes++;
        }
      }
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
      const groups =
        this.cupGroups().length > 0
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
    const groupByEntryId = new Map<string, string>();
    for (const g of this.cupGroups()) {
      for (const e of g.entries ?? []) {
        groupByEntryId.set(e.entryId, g.groupId || g.name);
      }
    }

    for (const entry of this.poolEntries()) {
      const grp =
        this.stageStructure() === 'BRACKET_ONLY'
          ? 'Drabinka'
          : (groupByEntryId.get(entry.entryId) || '');
      rows.push([this.escapeCsvCell(grp), this.escapeCsvCell(entry.displayName)].join(';'));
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
      const hasTwoCols = cells.length >= 2 && (cells[1] ?? '').trim().length > 0;
      const groupRaw = hasTwoCols ? (cells[0] ?? '').trim() : '';
      const teamRaw = hasTwoCols ? (cells[1] ?? '').trim() : (cells[0] ?? '').trim();
      if (!teamRaw) continue;
      parsedRows.push({ group: groupRaw, team: teamRaw });
    }

    if (parsedRows.length === 0) {
      this.toast.show(
        this.i18n.pick(
          'Nie znaleziono żadnych uczestników w pliku CSV.',
          'No participants found in CSV file.',
        ),
        'error',
      );
      return;
    }

    const targetLimit = this.targetParticipantsCount();
    if (targetLimit !== null && parsedRows.length > targetLimit) {
      this.toast.show(
        this.i18n.pick(
          `Plik CSV zawiera ${parsedRows.length} pozycji, ale limit szablonu to ${targetLimit}. Zaimportowano pierwsze ${targetLimit}.`,
          `CSV contains ${parsedRows.length} rows, but template limit is ${targetLimit}. Imported first ${targetLimit}.`,
        ),
        'error',
      );
      parsedRows.splice(targetLimit);
    }

    let matchedCount = 0;
    const unmatched: UnmatchedCsvRow[] = [];
    const importedEntries: { entry: CupEntry; groupRaw: string }[] = [];

    for (let idx = 0; idx < parsedRows.length; idx++) {
      const row = parsedRows[idx];
      const entryId = this.generateEntryId();

      if (this.bracketMode() === 'CLUB_TEAMS') {
        const matchedTeam = this.findMatchingTeam(row.team);
        if (matchedTeam) {
          matchedCount++;
          importedEntries.push({
            groupRaw: row.group,
            entry: {
              entryId,
              teamId: matchedTeam.id,
              displayName: this.resolveTeamLabel(matchedTeam, this.leagueTeamAliases()),
              playerIds: [],
              seed: null,
              groupOrder: idx + 1,
            },
          });
        } else {
          unmatched.push({
            entryId,
            groupName: row.group || '-',
            rawName: row.team,
            searchQuery: row.team,
          });
          importedEntries.push({
            groupRaw: row.group,
            entry: {
              entryId,
              teamId: null,
              displayName: row.team,
              playerIds: [],
              seed: null,
              groupOrder: idx + 1,
            },
          });
        }
      } else {
        const matchedPlayer = this.findMatchingPlayer(row.team);
        if (matchedPlayer?.id) {
          matchedCount++;
          importedEntries.push({
            groupRaw: row.group,
            entry: {
              entryId,
              teamId: null,
              displayName: matchedPlayer.alias,
              playerIds: [matchedPlayer.id],
              seed: null,
              groupOrder: idx + 1,
            },
          });
        } else {
          unmatched.push({
            entryId,
            groupName: row.group || '-',
            rawName: row.team,
            searchQuery: row.team,
          });
          importedEntries.push({
            groupRaw: row.group,
            entry: {
              entryId,
              teamId: null,
              displayName: row.team,
              playerIds: [],
              seed: null,
              groupOrder: idx + 1,
            },
          });
        }
      }
    }

    this.poolEntries.set(importedEntries.map((item) => item.entry));
    this.resetAllocation();

    if (this.stageStructure() === 'GROUPS_PLUS_BRACKET') {
      const existingGroups = this.cloneGroups(this.cupGroups());
      const groupByKey = new Map<string, CupGroupConfig>();
      for (const g of existingGroups) {
        groupByKey.set(this.normalizeLookup(g.groupId), g);
        groupByKey.set(this.normalizeLookup(g.name), g);
      }

      let preAssignedAny = false;
      for (const item of importedEntries) {
        if (!item.groupRaw) continue;
        const normKey = this.normalizeLookup(item.groupRaw);
        const strippedKey = this.normalizeLookup(
          item.groupRaw.replace(/^grupa\s+/i, '').replace(/^group\s+/i, ''),
        );
        const targetGroup = groupByKey.get(normKey) ?? groupByKey.get(strippedKey);
        if (targetGroup && targetGroup.entries.length < targetGroup.maxSize) {
          targetGroup.entries.push({
            ...item.entry,
            groupOrder: targetGroup.entries.length + 1,
          });
          preAssignedAny = true;
        }
      }

      if (preAssignedAny) {
        this.cupGroups.set(existingGroups);
      }
    }

    this.unmatchedRows.set(unmatched);
    this.csvExpanded.set(unmatched.length > 0);
    this.csvSummary.set(
      this.i18n.pick(
        `Zaimportowano ${parsedRows.length} pozycji do puli (dopasowano z bazy: ${matchedCount}, do ręcznego sprawdzenia: ${unmatched.length}).`,
        `Imported ${parsedRows.length} rows to pool (auto-matched: ${matchedCount}, needs review: ${unmatched.length}).`,
      ),
    );
    this.activeSection.set('pool');
    this.scrollModalBodyToTop();
  }

  assignMatchedTeamToEntry(entryId: string, teamId: string): void {
    if (!teamId) return;
    const team = this.allTeams().find((t) => t.id === teamId);
    if (!team) return;
    const resolvedName = this.resolveTeamLabel(team, this.leagueTeamAliases());

    const patch = (e: CupEntry): CupEntry =>
      e.entryId === entryId ? { ...e, teamId: team.id, displayName: resolvedName } : e;

    this.poolEntries.update((list) => list.map(patch));
    this.cupGroups.update((groups) =>
      groups.map((g) => ({ ...g, entries: g.entries.map(patch) })),
    );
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
      .filter((t) => matchesTeamSearch(t, q, aliases[t.id]))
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

    if (this.isStructureLocked()) {
      this.fieldErrors.set(errors);
      if (Object.keys(errors).length > 0) {
        this.error.set(Object.values(errors)[0] ?? null);
        this.scrollModalBodyToTop();
        return;
      }

      const existingId = this.cup()?.id;
      if (!existingId) return;

      this.error.set(null);
      this.saving.set(true);
      const lockedPayload: Partial<Season> = {
        name: trimmedName,
        leagueId: this.leagueId(),
        competitionType: 'CUP',
        image: trimmedLogo || null,
        logoUrl: trimmedLogo || undefined,
        status: this.status(),
        endDate: this.endDate() ?? undefined,
        editorUserIds: this.editorUserIds(),
        cupConfig: this.cup()?.cupConfig,
      };
      this.seasonService.updateSeason(existingId, lockedPayload).subscribe({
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
      return;
    }

    const isPreDraw = this.liveDrawPending() && this.stageStructure() !== 'SWISS_PLUS_BRACKET';
    if (this.isTwoVsTwoParticipants()) {
      if (!this.canProceedFromPool()) {
        errors.entries = this.i18n.pick(
          'Wybierz parzystą liczbę graczy (min. 4) w Kroku 2.',
          'Select an even number of players (min. 4) in Step 2.',
        );
      } else if (!this.canProceedFromPairing()) {
        errors.entries = this.i18n.pick(
          'Połącz wszystkich wybranych graczy w stałe pary 2v2 w Kroku Parowanie.',
          'Pair all selected players into fixed 2v2 duos in the Pairing step.',
        );
      }
    }
    const plan = this.qualificationPlan();
    let qualificationErrorInRules = false;
    if (this.stageStructure() === 'BRACKET_ONLY') {
      if (!plan.valid) {
        errors.entries = this.i18n.pick(plan.errorsPl[0], plan.errorsEn[0]);
      } else if (!isPreDraw) {
        const mpv = this.manualPairingValidation();
        if (!mpv.valid) {
          errors.entries = this.i18n.pick(
            mpv.errorPl || 'Uzupełnij parowanie 1. rundy drabinki.',
            mpv.errorEn || 'Complete 1st-round bracket pairing.',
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
      } else if (!isPreDraw && this.stageStructure() === 'GROUPS_PLUS_BRACKET' && !this.isAllocationComplete()) {
        errors.groups = this.i18n.pick(
          'Przydziel wszystkich uczestników z puli do grup przed zapisaniem.',
          'Assign all pool participants to groups before saving.',
        );
      }
    }

    this.fieldErrors.set(errors);
    if (Object.keys(errors).length > 0) {
      this.error.set(Object.values(errors)[0] ?? null);
      if (errors.name || errors.logoUrl) {
        this.activeSection.set('basics');
      } else if (!this.canProceedFromPool() || this.poolNeedsWarningBadge()) {
        this.activeSection.set('pool');
      } else if (this.isTwoVsTwoParticipants() && !this.canProceedFromPairing()) {
        this.activeSection.set('pairing');
      } else if (qualificationErrorInRules) {
        this.activeSection.set('rules');
      } else {
        this.activeSection.set('allocation');
      }
      this.scrollModalBodyToTop();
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
      const ranked = [...this.poolEntries()].sort((a, b) => {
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

    let normalizedGroups: CupGroupConfig[] = [];
    let normalizedEntries: CupEntry[] = [];
    let initialBracketSlots: CupBracketSlot[] = this.cup()?.cupConfig?.cupBracketSlots ?? [];

    if (this.stageStructure() === 'SWISS_PLUS_BRACKET') {
      const swissGroup = this.cupGroups()[0] ?? {
        groupId: 'SWISS',
        name: this.i18n.pick('Faza ligowa', 'League Phase'),
        maxSize: this.plannedParticipantsCount(),
        entries: [],
      };
      normalizedGroups = [
        {
          ...swissGroup,
          maxSize: Math.max(swissGroup.maxSize, this.poolEntries().length),
          entries: applyComputedSeeds(
            this.poolEntries().map((e, idx) => ({ ...e, groupOrder: idx + 1 })),
          ),
        },
      ];
    } else if (this.stageStructure() === 'GROUPS_PLUS_BRACKET') {
      if (isPreDraw) {
        normalizedGroups = this.cupGroups().map((g) => ({
          ...g,
          entries: [],
        }));
        normalizedEntries = applyComputedSeeds(
          this.poolEntries().map((e, idx) => ({ ...e, groupOrder: idx + 1 })),
        );
      } else {
        normalizedGroups = this.cupGroups().map((g) => ({
          ...g,
          entries: applyComputedSeeds(g.entries ?? []),
        }));
      }
    } else {
      const byId = new Map(this.poolEntries().map((e) => [e.entryId, e]));
      const orderedFromPairs: CupEntry[] = [];
      if (!isPreDraw) {
        for (const pair of this.manualPairs()) {
          if (pair.home && pair.home !== this.BYE_VALUE && byId.has(pair.home)) {
            orderedFromPairs.push(byId.get(pair.home)!);
          }
          if (pair.away && pair.away !== this.BYE_VALUE && byId.has(pair.away)) {
            orderedFromPairs.push(byId.get(pair.away)!);
          }
        }
      }
      for (const entry of this.poolEntries()) {
        if (!orderedFromPairs.some((e) => e.entryId === entry.entryId)) {
          orderedFromPairs.push(entry);
        }
      }
      normalizedEntries = applyComputedSeeds(
        orderedFromPairs.map((e, idx) => ({ ...e, groupOrder: idx + 1 })),
      );
      if (isPreDraw) {
        initialBracketSlots = [];
      } else if (!(this.isEdit() && this.cup()?.hasPlayedMatches)) {
        initialBracketSlots = this.buildBracketSlotsFromPairIds(this.manualPairs(), normalizedEntries);
      } else {
        initialBracketSlots = initialBracketSlots.map((s, idx) => ({
          ...s,
          slotIndex: Number(s.slotIndex ?? idx),
          homeBye: Boolean(s.homeBye),
          awayBye: Boolean(s.awayBye),
          walkover: Boolean(s.walkover),
        }));
      }
    }

    const effectivePairingMethod: CupBracketPairingMethod =
      this.stageStructure() === 'BRACKET_ONLY'
        ? (this.allocationMethod() === 'MANUAL' ? 'MANUAL' : 'RANDOM')
        : this.bracketPairingMethod();

    const cupConfig: CupConfig = {
      presetId: this.presetId(),
      bracketMode: this.bracketMode(),
      matchFormat: this.cupMatchFormat(),
      playerFormat: this.cupMatchFormat() as CupPlayerFormat,
      stageStructure: this.stageStructure(),
      bracketPairingMethod: effectivePairingMethod,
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
      eloEnabled: this.eloEnabled(),
      playerTableEnabled: isClubTeams,
      playerTableSortBy: this.playerTableSortBy(),
      potCount: this.potCount(),
      potByEntryId: Object.fromEntries(
        Object.entries(this.potByEntryId()).filter(
          ([, pot]) => pot != null && pot >= 1 && pot <= this.potCount(),
        ),
      ),
      drawStatus: isPreDraw ? 'PENDING' : 'COMPLETED',
      drawnPots: isPreDraw ? [] : undefined,
      drawnEntryIds: isPreDraw ? [] : undefined,
      lastDrawEvent: isPreDraw ? null : undefined,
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

  private sortSeasonsNewestFirst(list: Season[]): Season[] {
    return [...list].sort((a, b) => {
      const aActive = a.status !== 'FINISHED' ? 1 : 0;
      const bActive = b.status !== 'FINISHED' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      const aDate = a.startDate ? new Date(a.startDate).getTime() : 0;
      const bDate = b.startDate ? new Date(b.startDate).getTime() : 0;
      if (aDate !== bDate) return bDate - aDate;
      return (b.name || '').localeCompare(a.name || '', 'pl', { sensitivity: 'base' });
    });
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
        walkover: false,
        walkoverReason: null,
        walkoverNote: null,
        winnerEntryId: awayBye && he ? he.entryId : homeBye && ae ? ae.entryId : null,
        tieId: slotId,
        nextSlotId: null,
        nextSlotSide: null,
        playedSeq: null,
      };
    });
  }

  private refreshUnmatchedRows(): void {
    const currentIds = new Set(this.poolEntries().map((e) => e.entryId));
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
      poolEntries: this.poolEntries(),
      manualPairs: this.manualPairs(),
    });
  }
}
