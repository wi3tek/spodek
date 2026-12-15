package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.CupStandingsDtos.*;
import pl.backend.spodek.dto.RestDtos.CupBracketSlotDto;
import pl.backend.spodek.dto.TeamShieldDto;
import pl.backend.spodek.event.LiveEventPublisher;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.InputSanitizer;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class CupStandingsService {

    private static final Set<String> KNOCKOUT_STAGES = Set.of(
            "PLAYOFF_32", "PLAYOFF_16", "PLAYOFF_8", "PLAYOFF_4",
            "ROUND_OF_32", "ROUND_OF_16", "QUARTER_FINAL", "SEMI_FINAL",
            "THIRD_PLACE", "FINAL"
    );

    private final MatchRepository matchRepository;
    private final SeasonRepository seasonRepository;
    private final AdminService adminService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final LiveEventPublisher liveEventPublisher;
    private final CupBracketService cupBracketService;

    public CupStandingsResponse computeStandings(
            String seasonId,
            String overrideTieBreaker,
            String overrideCrossGroupMethod
    ) {
        Season season = seasonRepository.findById(seasonId)
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu/pucharu: " + seasonId));
        return computeStandings(season, overrideTieBreaker, overrideCrossGroupMethod);
    }

    public CupStandingsResponse computeStandings(
            Season season,
            String overrideTieBreaker,
            String overrideCrossGroupMethod
    ) {
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }

        Season.CupConfig cfg = season.getCupConfig();
        String stageStructure = cfg.getStageStructure() != null
                ? cfg.getStageStructure()
                : Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET;
        int knockoutTargetSize = normalizeKnockoutTargetSize(cfg.getKnockoutTargetSize());
        String tieBreaker = resolveTieBreaker(overrideTieBreaker, cfg.getGroupTieBreaker());
        String crossGroupMethod = resolveCrossGroupMethod(overrideCrossGroupMethod, cfg.getCrossGroupRankingMethod());
        String bracketMode = cfg.getBracketMode() != null
                ? cfg.getBracketMode()
                : Season.CupConfig.BRACKET_MODE_CLUB_TEAMS;
        String bracketPairingMethod = Season.CupConfig.BRACKET_PAIRING_RANDOM.equalsIgnoreCase(cfg.getBracketPairingMethod())
                ? Season.CupConfig.BRACKET_PAIRING_RANDOM
                : Season.CupConfig.BRACKET_PAIRING_CLASSIC;

        boolean hasExistingBracket = cfg.getCupBracketSlots() != null && !cfg.getCupBracketSlots().isEmpty();

        List<Match> finishedStageMatches = matchRepository.findBySeasonIdAndFinished(season.getId(), true).stream()
                .filter(m -> !isKnockoutStage(m.getCupStage()))
                .toList();

        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(season.getLeagueId());

        if (Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(stageStructure)) {
            return computeSwissResponse(
                    season.getId(),
                    cfg,
                    knockoutTargetSize,
                    tieBreaker,
                    crossGroupMethod,
                    bracketMode,
                    bracketPairingMethod,
                    hasExistingBracket,
                    finishedStageMatches,
                    teamsMap,
                    leagueAliases
            );
        }

        if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stageStructure)) {
            List<CupBracketSlotDto> bracketSlots = buildBracketOnlySuggestedSlots(
                    cfg.getEntries(), knockoutTargetSize, bracketMode, bracketPairingMethod, teamsMap, leagueAliases);
            return new CupStandingsResponse(
                    season.getId(),
                    stageStructure,
                    knockoutTargetSize,
                    tieBreaker,
                    crossGroupMethod,
                    0,
                    0,
                    hasExistingBracket,
                    List.of(),
                    null,
                    List.of(),
                    bracketSlots,
                    false,
                    List.of(),
                    List.of()
            );
        }

        return computeGroupsResponse(
                season.getId(),
                cfg,
                knockoutTargetSize,
                tieBreaker,
                crossGroupMethod,
                bracketMode,
                bracketPairingMethod,
                hasExistingBracket,
                finishedStageMatches,
                teamsMap,
                leagueAliases
        );
    }

    public record CupBracketPlan(
            CupStandingsResponse standings,
            List<Season.CupBracketSlot> slots,
            boolean requiresTieResolution,
            List<CupTiedEntryDto> tiedEntries
    ) {}

    /**
     * Czysta metoda (bez zapisu i mutacji sezonu) wyliczająca pełny plan drabinki
     * na podstawie aktualnych tabel — używana zarówno do projekcji, jak i do faktycznego generowania.
     */
    public CupBracketPlan computeBracketPlan(Season season) {
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }
        Season.CupConfig cfg = season.getCupConfig();
        CupStandingsResponse standings = computeStandings(season, null, null);
        List<CupBracketSlotDto> suggestedSlots = standings.suggestedSlots();
        if (suggestedSlots == null || suggestedSlots.isEmpty()) {
            return new CupBracketPlan(
                    standings,
                    List.of(),
                    standings.requiresTieResolution(),
                    standings.tiedEntries() != null ? standings.tiedEntries() : List.of()
            );
        }
        List<Season.CupBracketSlot> normalizedSlots = new ArrayList<>(suggestedSlots.size());
        for (int i = 0; i < suggestedSlots.size(); i++) {
            normalizedSlots.add(normalizeBracketSlot(suggestedSlots.get(i), i));
        }
        List<Season.CupBracketSlot> fullTreeSlots = cupBracketService.buildBracketTree(cfg, normalizedSlots);
        return new CupBracketPlan(
                standings,
                fullTreeSlots,
                standings.requiresTieResolution(),
                standings.tiedEntries() != null ? standings.tiedEntries() : List.of()
        );
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
    public Season generateBracket(String seasonId, GenerateCupBracketRequest request) {
        Season season = seasonRepository.findById(seasonId)
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu/pucharu: " + seasonId));
        if (!season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }

        Season.CupConfig cfg = season.getCupConfig();
        if (!cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie pucharu nie zostało jeszcze zakończone.");
        }
        if (!isGroupStageComplete(seasonId, cfg)) {
            throw new IllegalStateException("Nie można przejść do drabinki przed zakończeniem wszystkich meczów fazy grupowej.");
        }
        boolean hasExisting = cfg.getCupBracketSlots() != null && !cfg.getCupBracketSlots().isEmpty();
        boolean overwrite = request != null && request.overwriteExisting();
        if (hasExisting && !overwrite) {
            throw new IllegalStateException("Drabinka pucharowa została już wygenerowana. Potwierdź nadpisanie.");
        }
        if (hasExisting) {
            boolean hasKnockoutActivity = cfg.getCupBracketSlots().stream()
                    .anyMatch(s -> s != null && (s.isWalkover() || s.getPlayedSeq() != null));
            if (!hasKnockoutActivity) {
                hasKnockoutActivity = matchRepository.findBySeasonId(seasonId).stream()
                        .anyMatch(m -> (m.getCupTieId() != null && !m.getCupTieId().isBlank())
                                || CupBracketService.isKnockoutRound(m.getCupStage()));
            }
            if (hasKnockoutActivity) {
                throw new IllegalStateException("Nie można zmienić par drabinki po rozpoczęciu lub rozegraniu pierwszego meczu fazy pucharowej.");
            }
        }

        if (request != null && request.slots() != null && !request.slots().isEmpty()) {
            cfg.setTieResolutionRequired(false);
            return saveGeneratedBracket(season, cfg, request.slots());
        }

        CupBracketPlan plan = computeBracketPlan(season);
        if (plan.requiresTieResolution()) {
            cfg.setTieResolutionRequired(true);
            Season saved = seasonRepository.save(season);
            if (saved.getLeagueId() != null) {
                liveEventPublisher.publishEvent(saved.getId(), saved.getLeagueId());
            }
            log.info("⚠️ Nierozstrzygnięty remis na granicy awansu dla pucharu {} ({} wpisów)",
                    seasonId, plan.tiedEntries().size());
            return saved;
        }

        cfg.setTieResolutionRequired(false);
        return saveGeneratedBracketFromPlan(season, cfg, plan);
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
    public Season resolveTieAndGenerateBracket(String seasonId, ResolveCupTieRequest request) {
        if (request == null || request.entryIds() == null || request.entryIds().isEmpty()) {
            throw new IllegalArgumentException("Podaj kolejność remisujących uczestników.");
        }
        Season season = seasonRepository.findById(seasonId)
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu/pucharu: " + seasonId));
        if (!season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }

        Season.CupConfig cfg = season.getCupConfig();
        if (!cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie pucharu nie zostało jeszcze zakończone.");
        }
        if (!isGroupStageComplete(seasonId, cfg)) {
            throw new IllegalStateException("Rozstrzyganie remisów jest dostępne dopiero po zakończeniu wszystkich meczów fazy grupowej.");
        }
        boolean hasExisting = cfg.getCupBracketSlots() != null && !cfg.getCupBracketSlots().isEmpty();
        if (hasExisting && !request.overwriteExisting()) {
            throw new IllegalStateException("Drabinka pucharowa została już wygenerowana. Potwierdź nadpisanie.");
        }

        CupBracketPlan currentPlan = computeBracketPlan(season);
        if (!currentPlan.requiresTieResolution() || currentPlan.tiedEntries().isEmpty()) {
            cfg.setTieResolutionRequired(false);
            return saveGeneratedBracketFromPlan(season, cfg, currentPlan);
        }

        if (cfg.getManualTieResolutions() == null) {
            cfg.setManualTieResolutions(new LinkedHashMap<>());
        }

        List<String> requestedOrder = request.entryIds().stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .distinct()
                .toList();

        Map<String, List<CupTiedEntryDto>> byContext = new LinkedHashMap<>();
        for (CupTiedEntryDto te : currentPlan.tiedEntries()) {
            byContext.computeIfAbsent(te.tieContext(), k -> new ArrayList<>()).add(te);
        }

        for (Map.Entry<String, List<CupTiedEntryDto>> entry : byContext.entrySet()) {
            Set<String> contextIds = entry.getValue().stream()
                    .map(CupTiedEntryDto::entryId)
                    .collect(Collectors.toSet());
            List<String> orderedForContext = new ArrayList<>();
            for (String id : requestedOrder) {
                if (contextIds.contains(id)) {
                    orderedForContext.add(id);
                }
            }
            if (!orderedForContext.isEmpty()) {
                cfg.getManualTieResolutions().put(entry.getKey(), orderedForContext);
            }
        }

        CupBracketPlan updatedPlan = computeBracketPlan(season);
        if (updatedPlan.requiresTieResolution()) {
            cfg.setTieResolutionRequired(true);
            Season saved = seasonRepository.save(season);
            if (saved.getLeagueId() != null) {
                liveEventPublisher.publishEvent(saved.getId(), saved.getLeagueId());
            }
            log.info("⚠️ Po częściowym rozstrzygnięciu nadal pozostaje remis do rozwiązania w pucharze {}", seasonId);
            return saved;
        }

        cfg.setTieResolutionRequired(false);
        return saveGeneratedBracketFromPlan(season, cfg, updatedPlan);
    }

    private Season saveGeneratedBracketFromPlan(
            Season season,
            Season.CupConfig cfg,
            CupBracketPlan plan
    ) {
        List<CupBracketSlotDto> candidateSlots = plan.standings() != null ? plan.standings().suggestedSlots() : List.of();
        if (candidateSlots == null || candidateSlots.isEmpty() || plan.slots() == null || plan.slots().isEmpty()) {
            throw new IllegalStateException("Brak uczestników do wygenerowania par drabinki.");
        }
        validateBracketSlots(candidateSlots);
        cfg.setCupBracketSlots(new ArrayList<>(plan.slots()));
        Season saved = seasonRepository.save(season);
        if (saved.getLeagueId() != null) {
            liveEventPublisher.publishEvent(saved.getId(), saved.getLeagueId());
        }
        log.info("🏆 Wygenerowano {} slotów drabinki dla pucharu {}", plan.slots().size(), season.getId());
        return saved;
    }

    private Season saveGeneratedBracket(
            Season season,
            Season.CupConfig cfg,
            List<CupBracketSlotDto> candidateSlots
    ) {
        if (candidateSlots == null || candidateSlots.isEmpty()) {
            throw new IllegalStateException("Brak uczestników do wygenerowania par drabinki.");
        }

        validateBracketSlots(candidateSlots);

        Map<String, Season.CupEntry> entryById = new LinkedHashMap<>();
        if (cfg.getEntries() != null) {
            for (Season.CupEntry e : cfg.getEntries()) {
                if (e != null && e.getEntryId() != null && !e.getEntryId().isBlank()) {
                    entryById.put(e.getEntryId(), e);
                }
            }
        }
        if (cfg.getCupGroups() != null) {
            for (Season.CupGroupConfig g : cfg.getCupGroups()) {
                if (g != null && g.getEntries() != null) {
                    for (Season.CupEntry e : g.getEntries()) {
                        if (e != null && e.getEntryId() != null && !e.getEntryId().isBlank()) {
                            entryById.putIfAbsent(e.getEntryId(), e);
                        }
                    }
                }
            }
        }
        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = season.getLeagueId() != null
                ? leagueTeamAliasService.getAliasMap(season.getLeagueId())
                : Map.of();

        List<Season.CupBracketSlot> normalizedSlots = new ArrayList<>();
        for (int i = 0; i < candidateSlots.size(); i++) {
            CupBracketSlotDto dto = candidateSlots.get(i);
            Season.CupBracketSlot slot = normalizeBracketSlot(dto, i);
            hydrateSlotSideFromEntries(slot, true, entryById, teamsMap, leagueAliases);
            hydrateSlotSideFromEntries(slot, false, entryById, teamsMap, leagueAliases);
            if ((slot.getWinnerEntryId() == null || slot.getWinnerEntryId().isBlank())) {
                if (slot.isAwayBye() && slot.getHomeEntryId() != null) {
                    slot.setWinnerEntryId(slot.getHomeEntryId());
                } else if (slot.isHomeBye() && slot.getAwayEntryId() != null) {
                    slot.setWinnerEntryId(slot.getAwayEntryId());
                }
            }
            normalizedSlots.add(slot);
        }

        List<Season.CupBracketSlot> fullTreeSlots = cupBracketService.initializeBracketTree(cfg, normalizedSlots);
        Season saved = seasonRepository.save(season);
        if (saved.getLeagueId() != null) {
            liveEventPublisher.publishEvent(saved.getId(), saved.getLeagueId());
        }
        log.info("🏆 Wygenerowano {} slotów drabinki dla pucharu {}", fullTreeSlots.size(), season.getId());
        return saved;
    }

    private CupStandingsResponse computeSwissResponse(
            String seasonId,
            Season.CupConfig cfg,
            int knockoutTargetSize,
            String tieBreaker,
            String crossGroupMethod,
            String bracketMode,
            String bracketPairingMethod,
            boolean hasExistingBracket,
            List<Match> finishedStageMatches,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        List<Season.CupEntry> swissEntries = resolveSwissEntries(cfg);
        List<Match> swissMatches = new ArrayList<>(finishedStageMatches.stream()
                .filter(m -> matchesBelongToPool(m, swissEntries, "SWISS", bracketMode))
                .toList());
        if (cfg.getCupGroups() != null && !cfg.getCupGroups().isEmpty() && cfg.getGroupFixtures() != null) {
            swissMatches.addAll(buildSyntheticWalkoverMatches(cfg.getCupGroups().getFirst(), cfg.getGroupFixtures()));
        }

        List<String> manualSwissOrder = cfg.getManualTieResolutions() != null
                ? cfg.getManualTieResolutions().get("SWISS")
                : null;
        RankedPoolResult rankedResult = rankEntries(
                swissEntries, swissMatches, bracketMode, tieBreaker, teamsMap, leagueAliases, manualSwissOrder);
        List<EntryAccumulator> ranked = rankedResult.ranked;

        int directLimit = Math.max(1, knockoutTargetSize / 2);
        int playoffLimit = directLimit + knockoutTargetSize;
        if (ranked.size() <= directLimit) {
            directLimit = ranked.size();
            playoffLimit = ranked.size();
        }

        List<CupStandingRowDto> swissRows = new ArrayList<>(ranked.size());
        for (int i = 0; i < ranked.size(); i++) {
            int pos = i + 1;
            String zone;
            String qualStatus;
            boolean qualified;
            if (pos <= directLimit) {
                zone = "DIRECT_KNOCKOUT";
                qualStatus = "DIRECT";
                qualified = true;
            } else if (pos <= playoffLimit) {
                zone = "PLAYOFF";
                qualStatus = "PLAYOFF";
                qualified = true;
            } else {
                zone = "ELIMINATED";
                qualStatus = "ELIMINATED";
                qualified = false;
            }
            swissRows.add(ranked.get(i).toRowDto(pos, qualStatus, zone, qualified, adminService.getPlayersMap()));
        }

        List<CupTiedEntryDto> tiedEntries = new ArrayList<>();
        for (TiedCluster tc : rankedResult.unresolvedTies) {
            if (tc.startPos <= playoffLimit) {
                int cutoff = tc.startPos <= directLimit ? directLimit : playoffLimit;
                if (isPartiallyResolvedByWinners(tc.entries, manualSwissOrder, tc.startPos, tc.endPos, cutoff)) {
                    continue;
                }
                String label = "Faza ligowa Swiss (poz. " + tc.startPos + "–" + tc.endPos + ")";
                for (EntryAccumulator acc : tc.entries) {
                    tiedEntries.add(toTiedEntryDto(acc, "SWISS", "Faza ligowa Swiss", "SWISS", label, tc.startPos, tc.endPos, cutoff));
                }
            }
        }

        List<CupBracketSlotDto> suggestedSlots = buildSwissSuggestedSlots(
                swissRows, knockoutTargetSize, directLimit, playoffLimit, bracketPairingMethod);

        return new CupStandingsResponse(
                seasonId,
                Season.CupConfig.STAGE_SWISS_PLUS_BRACKET,
                knockoutTargetSize,
                tieBreaker,
                crossGroupMethod,
                directLimit,
                playoffLimit,
                hasExistingBracket,
                List.of(),
                null,
                swissRows,
                suggestedSlots,
                !tiedEntries.isEmpty(),
                tiedEntries,
                tiedEntries
        );
    }

    private CupStandingsResponse computeGroupsResponse(
            String seasonId,
            Season.CupConfig cfg,
            int knockoutTargetSize,
            String tieBreaker,
            String crossGroupMethod,
            String bracketMode,
            String bracketPairingMethod,
            boolean hasExistingBracket,
            List<Match> finishedStageMatches,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        List<Season.CupGroupConfig> groupConfigs = cfg.getCupGroups() != null ? cfg.getCupGroups() : List.of();
        Map<String, List<String>> manualResolutions = cfg.getManualTieResolutions() != null
                ? cfg.getManualTieResolutions()
                : Map.of();
        List<GroupComputation> groupComputations = new ArrayList<>();

        List<Season.CupGroupFixture> allGroupFixtures = cfg.getGroupFixtures() != null ? cfg.getGroupFixtures() : List.of();
        for (Season.CupGroupConfig group : groupConfigs) {
            List<Season.CupEntry> entries = group.getEntries() != null ? group.getEntries() : List.of();
            List<Match> groupMatches = new ArrayList<>(finishedStageMatches.stream()
                    .filter(m -> matchesBelongToGroup(m, group, bracketMode))
                    .toList());
            groupMatches.addAll(buildSyntheticWalkoverMatches(group, allGroupFixtures));
            List<String> manualGroupOrder = manualResolutions.get("GROUP:" + group.getGroupId());
            RankedPoolResult rankedResult = rankEntries(
                    entries, groupMatches, bracketMode, tieBreaker, teamsMap, leagueAliases, manualGroupOrder);
            groupComputations.add(new GroupComputation(
                    group, entries, groupMatches, rankedResult.ranked, rankedResult.unresolvedTies));
        }

        List<GroupComputation> nonEmptyGroups = groupComputations.stream()
                .filter(g -> !g.ranked.isEmpty())
                .toList();

        int groupCount = nonEmptyGroups.size();
        int directPerGroup = 0;
        int qualifyingCrossSlots = 0;
        Integer targetCrossRank = null;

        if (groupCount == 1) {
            directPerGroup = Math.min(knockoutTargetSize, nonEmptyGroups.get(0).ranked.size());
        } else if (groupCount >= 2) {
            directPerGroup = knockoutTargetSize / groupCount;
            final int effectiveDirectPerGroup = directPerGroup;
            int actualDirectSpots = nonEmptyGroups.stream()
                    .mapToInt(g -> Math.min(effectiveDirectPerGroup, g.ranked.size()))
                    .sum();
            int remainingNeeded = Math.max(0, knockoutTargetSize - actualDirectSpots);
            if (remainingNeeded > 0) {
                final int candidateRank = directPerGroup + 1;
                targetCrossRank = candidateRank;
                long eligibleGroupsCount = nonEmptyGroups.stream()
                        .filter(g -> g.ranked.size() >= candidateRank)
                        .count();
                qualifyingCrossSlots = (int) Math.min(remainingNeeded, eligibleGroupsCount);
                if (qualifyingCrossSlots <= 0) {
                    targetCrossRank = null;
                }
            }
        }

        List<CupTiedEntryDto> tiedEntries = new ArrayList<>();
        boolean hasGroupTieAffectingCrossRank = false;
        for (GroupComputation gc : nonEmptyGroups) {
            int gSize = gc.ranked.size();
            int groupDirect = groupCount == 1
                    ? Math.min(knockoutTargetSize, gSize)
                    : Math.min(directPerGroup, gSize);
            int qualifyingBoundary = (targetCrossRank != null && gSize >= targetCrossRank)
                    ? targetCrossRank
                    : groupDirect;
            if (qualifyingBoundary <= 0) {
                continue;
            }
            String tieContext = "GROUP:" + gc.group.getGroupId();
            List<String> manualGroupOrder = manualResolutions.get(tieContext);

            for (TiedCluster tc : gc.unresolvedTies) {
                if (tc.startPos <= qualifyingBoundary) {
                    int cutoff = (tc.startPos <= groupDirect && tc.endPos > groupDirect && targetCrossRank != null)
                            ? groupDirect
                            : qualifyingBoundary;
                    if (isPartiallyResolvedByWinners(tc.entries, manualGroupOrder, tc.startPos, tc.endPos, cutoff)) {
                        continue;
                    }
                    if (targetCrossRank != null && tc.startPos <= targetCrossRank && tc.endPos >= targetCrossRank) {
                        hasGroupTieAffectingCrossRank = true;
                    }
                    String gName = gc.group.getName() != null ? gc.group.getName() : ("Grupa " + gc.group.getGroupId());
                    String label = gName + " (poz. " + tc.startPos + "–" + tc.endPos + ")";
                    for (EntryAccumulator acc : tc.entries) {
                        tiedEntries.add(toTiedEntryDto(
                                acc,
                                gc.group.getGroupId(),
                                gName,
                                tieContext,
                                label,
                                tc.startPos,
                                tc.endPos,
                                cutoff
                        ));
                    }
                }
            }
        }

        Set<String> crossQualifiedEntryIds = new HashSet<>();
        CupCrossGroupRankingDto crossGroupRanking = null;
        if (targetCrossRank != null && qualifyingCrossSlots > 0) {
            List<String> manualCrossOrder = manualResolutions.get("CROSS_GROUP");
            CrossGroupBuildResult crossResult = buildCrossGroupRanking(
                    nonEmptyGroups,
                    targetCrossRank,
                    qualifyingCrossSlots,
                    crossGroupMethod,
                    bracketMode,
                    manualCrossOrder
            );
            crossGroupRanking = crossResult.rankingDto;
            for (CupCrossGroupRowDto row : crossGroupRanking.entries()) {
                if (row.qualified()) {
                    crossQualifiedEntryIds.add(row.entryId());
                }
            }
            if (!hasGroupTieAffectingCrossRank) {
                for (CrossGroupTiedCluster tc : crossResult.unresolvedTies) {
                    if (tc.startPos <= qualifyingCrossSlots) {
                        List<EntryAccumulator> accs = tc.candidates.stream().map(c -> c.acc).toList();
                        if (isPartiallyResolvedByWinners(accs, manualCrossOrder, tc.startPos, tc.endPos, qualifyingCrossSlots)) {
                            continue;
                        }
                        String label = "Najlepsze " + targetCrossRank + ". miejsca (poz. " + tc.startPos + "–" + tc.endPos + ")";
                        for (CrossGroupCandidate c : tc.candidates) {
                            tiedEntries.add(toTiedEntryDto(
                                    c.acc,
                                    c.groupId,
                                    c.groupName,
                                    "CROSS_GROUP",
                                    label,
                                    tc.startPos,
                                    tc.endPos,
                                    qualifyingCrossSlots
                            ));
                        }
                    }
                }
            }
        }

        List<CupGroupStandingsDto> groupDtos = new ArrayList<>();
        List<SeededQualifier> directWinners = new ArrayList<>();
        List<SeededQualifier> directOther = new ArrayList<>();
        List<SeededQualifier> crossQualifiers = new ArrayList<>();

        for (GroupComputation gc : groupComputations) {
            int gSize = gc.ranked.size();
            int groupDirect = groupCount == 1
                    ? Math.min(knockoutTargetSize, gSize)
                    : Math.min(directPerGroup, gSize);

            List<CupStandingRowDto> rows = new ArrayList<>(gSize);
            for (int i = 0; i < gSize; i++) {
                int pos = i + 1;
                EntryAccumulator acc = gc.ranked.get(i);
                boolean isDirect = pos <= groupDirect;
                boolean isCross = !isDirect && crossQualifiedEntryIds.contains(acc.entry.getEntryId());
                boolean qualified = isDirect || isCross;
                String status = isDirect
                        ? "DIRECT"
                        : (isCross ? "CROSS_GROUP_QUALIFIED" : "ELIMINATED");

                CupStandingRowDto rowDto = acc.toRowDto(pos, status, null, qualified, adminService.getPlayersMap());
                rows.add(rowDto);

                if (isDirect) {
                    SeededQualifier q = new SeededQualifier(gc.group.getGroupId(), pos, rowDto);
                    if (pos == 1) {
                        directWinners.add(q);
                    } else {
                        directOther.add(q);
                    }
                } else if (isCross) {
                    crossQualifiers.add(new SeededQualifier(gc.group.getGroupId(), pos, rowDto));
                }
            }

            groupDtos.add(new CupGroupStandingsDto(
                    gc.group.getGroupId(),
                    gc.group.getName(),
                    gc.group.getMaxSize() != null ? gc.group.getMaxSize() : Math.max(4, gSize),
                    gSize,
                    groupDirect,
                    rows
            ));
        }

        List<String> groupOrder = nonEmptyGroups.stream()
                .map(gc -> gc.group.getGroupId())
                .toList();
        List<CupBracketSlotDto> suggestedSlots = buildGroupStageSuggestedSlots(
                directWinners, directOther, crossQualifiers, crossGroupRanking,
                groupOrder, knockoutTargetSize, bracketPairingMethod);

        boolean groupStageComplete = isGroupStageComplete(seasonId, cfg);
        List<CupTiedEntryDto> exposedTiedEntries = groupStageComplete ? tiedEntries : List.of();
        boolean requiresTie = groupStageComplete && !exposedTiedEntries.isEmpty();

        return new CupStandingsResponse(
                seasonId,
                Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET,
                knockoutTargetSize,
                tieBreaker,
                crossGroupMethod,
                0,
                0,
                hasExistingBracket,
                groupDtos,
                crossGroupRanking,
                List.of(),
                suggestedSlots,
                requiresTie,
                exposedTiedEntries,
                exposedTiedEntries
        );
    }

    public boolean isGroupStageComplete(String seasonId, Season.CupConfig cfg) {
        if (cfg == null) {
            return true;
        }
        String stage = cfg.getStageStructure() != null
                ? cfg.getStageStructure()
                : Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET;
        boolean isGroupOrSwiss = Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stage)
                || Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(stage);
        if (!isGroupOrSwiss) {
            return true;
        }
        List<Season.CupGroupFixture> groupFixtures = cfg.getGroupFixtures();
        if (groupFixtures == null || groupFixtures.isEmpty()) {
            return true;
        }
        boolean anyScheduled = groupFixtures.stream()
                .anyMatch(f -> f != null && Season.CupGroupFixture.STATUS_SCHEDULED.equalsIgnoreCase(f.getStatus()));
        if (anyScheduled) {
            return false;
        }
        List<Match> liveMatches = matchRepository.findBySeasonIdAndFinished(seasonId, false);
        for (Match live : liveMatches) {
            if ((live.getCupFixtureId() != null && !live.getCupFixtureId().isBlank())
                    || "GROUP_STAGE".equalsIgnoreCase(live.getCupStage())) {
                return false;
            }
        }
        return true;
    }

    private CrossGroupBuildResult buildCrossGroupRanking(
            List<GroupComputation> nonEmptyGroups,
            int targetRank,
            int qualifyingSlots,
            String crossGroupMethod,
            String bracketMode,
            List<String> manualCrossOrder
    ) {
        int minGroupSize = nonEmptyGroups.stream()
                .mapToInt(g -> g.ranked.size())
                .min()
                .orElse(0);
        int maxGroupSize = nonEmptyGroups.stream()
                .mapToInt(g -> g.ranked.size())
                .max()
                .orElse(0);
        boolean mixedGroupSizes = minGroupSize > 0 && maxGroupSize > minGroupSize;
        boolean usePpg = Season.CupConfig.CROSS_GROUP_PPG.equalsIgnoreCase(crossGroupMethod);

        List<CrossGroupCandidate> candidates = new ArrayList<>();
        for (GroupComputation gc : nonEmptyGroups) {
            if (gc.ranked.size() < targetRank) {
                continue;
            }
            EntryAccumulator candidateAcc = gc.ranked.get(targetRank - 1);

            if (!usePpg && mixedGroupSizes && gc.ranked.size() > minGroupSize) {
                Set<String> droppedEntryIds = new HashSet<>();
                List<String> droppedNames = new ArrayList<>();
                for (int idx = minGroupSize; idx < gc.ranked.size(); idx++) {
                    EntryAccumulator droppedAcc = gc.ranked.get(idx);
                    droppedEntryIds.add(droppedAcc.entry.getEntryId());
                    droppedNames.add(droppedAcc.displayName);
                }

                List<Match> filteredMatches = gc.matches.stream()
                        .filter(m -> {
                            Season.CupEntry home = resolveEntryForSide(m.getHomeSide(), gc.entries, bracketMode);
                            Season.CupEntry away = resolveEntryForSide(m.getAwaySide(), gc.entries, bracketMode);
                            if (home == null || away == null) return false;
                            return !droppedEntryIds.contains(home.getEntryId())
                                    && !droppedEntryIds.contains(away.getEntryId());
                        })
                        .toList();

                EntryAccumulator recomputed = new EntryAccumulator(
                        candidateAcc.entry,
                        candidateAcc.displayName,
                        candidateAcc.team
                );
                applyMatchesToSingleAccumulator(recomputed, filteredMatches, gc.entries, bracketMode);
                candidates.add(new CrossGroupCandidate(
                        gc.group.getGroupId(),
                        gc.group.getName(),
                        targetRank,
                        recomputed,
                        true,
                        droppedNames
                ));
            } else {
                candidates.add(new CrossGroupCandidate(
                        gc.group.getGroupId(),
                        gc.group.getName(),
                        targetRank,
                        candidateAcc,
                        false,
                        List.of()
                ));
            }
        }

        Comparator<CrossGroupCandidate> sportingComparator = usePpg
                ? Comparator.comparing((CrossGroupCandidate c) -> c.acc.ppgRaw(), Comparator.reverseOrder())
                        .thenComparing(c -> c.acc.gdPerMatchRaw(), Comparator.reverseOrder())
                        .thenComparing(c -> c.acc.gfPerMatchRaw(), Comparator.reverseOrder())
                        .thenComparing(Comparator.comparingInt((CrossGroupCandidate c) -> c.acc.points).reversed())
                        .thenComparing(Comparator.comparingInt((CrossGroupCandidate c) -> c.acc.goalDifference()).reversed())
                        .thenComparing(Comparator.comparingInt((CrossGroupCandidate c) -> c.acc.goalsFor).reversed())
                        .thenComparing(Comparator.comparingInt((CrossGroupCandidate c) -> c.acc.wins).reversed())
                : Comparator.comparingInt((CrossGroupCandidate c) -> c.acc.points).reversed()
                        .thenComparing(Comparator.comparingInt((CrossGroupCandidate c) -> c.acc.goalDifference()).reversed())
                        .thenComparing(Comparator.comparingInt((CrossGroupCandidate c) -> c.acc.goalsFor).reversed())
                        .thenComparing(Comparator.comparingInt((CrossGroupCandidate c) -> c.acc.wins).reversed())
                        .thenComparing(c -> c.acc.ppgRaw(), Comparator.reverseOrder());

        Comparator<CrossGroupCandidate> fallbackComparator = Comparator
                .comparing((CrossGroupCandidate c) -> c.acc.entry.getSeed(), Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(c -> c.acc.displayName, String.CASE_INSENSITIVE_ORDER)
                .thenComparing(c -> c.acc.entry.getEntryId(), String.CASE_INSENSITIVE_ORDER);

        candidates.sort(sportingComparator);

        List<CrossGroupCandidate> ordered = new ArrayList<>(candidates.size());
        List<CrossGroupTiedCluster> unresolvedTies = new ArrayList<>();
        int i = 0;
        while (i < candidates.size()) {
            int j = i + 1;
            while (j < candidates.size() && sportingComparator.compare(candidates.get(i), candidates.get(j)) == 0) {
                j++;
            }
            if (j - i == 1) {
                ordered.add(candidates.get(i));
            } else {
                List<CrossGroupCandidate> cluster = new ArrayList<>(candidates.subList(i, j));
                List<EntryAccumulator> clusterAccs = cluster.stream().map(c -> c.acc).toList();
                if (isFullyOrManuallyOrdered(clusterAccs, manualCrossOrder)) {
                    cluster.sort(manualOrderComparator(c -> c.acc.entry.getEntryId(), manualCrossOrder, fallbackComparator));
                } else {
                    cluster.sort(fallbackComparator);
                    unresolvedTies.add(new CrossGroupTiedCluster(i + 1, j, List.copyOf(cluster)));
                }
                ordered.addAll(cluster);
            }
            i = j;
        }

        Map<String, Player> playersMap = adminService.getPlayersMap();
        List<CupCrossGroupRowDto> rows = new ArrayList<>(ordered.size());
        for (int idx = 0; idx < ordered.size(); idx++) {
            CrossGroupCandidate c = ordered.get(idx);
            boolean qualified = idx < qualifyingSlots;
            Team t = c.acc.team;
            rows.add(new CupCrossGroupRowDto(
                    idx + 1,
                    c.groupId,
                    c.groupName,
                    c.groupRank,
                    c.acc.entry.getEntryId(),
                    c.acc.entry.getTeamId(),
                    t != null ? t.getAssetId() : null,
                    t != null ? t.getLogoUrl() : null,
                    TeamShieldDto.fromTeam(t),
                    c.acc.displayName,
                    c.acc.entry.getPlayerIds() != null ? List.copyOf(c.acc.entry.getPlayerIds()) : List.of(),
                    resolvePlayerImageUrls(c.acc.entry.getPlayerIds(), playersMap),
                    c.acc.entry.getSeed(),
                    c.acc.played,
                    c.acc.wins,
                    c.acc.draws,
                    c.acc.losses,
                    c.acc.goalsFor,
                    c.acc.goalsAgainst,
                    c.acc.goalDifference(),
                    c.acc.points,
                    c.acc.ppg(),
                    c.acc.gdPerMatch(),
                    c.acc.gfPerMatch(),
                    qualified,
                    c.adjustedByDropLast,
                    c.droppedOpponentNames
            ));
        }

        return new CrossGroupBuildResult(
                new CupCrossGroupRankingDto(
                        targetRank,
                        qualifyingSlots,
                        crossGroupMethod,
                        mixedGroupSizes,
                        minGroupSize,
                        rows
                ),
                unresolvedTies
        );
    }

    private RankedPoolResult rankEntries(
            List<Season.CupEntry> entries,
            List<Match> matches,
            String bracketMode,
            String tieBreaker,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases,
            List<String> manualOrder
    ) {
        if (entries == null || entries.isEmpty()) {
            return new RankedPoolResult(List.of(), List.of());
        }

        Map<String, EntryAccumulator> accMap = new LinkedHashMap<>();
        for (Season.CupEntry e : entries) {
            if (e == null || e.getEntryId() == null) continue;
            Team team = e.getTeamId() != null ? teamsMap.get(e.getTeamId()) : null;
            String displayName = team != null
                    ? LeagueTeamAliasService.resolveDisplayName(team, leagueAliases)
                    : (e.getDisplayName() != null && !e.getDisplayName().isBlank() ? e.getDisplayName() : "Uczestnik");
            accMap.put(e.getEntryId(), new EntryAccumulator(e, displayName, team));
        }

        List<PairMatchRecord> pairRecords = new ArrayList<>();
        for (Match m : matches) {
            Season.CupEntry home = resolveEntryForSide(m.getHomeSide(), entries, bracketMode);
            Season.CupEntry away = resolveEntryForSide(m.getAwaySide(), entries, bracketMode);
            if (home == null || away == null || home.getEntryId().equals(away.getEntryId())) {
                continue;
            }
            EntryAccumulator homeAcc = accMap.get(home.getEntryId());
            EntryAccumulator awayAcc = accMap.get(away.getEntryId());
            if (homeAcc == null || awayAcc == null) {
                continue;
            }
            int hg = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
            int ag = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;
            homeAcc.addMatch(hg, ag);
            awayAcc.addMatch(ag, hg);
            pairRecords.add(new PairMatchRecord(home.getEntryId(), away.getEntryId(), hg, ag));
        }

        List<EntryAccumulator> list = new ArrayList<>(accMap.values());
        list.sort(Comparator.comparingInt((EntryAccumulator a) -> a.points).reversed());

        boolean uefaH2hFirst = !Season.CupConfig.TIE_BREAKER_FIFA_GD_FIRST.equalsIgnoreCase(tieBreaker);
        List<EntryAccumulator> resolved = new ArrayList<>(list.size());
        List<TiedCluster> unresolvedTies = new ArrayList<>();

        int i = 0;
        while (i < list.size()) {
            int j = i + 1;
            while (j < list.size() && list.get(j).points == list.get(i).points) {
                j++;
            }
            if (j - i == 1) {
                resolved.add(list.get(i));
            } else {
                List<EntryAccumulator> tiedGroup = new ArrayList<>(list.subList(i, j));
                breakTieGroup(tiedGroup, pairRecords, uefaH2hFirst, i + 1, manualOrder, resolved, unresolvedTies);
            }
            i = j;
        }
        return new RankedPoolResult(resolved, unresolvedTies);
    }

    private void breakTieGroup(
            List<EntryAccumulator> tiedGroup,
            List<PairMatchRecord> allMatches,
            boolean uefaH2hFirst,
            int basePos,
            List<String> manualOrder,
            List<EntryAccumulator> resolvedOut,
            List<TiedCluster> unresolvedOut
    ) {
        if (tiedGroup.size() <= 1) {
            resolvedOut.addAll(tiedGroup);
            return;
        }

        if (uefaH2hFirst) {
            sortByH2hThenOverall(tiedGroup, allMatches, true, basePos, manualOrder, resolvedOut, unresolvedOut);
        } else {
            // FIFA: Pkt -> bilans bramek -> strzelone -> H2H -> wygrane -> (remis)
            tiedGroup.sort(Comparator
                    .comparingInt((EntryAccumulator a) -> a.goalDifference()).reversed()
                    .thenComparing(Comparator.comparingInt((EntryAccumulator a) -> a.goalsFor).reversed()));

            int i = 0;
            while (i < tiedGroup.size()) {
                int j = i + 1;
                while (j < tiedGroup.size()
                        && tiedGroup.get(j).goalDifference() == tiedGroup.get(i).goalDifference()
                        && tiedGroup.get(j).goalsFor == tiedGroup.get(i).goalsFor) {
                    j++;
                }
                if (j - i == 1) {
                    resolvedOut.add(tiedGroup.get(i));
                } else {
                    List<EntryAccumulator> subTied = new ArrayList<>(tiedGroup.subList(i, j));
                    sortByH2hThenOverall(subTied, allMatches, false, basePos + i, manualOrder, resolvedOut, unresolvedOut);
                }
                i = j;
            }
        }
    }

    private void sortByH2hThenOverall(
            List<EntryAccumulator> tiedGroup,
            List<PairMatchRecord> allMatches,
            boolean applyOverallAfterH2h,
            int basePos,
            List<String> manualOrder,
            List<EntryAccumulator> resolvedOut,
            List<TiedCluster> unresolvedOut
    ) {
        if (tiedGroup.size() <= 1) {
            resolvedOut.addAll(tiedGroup);
            return;
        }

        Set<String> tiedIds = tiedGroup.stream()
                .map(a -> a.entry.getEntryId())
                .collect(Collectors.toSet());

        Map<String, MiniStats> h2h = new HashMap<>();
        for (String id : tiedIds) {
            h2h.put(id, new MiniStats());
        }
        for (PairMatchRecord rec : allMatches) {
            if (tiedIds.contains(rec.homeId) && tiedIds.contains(rec.awayId)) {
                h2h.get(rec.homeId).add(rec.homeGoals, rec.awayGoals);
                h2h.get(rec.awayId).add(rec.awayGoals, rec.homeGoals);
            }
        }

        tiedGroup.sort((a, b) -> {
            MiniStats ha = h2h.get(a.entry.getEntryId());
            MiniStats hb = h2h.get(b.entry.getEntryId());
            int cmp = Integer.compare(hb.points, ha.points);
            if (cmp != 0) return cmp;
            cmp = Integer.compare(hb.gd(), ha.gd());
            if (cmp != 0) return cmp;
            return Integer.compare(hb.gf, ha.gf);
        });

        int i = 0;
        while (i < tiedGroup.size()) {
            MiniStats ref = h2h.get(tiedGroup.get(i).entry.getEntryId());
            int j = i + 1;
            while (j < tiedGroup.size()) {
                MiniStats cur = h2h.get(tiedGroup.get(j).entry.getEntryId());
                if (cur.points == ref.points && cur.gd() == ref.gd() && cur.gf == ref.gf) {
                    j++;
                } else {
                    break;
                }
            }
            List<EntryAccumulator> sub = new ArrayList<>(tiedGroup.subList(i, j));
            if (sub.size() > 1 && sub.size() < tiedGroup.size()) {
                // Rekurzja dla podzbioru wciąż zremisowanego w H2H
                sortByH2hThenOverall(sub, allMatches, applyOverallAfterH2h, basePos + i, manualOrder, resolvedOut, unresolvedOut);
            } else if (sub.size() > 1) {
                Comparator<EntryAccumulator> sportingRemainder = overallSportingComparator(applyOverallAfterH2h);
                Comparator<EntryAccumulator> fallbackCmp = overallFallbackTieComparator();
                sub.sort(sportingRemainder);
                int x = 0;
                while (x < sub.size()) {
                    int y = x + 1;
                    while (y < sub.size() && sportingRemainder.compare(sub.get(x), sub.get(y)) == 0) {
                        y++;
                    }
                    if (y - x == 1) {
                        resolvedOut.add(sub.get(x));
                    } else {
                        List<EntryAccumulator> cluster = new ArrayList<>(sub.subList(x, y));
                        if (isFullyOrManuallyOrdered(cluster, manualOrder)) {
                            cluster.sort(manualOrderComparator(a -> a.entry.getEntryId(), manualOrder, fallbackCmp));
                        } else {
                            cluster.sort(fallbackCmp);
                            unresolvedOut.add(new TiedCluster(basePos + i + x, basePos + i + y - 1, List.copyOf(cluster)));
                        }
                        resolvedOut.addAll(cluster);
                    }
                    x = y;
                }
            } else {
                resolvedOut.addAll(sub);
            }
            i = j;
        }
    }

    private Comparator<EntryAccumulator> overallSportingComparator(boolean includeGoalDiffAndGf) {
        return includeGoalDiffAndGf
                ? Comparator.comparingInt((EntryAccumulator a) -> a.goalDifference()).reversed()
                        .thenComparing(Comparator.comparingInt((EntryAccumulator a) -> a.goalsFor).reversed())
                        .thenComparing(Comparator.comparingInt((EntryAccumulator a) -> a.wins).reversed())
                : Comparator.comparingInt((EntryAccumulator a) -> a.wins).reversed();
    }

    private Comparator<EntryAccumulator> overallFallbackTieComparator() {
        return Comparator
                .comparing((EntryAccumulator a) -> a.entry.getSeed(), Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(a -> a.entry.getGroupOrder(), Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(a -> a.displayName, String.CASE_INSENSITIVE_ORDER)
                .thenComparing(a -> a.entry.getEntryId(), String.CASE_INSENSITIVE_ORDER);
    }

    private boolean isFullyOrManuallyOrdered(List<EntryAccumulator> cluster, List<String> manualOrder) {
        if (manualOrder == null || manualOrder.isEmpty() || cluster.size() <= 1) {
            return false;
        }
        for (EntryAccumulator acc : cluster) {
            if (!manualOrder.contains(acc.entry.getEntryId())) {
                return false;
            }
        }
        return true;
    }

    private boolean isPartiallyResolvedByWinners(
            List<EntryAccumulator> cluster,
            List<String> manualOrder,
            int startPos,
            int endPos,
            int cutoff
    ) {
        if (manualOrder == null || manualOrder.isEmpty()) {
            return false;
        }
        if (isFullyOrManuallyOrdered(cluster, manualOrder)) {
            return true;
        }
        if (cutoff >= endPos) {
            return false;
        }
        int winnersNeeded = cutoff - startPos + 1;
        long matched = cluster.stream()
                .filter(acc -> manualOrder.contains(acc.entry.getEntryId()))
                .count();
        return matched >= winnersNeeded && (cluster.size() - winnersNeeded) <= 1;
    }

    private <T> Comparator<T> manualOrderComparator(
            java.util.function.Function<T, String> idExtractor,
            List<String> manualOrder,
            Comparator<T> fallback
    ) {
        Map<String, Integer> rankMap = new HashMap<>();
        if (manualOrder != null) {
            for (int i = 0; i < manualOrder.size(); i++) {
                rankMap.putIfAbsent(manualOrder.get(i), i);
            }
        }
        return Comparator
                .comparingInt((T item) -> rankMap.getOrDefault(idExtractor.apply(item), Integer.MAX_VALUE))
                .thenComparing(fallback);
    }

    private CupTiedEntryDto toTiedEntryDto(
            EntryAccumulator acc,
            String groupId,
            String groupName,
            String tieContext,
            String tieContextLabel,
            int fromPosition,
            int toPosition,
            int qualifyingCutoff
    ) {
        Team t = acc.team;
        return new CupTiedEntryDto(
                acc.entry.getEntryId(),
                groupId,
                groupName,
                acc.entry.getTeamId(),
                t != null ? t.getAssetId() : null,
                t != null ? t.getLogoUrl() : null,
                TeamShieldDto.fromTeam(t),
                acc.displayName,
                acc.entry.getPlayerIds() != null ? List.copyOf(acc.entry.getPlayerIds()) : List.of(),
                acc.points,
                acc.goalDifference(),
                acc.goalsFor,
                acc.played,
                tieContext,
                tieContextLabel,
                fromPosition,
                toPosition,
                qualifyingCutoff
        );
    }

    private List<CupBracketSlotDto> buildGroupStageSuggestedSlots(
            List<SeededQualifier> directWinners,
            List<SeededQualifier> directOther,
            List<SeededQualifier> crossQualifiers,
            CupCrossGroupRankingDto crossRanking,
            List<String> groupOrder,
            int knockoutTargetSize,
            String bracketPairingMethod
    ) {
        Comparator<SeededQualifier> perfCmp = Comparator
                .comparingInt((SeededQualifier q) -> q.row.points()).reversed()
                .thenComparing(Comparator.comparingInt((SeededQualifier q) -> q.row.goalDifference()).reversed())
                .thenComparing(Comparator.comparingInt((SeededQualifier q) -> q.row.goalsFor()).reversed())
                .thenComparing(q -> q.row.ppg(), Comparator.reverseOrder())
                .thenComparing(q -> q.row.displayName(), String.CASE_INSENSITIVE_ORDER);

        directWinners.sort(perfCmp);
        directOther.sort(Comparator.comparingInt((SeededQualifier q) -> q.groupRank).thenComparing(perfCmp));

        if (crossRanking != null && crossRanking.entries() != null) {
            Map<String, Integer> crossPos = new HashMap<>();
            for (CupCrossGroupRowDto r : crossRanking.entries()) {
                crossPos.put(r.entryId(), r.position());
            }
            crossQualifiers.sort(Comparator.comparingInt(q -> crossPos.getOrDefault(q.row.entryId(), 999)));
        } else {
            crossQualifiers.sort(perfCmp);
        }

        List<SeededQualifier> allQualifiers = new ArrayList<>();
        allQualifiers.addAll(directWinners);
        allQualifiers.addAll(directOther);
        allQualifiers.addAll(crossQualifiers);

        if (allQualifiers.isEmpty()) {
            return List.of();
        }

        int slotSize = normalizeKnockoutTargetSize(Math.max(knockoutTargetSize, allQualifiers.size()));
        int pairCount = Math.max(1, slotSize / 2);
        String roundName = resolveKnockoutRoundName(slotSize);

        List<SeededQualifier[]> pairs;
        if (Season.CupConfig.BRACKET_PAIRING_RANDOM.equalsIgnoreCase(bracketPairingMethod)) {
            List<SeededQualifier> shuffled = new ArrayList<>(allQualifiers);
            Collections.shuffle(shuffled);
            pairs = buildPairsFromOrdered(shuffled, slotSize, pairCount);
            avoidSameGroupCollisions(pairs);
        } else {
            pairs = buildClassicGroupPairs(
                    directWinners, directOther, crossQualifiers, groupOrder, slotSize, pairCount);
        }

        List<CupBracketSlotDto> slots = new ArrayList<>(pairCount);
        for (int i = 0; i < pairs.size(); i++) {
            SeededQualifier h = pairs.get(i)[0];
            SeededQualifier a = pairs.get(i)[1];
            slots.add(buildSlotDto(
                    roundName + "-" + (i + 1),
                    roundName,
                    i,
                    h != null ? h.row : null,
                    a != null ? a.row : null,
                    null,
                    null,
                    false
            ));
        }
        return slots;
    }

    private List<SeededQualifier[]> buildPairsFromOrdered(
            List<SeededQualifier> ordered,
            int slotSize,
            int pairCount
    ) {
        List<SeededQualifier> padded = new ArrayList<>(slotSize);
        for (int i = 0; i < slotSize; i++) {
            padded.add(i < ordered.size() ? ordered.get(i) : null);
        }
        List<SeededQualifier[]> pairs = new ArrayList<>(pairCount);
        for (int i = 0; i < pairCount; i++) {
            pairs.add(new SeededQualifier[]{ padded.get(i), padded.get(slotSize - 1 - i) });
        }
        return pairs;
    }

    private List<SeededQualifier[]> buildClassicGroupPairs(
            List<SeededQualifier> directWinners,
            List<SeededQualifier> directOther,
            List<SeededQualifier> crossQualifiers,
            List<String> groupOrder,
            int slotSize,
            int pairCount
    ) {
        int groupCount = groupOrder != null ? groupOrder.size() : 0;
        if (groupCount <= 1) {
            List<SeededQualifier> single = new ArrayList<>();
            single.addAll(directWinners);
            single.addAll(directOther);
            single.addAll(crossQualifiers);
            List<SeededQualifier[]> raw = buildPairsFromOrdered(single, slotSize, pairCount);
            return reorderPairsByBracketSeedTree(raw, pairCount);
        }

        // Układ EURO/MŚ bez drużyn z niższych miejsc (parzysta liczba grup: 1A-2B, 1C-2D / 1B-2A, 1D-2C)
        if (crossQualifiers.isEmpty() && groupCount % 2 == 0) {
            Map<String, Map<Integer, SeededQualifier>> byGroupAndRank = new HashMap<>();
            int maxRank = 1;
            for (SeededQualifier q : directWinners) {
                byGroupAndRank.computeIfAbsent(q.groupId, k -> new HashMap<>()).put(q.groupRank, q);
            }
            for (SeededQualifier q : directOther) {
                byGroupAndRank.computeIfAbsent(q.groupId, k -> new HashMap<>()).put(q.groupRank, q);
                maxRank = Math.max(maxRank, q.groupRank);
            }

            List<SeededQualifier[]> topHalf = new ArrayList<>();
            List<SeededQualifier[]> bottomHalf = new ArrayList<>();
            for (int g = 0; g + 1 < groupCount; g += 2) {
                Map<Integer, SeededQualifier> gA = byGroupAndRank.getOrDefault(groupOrder.get(g), Map.of());
                Map<Integer, SeededQualifier> gB = byGroupAndRank.getOrDefault(groupOrder.get(g + 1), Map.of());
                for (int r = 1; r <= maxRank; r++) {
                    int oppR = maxRank + 1 - r;
                    if (r < oppR) {
                        SeededQualifier aR = gA.get(r);
                        SeededQualifier bOpp = gB.get(oppR);
                        if (aR != null || bOpp != null) {
                            topHalf.add(new SeededQualifier[]{ aR, bOpp });
                        }
                        SeededQualifier bR = gB.get(r);
                        SeededQualifier aOpp = gA.get(oppR);
                        if (bR != null || aOpp != null) {
                            bottomHalf.add(new SeededQualifier[]{ bR, aOpp });
                        }
                    } else if (r == oppR) {
                        SeededQualifier aR = gA.get(r);
                        SeededQualifier bR = gB.get(r);
                        if (aR != null || bR != null) {
                            topHalf.add(new SeededQualifier[]{ aR, bR });
                        }
                    }
                }
            }
            List<SeededQualifier[]> combined = new ArrayList<>(pairCount);
            combined.addAll(topHalf);
            combined.addAll(bottomHalf);
            while (combined.size() < pairCount) {
                combined.add(new SeededQualifier[]{ null, null });
            }
            return combined.size() > pairCount ? combined.subList(0, pairCount) : combined;
        }

        // Układ EURO/MŚ z najlepszymi z niższych miejsc lub nieparzystą liczbą grup
        List<SeededQualifier> remainingWinners = new ArrayList<>(directWinners);
        List<SeededQualifier> remainingOther = new ArrayList<>(directOther);
        List<SeededQualifier> remainingCross = new ArrayList<>(crossQualifiers);

        List<SeededQualifier[]> matchedPairs = new ArrayList<>(pairCount);

        // 1. Najlepsi zwycięzcy grup przeciwko najlepszym z niższych miejsc (bez kolizji z tej samej grupy)
        int crossToPair = Math.min(remainingWinners.size(), remainingCross.size());
        if (crossToPair > 0) {
            List<SeededQualifier> winnersForCross = new ArrayList<>(remainingWinners.subList(0, crossToPair));
            remainingWinners = new ArrayList<>(remainingWinners.subList(crossToPair, remainingWinners.size()));
            List<SeededQualifier> crossPool = new ArrayList<>(remainingCross.subList(0, crossToPair));
            remainingCross = new ArrayList<>(remainingCross.subList(crossToPair, remainingCross.size()));
            matchedPairs.addAll(matchPoolsAvoidingSameGroup(winnersForCross, crossPool));
        }

        // 2. Pozostali zwycięzcy grup przeciwko drużynom z 2. (i niższych) miejsc
        int otherToPairWithWinners = Math.min(remainingWinners.size(), remainingOther.size());
        if (otherToPairWithWinners > 0) {
            List<SeededQualifier> winnersPool = new ArrayList<>(remainingWinners.subList(0, otherToPairWithWinners));
            remainingWinners = new ArrayList<>(remainingWinners.subList(otherToPairWithWinners, remainingWinners.size()));
            int startIdx = remainingOther.size() - otherToPairWithWinners;
            List<SeededQualifier> otherPool = new ArrayList<>(remainingOther.subList(startIdx, remainingOther.size()));
            remainingOther = new ArrayList<>(remainingOther.subList(0, startIdx));
            matchedPairs.addAll(matchPoolsAvoidingSameGroup(winnersPool, otherPool));
        }

        // 3. Pozostali uczestnicy parowani między sobą
        List<SeededQualifier> leftovers = new ArrayList<>();
        leftovers.addAll(remainingWinners);
        leftovers.addAll(remainingOther);
        leftovers.addAll(remainingCross);
        for (int i = 0; i < leftovers.size(); i += 2) {
            SeededQualifier h = leftovers.get(i);
            SeededQualifier a = (i + 1 < leftovers.size()) ? leftovers.get(i + 1) : null;
            matchedPairs.add(new SeededQualifier[]{ h, a });
        }

        while (matchedPairs.size() < pairCount) {
            matchedPairs.add(new SeededQualifier[]{ null, null });
        }
        avoidSameGroupCollisions(matchedPairs);
        return distributePairsAcrossHalves(matchedPairs, pairCount);
    }

    private List<SeededQualifier[]> matchPoolsAvoidingSameGroup(
            List<SeededQualifier> left,
            List<SeededQualifier> right
    ) {
        int n = Math.min(left.size(), right.size());
        boolean[] usedRight = new boolean[right.size()];
        int[] assignment = new int[n];
        Arrays.fill(assignment, -1);

        if (!backtrackMatch(left, right, 0, usedRight, assignment)) {
            for (int i = 0; i < n; i++) {
                assignment[i] = i;
            }
        }

        List<SeededQualifier[]> pairs = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            pairs.add(new SeededQualifier[]{ left.get(i), right.get(assignment[i]) });
        }
        return pairs;
    }

    private boolean backtrackMatch(
            List<SeededQualifier> left,
            List<SeededQualifier> right,
            int idx,
            boolean[] usedRight,
            int[] assignment
    ) {
        if (idx == assignment.length) {
            return true;
        }
        SeededQualifier l = left.get(idx);
        for (int j = 0; j < right.size(); j++) {
            if (usedRight[j]) continue;
            SeededQualifier r = right.get(j);
            if (l != null && r != null && Objects.equals(l.groupId, r.groupId)) {
                continue;
            }
            usedRight[j] = true;
            assignment[idx] = j;
            if (backtrackMatch(left, right, idx + 1, usedRight, assignment)) {
                return true;
            }
            usedRight[j] = false;
            assignment[idx] = -1;
        }
        return false;
    }

    private List<SeededQualifier[]> distributePairsAcrossHalves(List<SeededQualifier[]> pairs, int pairCount) {
        List<SeededQualifier[]> top = new ArrayList<>();
        List<SeededQualifier[]> bottom = new ArrayList<>();
        for (int i = 0; i < pairs.size() && i < pairCount; i++) {
            if (i % 2 == 0) {
                top.add(pairs.get(i));
            } else {
                bottom.add(pairs.get(i));
            }
        }
        List<SeededQualifier[]> result = new ArrayList<>(pairCount);
        result.addAll(top);
        result.addAll(bottom);
        return result;
    }

    private void avoidSameGroupCollisions(List<SeededQualifier[]> pairs) {
        for (int i = 0; i < pairs.size(); i++) {
            SeededQualifier home = pairs.get(i)[0];
            SeededQualifier away = pairs.get(i)[1];
            if (home != null && away != null && Objects.equals(home.groupId, away.groupId)) {
                for (int j = 0; j < pairs.size(); j++) {
                    if (i == j) continue;
                    SeededQualifier otherHome = pairs.get(j)[0];
                    SeededQualifier otherAway = pairs.get(j)[1];
                    boolean canSwap = (otherAway == null || !Objects.equals(home.groupId, otherAway.groupId))
                            && (otherHome == null || !Objects.equals(otherHome.groupId, away.groupId));
                    if (canSwap) {
                        pairs.get(i)[1] = otherAway;
                        pairs.get(j)[1] = away;
                        break;
                    }
                }
            }
        }
    }

    private List<SeededQualifier[]> reorderPairsByBracketSeedTree(List<SeededQualifier[]> rawPairs, int pairCount) {
        List<Integer> order = buildBracketSeedPairIndices(pairCount);
        List<SeededQualifier[]> ordered = new ArrayList<>(pairCount);
        for (int idx : order) {
            if (idx < rawPairs.size()) {
                ordered.add(rawPairs.get(idx));
            }
        }
        return ordered;
    }

    private List<Integer> buildBracketSeedPairIndices(int pairCount) {
        List<Integer> order = List.of(0);
        while (order.size() < pairCount) {
            int nextTotal = order.size() * 2;
            List<Integer> next = new ArrayList<>(nextTotal);
            for (int p : order) {
                next.add(p);
                next.add(nextTotal - 1 - p);
            }
            order = next;
        }
        return order;
    }

    private List<CupBracketSlotDto> buildSwissSuggestedSlots(
            List<CupStandingRowDto> swissRows,
            int knockoutTargetSize,
            int directLimit,
            int playoffLimit,
            String bracketPairingMethod
    ) {
        if (swissRows.isEmpty()) {
            return List.of();
        }

        String directRound = resolveKnockoutRoundName(knockoutTargetSize);
        if (swissRows.size() <= directLimit) {
            List<CupStandingRowDto> pool = new ArrayList<>(swissRows);
            if (Season.CupConfig.BRACKET_PAIRING_RANDOM.equalsIgnoreCase(bracketPairingMethod)) {
                Collections.shuffle(pool);
            }
            int pairCount = Math.max(1, directLimit / 2);
            List<CupBracketSlotDto> slots = new ArrayList<>(pairCount);
            for (int i = 0; i < pairCount; i++) {
                CupStandingRowDto home = i < pool.size() ? pool.get(i) : null;
                int oppIdx = (pairCount * 2) - 1 - i;
                CupStandingRowDto away = oppIdx < pool.size() && oppIdx != i ? pool.get(oppIdx) : null;
                slots.add(buildSlotDto(directRound + "-" + (i + 1), directRound, i, home, away, null, null, false));
            }
            return slots;
        }

        String playoffRound = resolvePlayoffRoundName(knockoutTargetSize);
        int playoffPairsCount = Math.max(1, knockoutTargetSize / 2);
        List<CupBracketSlotDto> slots = new ArrayList<>();

        // Najpierw sloty bezpośredniej rundy (np. 1/8 finału: 1..8 rozstawione jako gospodarz, gość = zwycięzca barażu)
        List<String> directSlotIds = new ArrayList<>(playoffPairsCount);
        for (int i = 0; i < playoffPairsCount; i++) {
            String directSlotId = directRound + "-" + (i + 1);
            directSlotIds.add(directSlotId);
        }

        // Pary barażowe: np. 9 vs 24, 10 vs 23 ... 16 vs 17
        int totalPlayoffEnd = Math.min(swissRows.size(), playoffLimit);
        List<CupStandingRowDto> playoffPool = swissRows.subList(directLimit, totalPlayoffEnd);
        int paddedPlayoffSize = playoffPairsCount * 2;
        for (int i = 0; i < playoffPairsCount; i++) {
            CupStandingRowDto home = i < playoffPool.size() ? playoffPool.get(i) : null;
            int awayIdx = paddedPlayoffSize - 1 - i;
            CupStandingRowDto away = awayIdx < playoffPool.size() && awayIdx != i ? playoffPool.get(awayIdx) : null;

            // Przeciwnik w kolejnej rundzie: najwyżej rozstawiony z 1..8 dostaje zwycięzcę pary najniższych barażowych (np. 1 vs 16/17)
            int targetDirectIdx = playoffPairsCount - 1 - i;
            String targetDirectSlotId = directSlotIds.get(targetDirectIdx);
            slots.add(buildSlotDto(
                    playoffRound + "-" + (i + 1),
                    playoffRound,
                    i,
                    home,
                    away,
                    targetDirectSlotId,
                    "AWAY",
                    false
            ));
        }

        for (int i = 0; i < playoffPairsCount; i++) {
            CupStandingRowDto seededDirect = i < directLimit && i < swissRows.size() ? swissRows.get(i) : null;
            slots.add(buildSlotDto(
                    directSlotIds.get(i),
                    directRound,
                    i,
                    seededDirect,
                    null,
                    null,
                    null,
                    true
            ));
        }

        return slots;
    }

    private List<CupBracketSlotDto> buildBracketOnlySuggestedSlots(
            List<Season.CupEntry> rawEntries,
            int knockoutTargetSize,
            String bracketMode,
            String bracketPairingMethod,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        if (rawEntries == null || rawEntries.isEmpty()) {
            return List.of();
        }
        List<Season.CupEntry> ordered = new ArrayList<>(rawEntries);
        boolean isRandom = Season.CupConfig.BRACKET_PAIRING_RANDOM.equalsIgnoreCase(bracketPairingMethod);
        boolean isManual = Season.CupConfig.BRACKET_PAIRING_MANUAL.equalsIgnoreCase(bracketPairingMethod);
        if (isRandom) {
            Collections.shuffle(ordered);
        } else if (!isManual && Season.CupConfig.BRACKET_MODE_CLUB_TEAMS.equalsIgnoreCase(bracketMode)) {
            ordered.sort(Comparator
                    .comparingInt((Season.CupEntry e) -> {
                        Team t = e.getTeamId() != null ? teamsMap.get(e.getTeamId()) : null;
                        return t != null && t.getOverallRating() != null ? t.getOverallRating() : 0;
                    }).reversed()
                    .thenComparing(Season.CupEntry::getGroupOrder, Comparator.nullsLast(Comparator.naturalOrder()))
                    .thenComparing(e -> e.getDisplayName() != null ? e.getDisplayName() : "", String.CASE_INSENSITIVE_ORDER));
        } else {
            ordered.sort(Comparator.comparing(Season.CupEntry::getGroupOrder, Comparator.nullsLast(Comparator.naturalOrder())));
        }

        int slotSize = normalizeKnockoutTargetSize(Math.max(knockoutTargetSize, ordered.size()));
        int pairCount = Math.max(1, slotSize / 2);
        String roundName = resolveKnockoutRoundName(slotSize);

        List<CupStandingRowDto> rows = new ArrayList<>(ordered.size());
        for (int i = 0; i < ordered.size(); i++) {
            Season.CupEntry e = ordered.get(i);
            Team t = e.getTeamId() != null ? teamsMap.get(e.getTeamId()) : null;
            String name = t != null
                    ? LeagueTeamAliasService.resolveDisplayName(t, leagueAliases)
                    : (e.getDisplayName() != null ? e.getDisplayName() : "Uczestnik");
            rows.add(new EntryAccumulator(e, name, t).toRowDto(i + 1, "DIRECT", null, true, Map.of()));
        }

        List<Integer> pairOrder = buildBracketSeedPairIndices(pairCount);

        List<CupBracketSlotDto> slots = new ArrayList<>(pairCount);
        for (int slotIdx = 0; slotIdx < pairOrder.size(); slotIdx++) {
            int i = pairOrder.get(slotIdx);
            CupStandingRowDto h = i < rows.size() ? rows.get(i) : null;
            int awayIdx = slotSize - 1 - i;
            CupStandingRowDto a = awayIdx < rows.size() && awayIdx != i ? rows.get(awayIdx) : null;
            slots.add(buildSlotDto(roundName + "-" + (slotIdx + 1), roundName, slotIdx, h, a, null, null, false));
        }
        return slots;
    }

    private CupBracketSlotDto buildSlotDto(
            String slotId,
            String round,
            int slotIndex,
            CupStandingRowDto home,
            CupStandingRowDto away,
            String nextSlotId,
            String nextSlotSide,
            boolean awaitPlayoffWinner
    ) {
        boolean awayBye = !awaitPlayoffWinner && home != null && away == null;
        boolean homeBye = false;
        String winnerEntryId = awayBye ? home.entryId() : null;

        return new CupBracketSlotDto(
                slotId,
                round,
                slotIndex,
                home != null ? home.entryId() : null,
                away != null ? away.entryId() : null,
                home != null ? home.teamId() : null,
                away != null ? away.teamId() : null,
                home != null ? home.displayName() : null,
                away != null ? away.displayName() : null,
                home != null ? home.playerIds() : List.of(),
                away != null ? away.playerIds() : List.of(),
                homeBye,
                awayBye,
                false,
                null,
                null,
                winnerEntryId,
                slotId,
                nextSlotId,
                nextSlotSide,
                null
        );
    }

    private void validateBracketSlots(List<CupBracketSlotDto> slots) {
        Map<String, List<CupBracketSlotDto>> byRound = new LinkedHashMap<>();
        for (CupBracketSlotDto s : slots) {
            if (s == null || s.round() == null || s.round().isBlank()) {
                throw new IllegalArgumentException("Każdy slot drabinki musi mieć określoną rundę.");
            }
            byRound.computeIfAbsent(s.round().trim().toUpperCase(Locale.ROOT), k -> new ArrayList<>()).add(s);
        }

        if (byRound.isEmpty()) {
            throw new IllegalArgumentException("Brak rund w drabince pucharowej.");
        }

        String entryRound = byRound.keySet().iterator().next();
        List<CupBracketSlotDto> entrySlots = byRound.get(entryRound);
        int matchCount = entrySlots.size();
        boolean isPowerOfTwo = matchCount >= 1 && (matchCount & (matchCount - 1)) == 0 && matchCount <= 32;
        if (!isPowerOfTwo) {
            throw new IllegalStateException(
                    "Nieprawidłowa liczba par na wejściu drabinki (" + matchCount
                            + "). Wymagana potęga dwójki (1, 2, 4, 8, 16 lub 32 pary / parzysta liczba slotów)."
            );
        }

        for (CupBracketSlotDto s : entrySlots) {
            boolean hasHome = s.homeEntryId() != null && !s.homeEntryId().isBlank() && !s.homeBye();
            boolean hasAway = s.awayEntryId() != null && !s.awayEntryId().isBlank() && !s.awayBye();
            if (!hasHome && !hasAway) {
                throw new IllegalStateException("Para w 1. rundzie nie może mieć dwóch wolnych losów (BYE vs BYE).");
            }
        }

        for (Map.Entry<String, List<CupBracketSlotDto>> entry : byRound.entrySet()) {
            Set<String> seenIds = new HashSet<>();
            for (CupBracketSlotDto s : entry.getValue()) {
                if (s.homeEntryId() != null && !s.homeEntryId().isBlank() && !seenIds.add(s.homeEntryId())) {
                    throw new IllegalStateException("Uczestnik nie może występować dwukrotnie w tej samej rundzie (" + entry.getKey() + ").");
                }
                if (s.awayEntryId() != null && !s.awayEntryId().isBlank() && !seenIds.add(s.awayEntryId())) {
                    throw new IllegalStateException("Uczestnik nie może występować dwukrotnie w tej samej rundzie (" + entry.getKey() + ").");
                }
            }
        }
    }

    private void hydrateSlotSideFromEntries(
            Season.CupBracketSlot slot,
            boolean homeSide,
            Map<String, Season.CupEntry> entryById,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        if ((homeSide && slot.isHomeBye()) || (!homeSide && slot.isAwayBye())) {
            return;
        }
        String entryId = homeSide ? slot.getHomeEntryId() : slot.getAwayEntryId();
        if (entryId == null || entryId.isBlank()) {
            return;
        }
        Season.CupEntry entry = entryById.get(entryId);
        if (entry == null) {
            return;
        }
        String teamId = entry.getTeamId();
        Team team = teamId != null ? teamsMap.get(teamId) : null;
        String resolvedName = team != null
                ? LeagueTeamAliasService.resolveDisplayName(team, leagueAliases)
                : entry.getDisplayName();
        List<String> playerIds = entry.getPlayerIds() != null ? new ArrayList<>(entry.getPlayerIds()) : new ArrayList<>();
        if (homeSide) {
            if (slot.getHomeTeamId() == null || slot.getHomeTeamId().isBlank()) slot.setHomeTeamId(teamId);
            if (slot.getHomeName() == null || slot.getHomeName().isBlank()) slot.setHomeName(resolvedName);
            if (slot.getHomePlayerIds() == null || slot.getHomePlayerIds().isEmpty()) slot.setHomePlayerIds(playerIds);
        } else {
            if (slot.getAwayTeamId() == null || slot.getAwayTeamId().isBlank()) slot.setAwayTeamId(teamId);
            if (slot.getAwayName() == null || slot.getAwayName().isBlank()) slot.setAwayName(resolvedName);
            if (slot.getAwayPlayerIds() == null || slot.getAwayPlayerIds().isEmpty()) slot.setAwayPlayerIds(playerIds);
        }
    }

    private Season.CupBracketSlot normalizeBracketSlot(CupBracketSlotDto dto, int fallbackIndex) {
        Season.CupBracketSlot s = new Season.CupBracketSlot();
        String round = InputSanitizer.trimBounded(dto.round(), "Runda drabinki", 40, true);
        String slotId = InputSanitizer.trimBounded(dto.slotId(), "ID slotu", 80, false);
        s.setSlotId(slotId != null && !slotId.isBlank() ? slotId : round + "-" + (fallbackIndex + 1));
        s.setRound(round);
        s.setSlotIndex(Math.max(0, dto.slotIndex()));
        s.setHomeEntryId(InputSanitizer.trimBounded(dto.homeEntryId(), "Home entry", 80, false));
        s.setAwayEntryId(InputSanitizer.trimBounded(dto.awayEntryId(), "Away entry", 80, false));
        s.setHomeTeamId(InputSanitizer.trimBounded(dto.homeTeamId(), "Home team", 80, false));
        s.setAwayTeamId(InputSanitizer.trimBounded(dto.awayTeamId(), "Away team", 80, false));
        s.setHomeName(InputSanitizer.trimBounded(dto.homeName(), "Home name", 120, false));
        s.setAwayName(InputSanitizer.trimBounded(dto.awayName(), "Away name", 120, false));
        s.setHomePlayerIds(dto.homePlayerIds() != null ? new ArrayList<>(dto.homePlayerIds()) : new ArrayList<>());
        s.setAwayPlayerIds(dto.awayPlayerIds() != null ? new ArrayList<>(dto.awayPlayerIds()) : new ArrayList<>());
        s.setHomeBye(dto.homeBye());
        s.setAwayBye(dto.awayBye());
        if (s.isHomeBye()) {
            s.setHomeEntryId(null);
            s.setHomeTeamId(null);
            s.setHomeName(null);
            s.setHomePlayerIds(new ArrayList<>());
        }
        if (s.isAwayBye()) {
            s.setAwayEntryId(null);
            s.setAwayTeamId(null);
            s.setAwayName(null);
            s.setAwayPlayerIds(new ArrayList<>());
        }
        s.setWalkover(dto.walkover());
        s.setWalkoverReason(InputSanitizer.trimBounded(dto.walkoverReason(), "Powód walkowera", 30, false));
        s.setWalkoverNote(InputSanitizer.trimBounded(dto.walkoverNote(), "Notatka walkowera", 200, false));

        String winner = InputSanitizer.trimBounded(dto.winnerEntryId(), "Winner entry", 80, false);
        if ((winner == null || winner.isBlank()) && s.isAwayBye() && s.getHomeEntryId() != null) {
            winner = s.getHomeEntryId();
        } else if ((winner == null || winner.isBlank()) && s.isHomeBye() && s.getAwayEntryId() != null) {
            winner = s.getAwayEntryId();
        }
        s.setWinnerEntryId(winner);

        String tieId = InputSanitizer.trimBounded(dto.tieId(), "Tie ID", 80, false);
        s.setTieId(tieId != null && !tieId.isBlank() ? tieId : s.getSlotId());
        s.setNextSlotId(InputSanitizer.trimBounded(dto.nextSlotId(), "Next slot ID", 80, false));
        s.setNextSlotSide(InputSanitizer.trimBounded(dto.nextSlotSide(), "Next slot side", 10, false));
        s.setPlayedSeq(dto.playedSeq());
        return s;
    }

    private List<Season.CupEntry> resolveSwissEntries(Season.CupConfig cfg) {
        if (cfg.getCupGroups() != null && !cfg.getCupGroups().isEmpty()) {
            List<Season.CupEntry> merged = new ArrayList<>();
            for (Season.CupGroupConfig g : cfg.getCupGroups()) {
                if (g.getEntries() != null) {
                    merged.addAll(g.getEntries());
                }
            }
            if (!merged.isEmpty()) {
                return merged;
            }
        }
        return cfg.getEntries() != null ? cfg.getEntries() : List.of();
    }

    private boolean matchesBelongToGroup(Match m, Season.CupGroupConfig group, String bracketMode) {
        if (m.getCupGroupId() != null && !m.getCupGroupId().isBlank()) {
            return m.getCupGroupId().equalsIgnoreCase(group.getGroupId());
        }
        List<Season.CupEntry> entries = group.getEntries() != null ? group.getEntries() : List.of();
        return matchesBelongToPool(m, entries, group.getGroupId(), bracketMode);
    }

    private boolean matchesBelongToPool(Match m, List<Season.CupEntry> entries, String poolId, String bracketMode) {
        if (m.getCupGroupId() != null && !m.getCupGroupId().isBlank()) {
            return m.getCupGroupId().equalsIgnoreCase(poolId);
        }
        if (entries == null || entries.isEmpty()) {
            return false;
        }
        Season.CupEntry home = resolveEntryForSide(m.getHomeSide(), entries, bracketMode);
        Season.CupEntry away = resolveEntryForSide(m.getAwaySide(), entries, bracketMode);
        return home != null && away != null && !home.getEntryId().equals(away.getEntryId());
    }

    private List<Match> buildSyntheticWalkoverMatches(
            Season.CupGroupConfig group,
            List<Season.CupGroupFixture> allGroupFixtures
    ) {
        if (group == null || group.getEntries() == null || allGroupFixtures == null || allGroupFixtures.isEmpty()) {
            return List.of();
        }
        Map<String, Season.CupEntry> entryById = new HashMap<>();
        for (Season.CupEntry e : group.getEntries()) {
            if (e != null && e.getEntryId() != null) {
                entryById.put(e.getEntryId(), e);
            }
        }
        List<Match> synthetic = new ArrayList<>();
        for (Season.CupGroupFixture f : allGroupFixtures) {
            if (f == null || !Season.CupGroupFixture.STATUS_WALKOVER.equalsIgnoreCase(f.getStatus())) {
                continue;
            }
            if (group.getGroupId() != null && !group.getGroupId().equals(f.getGroupId())) {
                continue;
            }
            Season.CupEntry home = entryById.get(f.getHomeEntryId());
            Season.CupEntry away = entryById.get(f.getAwayEntryId());
            if (home == null || away == null) {
                continue;
            }
            Match m = new Match();
            m.setHomeSide(toSyntheticMatchSide(home, f.getHomeGoals() != null ? f.getHomeGoals() : 0));
            m.setAwaySide(toSyntheticMatchSide(away, f.getAwayGoals() != null ? f.getAwayGoals() : 0));
            synthetic.add(m);
        }
        return synthetic;
    }

    private Match.MatchSide toSyntheticMatchSide(Season.CupEntry entry, int goals) {
        Match.MatchSide side = new Match.MatchSide();
        side.setTeamId(entry.getTeamId());
        side.setGoals(goals);
        if (entry.getPlayerIds() != null && !entry.getPlayerIds().isEmpty()) {
            List<Match.PlayerStats> players = new ArrayList<>(entry.getPlayerIds().size());
            for (String pid : entry.getPlayerIds()) {
                if (pid != null && !pid.isBlank()) {
                    Match.PlayerStats ps = new Match.PlayerStats();
                    ps.setPlayerId(pid);
                    players.add(ps);
                }
            }
            side.setPlayers(players);
        }
        return side;
    }

    private void applyMatchesToSingleAccumulator(
            EntryAccumulator target,
            List<Match> matches,
            List<Season.CupEntry> groupEntries,
            String bracketMode
    ) {
        String targetId = target.entry.getEntryId();
        for (Match m : matches) {
            Season.CupEntry home = resolveEntryForSide(m.getHomeSide(), groupEntries, bracketMode);
            Season.CupEntry away = resolveEntryForSide(m.getAwaySide(), groupEntries, bracketMode);
            if (home == null || away == null || home.getEntryId().equals(away.getEntryId())) {
                continue;
            }
            int hg = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
            int ag = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;
            if (targetId.equals(home.getEntryId())) {
                target.addMatch(hg, ag);
            } else if (targetId.equals(away.getEntryId())) {
                target.addMatch(ag, hg);
            }
        }
    }

    private Season.CupEntry resolveEntryForSide(
            Match.MatchSide side,
            List<Season.CupEntry> entries,
            String bracketMode
    ) {
        if (side == null || entries == null || entries.isEmpty()) {
            return null;
        }
        boolean participantsMode = Season.CupConfig.BRACKET_MODE_PARTICIPANTS.equalsIgnoreCase(bracketMode);
        Set<String> sidePlayerIds = extractSidePlayerIds(side);

        if (participantsMode) {
            if (!sidePlayerIds.isEmpty()) {
                for (Season.CupEntry e : entries) {
                    if (e.getPlayerIds() != null && !e.getPlayerIds().isEmpty()) {
                        Set<String> entryPlayers = new HashSet<>(e.getPlayerIds());
                        if (entryPlayers.equals(sidePlayerIds)) {
                            return e;
                        }
                    }
                }
            }
            if (side.getTeamId() != null && !side.getTeamId().isBlank()) {
                for (Season.CupEntry e : entries) {
                    if (side.getTeamId().equals(e.getTeamId())) {
                        return e;
                    }
                }
            }
            return null;
        }

        if (side.getTeamId() != null && !side.getTeamId().isBlank()) {
            for (Season.CupEntry e : entries) {
                if (side.getTeamId().equals(e.getTeamId())) {
                    return e;
                }
            }
        }
        return null;
    }

    private Set<String> extractSidePlayerIds(Match.MatchSide side) {
        if (side.getPlayers() == null || side.getPlayers().isEmpty()) {
            return Set.of();
        }
        return side.getPlayers().stream()
                .map(Match.PlayerStats::getPlayerId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
    }

    private boolean isKnockoutStage(String cupStage) {
        if (cupStage == null || cupStage.isBlank()) {
            return false;
        }
        return KNOCKOUT_STAGES.contains(cupStage.trim().toUpperCase(Locale.ROOT));
    }

    private String resolveTieBreaker(String overrideTieBreaker, String configTieBreaker) {
        String raw = (overrideTieBreaker != null && !overrideTieBreaker.isBlank())
                ? overrideTieBreaker
                : configTieBreaker;
        if (Season.CupConfig.TIE_BREAKER_FIFA_GD_FIRST.equalsIgnoreCase(raw)) {
            return Season.CupConfig.TIE_BREAKER_FIFA_GD_FIRST;
        }
        return Season.CupConfig.TIE_BREAKER_UEFA_H2H_FIRST;
    }

    private String resolveCrossGroupMethod(String overrideMethod, String configMethod) {
        String raw = (overrideMethod != null && !overrideMethod.isBlank())
                ? overrideMethod
                : configMethod;
        if (Season.CupConfig.CROSS_GROUP_PPG.equalsIgnoreCase(raw)) {
            return Season.CupConfig.CROSS_GROUP_PPG;
        }
        return Season.CupConfig.CROSS_GROUP_UEFA_DROP_LAST;
    }

    private int normalizeKnockoutTargetSize(Integer raw) {
        int val = raw != null ? raw : 16;
        if (val <= 2) return 2;
        if (val <= 4) return 4;
        if (val <= 8) return 8;
        if (val <= 16) return 16;
        return 32;
    }

    private String resolveKnockoutRoundName(int targetSize) {
        return switch (targetSize) {
            case 2 -> "FINAL";
            case 4 -> "SEMI_FINAL";
            case 8 -> "QUARTER_FINAL";
            case 32 -> "ROUND_OF_32";
            default -> "ROUND_OF_16";
        };
    }

    private String resolvePlayoffRoundName(int targetSize) {
        return switch (targetSize) {
            case 2 -> "PLAYOFF_2";
            case 4 -> "PLAYOFF_4";
            case 8 -> "PLAYOFF_8";
            case 32 -> "PLAYOFF_32";
            default -> "PLAYOFF_16";
        };
    }

    private record PairMatchRecord(String homeId, String awayId, int homeGoals, int awayGoals) {}

    private record SeededQualifier(String groupId, int groupRank, CupStandingRowDto row) {}

    private record TiedCluster(int startPos, int endPos, List<EntryAccumulator> entries) {}

    private record RankedPoolResult(List<EntryAccumulator> ranked, List<TiedCluster> unresolvedTies) {}

    private record CrossGroupTiedCluster(int startPos, int endPos, List<CrossGroupCandidate> candidates) {}

    private record CrossGroupBuildResult(
            CupCrossGroupRankingDto rankingDto,
            List<CrossGroupTiedCluster> unresolvedTies
    ) {}

    private record GroupComputation(
            Season.CupGroupConfig group,
            List<Season.CupEntry> entries,
            List<Match> matches,
            List<EntryAccumulator> ranked,
            List<TiedCluster> unresolvedTies
    ) {}

    private record CrossGroupCandidate(
            String groupId,
            String groupName,
            int groupRank,
            EntryAccumulator acc,
            boolean adjustedByDropLast,
            List<String> droppedOpponentNames
    ) {}

    private static final class MiniStats {
        int points;
        int gf;
        int ga;

        void add(int scored, int conceded) {
            gf += scored;
            ga += conceded;
            if (scored > conceded) points += 3;
            else if (scored == conceded) points += 1;
        }

        int gd() {
            return gf - ga;
        }
    }

    private static final class EntryAccumulator {
        final Season.CupEntry entry;
        final String displayName;
        final Team team;
        int played;
        int wins;
        int draws;
        int losses;
        int goalsFor;
        int goalsAgainst;
        int points;

        EntryAccumulator(Season.CupEntry entry, String displayName, Team team) {
            this.entry = entry;
            this.displayName = displayName;
            this.team = team;
        }

        void addMatch(int gf, int ga) {
            played++;
            goalsFor += gf;
            goalsAgainst += ga;
            if (gf > ga) {
                wins++;
                points += 3;
            } else if (gf == ga) {
                draws++;
                points += 1;
            } else {
                losses++;
            }
        }

        int goalDifference() {
            return goalsFor - goalsAgainst;
        }

        BigDecimal ppgRaw() {
            if (played == 0) return BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
            return BigDecimal.valueOf(points).divide(BigDecimal.valueOf(played), 4, RoundingMode.HALF_UP);
        }

        BigDecimal gdPerMatchRaw() {
            if (played == 0) return BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
            return BigDecimal.valueOf(goalDifference()).divide(BigDecimal.valueOf(played), 4, RoundingMode.HALF_UP);
        }

        BigDecimal gfPerMatchRaw() {
            if (played == 0) return BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
            return BigDecimal.valueOf(goalsFor).divide(BigDecimal.valueOf(played), 4, RoundingMode.HALF_UP);
        }

        BigDecimal ppg() {
            if (played == 0) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            return BigDecimal.valueOf(points).divide(BigDecimal.valueOf(played), 2, RoundingMode.HALF_UP);
        }

        BigDecimal gdPerMatch() {
            if (played == 0) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            return BigDecimal.valueOf(goalDifference()).divide(BigDecimal.valueOf(played), 2, RoundingMode.HALF_UP);
        }

        BigDecimal gfPerMatch() {
            if (played == 0) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            return BigDecimal.valueOf(goalsFor).divide(BigDecimal.valueOf(played), 2, RoundingMode.HALF_UP);
        }

        CupStandingRowDto toRowDto(
                int position,
                String qualificationStatus,
                String swissZone,
                boolean qualified,
                Map<String, Player> playersMap
        ) {
            return new CupStandingRowDto(
                    entry.getEntryId(),
                    entry.getTeamId(),
                    team != null ? team.getAssetId() : null,
                    team != null ? team.getLogoUrl() : null,
                    TeamShieldDto.fromTeam(team),
                    displayName,
                    entry.getPlayerIds() != null ? List.copyOf(entry.getPlayerIds()) : List.of(),
                    resolvePlayerImageUrls(entry.getPlayerIds(), playersMap),
                    entry.getSeed(),
                    position,
                    played,
                    wins,
                    draws,
                    losses,
                    goalsFor,
                    goalsAgainst,
                    goalDifference(),
                    points,
                    ppg(),
                    gdPerMatch(),
                    gfPerMatch(),
                    qualificationStatus,
                    swissZone,
                    qualified
            );
        }
    }

    private static List<String> resolvePlayerImageUrls(List<String> playerIds, Map<String, Player> playersMap) {
        if (playerIds == null || playerIds.isEmpty() || playersMap == null || playersMap.isEmpty()) {
            return List.of();
        }
        List<String> urls = new ArrayList<>(playerIds.size());
        for (String id : playerIds) {
            Player p = id != null ? playersMap.get(id) : null;
            String img = p != null && p.getImageUrl() != null ? p.getImageUrl().trim() : "";
            urls.add(img);
        }
        return List.copyOf(urls);
    }
}
