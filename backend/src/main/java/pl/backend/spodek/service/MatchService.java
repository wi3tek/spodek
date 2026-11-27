package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.MatchDTO;
import pl.backend.spodek.event.LiveEventPublisher;
import pl.backend.spodek.event.LiveMatchUpdatedEvent;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.rating.service.RatingHistoryService;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;

import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class MatchService {

    private final MatchRepository matchRepository;
    private final AdminService adminService; // Wstrzykujemy AdminService zamiast repozytoriów
    private final PlayerRepository playerRepository;
    private final RatingHistoryService ratingHistoryService; // Serwis ratingowy
    private final SeasonService seasonService;
    private final LiveEventPublisher liveEventPublisher;

    public Match createMatch(Match match) {
        // currentMatchId to null, bo mecz jeszcze nie istnieje
        validatePlayersAvailability( match, null );
        match.setLeagueId( seasonService.getLeagueIdBySeason( match.getSeasonId() ) );
        Match savedMatch = matchRepository.save( match );

        // Jeśli mecz jest od razu zapisywany jako zakończony, aplikujemy rating
        if (savedMatch.isFinished()) {
            ratingHistoryService.applyMatchRating(savedMatch);
        }

        // Załóżmy, że potrzebujesz do tego pobrać obiekt Season, by mieć seasonCode
        liveEventPublisher.publishEvent(match.getSeasonId(), match.getLeagueId());
        return savedMatch;
    }

    public Match updateMatch(String matchId, Match matchDetails) {
        // Podajemy matchId, żeby system wiedział, by zignorować ten konkretny mecz w walidacji
        validatePlayersAvailability( matchDetails, matchId );

        Match existingMatch = matchRepository.findById( matchId ).orElseThrow();

        if (existingMatch.isFinished()) {
            log.warn( "🚫 Odmowa edycji: Mecz {} jest już zakończony!", matchId );
            throw new IllegalArgumentException( "Nie można edytować zakończonego meczu." );
        }

        // Aktualizujemy dane
        existingMatch.setMatchweek( matchDetails.getMatchweek() );
        existingMatch.setHomeSide( matchDetails.getHomeSide() );
        existingMatch.setAwaySide( matchDetails.getAwaySide() );
        existingMatch.setComments( matchDetails.getComments() );

        // --- NOWA LOGIKA: ELO NA ŻYWO ---
        if (!matchDetails.isFinished()) {
            // Mecz wciąż trwa - wyliczamy symulację ELO i zapisujemy TYLKO w obiekcie Match
            ratingHistoryService.enrichMatchWithLiveRating(existingMatch);
        } else {
            // Mecz się kończy - czyścimy liveRating, bo dane przechodzą do twardej historii
            clearLiveRatings(existingMatch);
        }

        existingMatch.setFinished( matchDetails.isFinished() );

        // Pozwalamy zmienić status na finished w tej edycji (zamknięcie meczu)
        existingMatch.setFinished( matchDetails.isFinished() );


        Match updatedMatch = matchRepository.save( existingMatch );

        // --- TWARDA HISTORIA ELO ---
        if (updatedMatch.isFinished()) {
            ratingHistoryService.recalculateHistoryFromMatch(updatedMatch.getLeagueId(), updatedMatch.getCreatedAt());
        }

        liveEventPublisher.publishEvent(existingMatch.getSeasonId(), existingMatch.getLeagueId());
        return updatedMatch;
    }

    public List<MatchDTO> getMatchesBySeason(String seasonId) {
        List<Match> matches = matchRepository.findBySeasonIdOrderByCreatedAtDesc( seasonId );

        // Pobieramy keszowane mapy
        Map<String, Team> teamMap = adminService.getTeamsMap();
        Map<String, Player> playerMap = adminService.getPlayersMap();

        return matches.stream().map( m -> mapToDTO( m, teamMap, playerMap ) ).toList();
    }

    private MatchDTO mapToDTO(Match m, Map<String, Team> teamMap, Map<String, Player> playerMap) {
        MatchDTO dto = new MatchDTO();
        dto.setId( m.getId() );
        dto.setSeasonId( m.getSeasonId() );
        dto.setMatchweek( m.getMatchweek() );
        dto.setCreatedAt( m.getCreatedAt() );
        dto.setUpdatedAt( m.getUpdatedAt() ); // Mapowanie nowego pola
        dto.setFinished( m.isFinished() );
        dto.setComments( m.getComments() );

        dto.setHomeSide( mapSide( m.getHomeSide(), teamMap, playerMap ) );
        dto.setAwaySide( mapSide( m.getAwaySide(), teamMap, playerMap ) );

        return dto;
    }

    private MatchDTO.SideDTO mapSide(Match.MatchSide side, Map<String, Team> teamMap, Map<String, Player> playerMap) {
        MatchDTO.SideDTO sideDto = new MatchDTO.SideDTO();
        if (side == null) {
            sideDto.setPlayers(List.of());
            return sideDto;
        }

        Team team = side.getTeamId() != null ? teamMap.get(side.getTeamId()) : null;

        sideDto.setTeamName(team != null ? (team.getAlias() != null ? team.getAlias() : team.getName()) : "Unknown");
        sideDto.setAssetId(team != null && team.getAssetId() != null ? team.getAssetId().toString() : null);
        sideDto.setTeamId(team != null ? team.getId() : side.getTeamId());
        sideDto.setGoals(side.getGoals());
        List<Match.PlayerStats> rawPlayers = side.getPlayers() != null ? side.getPlayers() : List.of();
        sideDto.setPlayers(rawPlayers.stream().map(p -> {
            MatchDTO.PlayerInfoDTO pDto = new MatchDTO.PlayerInfoDTO();
            Player player = p.getPlayerId() != null ? playerMap.get(p.getPlayerId()) : null;
            pDto.setPlayerId(player != null ? player.getId() : p.getPlayerId());
            pDto.setAlias(player != null ? player.getAlias() : "Anonim");
            pDto.setGoals(p.getGoals());
            pDto.setAssists(p.getAssists());
            pDto.setYellowCards(p.getYellowCards());
            pDto.setRedCards(p.getRedCards());

            pDto.setLiveRating(p.getLiveRating());
            pDto.setLiveRatingDifference(p.getLiveRatingDifference());
            return pDto;
        }).toList());

        return sideDto;
    }

    private void validatePlayersAvailability(Match newMatch, String currentMatchId) {
        // 1. Zbieramy ID wszystkich graczy z formularza (z encji Match)
        Set<String> incomingPlayers = new HashSet<>();

        if (newMatch.getHomeSide() != null && newMatch.getHomeSide().getPlayers() != null) {
            newMatch.getHomeSide().getPlayers().forEach( p -> incomingPlayers.add( p.getPlayerId() ) );
        }
        if (newMatch.getAwaySide() != null && newMatch.getAwaySide().getPlayers() != null) {
            newMatch.getAwaySide().getPlayers().forEach( p -> incomingPlayers.add( p.getPlayerId() ) );
        }

        // Jeśli nie wybrano jeszcze graczy, przepuszczamy
        if (incomingPlayers.isEmpty()) return;

        // 2. Pobieramy wszystkie trwające mecze w danym sezonie
        List<Match> activeMatches = matchRepository.findBySeasonIdAndFinished( newMatch.getSeasonId(), false );

        // 3. Sprawdzamy każdy trwający mecz
        for (Match activeMatch : activeMatches) {

            // POMIJAJ TEN SAM MECZ (przy edycji)
            if (currentMatchId != null && activeMatch.getId().equals( currentMatchId )) {
                continue;
            }

            // Zbieramy graczy z aktywnego meczu z bazy
            List<String> activePlayerIds = new ArrayList<>();
            if (activeMatch.getHomeSide() != null && activeMatch.getHomeSide().getPlayers() != null) {
                activeMatch.getHomeSide().getPlayers().forEach( p -> activePlayerIds.add( p.getPlayerId() ) );
            }
            if (activeMatch.getAwaySide() != null && activeMatch.getAwaySide().getPlayers() != null) {
                activeMatch.getAwaySide().getPlayers().forEach( p -> activePlayerIds.add( p.getPlayerId() ) );
            }

            // 4. Szukamy kolizji (czy ktoś z formularza już gra w activeMatch)
            for (String activePlayerId : activePlayerIds) {
                if (incomingPlayers.contains( activePlayerId )) {
                    // Żeby komunikat był ładniejszy, możemy wyciągnąć alias z newMatch
                    String alias = getPlayerAliasFromMatch( newMatch, activePlayerId );
                    throw new IllegalArgumentException( "Gracz " + alias + " aktualnie gra w innym trwającym meczu!" );
                }
            }
        }
    }

    // Mała metoda pomocnicza, żeby ładnie wyświetlić ksywkę gracza w alercie
    private String getPlayerAliasFromMatch(Match match, String playerId) {
        if (match.getHomeSide() != null) {
            for (var p : match.getHomeSide().getPlayers()) {
                if (p.getPlayerId().equals( playerId ))
                    return playerRepository.findById( playerId ).map( Player::getAlias ).orElseThrow( () -> new IllegalArgumentException( "Player not found, id: " + playerId ) );
            }
        }
        if (match.getAwaySide() != null) {
            for (var p : match.getAwaySide().getPlayers()) {
                if (p.getPlayerId().equals( playerId ))
                    return playerRepository.findById( playerId ).map( Player::getAlias ).orElseThrow( () -> new IllegalArgumentException( "Player not found, id: " + playerId ) );
            }
        }
        return "o podanym ID";
    }

    private void clearLiveRatings(Match match) {
        if (match.getHomeSide() != null && match.getHomeSide().getPlayers() != null) {
            match.getHomeSide().getPlayers().forEach(p -> {
                p.setLiveRating(null);
                p.setLiveRatingDifference(null);
            });
        }
        if (match.getAwaySide() != null && match.getAwaySide().getPlayers() != null) {
            match.getAwaySide().getPlayers().forEach(p -> {
                p.setLiveRating(null);
                p.setLiveRatingDifference(null);
            });
        }
    }

    // USUWANIE MECZU Z PRZELICZENIEM ELO
    public void deleteMatch(String matchId) {
        Match existingMatch = matchRepository.findById(matchId)
                .orElseThrow(() -> new IllegalArgumentException("Mecz o podanym ID nie istnieje: " + matchId));

        // Usuwamy dokument z bazy
        matchRepository.delete(existingMatch);

        // EFEKT DOMINA: Jeśli usunięty mecz był zakończony, naprawiamy historię ELO
        if (existingMatch.isFinished()) {
            log.info("🗑️ Usunięto zakończony mecz {}. Uruchamiam przeliczanie wsteczne ELO.", matchId);
            ratingHistoryService.recalculateHistoryFromMatch(existingMatch.getLeagueId(), existingMatch.getCreatedAt());
        }

        liveEventPublisher.publishEvent(existingMatch.getSeasonId(), existingMatch.getLeagueId());
    }
}