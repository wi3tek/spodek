package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.AdminUserDtos;
import pl.backend.spodek.dto.RestDtos.SeasonResponse;
import pl.backend.spodek.dto.RestDtos.SeasonUpsertRequest;
import pl.backend.spodek.dto.SeasonTableEntryDTO;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.SeasonService;

import java.util.Comparator;
import java.util.List;

@RequestMapping("/api/seasons")
@RestController
@RequiredArgsConstructor
public class SeasonController {

    private final SeasonRepository seasonRepository;
    private final SeasonService seasonService;
    private final LeagueAccessService accessService;
    private final UserRepository userRepository;
    private final RestEntityMapper mapper;

    @GetMapping("/league/{leagueId}")
    public List<SeasonResponse> getSeasonsByLeague(@PathVariable String leagueId) {
        accessService.assertCanViewLeague(leagueId);
        return seasonRepository.findByLeagueId(leagueId).stream()
                .sorted(Comparator.comparing(Season::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .map(mapper::toSeasonResponse)
                .toList();
    }

    @PostMapping
    public SeasonResponse createSeason(@Valid @RequestBody SeasonUpsertRequest request) {
        return mapper.toSeasonResponse(seasonService.createSeason(mapper.toSeason(request)));
    }

    @PutMapping("/{id}")
    public SeasonResponse updateSeason(@PathVariable String id, @Valid @RequestBody SeasonUpsertRequest request) {
        return mapper.toSeasonResponse(seasonService.updateSeason(id, mapper.toSeason(request)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteSeason(@PathVariable String id) {
        seasonService.deleteSeason(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{seasonId}")
    public SeasonResponse getSeasonsById(@PathVariable String seasonId) {
        accessService.assertCanViewSeason(seasonId);
        return mapper.toSeasonResponse(seasonService.getSeasonById(seasonId));
    }

    @GetMapping("/{seasonId}/table")
    public ResponseEntity<List<SeasonTableEntryDTO>> getSeasonTable(@PathVariable String seasonId) {
        accessService.assertCanViewSeason(seasonId);
        return ResponseEntity.ok(seasonService.getSeasonTable(seasonId));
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
        boolean canComment = isSeasonActive && accessService.isPlayerOrAdmin(user);
        String commentAuthorAlias = accessService.resolveDisplayAlias(season.getLeagueId(), user);

        return new SeasonPermissionsResponse(canManageLeague, canEditMatches, canComment, commentAuthorAlias);
    }

    @GetMapping("/league/{leagueId}/editor-candidates")
    public List<AdminUserDtos.UserLookupResponse> getEditorCandidates(@PathVariable String leagueId) {
        accessService.assertCanManageLeague(leagueId);
        return userRepository.findAll().stream()
                .filter(u -> u.isOnboardingDone())
                .sorted(Comparator.comparing(AppUser::getName, String.CASE_INSENSITIVE_ORDER))
                .map(u -> new AdminUserDtos.UserLookupResponse(u.getId(), u.getName(), u.getEmail()))
                .toList();
    }
}
