package pl.backend.spodek.mapper;

import org.mapstruct.Context;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import pl.backend.spodek.dto.MatchDTO;
import pl.backend.spodek.dto.TeamShieldDto;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.service.LeagueTeamAliasService;

import java.util.List;
import java.util.Map;

@Mapper(componentModel = "spring")
public interface MatchMapper {

    default MatchDTO toDto(Match match, Map<String, Team> teamMap, Map<String, Player> playerMap) {
        return toDto(match, teamMap, playerMap, Map.of());
    }

    default MatchDTO toDto(
            Match match,
            Map<String, Team> teamMap,
            Map<String, Player> playerMap,
            Map<String, String> leagueAliases
    ) {
        if (match == null) {
            return null;
        }
        return toDtoInternal(match, teamMap, playerMap, leagueAliases);
    }

    MatchDTO toDtoInternal(
            Match match,
            @Context Map<String, Team> teamMap,
            @Context Map<String, Player> playerMap,
            @Context Map<String, String> leagueAliases
    );

    default MatchDTO.SideDTO toSideDto(
            Match.MatchSide side,
            @Context Map<String, Team> teamMap,
            @Context Map<String, Player> playerMap,
            @Context Map<String, String> leagueAliases
    ) {
        if (side == null) {
            return new MatchDTO.SideDTO(null, null, null, null, null, 0, List.of());
        }

        Team team = side.getTeamId() != null ? teamMap.get(side.getTeamId()) : null;
        String teamName = team != null
                ? LeagueTeamAliasService.resolveDisplayName(team, leagueAliases)
                : "Unknown";
        String assetId = team != null && team.getAssetId() != null ? team.getAssetId().toString() : null;
        String teamId = team != null ? team.getId() : side.getTeamId();
        String logoUrl = team != null ? team.getLogoUrl() : null;
        TeamShieldDto shield = TeamShieldDto.fromTeam(team);

        List<Match.PlayerStats> rawPlayers = side.getPlayers() != null ? side.getPlayers() : List.of();
        List<MatchDTO.PlayerInfoDTO> players = rawPlayers.stream()
                .map(p -> toPlayerInfoDto(p, playerMap))
                .toList();

        return new MatchDTO.SideDTO(assetId, teamId, teamName, logoUrl, shield, side.getGoals(), players);
    }

    @Mapping(target = "playerId", expression = "java(resolvePlayerId(stats, playerMap))")
    @Mapping(target = "alias", expression = "java(resolvePlayerAlias(stats, playerMap))")
    MatchDTO.PlayerInfoDTO toPlayerInfoDto(Match.PlayerStats stats, @Context Map<String, Player> playerMap);

    default String resolvePlayerId(Match.PlayerStats stats, Map<String, Player> playerMap) {
        if (stats.getPlayerId() == null) {
            return null;
        }
        Player player = playerMap.get(stats.getPlayerId());
        return player != null ? player.getId() : stats.getPlayerId();
    }

    default String resolvePlayerAlias(Match.PlayerStats stats, Map<String, Player> playerMap) {
        if (stats.getPlayerId() == null) {
            return "Anonim";
        }
        Player player = playerMap.get(stats.getPlayerId());
        return player != null ? player.getAlias() : "Anonim";
    }
}
