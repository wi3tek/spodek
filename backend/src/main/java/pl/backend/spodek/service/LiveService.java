package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.*;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.Season;

import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class LiveService {

    private final SeasonService seasonService;
    private final MatchService matchService;
    private final CupStandingsService cupStandingsService;
    private final CupBracketService cupBracketService;
    private final CupScheduleService cupScheduleService;
    private final CupDrawService cupDrawService;
    private final RestEntityMapper restEntityMapper;

    @Cacheable(value = "liveResponse", key = "#seasonCode")
    public LiveResponse getLiveResults(String seasonCode) {
        Season season = seasonService.getBySeasonCode( seasonCode );
        List<MatchDTO> matchesBySeason = matchService.getMatchesBySeason( season.getId() );
        List<SeasonTableEntryDTO> seasonTable = seasonService.getSeasonTable( season.getId() );
        RestDtos.SeasonResponse base = restEntityMapper.toSeasonResponse(season);
        SeasonService.CupChampions champions = season.isCup()
                ? seasonService.resolveCupChampions(season, seasonTable)
                : SeasonService.CupChampions.EMPTY;
        RestDtos.SeasonResponse sanitizedSeason = new RestDtos.SeasonResponse(
                base.id(),
                base.name(),
                base.leagueId(),
                base.status(),
                base.liveCode(),
                base.startDate(),
                base.endDate(),
                base.image(),
                base.uniqueTeams(),
                base.minPlayerMatchAmount(),
                base.leagueSeasonCount(),
                base.logoUrl(),
                base.matchmakingMode(),
                Set.of(),
                base.createdAt(),
                base.updatedAt(),
                base.lastMatchAt(),
                base.competitionType(),
                base.matchFormat(),
                base.tableSortBy(),
                base.cupConfig(),
                !matchesBySeason.isEmpty(),
                champions.cupChampionName(),
                champions.cupPlayerChampionId(),
                champions.cupPlayerChampionAlias(),
                false
        );

        CupStandingsDtos.CupStandingsResponse cupStandings = null;
        CupBracketDtos.CupBracketResponse cupBracket = null;
        CupScheduleDtos.CupScheduleResponse cupSchedule = null;
        CupDrawDtos.CupDrawStateDto cupDraw = null;
        if (season.isCup() && season.getCupConfig() != null) {
            String stageStructure = season.getCupConfig().getStageStructure();
            if (Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stageStructure)
                    || Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(stageStructure)) {
                cupStandings = cupStandingsService.computeStandings(season, null, null);
            }
            cupBracket = cupBracketService.getBracket(season);
            if (cupStandings != null && !cupBracket.hasBracket() && cupBracket.requiresTieResolution()) {
                cupBracket = cupBracket.withTieResolution(
                        cupStandings.requiresTieResolution(),
                        cupStandings.tiedEntries()
                );
            }
            cupSchedule = cupScheduleService.getSchedule(season);
            cupDraw = cupDrawService.buildDrawState(season);
        }

        List<MilestoneEventDto> recentMilestones = matchService.getRecentMilestonesForSeason(season.getId());
        return new LiveResponse(sanitizedSeason, matchesBySeason, seasonTable, recentMilestones, cupStandings, cupBracket, cupSchedule, cupDraw);
    }

    // Metoda do wyrzucania starych danych po golu!
    @CacheEvict(value = "liveResponse", key = "#seasonCode")
    public void clearLiveCache(String seasonCode) {
        // Pusta metoda. Adnotacja wykonuje całą pracę.
    }
}
