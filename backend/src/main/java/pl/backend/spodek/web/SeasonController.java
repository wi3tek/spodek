package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.AdminUserDtos;
import pl.backend.spodek.dto.SeasonTableEntryDTO;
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

    @GetMapping("/league/{leagueId}")
    public List<Season> getSeasonsByLeague(@PathVariable String leagueId) {
        accessService.assertCanViewLeague(leagueId);
        return seasonRepository.findByLeagueId(leagueId).stream()
                .sorted(Comparator.comparing(Season::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }

    @PostMapping
    public Season createSeason(@RequestBody Season season) {
        return seasonService.createSeason(season);
    }

    @PutMapping("/{id}")
    public Season updateSeason(@PathVariable String id, @RequestBody Season season) {
        return seasonService.updateSeason(id, season);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteSeason(@PathVariable String id) {
        seasonService.deleteSeason(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{seasonId}")
    public Season getSeasonsById(@PathVariable String seasonId) {
        accessService.assertCanViewSeason(seasonId);
        return seasonService.getSeasonById(seasonId);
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
        boolean canComment = canEditMatches || accessService.isPlayerOrAdmin(user);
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
