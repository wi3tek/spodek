package pl.backend.spodek.mapper;

import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.ReportingPolicy;
import pl.backend.spodek.dto.RestDtos.*;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.Team;

@Mapper(componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.IGNORE)
public interface RestEntityMapper {

    // ---- League ----
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "ownerId", ignore = true)
    @Mapping(target = "shareCode", ignore = true)
    @Mapping(target = "lastMatchAt", ignore = true)
    League toLeague(LeagueUpsertRequest request);

    // ---- Season ----
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "liveCode", ignore = true)
    @Mapping(target = "startDate", ignore = true)
    @Mapping(target = "lastMatchAt", ignore = true)
    @Mapping(target = "leagueSeasonCount", ignore = true)
    @Mapping(target = "uniqueTeams", defaultValue = "false")
    Season toSeason(SeasonUpsertRequest request);

    @Mapping(target = "matchmakingMode", expression = "java(season.getEffectiveMatchmakingMode())")
    @Mapping(target = "competitionType", expression = "java(season.getEffectiveCompetitionType())")
    @Mapping(target = "matchFormat", expression = "java(season.getEffectiveMatchFormat().name())")
    @Mapping(target = "tableSortBy", expression = "java(season.getEffectiveTableSortBy())")
    @Mapping(target = "hasPlayedMatches", constant = "false")
    @Mapping(target = "cupChampionName", ignore = true)
    @Mapping(target = "cupPlayerChampionId", ignore = true)
    @Mapping(target = "cupPlayerChampionAlias", ignore = true)
    @Mapping(target = "participating", constant = "false")
    SeasonResponse toSeasonResponse(Season season);

    @Mapping(target = "thirdPlaceMatch", defaultValue = "false")
    @Mapping(target = "twoLeggedKnockout", defaultValue = "false")
    @Mapping(target = "singleMatchFinal", defaultValue = "true")
    @Mapping(target = "eloEnabled", defaultValue = "true")
    @Mapping(target = "playerTableEnabled", defaultValue = "true")
    Season.CupConfig toCupConfig(CupConfigDto dto);
    CupConfigDto toCupConfigDto(Season.CupConfig config);
    Season.CupDrawEvent toCupDrawEvent(CupDrawEventDto dto);
    CupDrawEventDto toCupDrawEventDto(Season.CupDrawEvent event);
    Season.CupGroupConfig toCupGroupConfig(CupGroupConfigDto dto);
    CupGroupConfigDto toCupGroupConfigDto(Season.CupGroupConfig group);
    Season.CupEntry toCupEntry(CupEntryDto dto);
    CupEntryDto toCupEntryDto(Season.CupEntry entry);

    @Mapping(target = "slotIndex", defaultValue = "0")
    @Mapping(target = "homeBye", defaultValue = "false")
    @Mapping(target = "awayBye", defaultValue = "false")
    @Mapping(target = "walkover", defaultValue = "false")
    Season.CupBracketSlot toCupBracketSlot(CupBracketSlotDto dto);
    CupBracketSlotDto toCupBracketSlotDto(Season.CupBracketSlot slot);

    // ---- Match ----
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "leagueId", ignore = true)
    Match toMatch(MatchUpsertRequest request);

    Match.MatchSide toMatchSide(MatchSideInput input);

    @Mapping(target = "liveRating", ignore = true)
    @Mapping(target = "liveRatingDifference", ignore = true)
    Match.PlayerStats toPlayerStats(MatchPlayerInput input);

    @org.mapstruct.Mapping(target = "milestones", expression = "java(java.util.List.of())")
    MatchResponse toMatchResponse(Match match);

    default MatchResponse toMatchResponse(Match match, java.util.List<pl.backend.spodek.dto.MilestoneEventDto> milestones) {
        MatchResponse base = toMatchResponse(match);
        return new MatchResponse(
                base.id(),
                base.seasonId(),
                base.leagueId(),
                base.matchweek(),
                base.homeSide(),
                base.awaySide(),
                base.finished(),
                base.comments(),
                base.createdAt(),
                base.updatedAt(),
                milestones == null ? java.util.List.of() : java.util.List.copyOf(milestones),
                base.cupStage(),
                base.cupGroupId(),
                base.cupFixtureId(),
                base.cupTieId(),
                base.legNumber(),
                base.penaltyHomeGoals(),
                base.penaltyAwayGoals(),
                base.penaltyWinnerSide()
        );
    }

    MatchweekResponse toMatchweekResponse(Matchweek matchweek);

    // ---- Player ----
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "userId", ignore = true)
    Player toPlayer(PlayerUpsertRequest request);

    @Mapping(target = "verifiedAccount", expression = "java(player.getUserId() != null && !player.getUserId().isBlank())")
    @Mapping(target = "managedByAlias", ignore = true)
    PlayerResponse toPlayerResponse(Player player);

    // ---- Team ----
    @Mapping(target = "id", ignore = true)
    Team toTeam(TeamUpsertRequest request);

    @Mapping(target = "type", expression = "java(team.getEffectiveType().getCode())")
    TeamResponse toTeamResponse(Team team);
}
