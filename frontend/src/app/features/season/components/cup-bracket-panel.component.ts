import { CommonModule } from '@angular/common';
import {
  Component,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CupBracketFixtureDto,
  CupBracketMatchDto,
  CupBracketResponse,
  CupBracketRoundDto,
  CupBracketSlot,
  CupBracketSlotViewDto,
  CupMatchLaunchContext,
  CupNextFixtureDto,
  CupScheduleResponse,
  CupTiedEntryDto,
  CupWalkoverReason,
  Season,
  formatCupStageLabel,
} from '../../../core/models/season.model';
import { I18nService } from '../../../core/services/i18n.service';
import { LiveService } from '../../../core/services/live.service';
import { SeasonService } from '../../../core/services/season.service';
import { ToastService } from '../../../core/services/toast.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';
import { PlayerAvatarComponent } from '../../../shared/components/player-avatar/player-avatar.component';
import { CupTieResolutionModalComponent } from './cup-tie-resolution-modal.component';

export type CupBracketTreeLayout = 'SYMMETRIC' | 'CLASSIC';
type BracketViewport = 'mobile' | 'tablet' | 'desktop';

export interface SymmetricBracketView {
  leftRounds: CupBracketRoundDto[];
  finalRound: CupBracketRoundDto;
  rightRounds: CupBracketRoundDto[];
}

function detectViewport(): BracketViewport {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth < 640) return 'mobile';
  if (window.innerWidth < 1100) return 'tablet';
  return 'desktop';
}

@Component({
  selector: 'app-cup-bracket-panel',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    SpodaIconComponent,
    TeamCrestComponent,
    PlayerAvatarComponent,
    CupTieResolutionModalComponent,
  ],
  templateUrl: './cup-bracket-panel.component.html',
  styleUrls: ['./cup-bracket-panel.component.scss'],
})
export class CupBracketPanelComponent {
  private readonly seasonService = inject(SeasonService);
  private readonly liveService = inject(LiveService);
  private readonly toast = inject(ToastService);
  public readonly i18n = inject(I18nService);

  seasonId = input.required<string>();
  season = input<Season | null>(null);
  allPlayers = input<any[]>([]);
  allTeams = input<any[]>([]);
  leagueTeamAliases = input<Record<string, string>>({});
  isReadOnly = input<boolean>(false);
  canEdit = input<boolean>(false);
  isSeasonFinished = input<boolean>(false);
  refreshTrigger = input<number>(0);
  liveBracket = input<CupBracketResponse | null>(null);
  maxPlayedSeq = input<number>(0);
  nextFixture = input<CupNextFixtureDto | null>(null);
  allGroupMatchesCompleted = input<boolean>(true);
  previewMode = input<boolean>(false);
  projectedSchedule = input<CupScheduleResponse | null>(null);

  playSlotMatchOut = output<CupMatchLaunchContext>();
  bracketChangedOut = output<void>();
  goToGroupsOut = output<void>();

  private fetchedBracket = signal<CupBracketResponse | null>(null);
  private lastSeasonId: string | null = null;
  private lastRefreshTrigger = 0;
  private lastLiveBracket: CupBracketResponse | null = null;
  loading = signal<boolean>(false);
  error = signal<string | null>(null);
  generating = signal<boolean>(false);
  submittingAction = signal<boolean>(false);

  viewport = signal<BracketViewport>(detectViewport());

  /** null = auto (desktop/tablet -> całe drzewko, mobile -> aktywna runda); 'ALL' = drzewko; nazwa rundy = widok 1 rundy */
  selectedRoundFilter = signal<string | null>(null);

  /** null = auto (desktop -> SYMMETRIC, tablet/mobile -> CLASSIC) */
  treeLayoutOverride = signal<CupBracketTreeLayout | null>(null);

  /** Tryb zamiany par w drabince (kliknij bok A -> kliknij bok B) */
  swapSource = signal<{ slotId: string; side: 'HOME' | 'AWAY'; label: string } | null>(null);

  /** Modal walkowera / awansu ręcznego */
  walkoverSlot = signal<CupBracketSlotViewDto | null>(null);
  walkoverWinnerSide = signal<'HOME' | 'AWAY'>('HOME');
  walkoverReason = signal<CupWalkoverReason>('WALKOVER');
  walkoverNote = signal<string>('');

  /** Modal ręcznego rozstrzygnięcia idealnego remisu */
  showTieResolutionModal = signal<boolean>(false);
  tieEntriesForModal = signal<CupTiedEntryDto[]>([]);
  private tieModalDismissed = signal<boolean>(false);

  /** Ręczne / losowe parowanie 1. rundy przed rozegraniem 1. meczu */
  readonly BYE_VALUE = '__BYE__';
  showManualPairingEditor = signal<boolean>(false);
  manualPairs = signal<{ home: string; away: string }[]>([]);

  private realBracket = computed<CupBracketResponse | null>(
    () => this.fetchedBracket() ?? this.liveBracket(),
  );

  isPreviewActive = computed<boolean>(() => {
    const real = this.realBracket();
    if (real?.hasBracket) return false;
    return this.previewMode() || Boolean(this.projectedSchedule()?.projected);
  });

  hasProjectedParticipants = computed<boolean>(() => {
    const sched = this.projectedSchedule();
    return Boolean(
      sched?.projected &&
      sched.bracketFixtures?.some((f) => Boolean(f.homeEntry || f.awayEntry)),
    );
  });

  private previewBracket = computed<CupBracketResponse | null>(() => {
    if (!this.isPreviewActive()) return null;
    const sched = this.projectedSchedule();
    if (sched?.projected && (sched.bracketFixtures?.length ?? 0) > 0) {
      return this.buildBracketFromProjectedFixtures(sched.bracketFixtures);
    }
    return this.buildSkeletonBracketFromConfig();
  });

  bracket = computed<CupBracketResponse | null>(() => {
    const real = this.realBracket();
    if (real?.hasBracket) return real;
    const preview = this.previewBracket();
    if (preview) return preview;
    return real;
  });

  canManageBracket = computed(
    () =>
      !this.isPreviewActive() &&
      !this.isReadOnly() &&
      this.canEdit() &&
      !this.isSeasonFinished(),
  );

  rounds = computed<CupBracketRoundDto[]>(() => {
    const raw = this.bracket()?.rounds ?? [];
    return [...raw].sort((a, b) => a.roundOrder - b.roundOrder);
  });

  mainTreeRounds = computed<CupBracketRoundDto[]>(() =>
    this.rounds().filter((r) => r.round !== 'THIRD_PLACE'),
  );

  thirdPlaceRound = computed<CupBracketRoundDto | null>(
    () => this.rounds().find((r) => r.round === 'THIRD_PLACE') ?? null,
  );

  canUseSymmetricLayout = computed<boolean>(() => {
    const main = this.mainTreeRounds();
    if (main.length < 2) return false;
    const finalRound = main[main.length - 1];
    if (!finalRound || finalRound.slots.length !== 1) return false;
    return main.slice(0, -1).every((r) => r.slots.length >= 2 && r.slots.length % 2 === 0);
  });

  effectiveTreeLayout = computed<CupBracketTreeLayout>(() => {
    if (!this.canUseSymmetricLayout()) return 'CLASSIC';
    const override = this.treeLayoutOverride();
    if (override) return override;
    return this.viewport() === 'desktop' ? 'SYMMETRIC' : 'CLASSIC';
  });

  isDenseTree = computed<boolean>(() => {
    const main = this.mainTreeRounds();
    return main.length >= 4 || this.viewport() !== 'desktop';
  });

  symmetricBracket = computed<SymmetricBracketView | null>(() => {
    if (!this.canUseSymmetricLayout()) return null;
    const main = this.mainTreeRounds();
    const finalRound = main[main.length - 1];
    const outerRounds = main.slice(0, -1);

    const leftRounds: CupBracketRoundDto[] = outerRounds.map((r) => {
      const sorted = [...r.slots].sort((a, b) => a.slotIndex - b.slotIndex);
      const half = sorted.length / 2;
      return { ...r, slots: sorted.slice(0, half) };
    });

    const rightRounds: CupBracketRoundDto[] = [...outerRounds].reverse().map((r) => {
      const sorted = [...r.slots].sort((a, b) => a.slotIndex - b.slotIndex);
      const half = sorted.length / 2;
      return { ...r, slots: sorted.slice(half) };
    });

    return { leftRounds, finalRound, rightRounds };
  });

  defaultActiveRound = computed<string | null>(() => {
    const all = this.rounds();
    if (all.length === 0) return null;

    if (this.isPreviewActive()) {
      return this.mainTreeRounds()[0]?.round ?? all[0].round;
    }

    const liveRound = all.find((r) => r.slots.some((s) => Boolean(this.slotLiveMatch(s))));
    if (liveRound) return liveRound.round;

    const pendingRound = all.find((r) =>
      r.slots.some((s) => !s.tieResolved && !s.walkover && !s.homeBye && !s.awayBye),
    );
    if (pendingRound) return pendingRound.round;

    const main = this.mainTreeRounds();
    return main[main.length - 1]?.round ?? all[all.length - 1].round;
  });

  effectiveSelectedRound = computed<string>(() => {
    const all = this.rounds();
    if (all.length === 0) return 'ALL';
    const raw = this.selectedRoundFilter();

    if (raw === 'ALL') return 'ALL';
    if (raw && all.some((r) => r.round === raw)) return raw;

    // Domyślnie: na desktopie i tablecie całe drzewko, na telefonie aktywna runda
    if (this.viewport() === 'mobile') {
      return this.defaultActiveRound() || all[0].round;
    }
    return 'ALL';
  });

  currentRoundIndex = computed<number>(() => {
    const active = this.effectiveSelectedRound();
    return this.rounds().findIndex((r) => r.round === active);
  });

  canGoPrevRound = computed<boolean>(() => this.currentRoundIndex() > 0);

  canGoNextRound = computed<boolean>(() => {
    const idx = this.currentRoundIndex();
    return idx >= 0 && idx < this.rounds().length - 1;
  });

  visibleRounds = computed<CupBracketRoundDto[]>(() => {
    const filter = this.effectiveSelectedRound();
    if (filter === 'ALL') {
      return this.mainTreeRounds();
    }
    return this.rounds().filter((r) => r.round === filter);
  });

  isClubTeamsMode = computed(
    () => (this.bracket()?.bracketMode || this.season()?.cupConfig?.bracketMode) === 'CLUB_TEAMS',
  );

  playerChampionAlias = computed(
    () => this.bracket()?.cupPlayerChampionAlias || this.season()?.cupPlayerChampionAlias || null,
  );

  isGroupOrSwissStage = computed(() => {
    const st = this.bracket()?.stageStructure || this.season()?.cupConfig?.stageStructure;
    return st === 'GROUPS_PLUS_BRACKET' || st === 'SWISS_PLUS_BRACKET';
  });

  firstRound = computed<CupBracketRoundDto | null>(() => this.mainTreeRounds()[0] ?? null);

  hasAnyPlayedKnockoutMatch = computed<boolean>(() => {
    const br = this.realBracket();
    if (!br?.hasBracket) return false;
    return br.rounds.some((r) =>
      r.slots.some((s) => (s.matches && s.matches.length > 0) || s.walkover),
    );
  });

  canConfigureFirstRoundPairing = computed<boolean>(() => {
    const br = this.realBracket();
    const first = this.firstRound();
    return (
      this.canManageBracket() &&
      Boolean(br?.hasBracket) &&
      !this.hasAnyPlayedKnockoutMatch() &&
      Boolean(first && first.slots.length > 0) &&
      this.firstRoundParticipants().length >= 2
    );
  });

  firstRoundParticipants = computed<
    { entryId: string; displayName: string; teamId?: string | null; playerIds: string[] }[]
  >(() => {
    const first = this.firstRound();
    if (!first) return [];
    const seen = new Set<string>();
    const list: { entryId: string; displayName: string; teamId?: string | null; playerIds: string[] }[] = [];
    for (const slot of first.slots) {
      if (!slot.homeBye && slot.homeEntryId && !seen.has(slot.homeEntryId)) {
        seen.add(slot.homeEntryId);
        list.push({
          entryId: slot.homeEntryId,
          displayName: this.sideDisplayName(slot, 'HOME'),
          teamId: slot.homeTeamId ?? null,
          playerIds: slot.homePlayerIds ?? [],
        });
      }
      if (!slot.awayBye && slot.awayEntryId && !seen.has(slot.awayEntryId)) {
        seen.add(slot.awayEntryId);
        list.push({
          entryId: slot.awayEntryId,
          displayName: this.sideDisplayName(slot, 'AWAY'),
          teamId: slot.awayTeamId ?? null,
          playerIds: slot.awayPlayerIds ?? [],
        });
      }
    }
    return list;
  });

  manualPairingValidation = computed(() => {
    const participants = this.firstRoundParticipants();
    const n = participants.length;
    const pairCount = this.firstRound()?.slots.length ?? 0;
    const s = pairCount * 2;
    const expectedByes = Math.max(0, s - n);
    const pairs = this.manualPairs();

    if (n < 2 || pairCount < 1) {
      return {
        valid: false,
        byeCount: 0,
        expectedByes,
        errorPl: 'Brak wystarczającej liczby uczestników w 1. rundzie.',
        errorEn: 'Not enough participants in the 1st round.',
      };
    }

    if (pairs.length !== pairCount) {
      return {
        valid: false,
        byeCount: 0,
        expectedByes,
        errorPl: `Uzupełnij wszystkie ${pairCount} pary 1. rundy.`,
        errorEn: `Complete all ${pairCount} first-round pairs.`,
      };
    }

    const validIds = new Set(participants.map((p) => p.entryId));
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
          errorPl: 'Każdy slot musi mieć przypisaną drużynę lub Wolny los (BYE).',
          errorEn: 'Every slot must have a team or BYE selected.',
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
          if (!validIds.has(side)) {
            return {
              valid: false,
              byeCount,
              expectedByes,
              errorPl: 'Wybrano nieprawidłowego uczestnika.',
              errorEn: 'Invalid participant selected.',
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
        errorPl: 'Wszyscy uczestnicy muszą być przypisani do par 1. rundy.',
        errorEn: 'All participants must be assigned to first-round pairs.',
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

  constructor() {
    effect(() => {
      const sid = this.seasonId();
      const readOnly = this.isReadOnly();
      const liveCode = this.season()?.liveCode;
      const incomingLive = this.liveBracket();
      const trigger = this.refreshTrigger();
      const preview = this.previewMode();

      if (!sid) return;

      const seasonChanged = sid !== this.lastSeasonId;
      const liveChanged = incomingLive !== this.lastLiveBracket;
      const triggerChanged = trigger !== this.lastRefreshTrigger;

      this.lastSeasonId = sid;
      this.lastLiveBracket = incomingLive;
      this.lastRefreshTrigger = trigger;

      if (seasonChanged || (liveChanged && incomingLive !== null)) {
        this.fetchedBracket.set(null);
      }

      if (preview && !incomingLive?.hasBracket) {
        this.error.set(null);
        this.loading.set(false);
        return;
      }

      if (readOnly && incomingLive) {
        this.error.set(null);
        this.loading.set(false);
        return;
      }
      if (readOnly && !liveCode) return;

      if (!readOnly && incomingLive !== null && (!triggerChanged || liveChanged)) {
        this.error.set(null);
        this.loading.set(false);
        return;
      }

      this.fetchBracket(sid, readOnly, liveCode ?? null);
    });
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.viewport.set(detectViewport());
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.submittingAction()) return;
    if (this.walkoverSlot()) {
      this.closeWalkoverModal();
    } else if (this.swapSource()) {
      this.swapSource.set(null);
    }
  }

  setTreeLayout(layout: CupBracketTreeLayout): void {
    this.treeLayoutOverride.set(layout);
    this.selectedRoundFilter.set('ALL');
  }

  selectRound(round: string): void {
    this.selectedRoundFilter.set(round);
  }

  goPrevRound(): void {
    const idx = this.currentRoundIndex();
    if (idx > 0) {
      this.selectedRoundFilter.set(this.rounds()[idx - 1].round);
    }
  }

  goNextRound(): void {
    const idx = this.currentRoundIndex();
    const list = this.rounds();
    if (idx >= 0 && idx < list.length - 1) {
      this.selectedRoundFilter.set(list[idx + 1].round);
    }
  }

  /** Grupuje sloty rundy w pary [0,1], [2,3]... pod łączniki widełkowe drzewka oraz ścieżki na mobile */
  pairSlots(slots: CupBracketSlotViewDto[]): CupBracketSlotViewDto[][] {
    const sorted = [...slots].sort((a, b) => a.slotIndex - b.slotIndex);
    const pairs: CupBracketSlotViewDto[][] = [];
    for (let i = 0; i < sorted.length; i += 2) {
      pairs.push(sorted.slice(i, i + 2));
    }
    return pairs;
  }

  /** Etykieta ścieżki w widoku pojedynczej rundy (np. "→ 1/2 Finału #1"), aby było widać kto z kim zagra dalej */
  nextRoundPathLabel(round: CupBracketRoundDto, pairIndex: number): string | null {
    if (round.round === 'FINAL' || round.round === 'THIRD_PLACE') return null;
    const main = this.mainTreeRounds();
    const idx = main.findIndex((r) => r.round === round.round);
    if (idx < 0 || idx >= main.length - 1) return null;
    const nextRound = main[idx + 1];
    const nextLabel = this.roundTitle(nextRound.round);
    if (nextRound.slots.length <= 1) {
      return `→ ${nextLabel}`;
    }
    return `→ ${nextLabel} #${pairIndex + 1}`;
  }

  private buildBracketFromProjectedFixtures(fixtures: CupBracketFixtureDto[]): CupBracketResponse {
    const cfg = this.season()?.cupConfig;
    const byRound = new Map<string, CupBracketRoundDto>();
    const seenSlotIds = new Set<string>();

    for (const bf of fixtures) {
      if (seenSlotIds.has(bf.slotId)) continue;
      seenSlotIds.add(bf.slotId);

      let roundEntry = byRound.get(bf.round);
      if (!roundEntry) {
        roundEntry = {
          round: bf.round,
          roundOrder: bf.roundOrder,
          twoLegged: bf.twoLegged,
          slots: [],
        };
        byRound.set(bf.round, roundEntry);
      }

      const slotView: CupBracketSlotViewDto = {
        slotId: bf.slotId,
        round: bf.round,
        slotIndex: bf.slotIndex,
        tieId: bf.tieId || bf.slotId,
        twoLegged: bf.twoLegged,
        homeEntryId: bf.homeEntryId ?? null,
        awayEntryId: bf.awayEntryId ?? null,
        homeTeamId: bf.homeEntry?.teamId ?? null,
        awayTeamId: bf.awayEntry?.teamId ?? null,
        homeAssetId: bf.homeEntry?.assetId ?? null,
        awayAssetId: bf.awayEntry?.assetId ?? null,
        homeLogoUrl: bf.homeEntry?.logoUrl ?? null,
        awayLogoUrl: bf.awayEntry?.logoUrl ?? null,
        homeShield: bf.homeEntry?.shield ?? null,
        awayShield: bf.awayEntry?.shield ?? null,
        homeName: bf.homeEntry?.displayName ?? null,
        awayName: bf.awayEntry?.displayName ?? null,
        homePlayerIds: bf.homeEntry?.playerIds ?? [],
        awayPlayerIds: bf.awayEntry?.playerIds ?? [],
        homePlayerImageUrls: bf.homeEntry?.playerImageUrls ?? [],
        awayPlayerImageUrls: bf.awayEntry?.playerImageUrls ?? [],
        homeBye: Boolean(bf.homeBye),
        awayBye: Boolean(bf.awayBye),
        walkover: false,
        walkoverReason: null,
        walkoverNote: null,
        tieResolved: false,
        penaltiesRequired: false,
        winnerSide: null,
        matches: [],
        aggregateHomeGoals: null,
        aggregateAwayGoals: null,
        playedSeq: null,
      } as unknown as CupBracketSlotViewDto;

      roundEntry.slots.push(slotView);
    }

    const rounds = Array.from(byRound.values())
      .sort((a, b) => a.roundOrder - b.roundOrder)
      .map((r) => ({
        ...r,
        slots: [...r.slots].sort((a, b) => a.slotIndex - b.slotIndex),
      }));

    return {
      hasBracket: true,
      bracketMode: cfg?.bracketMode ?? 'CLUB_TEAMS',
      stageStructure: cfg?.stageStructure ?? 'GROUPS_PLUS_BRACKET',
      twoLeggedKnockout: Boolean(cfg?.twoLeggedKnockout),
      singleMatchFinal: cfg?.singleMatchFinal !== false,
      thirdPlaceMatch: Boolean(cfg?.thirdPlaceMatch),
      rounds,
      championName: null,
      championEntryId: null,
      thirdPlaceName: null,
      cupPlayerChampionAlias: null,
      requiresTieResolution: false,
      pendingTieBreakEntries: [],
      tiedEntries: [],
    } as unknown as CupBracketResponse;
  }

  private buildSkeletonBracketFromConfig(): CupBracketResponse | null {
    const cfg = this.season()?.cupConfig;
    if (!cfg) return null;

    const targetSize = Math.max(2, Math.min(32, Number(cfg.knockoutTargetSize) || 8));
    const roundKeys: string[] = [];
    if (targetSize >= 32) roundKeys.push('ROUND_OF_32');
    if (targetSize >= 16) roundKeys.push('ROUND_OF_16');
    if (targetSize >= 8) roundKeys.push('QUARTER_FINAL');
    if (targetSize >= 4) roundKeys.push('SEMI_FINAL');
    roundKeys.push('FINAL');

    const twoLeggedBase = Boolean(cfg.twoLeggedKnockout);
    const singleFinal = cfg.singleMatchFinal !== false;

    const rounds: CupBracketRoundDto[] = roundKeys.map((round, idx) => {
      const slotCount = Math.max(1, Math.floor(targetSize / Math.pow(2, idx + 1)));
      const twoLegged = twoLeggedBase && !(round === 'FINAL' && singleFinal);
      const slots: CupBracketSlotViewDto[] = Array.from({ length: slotCount }, (_, slotIdx) => ({
        slotId: `preview-${round}-${slotIdx + 1}`,
        round,
        slotIndex: slotIdx,
        tieId: `preview-${round}-${slotIdx + 1}`,
        twoLegged,
        homeEntryId: null,
        awayEntryId: null,
        homeTeamId: null,
        awayTeamId: null,
        homeAssetId: null,
        awayAssetId: null,
        homeLogoUrl: null,
        awayLogoUrl: null,
        homeShield: null,
        awayShield: null,
        homeName: null,
        awayName: null,
        homePlayerIds: [],
        awayPlayerIds: [],
        homePlayerImageUrls: [],
        awayPlayerImageUrls: [],
        homeBye: false,
        awayBye: false,
        walkover: false,
        walkoverReason: null,
        walkoverNote: null,
        tieResolved: false,
        penaltiesRequired: false,
        winnerSide: null,
        matches: [],
        aggregateHomeGoals: null,
        aggregateAwayGoals: null,
        playedSeq: null,
      }) as unknown as CupBracketSlotViewDto);

      return {
        round,
        roundOrder: idx + 1,
        twoLegged,
        slots,
      };
    });

    if (cfg.thirdPlaceMatch && targetSize >= 4) {
      rounds.push({
        round: 'THIRD_PLACE',
        roundOrder: rounds.length + 1,
        twoLegged: false,
        slots: [
          {
            slotId: 'preview-THIRD_PLACE-1',
            round: 'THIRD_PLACE',
            slotIndex: 0,
            tieId: 'preview-THIRD_PLACE-1',
            twoLegged: false,
            homeEntryId: null,
            awayEntryId: null,
            homeTeamId: null,
            awayTeamId: null,
            homeAssetId: null,
            awayAssetId: null,
            homeLogoUrl: null,
            awayLogoUrl: null,
            homeShield: null,
            awayShield: null,
            homeName: null,
            awayName: null,
            homePlayerIds: [],
            awayPlayerIds: [],
            homePlayerImageUrls: [],
            awayPlayerImageUrls: [],
            homeBye: false,
            awayBye: false,
            walkover: false,
            walkoverReason: null,
            walkoverNote: null,
            tieResolved: false,
            penaltiesRequired: false,
            winnerSide: null,
            matches: [],
            aggregateHomeGoals: null,
            aggregateAwayGoals: null,
            playedSeq: null,
          } as unknown as CupBracketSlotViewDto,
        ],
      });
    }

    return {
      hasBracket: true,
      bracketMode: cfg.bracketMode ?? 'CLUB_TEAMS',
      stageStructure: cfg.stageStructure ?? 'GROUPS_PLUS_BRACKET',
      twoLeggedKnockout: twoLeggedBase,
      singleMatchFinal: singleFinal,
      thirdPlaceMatch: Boolean(cfg.thirdPlaceMatch),
      rounds,
      championName: null,
      championEntryId: null,
      thirdPlaceName: null,
      cupPlayerChampionAlias: null,
      requiresTieResolution: false,
      pendingTieBreakEntries: [],
      tiedEntries: [],
    } as unknown as CupBracketResponse;
  }

  private fetchBracket(seasonId: string, readOnly: boolean, liveCode: string | null): void {
    this.loading.set(true);
    this.error.set(null);

    const obs =
      readOnly && liveCode
        ? this.liveService.getLiveCupBracket(liveCode)
        : this.seasonService.getCupBracket(seasonId, true);

    obs.subscribe({
      next: (res) => {
        this.fetchedBracket.set(res);
        this.loading.set(false);
        const pendingTies = res.pendingTieBreakEntries?.length
          ? res.pendingTieBreakEntries
          : (res.tiedEntries ?? []);
        if (
          !res.hasBracket &&
          res.requiresTieResolution &&
          pendingTies.length > 0 &&
          this.canManageBracket() &&
          this.allGroupMatchesCompleted() &&
          !this.tieModalDismissed()
        ) {
          this.tieEntriesForModal.set(pendingTies);
          this.showTieResolutionModal.set(true);
        }
      },
      error: (err) => {
        this.error.set(
          err?.error?.message ||
          this.i18n.pick('Nie udało się wczytać drabinki pucharowej.', 'Failed to load cup bracket.'),
        );
        this.loading.set(false);
      },
    });
  }

  generateDirectBracket(): void {
    if (!this.canManageBracket() || this.generating()) return;
    this.generating.set(true);
    this.seasonService
      .generateCupBracketView(this.seasonId(), { slots: [], overwriteExisting: false })
      .subscribe({
        next: (res) => {
          this.fetchedBracket.set(res);
          this.generating.set(false);
          const pendingTies = res.pendingTieBreakEntries?.length
            ? res.pendingTieBreakEntries
            : (res.tiedEntries ?? []);
          if (!res.hasBracket && res.requiresTieResolution && pendingTies.length > 0) {
            this.tieModalDismissed.set(false);
            this.tieEntriesForModal.set(pendingTies);
            this.showTieResolutionModal.set(true);
            return;
          }
          this.bracketChangedOut.emit();
          this.toast.show(this.i18n.pick('Wygenerowano drabinkę pucharową.', 'Cup bracket generated.'));
        },
        error: (err) => {
          this.generating.set(false);
          this.toast.show(
            err?.error?.message ||
            this.i18n.pick('Nie udało się wygenerować drabinki.', 'Failed to generate bracket.'),
            'error',
          );
        },
      });
  }

  openTieResolutionModal(): void {
    const br = this.realBracket();
    const entries = br?.pendingTieBreakEntries?.length
      ? br.pendingTieBreakEntries
      : (br?.tiedEntries ?? []);
    if (entries.length === 0) return;
    this.tieModalDismissed.set(false);
    this.tieEntriesForModal.set(entries);
    this.showTieResolutionModal.set(true);
  }

  closeTieResolutionModal(): void {
    this.tieModalDismissed.set(true);
    this.showTieResolutionModal.set(false);
  }

  onTieResolved(res: CupBracketResponse): void {
    this.fetchedBracket.set(res);
    this.showTieResolutionModal.set(false);
    this.tieModalDismissed.set(false);
    this.bracketChangedOut.emit();
    this.toast.show(
      this.i18n.pick('Rozstrzygnięto remis i wygenerowano drabinkę.', 'Tie resolved and bracket generated.'),
    );
  }

  roundTitle(round: string): string {
    return formatCupStageLabel(round, this.i18n.lang() === 'pl');
  }

  sideDisplayName(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): string {
    const bye = side === 'HOME' ? slot.homeBye : slot.awayBye;
    if (bye) {
      return this.i18n.pick('Wolny los', 'BYE');
    }
    const name = side === 'HOME' ? slot.homeName : slot.awayName;
    if (name && name.trim()) return name;
    const playerIds = side === 'HOME' ? slot.homePlayerIds : slot.awayPlayerIds;
    if (playerIds?.length) {
      return this.resolvePlayerNames(playerIds);
    }
    return this.i18n.pick('Oczekuje', 'TBD');
  }

  resolvePlayerNames(playerIds: string[] | null | undefined): string {
    if (!playerIds || playerIds.length === 0) return '';
    const players = this.allPlayers();
    if (!players || players.length === 0) return '';
    const map = new Map(players.map((p) => [p.id, p.alias]));
    const resolved = playerIds.map((id) => map.get(id)).filter(Boolean);
    return resolved.join(' / ');
  }

  hasClubCrest(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): boolean {
    if (side === 'HOME') {
      return Boolean(slot.homeTeamId || slot.homeLogoUrl || slot.homeShield || slot.homeAssetId);
    }
    return Boolean(slot.awayTeamId || slot.awayLogoUrl || slot.awayShield || slot.awayAssetId);
  }

  sidePlayerImageUrls(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): string[] {
    const ids = side === 'HOME' ? slot.homePlayerIds : slot.awayPlayerIds;
    if (!ids?.length) return [];
    const provided = (side === 'HOME' ? slot.homePlayerImageUrls : slot.awayPlayerImageUrls) ?? [];
    const playersMap = new Map(this.allPlayers().map((p) => [p.id, p.imageUrl]));
    return ids.map((id, idx) => provided[idx] || playersMap.get(id) || '');
  }

  crestInputForSide(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): any {
    if (side === 'HOME') {
      return {
        teamId: slot.homeTeamId,
        assetId: slot.homeAssetId,
        logoUrl: slot.homeLogoUrl,
        shield: slot.homeShield,
      };
    }
    return {
      teamId: slot.awayTeamId,
      assetId: slot.awayAssetId,
      logoUrl: slot.awayLogoUrl,
      shield: slot.awayShield,
    };
  }

  slotLiveMatch(slot: CupBracketSlotViewDto): CupBracketMatchDto | null {
    return slot.matches?.find((m) => !m.finished) ?? null;
  }

  isPrimarySlotAction(slot: CupBracketSlotViewDto): boolean {
    if (this.slotLiveMatch(slot)) return true;
    const nf = this.nextFixture();
    return Boolean(nf && nf.phase === 'KNOCKOUT' && nf.slotId === slot.slotId);
  }

  canPlaySlotMatch(slot: CupBracketSlotViewDto): boolean {
    if (!this.canManageBracket()) return false;
    const drawStatus = this.season()?.cupConfig?.drawStatus;
    if (drawStatus === 'PENDING' || drawStatus === 'IN_PROGRESS') return false;
    if (slot.homeBye || slot.awayBye || slot.walkover) return false;
    if (!slot.homeEntryId || !slot.awayEntryId) return false;
    if (this.slotLiveMatch(slot)) return true;
    if (slot.tieResolved) return false;
    if (slot.twoLegged && slot.matches.length >= 2) return false;
    if (!slot.twoLegged && slot.matches.length >= 1) return false;
    if (this.isClubTeamsMode()) {
      const nf = this.nextFixture();
      if (!nf || nf.phase !== 'KNOCKOUT' || nf.slotId !== slot.slotId) {
        return false;
      }
    }
    return true;
  }

  playButtonLabel(slot: CupBracketSlotViewDto): string {
    const live = this.slotLiveMatch(slot);
    if (live) {
      return slot.twoLegged
        ? this.i18n.pick(
          live.legNumber === 2 ? 'Edytuj rewanż' : 'Edytuj 1. mecz',
          live.legNumber === 2 ? 'Edit 2nd leg' : 'Edit 1st leg',
        )
        : this.i18n.pick('Edytuj', 'Edit');
    }
    if (slot.twoLegged) {
      return slot.matches.length === 0
        ? this.i18n.pick('1. mecz', '1st leg')
        : this.i18n.pick('Rewanż', '2nd leg');
    }
    return this.i18n.pick('Zagraj', 'Play');
  }

  onPlaySlot(slot: CupBracketSlotViewDto): void {
    if (this.isPreviewActive()) return;
    const live = this.slotLiveMatch(slot);
    const legNumber: 1 | 2 = live
      ? live.legNumber === 2
        ? 2
        : 1
      : slot.twoLegged && slot.matches.length >= 1
        ? 2
        : 1;

    this.playSlotMatchOut.emit({
      stage: slot.round,
      tieId: slot.tieId || slot.slotId,
      cupStage: slot.round,
      cupTieId: slot.tieId || slot.slotId,
      legNumber,
      twoLegged: slot.twoLegged,
      existingMatchId: live?.matchId ?? null,
      slot,
    });
  }

  matchGoalsForSlotSide(
    slot: CupBracketSlotViewDto,
    match: CupBracketMatchDto,
    side: 'HOME' | 'AWAY',
  ): number {
    const targetEntryId = side === 'HOME' ? slot.homeEntryId : slot.awayEntryId;
    if (targetEntryId && match.homeEntryId && match.awayEntryId) {
      if (match.homeEntryId === targetEntryId) return match.homeGoals;
      if (match.awayEntryId === targetEntryId) return match.awayGoals;
    }
    const targetTeamId = side === 'HOME' ? slot.homeTeamId : slot.awayTeamId;
    if (targetTeamId && match.homeTeamId && match.awayTeamId) {
      if (match.homeTeamId === targetTeamId) return match.homeGoals;
      if (match.awayTeamId === targetTeamId) return match.awayGoals;
    }
    const secondLeg = match.legNumber === 2;
    const matchHomeIsSlotHome = !secondLeg;
    if (side === 'HOME') {
      return matchHomeIsSlotHome ? match.homeGoals : match.awayGoals;
    }
    return matchHomeIsSlotHome ? match.awayGoals : match.homeGoals;
  }

  matchPenaltiesDisplay(slot: CupBracketSlotViewDto, match: CupBracketMatchDto): string | null {
    if (match.penaltyHomeGoals == null || match.penaltyAwayGoals == null) return null;
    const hPk = this.matchPenaltiesForSlotSide(slot, match, 'HOME');
    const aPk = this.matchPenaltiesForSlotSide(slot, match, 'AWAY');
    if (hPk == null || aPk == null) return null;
    return `${hPk}:${aPk}`;
  }

  private matchPenaltiesForSlotSide(
    slot: CupBracketSlotViewDto,
    match: CupBracketMatchDto,
    side: 'HOME' | 'AWAY',
  ): number | null {
    if (match.penaltyHomeGoals == null || match.penaltyAwayGoals == null) return null;
    const targetEntryId = side === 'HOME' ? slot.homeEntryId : slot.awayEntryId;
    if (targetEntryId && match.homeEntryId && match.awayEntryId) {
      if (match.homeEntryId === targetEntryId) return match.penaltyHomeGoals;
      if (match.awayEntryId === targetEntryId) return match.penaltyAwayGoals;
    }
    const secondLeg = match.legNumber === 2;
    const matchHomeIsSlotHome = !secondLeg;
    if (side === 'HOME') {
      return matchHomeIsSlotHome ? match.penaltyHomeGoals : match.penaltyAwayGoals;
    }
    return matchHomeIsSlotHome ? match.penaltyAwayGoals : match.penaltyHomeGoals;
  }

  latestPenaltyBadge(slot: CupBracketSlotViewDto): string | null {
    for (let i = slot.matches.length - 1; i >= 0; i--) {
      const display = this.matchPenaltiesDisplay(slot, slot.matches[i]);
      if (display) return display;
    }
    return null;
  }

  // ---- Walkover ----

  canOpenWalkover(slot: CupBracketSlotViewDto): boolean {
    if (!this.canManageBracket()) return false;
    const drawStatus = this.season()?.cupConfig?.drawStatus;
    if (drawStatus === 'PENDING' || drawStatus === 'IN_PROGRESS') return false;
    if (slot.homeBye || slot.awayBye) return false;
    if (slot.tieResolved && !slot.walkover) return false;
    if (this.slotLiveMatch(slot)) return false;
    return Boolean((slot.homeEntryId && slot.awayEntryId) || slot.walkover);
  }

  openWalkoverModal(slot: CupBracketSlotViewDto): void {
    if (this.isPreviewActive()) return;
    this.walkoverSlot.set(slot);
    if (slot.winnerSide === 'AWAY' || (!slot.homeEntryId && slot.awayEntryId)) {
      this.walkoverWinnerSide.set('AWAY');
    } else {
      this.walkoverWinnerSide.set('HOME');
    }
    this.walkoverReason.set(this.normalizeWalkoverReason(slot.walkoverReason));
    this.walkoverNote.set(slot.walkoverNote || '');
  }

  closeWalkoverModal(): void {
    this.walkoverSlot.set(null);
    this.walkoverReason.set('WALKOVER');
    this.walkoverNote.set('');
  }

  normalizeWalkoverReason(raw?: string | null): CupWalkoverReason {
    const upper = (raw || '').toUpperCase();
    if (upper === 'RESIGNATION' || upper === 'DISQUALIFICATION') return upper;
    return 'WALKOVER';
  }

  formatWalkoverReason(raw?: string | null): string {
    switch (this.normalizeWalkoverReason(raw)) {
      case 'RESIGNATION':
        return this.i18n.pick('Rezygnacja', 'Resignation');
      case 'DISQUALIFICATION':
        return this.i18n.pick('Wyrzucenie', 'Disqualified');
      default:
        return this.i18n.pick('Walkower', 'Walkover');
    }
  }

  canUndoSlotWalkover(slot: CupBracketSlotViewDto): boolean {
    if (!slot.walkover || slot.playedSeq == null) return false;
    const maxSeq = this.maxPlayedSeq();
    return maxSeq > 0 && slot.playedSeq === maxSeq;
  }

  submitWalkover(clearExisting = false): void {
    const slot = this.walkoverSlot();
    if (!slot || this.submittingAction()) return;
    if (clearExisting && !this.canUndoSlotWalkover(slot)) {
      this.toast.show(
        this.i18n.pick('Cofnąć można tylko ostatni mecz.', 'Only the last played match can be undone.'),
        'error',
      );
      return;
    }
    this.submittingAction.set(true);

    const request$ = clearExisting
      ? this.seasonService.undoCupWalkover(this.seasonId(), slot.slotId)
      : this.seasonService.awardCupWalkover(this.seasonId(), slot.slotId, {
        winnerSide: this.walkoverWinnerSide(),
        reason: this.walkoverReason(),
        note: this.walkoverNote().trim() || null,
        clearExisting: false,
      });

    request$.subscribe({
      next: (res) => {
        this.fetchedBracket.set(res);
        this.submittingAction.set(false);
        this.closeWalkoverModal();
        this.bracketChangedOut.emit();
        this.toast.show(
          clearExisting
            ? this.i18n.pick('Cofnięto walkower.', 'Walkover cleared.')
            : this.i18n.pick('Zapisano walkower / awans ręczny.', 'Walkover saved.'),
        );
      },
      error: (err) => {
        this.submittingAction.set(false);
        this.toast.show(
          err?.error?.message ||
          this.i18n.pick('Nie udało się zapisać walkowera.', 'Failed to save walkover.'),
          'error',
        );
      },
    });
  }

  // ---- Zamiana par w locie ----

  isSwapSelected(slotId: string, side: 'HOME' | 'AWAY'): boolean {
    const src = this.swapSource();
    return Boolean(src && src.slotId === slotId && src.side === side);
  }

  onSwapClick(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): void {
    if (!this.canManageBracket() || this.submittingAction()) return;
    const current = this.swapSource();
    const label = this.sideDisplayName(slot, side);

    if (!current) {
      this.swapSource.set({ slotId: slot.slotId, side, label });
      return;
    }

    if (current.slotId === slot.slotId && current.side === side) {
      this.swapSource.set(null);
      return;
    }

    this.submittingAction.set(true);
    this.seasonService
      .swapCupBracketSlots(this.seasonId(), {
        sourceSlotId: current.slotId,
        sourceSide: current.side,
        targetSlotId: slot.slotId,
        targetSide: side,
      })
      .subscribe({
        next: (res) => {
          this.fetchedBracket.set(res);
          this.submittingAction.set(false);
          this.swapSource.set(null);
          this.bracketChangedOut.emit();
          this.toast.show(
            this.i18n.pick('Zamieniono miejsca w drabince.', 'Bracket slots swapped.'),
          );
        },
        error: (err) => {
          this.submittingAction.set(false);
          this.swapSource.set(null);
          this.toast.show(
            err?.error?.message ||
            this.i18n.pick('Nie można zamienić tych slotów.', 'Cannot swap these slots.'),
            'error',
          );
        },
      });
  }

  // ---- Losowanie i ręczne parowanie 1. rundy ----

  randomizeFirstRoundPairs(): void {
    if (!this.canConfigureFirstRoundPairing() || this.submittingAction()) return;
    const first = this.firstRound();
    const participants = [...this.firstRoundParticipants()];
    if (!first || participants.length < 2) return;

    for (let i = participants.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [participants[i], participants[j]] = [participants[j], participants[i]];
    }

    const pairCount = first.slots.length;
    const slotSize = pairCount * 2;
    const pairOrder = this.buildSeededPairIndices(pairCount);
    const pairs = pairOrder.map((i) => {
      const home = participants[i]?.entryId ?? this.BYE_VALUE;
      const awayIdx = slotSize - 1 - i;
      const away = awayIdx < participants.length && awayIdx !== i ? participants[awayIdx].entryId : this.BYE_VALUE;
      return { home, away };
    });

    this.submitFirstRoundPairs(first.round, pairs, true);
  }

  openManualPairingEditor(): void {
    const first = this.firstRound();
    if (!first) return;
    const sorted = [...first.slots].sort((a, b) => a.slotIndex - b.slotIndex);
    this.manualPairs.set(
      sorted.map((s) => ({
        home: s.homeBye ? this.BYE_VALUE : (s.homeEntryId || ''),
        away: s.awayBye ? this.BYE_VALUE : (s.awayEntryId || ''),
      })),
    );
    this.showManualPairingEditor.set(true);
  }

  closeManualPairingEditor(): void {
    this.showManualPairingEditor.set(false);
  }

  updateManualPairSlot(pairIndex: number, side: 'home' | 'away', value: string): void {
    this.manualPairs.update((list) =>
      list.map((p, idx) => (idx === pairIndex ? { ...p, [side]: value } : p)),
    );
  }

  saveManualFirstRoundPairs(): void {
    const first = this.firstRound();
    const validation = this.manualPairingValidation();
    if (!first || !validation.valid || this.submittingAction()) return;
    this.submitFirstRoundPairs(first.round, this.manualPairs(), false);
  }

  private submitFirstRoundPairs(
    round: string,
    pairs: { home: string; away: string }[],
    isRandom: boolean,
  ): void {
    const byId = new Map(this.firstRoundParticipants().map((p) => [p.entryId, p]));
    const slots: CupBracketSlot[] = pairs.map((p, idx) => {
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
        walkover: false,
      };
    });

    this.submittingAction.set(true);
    this.seasonService
      .generateCupBracketView(this.seasonId(), { slots, overwriteExisting: true })
      .subscribe({
        next: (res) => {
          this.fetchedBracket.set(res);
          this.submittingAction.set(false);
          this.showManualPairingEditor.set(false);
          this.bracketChangedOut.emit();
          this.toast.show(
            isRandom
              ? this.i18n.pick('Wylosowano nowe pary 1. rundy.', 'First-round pairs drawn.')
              : this.i18n.pick('Zapisano ręczne pary 1. rundy.', 'Manual first-round pairs saved.'),
          );
        },
        error: (err) => {
          this.submittingAction.set(false);
          this.toast.show(
            err?.error?.message ||
            this.i18n.pick('Nie udało się zapisać par 1. rundy.', 'Failed to save 1st-round pairs.'),
            'error',
          );
        },
      });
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
}
