package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.AdminUserDtos;
import pl.backend.spodek.dto.CupBracketDtos.*;
import pl.backend.spodek.dto.CupDrawDtos.CupDrawStateDto;
import pl.backend.spodek.dto.CupScheduleDtos.CupScheduleResponse;
import pl.backend.spodek.dto.CupStandingsDtos.CupStandingsResponse;
import pl.backend.spodek.dto.CupStandingsDtos.GenerateCupBracketRequest;
import pl.backend.spodek.dto.CupStandingsDtos.ResolveCupTieRequest;
import pl.backend.spodek.dto.RestDtos.SeasonResponse;
import pl.backend.spodek.dto.RestDtos.SeasonUpsertRequest;
import pl.backend.spodek.dto.SeasonTableEntryDTO;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.UserIdNameProjection;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.CupBracketService;
import pl.backend.spodek.service.CupDrawService;
import pl.backend.spodek.service.CupScheduleService;
import pl.backend.spodek.service.CupStandingsService;
import pl.backend.spodek.service.SeasonService;

import java.util.Comparator;
import java.util.List;
import java.util.Set;

@RequestMapping("/api/seasons")
@RestController
@RequiredArgsConstructor
public class SeasonController {

    private final SeasonService seasonService;
    private final CupStandingsService cupStandingsService;
    private final CupBracketService cupBracketService;
    private final CupScheduleService cupScheduleService;
    private final CupDrawService cupDrawService;
    private final LeagueAccessService accessService;
    private final UserRepository userRepository;
    private final RestEntityMapper mapper;

    @GetMapping("/league/{leagueId}")
    public List<SeasonResponse> getSeasonsByLeague(@PathVariable String leagueId) {
        AppUser user = accessService.getCurrentUser();
        League league = accessService.assertCanViewLeague(user, leagueId);
        List<Season> seasons = seasonService.getSeasonsByLeague(leagueId);
        Set<String> seasonsWithMatches = seasonService.getSeasonIdsWithMatches(
                seasons.stream()
                        .filter(Season::isCup)
                        .map(Season::getId)
                        .filter(id -> id != null && !id.isBlank())
                        .toList()
        );
        Set<String> participatingIds = seasonService.getParticipatingSeasonIds(leagueId, seasons, user);
        return seasons.stream()
                .map(s -> toScopedSeasonResponse(
                        s, league, user,
                        seasonsWithMatches.contains(s.getId()),
                        participatingIds.contains(s.getId())
                ))
                .toList();
    }

    @PostMapping
    public SeasonResponse createSeason(@Valid @RequestBody SeasonUpsertRequest request) {
        Season created = seasonService.createSeason(mapper.toSeason(request));
        League league = accessService.getLeagueOrThrow(created.getLeagueId());
        return toScopedSeasonResponse(created, league, accessService.getCurrentUser());
    }

    @PutMapping("/{id}")
    public SeasonResponse updateSeason(@PathVariable String id, @Valid @RequestBody SeasonUpsertRequest request) {
        Season updated = seasonService.updateSeason(id, mapper.toSeason(request));
        League league = accessService.getLeagueOrThrow(updated.getLeagueId());
        return toScopedSeasonResponse(updated, league, accessService.getCurrentUser());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteSeason(@PathVariable String id) {
        seasonService.deleteSeason(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{seasonId}")
    public SeasonResponse getSeasonsById(@PathVariable String seasonId) {
        AppUser user = accessService.getCurrentUser();
        Season season = accessService.assertCanViewSeason(seasonId);
        League league = accessService.getLeagueOrThrow(season.getLeagueId());
        return toScopedSeasonResponse(season, league, user);
    }

    private SeasonResponse toScopedSeasonResponse(Season season, League league, AppUser user) {
        return toScopedSeasonResponse(
                season,
                league,
                user,
                seasonService.hasPlayedMatches(season.getId()),
                seasonService.isUserParticipating(season, user)
        );
    }

    private SeasonResponse toScopedSeasonResponse(
            Season season,
            League league,
            AppUser user,
            boolean hasPlayedMatches,
            boolean participating
    ) {
        SeasonResponse base = mapper.toSeasonResponse(season);
        boolean canManage = accessService.canManageLeague(user, league);
        boolean isEditor = user != null && user.getId() != null && season.getEditorUserIdsSafe().contains(user.getId());
        boolean isPublic = League.VISIBILITY_PUBLIC.equals(league.getEffectiveVisibility());

        String exposedLiveCode = (isPublic || canManage || isEditor) ? base.liveCode() : null;
        Set<String> exposedEditors = canManage ? base.editorUserIds() : Set.of();
        SeasonService.CupChampions champions = season.isCup()
                ? seasonService.resolveCupChampions(season)
                : SeasonService.CupChampions.EMPTY;

        return new SeasonResponse(
                base.id(),
                base.name(),
                base.leagueId(),
                base.status(),
                exposedLiveCode,
                base.startDate(),
                base.endDate(),
                base.image(),
                base.uniqueTeams(),
                base.minPlayerMatchAmount(),
                base.leagueSeasonCount(),
                base.logoUrl(),
                base.matchmakingMode(),
                exposedEditors,
                base.createdAt(),
                base.updatedAt(),
                base.lastMatchAt(),
                base.competitionType(),
                base.matchFormat(),
                base.tableSortBy(),
                base.cupConfig(),
                hasPlayedMatches,
                champions.cupChampionName(),
                champions.cupPlayerChampionId(),
                champions.cupPlayerChampionAlias(),
                participating
        );
    }

    @GetMapping("/{seasonId}/table")
    public ResponseEntity<List<SeasonTableEntryDTO>> getSeasonTable(@PathVariable String seasonId) {
        accessService.assertCanViewSeason(seasonId);
        return ResponseEntity.ok(seasonService.getSeasonTable(seasonId));
    }

    @GetMapping("/{seasonId}/cup-standings")
    public ResponseEntity<CupStandingsResponse> getCupStandings(
            @PathVariable String seasonId,
            @RequestParam(required = false) String tieBreaker,
            @RequestParam(required = false) String crossGroupMethod
    ) {
        accessService.assertCanViewSeason(seasonId);
        return ResponseEntity.ok(cupStandingsService.computeStandings(seasonId, tieBreaker, crossGroupMethod));
    }

    @GetMapping("/{seasonId}/cup-schedule")
    public ResponseEntity<CupScheduleResponse> getCupSchedule(@PathVariable String seasonId) {
        accessService.assertCanViewSeason(seasonId);
        return ResponseEntity.ok(cupScheduleService.getSchedule(seasonId));
    }

    @PostMapping("/{seasonId}/cup-schedule/fixtures/{fixtureId}/walkover")
    public ResponseEntity<CupScheduleResponse> awardGroupFixtureWalkover(
            @PathVariable String seasonId,
            @PathVariable String fixtureId,
            @Valid @RequestBody(required = false) CupWalkoverRequest request
    ) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupScheduleService.awardGroupFixtureWalkover(seasonId, fixtureId, request));
    }

    @DeleteMapping("/{seasonId}/cup-schedule/fixtures/{fixtureId}/walkover")
    public ResponseEntity<CupScheduleResponse> undoGroupFixtureWalkover(
            @PathVariable String seasonId,
            @PathVariable String fixtureId
    ) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupScheduleService.undoGroupFixtureWalkover(seasonId, fixtureId));
    }

    @PostMapping("/{seasonId}/cup-standings/generate-bracket")
    public ResponseEntity<SeasonResponse> generateCupBracket(
            @PathVariable String seasonId,
            @Valid @RequestBody(required = false) GenerateCupBracketRequest request
    ) {
        accessService.assertCanEditSeasonMatches(seasonId);
        Season saved = cupStandingsService.generateBracket(seasonId, request);
        League league = accessService.getLeagueOrThrow(saved.getLeagueId());
        return ResponseEntity.ok(toScopedSeasonResponse(saved, league, accessService.getCurrentUser()));
    }

    @GetMapping("/{seasonId}/cup-bracket")
    public ResponseEntity<CupBracketResponse> getCupBracket(@PathVariable String seasonId) {
        accessService.assertCanViewSeason(seasonId);
        CupBracketResponse bracket = cupBracketService.getBracket(seasonId);
        if (!bracket.hasBracket() && bracket.requiresTieResolution()) {
            CupStandingsResponse standings = cupStandingsService.computeStandings(seasonId, null, null);
            return ResponseEntity.ok(bracket.withTieResolution(standings.requiresTieResolution(), standings.tiedEntries()));
        }
        return ResponseEntity.ok(bracket);
    }

    @PostMapping("/{seasonId}/cup-bracket/generate")
    public ResponseEntity<CupBracketResponse> generateCupBracketView(
            @PathVariable String seasonId,
            @Valid @RequestBody(required = false) GenerateCupBracketRequest request
    ) {
        accessService.assertCanEditSeasonMatches(seasonId);
        Season saved = cupStandingsService.generateBracket(seasonId, request);
        CupBracketResponse bracket = cupBracketService.getBracket(saved);
        if (!bracket.hasBracket() && saved.getCupConfig() != null && saved.getCupConfig().isTieResolutionRequired()) {
            CupStandingsResponse standings = cupStandingsService.computeStandings(saved, null, null);
            return ResponseEntity.ok(bracket.withTieResolution(standings.requiresTieResolution(), standings.tiedEntries()));
        }
        return ResponseEntity.ok(bracket);
    }

    @PostMapping("/{seasonId}/cup-bracket/resolve-tie")
    public ResponseEntity<CupBracketResponse> resolveCupTie(
            @PathVariable String seasonId,
            @Valid @RequestBody ResolveCupTieRequest request
    ) {
        accessService.assertCanEditSeasonMatches(seasonId);
        Season saved = cupStandingsService.resolveTieAndGenerateBracket(seasonId, request);
        CupBracketResponse bracket = cupBracketService.getBracket(saved);
        if (!bracket.hasBracket() && saved.getCupConfig() != null && saved.getCupConfig().isTieResolutionRequired()) {
            CupStandingsResponse standings = cupStandingsService.computeStandings(saved, null, null);
            return ResponseEntity.ok(bracket.withTieResolution(standings.requiresTieResolution(), standings.tiedEntries()));
        }
        return ResponseEntity.ok(bracket);
    }

    @PostMapping("/{seasonId}/cup-bracket/slots/{slotId}/walkover")
    public ResponseEntity<CupBracketResponse> awardCupWalkover(
            @PathVariable String seasonId,
            @PathVariable String slotId,
            @Valid @RequestBody(required = false) CupWalkoverRequest request
    ) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupBracketService.awardWalkover(seasonId, slotId, request));
    }

    @DeleteMapping("/{seasonId}/cup-bracket/slots/{slotId}/walkover")
    public ResponseEntity<CupBracketResponse> undoCupWalkover(
            @PathVariable String seasonId,
            @PathVariable String slotId
    ) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupBracketService.undoWalkover(seasonId, slotId));
    }

    @PutMapping("/{seasonId}/cup-bracket/slots/{slotId}/pairing")
    public ResponseEntity<CupBracketResponse> updateCupSlotPairing(
            @PathVariable String seasonId,
            @PathVariable String slotId,
            @Valid @RequestBody UpdateCupSlotPairingRequest request
    ) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupBracketService.updateSlotPairing(seasonId, slotId, request));
    }

    @PutMapping("/{seasonId}/cup-bracket/slots/swap")
    public ResponseEntity<CupBracketResponse> swapCupBracketSlots(
            @PathVariable String seasonId,
            @Valid @RequestBody SwapCupBracketSlotsRequest request
    ) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupBracketService.swapSlotParticipants(seasonId, request));
    }

    @GetMapping("/{seasonId}/cup-draw")
    public ResponseEntity<CupDrawStateDto> getCupDrawState(@PathVariable String seasonId) {
        accessService.assertCanViewSeason(seasonId);
        return ResponseEntity.ok(cupDrawService.getDrawState(seasonId));
    }

    @PostMapping("/{seasonId}/cup-draw/ball")
    public ResponseEntity<CupDrawStateDto> drawNextCupBall(@PathVariable String seasonId) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupDrawService.drawNextBall(seasonId));
    }

    @PostMapping("/{seasonId}/cup-draw/pot")
    public ResponseEntity<CupDrawStateDto> drawNextCupPot(@PathVariable String seasonId) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupDrawService.drawNextPot(seasonId));
    }

    @PostMapping("/{seasonId}/cup-draw/all")
    public ResponseEntity<CupDrawStateDto> drawAllCupRemaining(@PathVariable String seasonId) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupDrawService.drawAllRemaining(seasonId));
    }

    @PostMapping("/{seasonId}/cup-draw/reset")
    public ResponseEntity<CupDrawStateDto> resetCupDraw(@PathVariable String seasonId) {
        accessService.assertCanEditSeasonMatches(seasonId);
        return ResponseEntity.ok(cupDrawService.resetDraw(seasonId));
    }

    public record SeasonPermissionsResponse(
            boolean canManageLeague,
            boolean canEditMatches,
            boolean canComment,
            String commentAuthorAlias
    ) {}

    @GetMapping("/{seasonId}/permissions")
    public SeasonPermissionsResponse getPermissions(@PathVariable String seasonId) {
        AppUser user = accessService.getCurrentUser();
        Season season = accessService.assertCanViewSeason(seasonId);
        League league = accessService.getLeagueOrThrow(season.getLeagueId());

        boolean canManageLeague = accessService.canManageLeague(user, league);
        boolean canEditMatches = canManageLeague || season.getEditorUserIdsSafe().contains(user.getId());
        boolean isSeasonActive = !"FINISHED".equalsIgnoreCase(season.getStatus());
        boolean canComment = isSeasonActive && accessService.canPlayOrOrganize(user);
        String commentAuthorAlias = accessService.resolveDisplayAlias(season.getLeagueId(), user);

        return new SeasonPermissionsResponse(canManageLeague, canEditMatches, canComment, commentAuthorAlias);
    }

    @GetMapping("/league/{leagueId}/editor-candidates")
    public List<AdminUserDtos.UserLookupResponse> getEditorCandidates(@PathVariable String leagueId) {
        League league = accessService.assertCanManageLeague(leagueId);
        return userRepository.findEditorCandidateProjections().stream()
                .filter(u -> league.getOwnerId() == null || !league.getOwnerId().equals(u.getId()))
                .sorted(Comparator.comparing(UserIdNameProjection::getName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .map(u -> new AdminUserDtos.UserLookupResponse(u.getId(), u.getName()))
                .toList();
    }
}
