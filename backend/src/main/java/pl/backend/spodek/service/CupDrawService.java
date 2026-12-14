package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.CupDrawDtos.*;
import pl.backend.spodek.dto.TeamShieldDto;
import pl.backend.spodek.event.LiveEventPublisher;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.SeasonRepository;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class CupDrawService {

    private final SeasonRepository seasonRepository;
    private final AdminService adminService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final CupScheduleService cupScheduleService;
    private final CupBracketService cupBracketService;
    private final LiveEventPublisher liveEventPublisher;
    private final CacheManager cacheManager;

    private final SecureRandom secureRandom = new SecureRandom();

    public CupDrawStateDto getDrawState(String seasonId) {
        Season season = loadCupSeasonOrThrow(seasonId);
        return buildDrawState(season);
    }

    public CupDrawStateDto drawNextBall(String seasonId) {
        Season season = loadDrawableCupSeasonOrThrow(seasonId);
        Season.CupConfig cfg = season.getCupConfig();
        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(season.getLeagueId());

        boolean drew = drawOneBallInternal(season, cfg, teamsMap, leagueAliases);
        if (!drew) {
            throw new IllegalStateException("Wszystkie kule zostały już wylosowane.");
        }
        return saveEvictPublishAndBuild(season);
    }

    public CupDrawStateDto drawNextPot(String seasonId) {
        Season season = loadDrawableCupSeasonOrThrow(seasonId);
        Season.CupConfig cfg = season.getCupConfig();
        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(season.getLeagueId());

        List<Season.CupEntry> pool = collectPoolEntries(cfg);
        Map<Integer, List<Season.CupEntry>> potsMap = buildEffectivePots(cfg, pool);
        Set<String> drawnSet = safeDrawnEntryIds(cfg);
        Integer targetPot = findCurrentPotNumber(potsMap, drawnSet);
        if (targetPot == null) {
            throw new IllegalStateException("Wszystkie koszyki zostały już wylosowane.");
        }

        List<Season.CupEntry> potEntries = potsMap.getOrDefault(targetPot, List.of());
        long remainingInPot = potEntries.stream()
                .filter(e -> !drawnSet.contains(e.getEntryId()))
                .count();
        for (long i = 0; i < remainingInPot; i++) {
            if (!drawOneBallInternal(season, cfg, teamsMap, leagueAliases)) {
                break;
            }
        }
        return saveEvictPublishAndBuild(season);
    }

    public CupDrawStateDto drawAllRemaining(String seasonId) {
        Season season = loadDrawableCupSeasonOrThrow(seasonId);
        Season.CupConfig cfg = season.getCupConfig();
        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(season.getLeagueId());

        int guard = 0;
        while (!cfg.isDrawCompleted() && guard < 512) {
            if (!drawOneBallInternal(season, cfg, teamsMap, leagueAliases)) {
                break;
            }
            guard++;
        }
        return saveEvictPublishAndBuild(season);
    }

    public CupDrawStateDto resetDraw(String seasonId) {
        Season season = loadCupSeasonOrThrow(seasonId);
        if (Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus())) {
            throw new IllegalStateException("Zakończony puchar nie może być modyfikowany.");
        }
        Season.CupConfig cfg = season.getCupConfig();
        if (cupScheduleService.hasPlayedOrWalkoverActivity(seasonId, cfg)) {
            throw new IllegalStateException("Nie można zresetować losowania po rozegraniu meczu lub przyznaniu walkowera.");
        }
        String stage = resolveStageStructure(cfg);
        if (Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(stage)) {
            throw new IllegalStateException("Faza ligowa Swiss nie korzysta z losowania koszyków.");
        }

        List<Season.CupEntry> pool = collectPoolEntries(cfg);
        cfg.setEntries(new ArrayList<>(pool));
        if (cfg.getCupGroups() != null) {
            for (Season.CupGroupConfig g : cfg.getCupGroups()) {
                if (g != null) {
                    g.setEntries(new ArrayList<>());
                }
            }
        }
        cfg.setGroupFixtures(new ArrayList<>());
        if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stage)) {
            cfg.setCupBracketSlots(cupScheduleService.createEmptyFirstRoundSlots(cfg));
        } else {
            cfg.setCupBracketSlots(new ArrayList<>());
        }
        cfg.setDrawStatus(Season.CupConfig.DRAW_STATUS_PENDING);
        cfg.setDrawnPots(new ArrayList<>());
        cfg.setDrawnEntryIds(new ArrayList<>());
        cfg.setLastDrawEvent(null);
        cfg.setTieResolutionRequired(false);
        cfg.setManualTieResolutions(new LinkedHashMap<>());

        return saveEvictPublishAndBuild(season);
    }

    public CupDrawStateDto buildDrawState(Season season) {
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            return null;
        }
        Season.CupConfig cfg = season.getCupConfig();
        String stage = resolveStageStructure(cfg);
        String bracketMode = cfg.getBracketMode() != null
                ? cfg.getBracketMode()
                : Season.CupConfig.BRACKET_MODE_CLUB_TEAMS;
        String drawStatus = normalizeDrawStatus(cfg);

        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = season.getLeagueId() != null
                ? leagueTeamAliasService.getAliasMap(season.getLeagueId())
                : Map.of();

        List<Season.CupEntry> pool = collectPoolEntries(cfg);
        Map<Integer, List<Season.CupEntry>> potsMap = buildEffectivePots(cfg, pool);
        Set<String> drawnSet = safeDrawnEntryIds(cfg);
        Integer currentPotNumber = Season.CupConfig.DRAW_STATUS_COMPLETED.equals(drawStatus)
                ? null
                : findCurrentPotNumber(potsMap, drawnSet);

        Map<String, TargetPlacement> placements = indexTargetPlacements(cfg, stage);

        List<CupDrawPotDto> potDtos = new ArrayList<>();
        for (Map.Entry<Integer, List<Season.CupEntry>> entry : potsMap.entrySet()) {
            int potNum = entry.getKey();
            List<Season.CupEntry> balls = entry.getValue();
            List<CupDrawBallDto> ballDtos = new ArrayList<>(balls.size());
            int remaining = 0;
            for (Season.CupEntry ce : balls) {
                boolean isDrawn = drawnSet.contains(ce.getEntryId())
                        || placements.containsKey(ce.getEntryId());
                if (!isDrawn) {
                    remaining++;
                }
                TargetPlacement tp = placements.get(ce.getEntryId());
                ballDtos.add(toBallDto(ce, potNum, isDrawn, tp, teamsMap, leagueAliases));
            }
            boolean potDrawn = (cfg.getDrawnPots() != null && cfg.getDrawnPots().contains(potNum))
                    || (Season.CupConfig.DRAW_STATUS_COMPLETED.equals(drawStatus) && remaining == 0);
            boolean isCurrent = currentPotNumber != null && currentPotNumber == potNum;
            potDtos.add(new CupDrawPotDto(
                    potNum,
                    potDrawn,
                    isCurrent,
                    balls.size(),
                    remaining,
                    ballDtos
            ));
        }

        List<CupDrawGroupDto> groupDtos = new ArrayList<>();
        if (Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stage) && cfg.getCupGroups() != null) {
            for (Season.CupGroupConfig g : cfg.getCupGroups()) {
                if (g == null) continue;
                List<CupDrawBallDto> groupBalls = new ArrayList<>();
                if (g.getEntries() != null) {
                    for (Season.CupEntry ge : g.getEntries()) {
                        if (ge == null) continue;
                        Integer potNum = resolveEntryPotNumber(potsMap, ge.getEntryId());
                        TargetPlacement tp = new TargetPlacement("GROUP", g.getGroupId(), g.getName(), null);
                        groupBalls.add(toBallDto(ge, potNum, true, tp, teamsMap, leagueAliases));
                    }
                }
                int maxSize = g.getMaxSize() != null ? g.getMaxSize() : Math.max(3, groupBalls.size());
                groupDtos.add(new CupDrawGroupDto(g.getGroupId(), g.getName(), maxSize, groupBalls));
            }
        }

        List<CupDrawSlotDto> slotDtos = new ArrayList<>();
        if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stage) && cfg.getCupBracketSlots() != null) {
            Map<String, Season.CupEntry> entryById = new LinkedHashMap<>();
            for (Season.CupEntry ce : pool) {
                entryById.put(ce.getEntryId(), ce);
            }
            List<Season.CupBracketSlot> sorted = cfg.getCupBracketSlots().stream()
                    .filter(Objects::nonNull)
                    .sorted(CupBracketService.slotOrderComparator())
                    .toList();
            String firstRound = sorted.isEmpty() ? null : sorted.getFirst().getRound();
            for (Season.CupBracketSlot sl : sorted) {
                if (firstRound != null && !firstRound.equalsIgnoreCase(sl.getRound())) {
                    continue;
                }
                CupDrawBallDto homeBall = buildSlotSideBall(sl.getHomeEntryId(), entryById, potsMap,
                        new TargetPlacement("BRACKET_SLOT", sl.getSlotId(), "#" + (sl.getSlotIndex() + 1), "HOME"),
                        teamsMap, leagueAliases);
                CupDrawBallDto awayBall = buildSlotSideBall(sl.getAwayEntryId(), entryById, potsMap,
                        new TargetPlacement("BRACKET_SLOT", sl.getSlotId(), "#" + (sl.getSlotIndex() + 1), "AWAY"),
                        teamsMap, leagueAliases);
                slotDtos.add(new CupDrawSlotDto(
                        sl.getSlotId(),
                        sl.getRound(),
                        sl.getSlotIndex(),
                        homeBall,
                        awayBall,
                        sl.isHomeBye(),
                        sl.isAwayBye()
                ));
            }
        }

        CupDrawLastBallDto lastBallDto = toLastBallDto(cfg.getLastDrawEvent(), teamsMap, leagueAliases);
        int totalBalls = pool.size();
        int drawnBalls = Season.CupConfig.DRAW_STATUS_COMPLETED.equals(drawStatus)
                ? totalBalls
                : Math.min(totalBalls, drawnSet.size());

        return new CupDrawStateDto(
                season.getId(),
                drawStatus,
                stage,
                bracketMode,
                potsMap.size(),
                cfg.getDrawnPots() != null ? List.copyOf(cfg.getDrawnPots()) : List.of(),
                cfg.getDrawnEntryIds() != null ? List.copyOf(cfg.getDrawnEntryIds()) : List.of(),
                currentPotNumber,
                totalBalls,
                drawnBalls,
                lastBallDto,
                potDtos,
                groupDtos,
                slotDtos
        );
    }

    private boolean drawOneBallInternal(
            Season season,
            Season.CupConfig cfg,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        List<Season.CupEntry> pool = collectPoolEntries(cfg);
        if (pool.isEmpty()) {
            cfg.setDrawStatus(Season.CupConfig.DRAW_STATUS_COMPLETED);
            return false;
        }
        if (cfg.getEntries() == null || cfg.getEntries().isEmpty()) {
            cfg.setEntries(new ArrayList<>(pool));
        }

        Map<Integer, List<Season.CupEntry>> potsMap = buildEffectivePots(cfg, pool);
        Set<String> drawnSet = safeDrawnEntryIds(cfg);
        Integer currentPot = findCurrentPotNumber(potsMap, drawnSet);
        if (currentPot == null) {
            finalizeCompletedDraw(cfg, teamsMap, leagueAliases);
            return false;
        }

        List<Season.CupEntry> potEntries = potsMap.getOrDefault(currentPot, List.of());
        List<Season.CupEntry> remaining = potEntries.stream()
                .filter(e -> !drawnSet.contains(e.getEntryId()))
                .toList();
        if (remaining.isEmpty()) {
            markPotDrawnIfNeeded(cfg, currentPot);
            return drawOneBallInternal(season, cfg, teamsMap, leagueAliases);
        }

        Season.CupEntry picked = remaining.get(secureRandom.nextInt(remaining.size()));
        String stage = resolveStageStructure(cfg);

        Season.CupDrawEvent event = new Season.CupDrawEvent();
        event.setEntryId(picked.getEntryId());
        event.setDisplayName(resolveEntryDisplayName(picked, teamsMap, leagueAliases));
        event.setTeamId(picked.getTeamId());
        event.setPotNumber(currentPot);
        event.setDrawnAt(LocalDateTime.now());
        event.setTotalBalls(pool.size());

        if (Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stage)) {
            Season.CupGroupConfig targetGroup = pickTargetGroupForPotBall(cfg, currentPot, potsMap);
            Season.CupEntry copy = cloneEntry(picked);
            if (targetGroup.getEntries() == null) {
                targetGroup.setEntries(new ArrayList<>());
            }
            copy.setGroupOrder(targetGroup.getEntries().size() + 1);
            targetGroup.getEntries().add(copy);

            event.setTargetType("GROUP");
            event.setTargetId(targetGroup.getGroupId());
            event.setTargetLabel(targetGroup.getName());
            event.setTargetSide(null);
        } else if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stage)) {
            if (cfg.getCupBracketSlots() == null || cfg.getCupBracketSlots().isEmpty()) {
                cfg.setCupBracketSlots(cupScheduleService.createEmptyFirstRoundSlots(cfg));
            }
            List<Season.CupBracketSlot> slots = cfg.getCupBracketSlots();
            List<Season.CupBracketSlot> needHome = slots.stream()
                    .filter(s -> isBlank(s.getHomeEntryId()))
                    .toList();
            Season.CupBracketSlot chosenSlot;
            boolean isHome;
            if (!needHome.isEmpty()) {
                chosenSlot = needHome.get(secureRandom.nextInt(needHome.size()));
                isHome = true;
            } else {
                List<Season.CupBracketSlot> needAway = slots.stream()
                        .filter(s -> isBlank(s.getAwayEntryId()))
                        .toList();
                if (needAway.isEmpty()) {
                    throw new IllegalStateException("Brak wolnych miejsc w drabince.");
                }
                chosenSlot = needAway.get(secureRandom.nextInt(needAway.size()));
                isHome = false;
            }
            cupScheduleService.applyEntryToSlotSide(chosenSlot, isHome, picked, teamsMap, leagueAliases);
            event.setTargetType("BRACKET_SLOT");
            event.setTargetId(chosenSlot.getSlotId());
            event.setTargetLabel("#" + (chosenSlot.getSlotIndex() + 1));
            event.setTargetSide(isHome ? "HOME" : "AWAY");
        } else {
            throw new IllegalStateException("Ten tryb pucharu nie obsługuje losowania kul.");
        }

        if (cfg.getDrawnEntryIds() == null) {
            cfg.setDrawnEntryIds(new ArrayList<>());
        }
        cfg.getDrawnEntryIds().add(picked.getEntryId());
        drawnSet.add(picked.getEntryId());

        event.setBallNumber(cfg.getDrawnEntryIds().size());
        cfg.setLastDrawEvent(event);

        boolean potFinished = potEntries.stream().allMatch(e -> drawnSet.contains(e.getEntryId()));
        if (potFinished) {
            markPotDrawnIfNeeded(cfg, currentPot);
        }

        boolean allDrawn = pool.stream().allMatch(e -> drawnSet.contains(e.getEntryId()));
        if (allDrawn) {
            finalizeCompletedDraw(cfg, teamsMap, leagueAliases);
        } else {
            cfg.setDrawStatus(Season.CupConfig.DRAW_STATUS_IN_PROGRESS);
        }

        return true;
    }

    private void finalizeCompletedDraw(
            Season.CupConfig cfg,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        cfg.setDrawStatus(Season.CupConfig.DRAW_STATUS_COMPLETED);
        String stage = resolveStageStructure(cfg);
        if (Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stage)) {
            cfg.setGroupFixtures(cupScheduleService.generateRoundRobinGroupFixtures(cfg.getCupGroups()));
        } else if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stage)) {
            List<Season.CupBracketSlot> slots = cfg.getCupBracketSlots() != null
                    ? cfg.getCupBracketSlots()
                    : new ArrayList<>();
            for (Season.CupBracketSlot slot : slots) {
                if (slot == null) continue;
                boolean homeEmpty = isBlank(slot.getHomeEntryId());
                boolean awayEmpty = isBlank(slot.getAwayEntryId());
                if (homeEmpty && !awayEmpty) {
                    slot.setHomeBye(true);
                    slot.setWinnerEntryId(slot.getAwayEntryId());
                } else if (awayEmpty && !homeEmpty) {
                    slot.setAwayBye(true);
                    slot.setWinnerEntryId(slot.getHomeEntryId());
                }
            }
            if (!slots.isEmpty()) {
                cupBracketService.initializeBracketTree(cfg, slots);
            }
        }
    }

    private Season.CupGroupConfig pickTargetGroupForPotBall(
            Season.CupConfig cfg,
            int currentPot,
            Map<Integer, List<Season.CupEntry>> potsMap
    ) {
        List<Season.CupGroupConfig> groups = cfg.getCupGroups();
        if (groups == null || groups.isEmpty()) {
            throw new IllegalStateException("Brak zdefiniowanych grup w pucharze.");
        }

        Set<String> potEntryIds = new HashSet<>();
        for (Season.CupEntry e : potsMap.getOrDefault(currentPot, List.of())) {
            potEntryIds.add(e.getEntryId());
        }

        Set<Integer> usedGroups = new HashSet<>();
        for (int i = 0; i < groups.size(); i++) {
            Season.CupGroupConfig g = groups.get(i);
            if (g.getEntries() != null && g.getEntries().stream().anyMatch(e -> potEntryIds.contains(e.getEntryId()))) {
                usedGroups.add(i);
            }
        }

        List<Integer> unusedWithCap = new ArrayList<>();
        List<Integer> unusedAny = new ArrayList<>();
        List<Integer> anyWithCap = new ArrayList<>();
        List<Integer> allIndices = new ArrayList<>();

        for (int i = 0; i < groups.size(); i++) {
            allIndices.add(i);
            int currentSize = groups.get(i).getEntries() != null ? groups.get(i).getEntries().size() : 0;
            int maxSize = groups.get(i).getMaxSize() != null ? Math.max(3, groups.get(i).getMaxSize()) : 4;
            boolean hasCap = currentSize < maxSize;
            boolean unused = !usedGroups.contains(i);
            if (unused && hasCap) unusedWithCap.add(i);
            if (unused) unusedAny.add(i);
            if (hasCap) anyWithCap.add(i);
        }

        List<Integer> pool = !unusedWithCap.isEmpty()
                ? unusedWithCap
                : (!unusedAny.isEmpty() ? unusedAny : (!anyWithCap.isEmpty() ? anyWithCap : allIndices));

        int bestRemaining = Integer.MIN_VALUE;
        for (int idx : pool) {
            int currentSize = groups.get(idx).getEntries() != null ? groups.get(idx).getEntries().size() : 0;
            int maxSize = groups.get(idx).getMaxSize() != null ? Math.max(3, groups.get(idx).getMaxSize()) : 4;
            int rem = maxSize - currentSize;
            if (rem > bestRemaining) {
                bestRemaining = rem;
            }
        }
        final int targetRem = bestRemaining;
        List<Integer> best = new ArrayList<>();
        for (int idx : pool) {
            int currentSize = groups.get(idx).getEntries() != null ? groups.get(idx).getEntries().size() : 0;
            int maxSize = groups.get(idx).getMaxSize() != null ? Math.max(3, groups.get(idx).getMaxSize()) : 4;
            if ((maxSize - currentSize) == targetRem) {
                best.add(idx);
            }
        }
        int chosenIdx = best.get(secureRandom.nextInt(best.size()));
        return groups.get(chosenIdx);
    }

    private CupDrawStateDto saveEvictPublishAndBuild(Season season) {
        Season saved = seasonRepository.save(season);
        evictSeasonAndLiveCaches(saved);
        if (saved.getLeagueId() != null) {
            liveEventPublisher.publishEvent(saved.getId(), saved.getLeagueId());
        }
        return buildDrawState(saved);
    }

    private void evictSeasonAndLiveCaches(Season season) {
        if (cacheManager == null || season == null) {
            return;
        }
        Cache byId = cacheManager.getCache("seasonById");
        if (byId != null && season.getId() != null) {
            byId.evict(season.getId());
        }
        Cache byCode = cacheManager.getCache("seasonByCode");
        if (byCode != null) {
            if (season.getLiveCode() != null) {
                byCode.evict(season.getLiveCode());
            } else {
                byCode.clear();
            }
        }
        Cache live = cacheManager.getCache("liveResponse");
        if (live != null) {
            if (season.getLiveCode() != null) {
                live.evict(season.getLiveCode());
            } else {
                live.clear();
            }
        }
    }

    private Season loadCupSeasonOrThrow(String seasonId) {
        Season season = seasonRepository.findById(seasonId)
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu/pucharu: " + seasonId));
        if (!season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }
        return season;
    }

    private Season loadDrawableCupSeasonOrThrow(String seasonId) {
        Season season = loadCupSeasonOrThrow(seasonId);
        if (Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus())) {
            throw new IllegalStateException("Zakończony puchar nie może być modyfikowany.");
        }
        Season.CupConfig cfg = season.getCupConfig();
        if (cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie tego pucharu zostało już zakończone.");
        }
        String stage = resolveStageStructure(cfg);
        if (Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(stage)) {
            throw new IllegalStateException("Faza ligowa Swiss nie korzysta z losowania koszyków.");
        }
        if (cupScheduleService.hasPlayedOrWalkoverActivity(seasonId, cfg)) {
            throw new IllegalStateException("Nie można losować po rozegraniu meczu lub przyznaniu walkowera.");
        }
        return season;
    }

    private List<Season.CupEntry> collectPoolEntries(Season.CupConfig cfg) {
        Map<String, Season.CupEntry> byId = new LinkedHashMap<>();
        if (cfg.getEntries() != null) {
            for (Season.CupEntry e : cfg.getEntries()) {
                if (e != null && !isBlank(e.getEntryId())) {
                    byId.put(e.getEntryId(), e);
                }
            }
        }
        if (cfg.getCupGroups() != null) {
            for (Season.CupGroupConfig g : cfg.getCupGroups()) {
                if (g == null || g.getEntries() == null) continue;
                for (Season.CupEntry e : g.getEntries()) {
                    if (e != null && !isBlank(e.getEntryId())) {
                        byId.putIfAbsent(e.getEntryId(), e);
                    }
                }
            }
        }
        return new ArrayList<>(byId.values());
    }

    private Map<Integer, List<Season.CupEntry>> buildEffectivePots(
            Season.CupConfig cfg,
            List<Season.CupEntry> pool
    ) {
        int potCount = cfg.getPotCount() != null ? Math.clamp(cfg.getPotCount(), 2, 8) : 4;
        Map<String, Integer> potByEntryId = cfg.getPotByEntryId() != null ? cfg.getPotByEntryId() : Map.of();

        boolean anyPotAssigned = pool.stream().anyMatch(e -> {
            Integer p = potByEntryId.get(e.getEntryId());
            return p != null && p >= 1 && p <= potCount;
        });

        Map<Integer, List<Season.CupEntry>> potsMap = new LinkedHashMap<>();
        if (!anyPotAssigned) {
            if (!pool.isEmpty()) {
                potsMap.put(1, new ArrayList<>(pool));
            }
            return potsMap;
        }

        for (int p = 1; p <= potCount; p++) {
            potsMap.put(p, new ArrayList<>());
        }
        List<Season.CupEntry> unassigned = new ArrayList<>();
        for (Season.CupEntry e : pool) {
            Integer p = potByEntryId.get(e.getEntryId());
            if (p != null && p >= 1 && p <= potCount) {
                potsMap.get(p).add(e);
            } else {
                unassigned.add(e);
            }
        }
        if (!unassigned.isEmpty()) {
            potsMap.put(potCount + 1, unassigned);
        }
        potsMap.entrySet().removeIf(en -> en.getValue().isEmpty());
        return potsMap;
    }

    private Set<String> safeDrawnEntryIds(Season.CupConfig cfg) {
        Set<String> set = new LinkedHashSet<>();
        if (cfg.getDrawnEntryIds() != null) {
            for (String id : cfg.getDrawnEntryIds()) {
                if (!isBlank(id)) set.add(id);
            }
        }
        return set;
    }

    private Integer findCurrentPotNumber(Map<Integer, List<Season.CupEntry>> potsMap, Set<String> drawnSet) {
        for (Map.Entry<Integer, List<Season.CupEntry>> en : potsMap.entrySet()) {
            boolean hasRemaining = en.getValue().stream().anyMatch(e -> !drawnSet.contains(e.getEntryId()));
            if (hasRemaining) {
                return en.getKey();
            }
        }
        return null;
    }

    private void markPotDrawnIfNeeded(Season.CupConfig cfg, int potNumber) {
        if (cfg.getDrawnPots() == null) {
            cfg.setDrawnPots(new ArrayList<>());
        }
        if (!cfg.getDrawnPots().contains(potNumber)) {
            cfg.getDrawnPots().add(potNumber);
        }
    }

    private record TargetPlacement(String targetType, String targetId, String targetLabel, String targetSide) {}

    private Map<String, TargetPlacement> indexTargetPlacements(Season.CupConfig cfg, String stage) {
        Map<String, TargetPlacement> map = new LinkedHashMap<>();
        if (Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stage) && cfg.getCupGroups() != null) {
            for (Season.CupGroupConfig g : cfg.getCupGroups()) {
                if (g == null || g.getEntries() == null) continue;
                for (Season.CupEntry e : g.getEntries()) {
                    if (e != null && !isBlank(e.getEntryId())) {
                        map.put(e.getEntryId(), new TargetPlacement("GROUP", g.getGroupId(), g.getName(), null));
                    }
                }
            }
        } else if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stage) && cfg.getCupBracketSlots() != null) {
            List<Season.CupBracketSlot> sorted = cfg.getCupBracketSlots().stream()
                    .filter(Objects::nonNull)
                    .sorted(CupBracketService.slotOrderComparator())
                    .toList();
            String firstRound = sorted.isEmpty() ? null : sorted.getFirst().getRound();
            for (Season.CupBracketSlot s : sorted) {
                if (firstRound != null && !firstRound.equalsIgnoreCase(s.getRound())) continue;
                String label = "#" + (s.getSlotIndex() + 1);
                if (!isBlank(s.getHomeEntryId())) {
                    map.put(s.getHomeEntryId(), new TargetPlacement("BRACKET_SLOT", s.getSlotId(), label, "HOME"));
                }
                if (!isBlank(s.getAwayEntryId())) {
                    map.put(s.getAwayEntryId(), new TargetPlacement("BRACKET_SLOT", s.getSlotId(), label, "AWAY"));
                }
            }
        }
        return map;
    }

    private Integer resolveEntryPotNumber(Map<Integer, List<Season.CupEntry>> potsMap, String entryId) {
        for (Map.Entry<Integer, List<Season.CupEntry>> en : potsMap.entrySet()) {
            if (en.getValue().stream().anyMatch(e -> Objects.equals(e.getEntryId(), entryId))) {
                return en.getKey();
            }
        }
        return null;
    }

    private CupDrawBallDto buildSlotSideBall(
            String entryId,
            Map<String, Season.CupEntry> entryById,
            Map<Integer, List<Season.CupEntry>> potsMap,
            TargetPlacement placement,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        if (isBlank(entryId)) {
            return null;
        }
        Season.CupEntry entry = entryById.get(entryId);
        if (entry == null) {
            return null;
        }
        Integer potNum = resolveEntryPotNumber(potsMap, entryId);
        return toBallDto(entry, potNum, true, placement, teamsMap, leagueAliases);
    }

    private CupDrawBallDto toBallDto(
            Season.CupEntry entry,
            Integer potNumber,
            boolean drawn,
            TargetPlacement placement,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        Team team = !isBlank(entry.getTeamId()) ? teamsMap.get(entry.getTeamId()) : null;
        String displayName = resolveEntryDisplayName(entry, teamsMap, leagueAliases);
        return new CupDrawBallDto(
                entry.getEntryId(),
                entry.getTeamId(),
                team != null ? team.getAssetId() : null,
                team != null ? team.getLogoUrl() : null,
                TeamShieldDto.fromTeam(team),
                displayName,
                entry.getPlayerIds() != null ? List.copyOf(entry.getPlayerIds()) : List.of(),
                potNumber,
                drawn,
                placement != null ? placement.targetType() : null,
                placement != null ? placement.targetId() : null,
                placement != null ? placement.targetLabel() : null,
                placement != null ? placement.targetSide() : null
        );
    }

    private CupDrawLastBallDto toLastBallDto(
            Season.CupDrawEvent ev,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        if (ev == null) {
            return null;
        }
        Team team = !isBlank(ev.getTeamId()) ? teamsMap.get(ev.getTeamId()) : null;
        String displayName = team != null
                ? LeagueTeamAliasService.resolveDisplayName(team, leagueAliases)
                : ev.getDisplayName();
        return new CupDrawLastBallDto(
                ev.getEntryId(),
                ev.getTeamId(),
                team != null ? team.getAssetId() : null,
                team != null ? team.getLogoUrl() : null,
                TeamShieldDto.fromTeam(team),
                displayName,
                ev.getPotNumber(),
                ev.getTargetType(),
                ev.getTargetId(),
                ev.getTargetLabel(),
                ev.getTargetSide(),
                ev.getBallNumber(),
                ev.getTotalBalls(),
                ev.getDrawnAt()
        );
    }

    private String resolveEntryDisplayName(
            Season.CupEntry entry,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        Team team = !isBlank(entry.getTeamId()) ? teamsMap.get(entry.getTeamId()) : null;
        if (team != null) {
            return LeagueTeamAliasService.resolveDisplayName(team, leagueAliases);
        }
        return entry.getDisplayName();
    }

    private Season.CupEntry cloneEntry(Season.CupEntry src) {
        Season.CupEntry copy = new Season.CupEntry();
        copy.setEntryId(src.getEntryId());
        copy.setTeamId(src.getTeamId());
        copy.setDisplayName(src.getDisplayName());
        copy.setPlayerIds(src.getPlayerIds() != null ? new ArrayList<>(src.getPlayerIds()) : new ArrayList<>());
        copy.setSeed(src.getSeed());
        copy.setGroupOrder(src.getGroupOrder());
        return copy;
    }

    private String resolveStageStructure(Season.CupConfig cfg) {
        return cfg.getStageStructure() != null
                ? cfg.getStageStructure()
                : Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET;
    }

    private String normalizeDrawStatus(Season.CupConfig cfg) {
        if (cfg.getDrawStatus() == null || cfg.getDrawStatus().isBlank()) {
            return Season.CupConfig.DRAW_STATUS_COMPLETED;
        }
        if (Season.CupConfig.DRAW_STATUS_PENDING.equalsIgnoreCase(cfg.getDrawStatus())) {
            return Season.CupConfig.DRAW_STATUS_PENDING;
        }
        if (Season.CupConfig.DRAW_STATUS_IN_PROGRESS.equalsIgnoreCase(cfg.getDrawStatus())) {
            return Season.CupConfig.DRAW_STATUS_IN_PROGRESS;
        }
        return Season.CupConfig.DRAW_STATUS_COMPLETED;
    }

    private static boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }
}
