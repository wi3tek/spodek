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
                    hasExistingBracket,
                    finishedStageMatches,
                    teamsMap,
                    leagueAliases
            );
        }

        if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stageStructure)) {
            List<CupBracketSlotDto> bracketSlots = buildBracketOnlySuggestedSlots(
                    cfg.getEntries(), knockoutTargetSize, teamsMap, leagueAliases);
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
                    bracketSlots
            );
        }

        return computeGroupsResponse(
                season.getId(),
                cfg,
                knockoutTargetSize,
                tieBreaker,
                crossGroupMethod,
                bracketMode,
                hasExistingBracket,
                finishedStageMatches,
                teamsMap,
                leagueAliases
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
        boolean hasExisting = cfg.getCupBracketSlots() != null && !cfg.getCupBracketSlots().isEmpty();
        boolean overwrite = request != null && request.overwriteExisting();
        if (hasExisting && !overwrite) {
            throw new IllegalStateException("Drabinka pucharowa została już wygenerowana. Potwierdź nadpisanie.");
        }

        List<CupBracketSlotDto> candidateSlots = (request != null && request.slots() != null && !request.slots().isEmpty())
                ? request.slots()
                : computeStandings(season, null, null).suggestedSlots();

        if (candidateSlots == null || candidateSlots.isEmpty()) {
            throw new IllegalStateException("Brak uczestników do wygenerowania par drabinki.");
        }

        validateBracketSlots(candidateSlots);

        List<Season.CupBracketSlot> normalizedSlots = new ArrayList<>();
        for (int i = 0; i < candidateSlots.size(); i++) {
            CupBracketSlotDto dto = candidateSlots.get(i);
            Season.CupBracketSlot slot = normalizeBracketSlot(dto, i);
            normalizedSlots.add(slot);
        }

        List<Season.CupBracketSlot> fullTreeSlots = cupBracketService.initializeBracketTree(cfg, normalizedSlots);
        Season saved = seasonRepository.save(season);
        if (saved.getLeagueId() != null) {
            liveEventPublisher.publishEvent(saved.getId(), saved.getLeagueId());
        }
        log.info("🏆 Wygenerowano {} slotów drabinki dla pucharu {}", fullTreeSlots.size(), seasonId);
        return saved;
    }

    private CupStandingsResponse computeSwissResponse(
            String seasonId,
            Season.CupConfig cfg,
            int knockoutTargetSize,
            String tieBreaker,
            String crossGroupMethod,
            String bracketMode,
            boolean hasExistingBracket,
            List<Match> finishedStageMatches,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        List<Season.CupEntry> swissEntries = resolveSwissEntries(cfg);
        List<Match> swissMatches = finishedStageMatches.stream()
                .filter(m -> matchesBelongToPool(m, swissEntries, "SWISS", bracketMode))
                .toList();

        List<EntryAccumulator> ranked = rankEntries(
                swissEntries, swissMatches, bracketMode, tieBreaker, teamsMap, leagueAliases);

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
            swissRows.add(ranked.get(i).toRowDto(pos, qualStatus, zone, qualified));
        }

        List<CupBracketSlotDto> suggestedSlots = buildSwissSuggestedSlots(swissRows, knockoutTargetSize, directLimit, playoffLimit);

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
                suggestedSlots
        );
    }

    private CupStandingsResponse computeGroupsResponse(
            String seasonId,
            Season.CupConfig cfg,
            int knockoutTargetSize,
            String tieBreaker,
            String crossGroupMethod,
            String bracketMode,
            boolean hasExistingBracket,
            List<Match> finishedStageMatches,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        List<Season.CupGroupConfig> groupConfigs = cfg.getCupGroups() != null ? cfg.getCupGroups() : List.of();
        List<GroupComputation> groupComputations = new ArrayList<>();

        for (Season.CupGroupConfig group : groupConfigs) {
            List<Season.CupEntry> entries = group.getEntries() != null ? group.getEntries() : List.of();
            List<Match> groupMatches = finishedStageMatches.stream()
                    .filter(m -> matchesBelongToGroup(m, group, bracketMode))
                    .toList();
            List<EntryAccumulator> ranked = rankEntries(
                    entries, groupMatches, bracketMode, tieBreaker, teamsMap, leagueAliases);
            groupComputations.add(new GroupComputation(group, entries, groupMatches, ranked));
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

        Set<String> crossQualifiedEntryIds = new HashSet<>();
        CupCrossGroupRankingDto crossGroupRanking = null;
        if (targetCrossRank != null && qualifyingCrossSlots > 0) {
            crossGroupRanking = buildCrossGroupRanking(
                    nonEmptyGroups,
                    targetCrossRank,
                    qualifyingCrossSlots,
                    crossGroupMethod,
                    bracketMode
            );
            for (CupCrossGroupRowDto row : crossGroupRanking.entries()) {
                if (row.qualified()) {
                    crossQualifiedEntryIds.add(row.entryId());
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

                CupStandingRowDto rowDto = acc.toRowDto(pos, status, null, qualified);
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

        List<CupBracketSlotDto> suggestedSlots = buildGroupStageSuggestedSlots(
                directWinners, directOther, crossQualifiers, crossGroupRanking, knockoutTargetSize);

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
                suggestedSlots
        );
    }

    private CupCrossGroupRankingDto buildCrossGroupRanking(
            List<GroupComputation> nonEmptyGroups,
            int targetRank,
            int qualifyingSlots,
            String crossGroupMethod,
            String bracketMode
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
                int dropCount = gc.ranked.size() - minGroupSize;
                Set<String> droppedEntryIds = new HashSet<>();
                List<String> droppedNames = new ArrayList<>();
                for (int idx = gc.ranked.size() - dropCount; idx < gc.ranked.size(); idx++) {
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

        Comparator<CrossGroupCandidate> comparator = usePpg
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

        comparator = comparator
                .thenComparing(c -> c.acc.entry.getSeed(), Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(c -> c.acc.displayName, String.CASE_INSENSITIVE_ORDER)
                .thenComparing(c -> c.acc.entry.getEntryId(), String.CASE_INSENSITIVE_ORDER);

        candidates.sort(comparator);

        List<CupCrossGroupRowDto> rows = new ArrayList<>(candidates.size());
        for (int i = 0; i < candidates.size(); i++) {
            CrossGroupCandidate c = candidates.get(i);
            boolean qualified = i < qualifyingSlots;
            Team t = c.acc.team;
            rows.add(new CupCrossGroupRowDto(
                    i + 1,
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

        return new CupCrossGroupRankingDto(
                targetRank,
                qualifyingSlots,
                crossGroupMethod,
                mixedGroupSizes,
                minGroupSize,
                rows
        );
    }

    private List<EntryAccumulator> rankEntries(
            List<Season.CupEntry> entries,
            List<Match> matches,
            String bracketMode,
            String tieBreaker,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        if (entries == null || entries.isEmpty()) {
            return List.of();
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
                resolved.addAll(breakTieGroup(tiedGroup, pairRecords, uefaH2hFirst));
            }
            i = j;
        }
        return resolved;
    }

    private List<EntryAccumulator> breakTieGroup(
            List<EntryAccumulator> tiedGroup,
            List<PairMatchRecord> allMatches,
            boolean uefaH2hFirst
    ) {
        if (tiedGroup.size() <= 1) {
            return tiedGroup;
        }

        if (uefaH2hFirst) {
            return sortByH2hThenOverall(tiedGroup, allMatches, true);
        } else {
            // FIFA: Pkt -> bilans bramek -> strzelone -> H2H -> fallback
            tiedGroup.sort(Comparator
                    .comparingInt((EntryAccumulator a) -> a.goalDifference()).reversed()
                    .thenComparing(Comparator.comparingInt((EntryAccumulator a) -> a.goalsFor).reversed()));

            List<EntryAccumulator> result = new ArrayList<>(tiedGroup.size());
            int i = 0;
            while (i < tiedGroup.size()) {
                int j = i + 1;
                while (j < tiedGroup.size()
                        && tiedGroup.get(j).goalDifference() == tiedGroup.get(i).goalDifference()
                        && tiedGroup.get(j).goalsFor == tiedGroup.get(i).goalsFor) {
                    j++;
                }
                if (j - i == 1) {
                    result.add(tiedGroup.get(i));
                } else {
                    List<EntryAccumulator> subTied = new ArrayList<>(tiedGroup.subList(i, j));
                    result.addAll(sortByH2hThenOverall(subTied, allMatches, false));
                }
                i = j;
            }
            return result;
        }
    }

    private List<EntryAccumulator> sortByH2hThenOverall(
            List<EntryAccumulator> tiedGroup,
            List<PairMatchRecord> allMatches,
            boolean applyOverallAfterH2h
    ) {
        if (tiedGroup.size() <= 1) {
            return tiedGroup;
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

        List<EntryAccumulator> result = new ArrayList<>(tiedGroup.size());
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
                result.addAll(sortByH2hThenOverall(sub, allMatches, applyOverallAfterH2h));
            } else if (sub.size() > 1) {
                sub.sort(overallFallbackComparator(applyOverallAfterH2h));
                result.addAll(sub);
            } else {
                result.addAll(sub);
            }
            i = j;
        }
        return result;
    }

    private Comparator<EntryAccumulator> overallFallbackComparator(boolean includeGoalDiffAndGf) {
        Comparator<EntryAccumulator> cmp = includeGoalDiffAndGf
                ? Comparator.comparingInt((EntryAccumulator a) -> a.goalDifference()).reversed()
                        .thenComparing(Comparator.comparingInt((EntryAccumulator a) -> a.goalsFor).reversed())
                        .thenComparing(Comparator.comparingInt((EntryAccumulator a) -> a.wins).reversed())
                : Comparator.comparingInt((EntryAccumulator a) -> a.wins).reversed();

        return cmp
                .thenComparing(a -> a.entry.getSeed(), Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(a -> a.entry.getGroupOrder(), Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(a -> a.displayName, String.CASE_INSENSITIVE_ORDER)
                .thenComparing(a -> a.entry.getEntryId(), String.CASE_INSENSITIVE_ORDER);
    }

    private List<CupBracketSlotDto> buildGroupStageSuggestedSlots(
            List<SeededQualifier> directWinners,
            List<SeededQualifier> directOther,
            List<SeededQualifier> crossQualifiers,
            CupCrossGroupRankingDto crossRanking,
            int knockoutTargetSize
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

        List<SeededQualifier> ordered = new ArrayList<>();
        ordered.addAll(directWinners);
        ordered.addAll(directOther);
        ordered.addAll(crossQualifiers);

        if (ordered.isEmpty()) {
            return List.of();
        }

        int slotSize = normalizeKnockoutTargetSize(Math.max(knockoutTargetSize, ordered.size()));
        int pairCount = Math.max(1, slotSize / 2);
        String roundName = resolveKnockoutRoundName(slotSize);

        // Parowanie 1 vs N, 2 vs N-1 z próbą uniknięcia pary z tej samej grupy
        List<SeededQualifier> padded = new ArrayList<>(slotSize);
        for (int i = 0; i < slotSize; i++) {
            padded.add(i < ordered.size() ? ordered.get(i) : null);
        }

        List<SeededQualifier[]> pairs = new ArrayList<>(pairCount);
        for (int i = 0; i < pairCount; i++) {
            pairs.add(new SeededQualifier[]{ padded.get(i), padded.get(slotSize - 1 - i) });
        }

        // Prosta korekta unikająca kolizji z tej samej grupy w pierwszej rundzie pucharowej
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

    private List<CupBracketSlotDto> buildSwissSuggestedSlots(
            List<CupStandingRowDto> swissRows,
            int knockoutTargetSize,
            int directLimit,
            int playoffLimit
    ) {
        if (swissRows.isEmpty()) {
            return List.of();
        }

        String directRound = resolveKnockoutRoundName(knockoutTargetSize);
        if (swissRows.size() <= directLimit) {
            int pairCount = Math.max(1, directLimit / 2);
            List<CupBracketSlotDto> slots = new ArrayList<>(pairCount);
            for (int i = 0; i < pairCount; i++) {
                CupStandingRowDto home = i < swissRows.size() ? swissRows.get(i) : null;
                int oppIdx = (pairCount * 2) - 1 - i;
                CupStandingRowDto away = oppIdx < swissRows.size() && oppIdx != i ? swissRows.get(oppIdx) : null;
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
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        if (rawEntries == null || rawEntries.isEmpty()) {
            return List.of();
        }
        List<Season.CupEntry> sorted = new ArrayList<>(rawEntries);
        sorted.sort(Comparator
                .comparing(Season.CupEntry::getSeed, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(Season.CupEntry::getGroupOrder, Comparator.nullsLast(Comparator.naturalOrder())));

        int slotSize = normalizeKnockoutTargetSize(Math.max(knockoutTargetSize, sorted.size()));
        int pairCount = Math.max(1, slotSize / 2);
        String roundName = resolveKnockoutRoundName(slotSize);

        List<CupStandingRowDto> rows = new ArrayList<>(sorted.size());
        for (int i = 0; i < sorted.size(); i++) {
            Season.CupEntry e = sorted.get(i);
            Team t = e.getTeamId() != null ? teamsMap.get(e.getTeamId()) : null;
            String name = t != null
                    ? LeagueTeamAliasService.resolveDisplayName(t, leagueAliases)
                    : (e.getDisplayName() != null ? e.getDisplayName() : "Uczestnik");
            rows.add(new EntryAccumulator(e, name, t).toRowDto(i + 1, "DIRECT", null, true));
        }

        List<CupBracketSlotDto> slots = new ArrayList<>(pairCount);
        for (int i = 0; i < pairCount; i++) {
            CupStandingRowDto h = i < rows.size() ? rows.get(i) : null;
            int awayIdx = slotSize - 1 - i;
            CupStandingRowDto a = awayIdx < rows.size() && awayIdx != i ? rows.get(awayIdx) : null;
            slots.add(buildSlotDto(roundName + "-" + (i + 1), roundName, i, h, a, null, null, false));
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
                winnerEntryId,
                slotId,
                nextSlotId,
                nextSlotSide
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
            case 4 -> "PLAYOFF_4";
            case 8 -> "PLAYOFF_8";
            case 32 -> "PLAYOFF_32";
            default -> "PLAYOFF_16";
        };
    }

    private record PairMatchRecord(String homeId, String awayId, int homeGoals, int awayGoals) {}

    private record SeededQualifier(String groupId, int groupRank, CupStandingRowDto row) {}

    private record GroupComputation(
            Season.CupGroupConfig group,
            List<Season.CupEntry> entries,
            List<Match> matches,
            List<EntryAccumulator> ranked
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

        CupStandingRowDto toRowDto(int position, String qualificationStatus, String swissZone, boolean qualified) {
            return new CupStandingRowDto(
                    entry.getEntryId(),
                    entry.getTeamId(),
                    team != null ? team.getAssetId() : null,
                    team != null ? team.getLogoUrl() : null,
                    TeamShieldDto.fromTeam(team),
                    displayName,
                    entry.getPlayerIds() != null ? List.copyOf(entry.getPlayerIds()) : List.of(),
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
}
