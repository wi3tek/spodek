package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.GlobalLeagueTableDto;
import pl.backend.spodek.dto.LeaguePlayerDtos.LeagueAddablePlayerDto;
import pl.backend.spodek.dto.LeaguePlayerDtos.LeaguePlayerEntry;
import pl.backend.spodek.dto.LeaguePlayerDtos.PagedResponse;
import pl.backend.spodek.dto.LeagueViewResponse;
import pl.backend.spodek.dto.RestDtos.LeagueUpsertRequest;
import pl.backend.spodek.dto.RestDtos.PlayerResponse;
import pl.backend.spodek.dto.RestDtos.TeamAliasRequest;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.*;

import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/leagues")
@RequiredArgsConstructor
public class LeagueController {

    private final LeagueService leagueService;
    private final AdminService adminService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final LeaguePlayerAliasService leaguePlayerAliasService;
    private final LeagueAccessService accessService;
    private final RestEntityMapper mapper;
    private final LeagueGlobalTableService leagueGlobalTableService;

    @GetMapping("/{leagueId}/global-table")
    public GlobalLeagueTableDto.GlobalLeagueTableResponse getLeagueGlobalTable(@PathVariable String leagueId) {
        accessService.assertCanViewLeague(leagueId);
        return leagueGlobalTableService.getGlobalTable(leagueId);
    }

    @GetMapping
    public List<LeagueViewResponse> getAllLeagues() {
        return leagueService.getVisibleLeagues();
    }

    @PostMapping
    public LeagueViewResponse createLeague(@Valid @RequestBody LeagueUpsertRequest request) {
        return leagueService.createLeague(mapper.toLeague(request));
    }

    @PutMapping("/{leagueId}")
    public LeagueViewResponse updateLeague(@PathVariable String leagueId, @Valid @RequestBody LeagueUpsertRequest request) {
        return leagueService.updateLeague(leagueId, mapper.toLeague(request));
    }

    @DeleteMapping("/{leagueId}")
    public ResponseEntity<Void> deleteLeague(@PathVariable String leagueId) {
        leagueService.deleteLeague(leagueId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{leagueId}")
    public LeagueViewResponse getLeagueById(@PathVariable String leagueId) {
        return leagueService.getLeagueById(leagueId);
    }

    @GetMapping("/{leagueId}/players")
    public PagedResponse<LeaguePlayerEntry> getLeaguePlayers(
            @PathVariable String leagueId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "LAST_MATCH") String sort
    ) {
        return leagueService.getLeaguePlayers(leagueId, page, size, sort);
    }

    @GetMapping({"/{leagueId}/addable-players", "/{leagueId}/candidate-users"})
    public List<LeagueAddablePlayerDto> searchAddablePlayers(
            @PathVariable String leagueId,
            @RequestParam(defaultValue = "") String q
    ) {
        return leagueService.searchAddablePlayers(leagueId, q);
    }

    @CacheEvict(value = "leagueGlobalTable", key = "#leagueId")
    @PostMapping("/{leagueId}/roster/players/{playerId}")
    public PlayerResponse addPlayerToRoster(
            @PathVariable String leagueId,
            @PathVariable String playerId,
            @RequestParam(required = false) String leagueAlias,
            @Valid @RequestBody(required = false) AddUserToRosterRequest request
    ) {
        String effectiveAlias = (request != null && request.leagueAlias() != null)
                ? request.leagueAlias()
                : leagueAlias;
        return adminService.toPlayerResponse(leagueService.addPlayerToRoster(leagueId, playerId, effectiveAlias), mapper);
    }

    @CacheEvict(value = "leagueGlobalTable", key = "#leagueId")
    @PostMapping("/{leagueId}/roster/{userId}")
    public PlayerResponse addUserToRoster(
            @PathVariable String leagueId,
            @PathVariable String userId,
            @Valid @RequestBody(required = false) AddUserToRosterRequest request
    ) {
        String leagueAlias = request != null ? request.leagueAlias() : null;
        return adminService.toPlayerResponse(leagueService.addUserToRoster(leagueId, userId, leagueAlias), mapper);
    }

    public record AddUserToRosterRequest(
            @jakarta.validation.constraints.Size(max = 40, message = "Alias w lidze może mieć maksymalnie 40 znaków") String leagueAlias
    ) {}

    @CacheEvict(value = "leagueGlobalTable", key = "#leagueId")
    @DeleteMapping("/{leagueId}/roster/players/{playerId}")
    public ResponseEntity<Void> removePlayerFromRoster(
            @PathVariable String leagueId,
            @PathVariable String playerId
    ) {
        leagueService.removePlayerFromRoster(leagueId, playerId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{leagueId}/leave")
    public ResponseEntity<Void> leaveLeague(@PathVariable String leagueId) {
        leagueService.leaveLeague(leagueId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{leagueId}/hide")
    public Set<String> hideLeague(@PathVariable String leagueId) {
        return leagueService.hideLeague(leagueId);
    }

    @DeleteMapping("/{leagueId}/hide")
    public Set<String> unhideLeague(@PathVariable String leagueId) {
        return leagueService.unhideLeague(leagueId);
    }

    @GetMapping("/{leagueId}/my-alias")
    public LeaguePlayerAliasService.MyLeagueAliasInfo getMyLeagueAlias(@PathVariable String leagueId) {
        return leaguePlayerAliasService.getMyAlias(accessService.getCurrentUser(), leagueId);
    }

    @CacheEvict(value = "leagueGlobalTable", key = "#leagueId")
    @PutMapping("/{leagueId}/my-alias")
    public LeaguePlayerAliasService.MyLeagueAliasInfo setMyLeagueAlias(
            @PathVariable String leagueId,
            @Valid @RequestBody LeaguePlayerAliasRequest request
    ) {
        return leaguePlayerAliasService.setMyAlias(accessService.getCurrentUser(), leagueId, request.leagueAlias());
    }

    @CacheEvict(value = "leagueGlobalTable", key = "#leagueId")
    @DeleteMapping("/{leagueId}/my-alias")
    public ResponseEntity<Void> removeMyLeagueAlias(@PathVariable String leagueId) {
        leaguePlayerAliasService.removeMyAlias(accessService.getCurrentUser(), leagueId);
        return ResponseEntity.noContent().build();
    }

    @CacheEvict(value = "leagueGlobalTable", key = "#leagueId")
    @PutMapping("/{leagueId}/players/{playerId}/alias")
    public Map<String, String> setLeaguePlayerAlias(
            @PathVariable String leagueId,
            @PathVariable String playerId,
            @Valid @RequestBody LeaguePlayerAliasRequest request
    ) {
        String effective = leaguePlayerAliasService.setAlias(accessService.getCurrentUser(), leagueId, playerId, request.leagueAlias());
        return Map.of("leagueAlias", effective);
    }

    @CacheEvict(value = "leagueGlobalTable", key = "#leagueId")
    @DeleteMapping("/{leagueId}/players/{playerId}/alias")
    public ResponseEntity<Void> removeLeaguePlayerAlias(@PathVariable String leagueId, @PathVariable String playerId) {
        leaguePlayerAliasService.removeAlias(accessService.getCurrentUser(), leagueId, playerId);
        return ResponseEntity.noContent().build();
    }

    public record LeaguePlayerAliasRequest(
            @jakarta.validation.constraints.Size(max = 40, message = "Alias w lidze może mieć maksymalnie 40 znaków") String leagueAlias
    ) {}

    @PostMapping("/share/{shareCode}/watch")
    public LeagueViewResponse followLeagueByCode(@PathVariable String shareCode) {
        return leagueService.followLeagueByShareCode(shareCode);
    }

    @PostMapping("/{leagueId}/share-code/regenerate")
    public LeagueViewResponse regenerateShareCode(@PathVariable String leagueId) {
        return leagueService.regenerateShareCode(leagueId);
    }

    @PostMapping("/{leagueId}/watch")
    public Set<String> watchLeague(@PathVariable String leagueId) {
        return leagueService.watchLeague(leagueId);
    }

    @DeleteMapping("/{leagueId}/watch")
    public Set<String> unwatchLeague(@PathVariable String leagueId) {
        return leagueService.unwatchLeague(leagueId);
    }

    @GetMapping("/{leagueId}/team-aliases")
    public Map<String, String> getLeagueTeamAliases(@PathVariable String leagueId) {
        accessService.assertCanViewLeague(leagueId);
        return leagueTeamAliasService.getAliasMap(leagueId);
    }

    @PutMapping("/{leagueId}/team-aliases/{teamId}")
    public Map<String, String> setLeagueTeamAlias(
            @PathVariable String leagueId,
            @PathVariable String teamId,
            @Valid @RequestBody TeamAliasRequest request
    ) {
        return leagueTeamAliasService.setTeamAlias(leagueId, teamId, request.alias());
    }
}