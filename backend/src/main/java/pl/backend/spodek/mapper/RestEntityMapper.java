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
    Season toSeason(SeasonUpsertRequest request);

    @Mapping(target = "matchmakingMode", expression = "java(season.getEffectiveMatchmakingMode())")
    SeasonResponse toSeasonResponse(Season season);

    // ---- Match ----
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "leagueId", ignore = true)
    Match toMatch(MatchUpsertRequest request);

    Match.MatchSide toMatchSide(MatchSideInput input);

    @Mapping(target = "liveRating", ignore = true)
    @Mapping(target = "liveRatingDifference", ignore = true)
    Match.PlayerStats toPlayerStats(MatchPlayerInput input);

    MatchResponse toMatchResponse(Match match);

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
