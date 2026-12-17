package pl.backend.spodek.web;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.RestDtos.QuickTeamCreateRequest;
import pl.backend.spodek.dto.RestDtos.TeamResponse;
import pl.backend.spodek.dto.RestDtos.TeamUpsertRequest;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.model.TeamType;
import pl.backend.spodek.repository.TeamRepository;
import pl.backend.spodek.service.AdminService;
import pl.backend.spodek.service.LeagueTeamAliasService;

import java.util.List;
import java.util.NoSuchElementException;

@RestController
@RequestMapping("/api/teams")
@Validated
@RequiredArgsConstructor
public class TeamController {
    private final TeamRepository teamRepository;
    private final AdminService adminService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final RestEntityMapper mapper;

    @GetMapping
    public List<TeamResponse> getAllTeams() {
        return adminService.getAllTeamsSorted().stream()
                .map(mapper::toTeamResponse)
                .toList();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public TeamResponse createTeam(@Valid @RequestBody TeamUpsertRequest request) {
        Team team = mapper.toTeam(request);
        if (team.getAssetId() != null && team.getAssetId() <= 0) team.setAssetId(null);
        if (team.getOverallRating() == null) team.setOverallRating(75);
        if (team.getAttackRating() == null) team.setAttackRating(75);
        if (team.getMidfieldRating() == null) team.setMidfieldRating(75);
        if (team.getDefenseRating() == null) team.setDefenseRating(75);

        return mapper.toTeamResponse(adminService.saveTeam(team));
    }

    @PostMapping("/league/{leagueId}/quick")
    public TeamResponse quickCreateForLeague(
            @PathVariable String leagueId,
            @Valid @RequestBody QuickTeamCreateRequest request
    ) {
        Team saved = adminService.quickCreateTeamForLeague(leagueId, request);
        if (request.alias() != null && !request.alias().isBlank()) {
            leagueTeamAliasService.setTeamAlias(leagueId, saved.getId(), request.alias());
        }
        return mapper.toTeamResponse(saved);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public TeamResponse updateTeam(@PathVariable String id, @Valid @RequestBody TeamUpsertRequest request) {
        return teamRepository.findById(id)
                .map(existing -> {
                    existing.setAlias(request.alias());
                    existing.setName(request.name());
                    existing.setNamePl(request.namePl());
                    existing.setNameEn(request.nameEn());
                    if (request.type() != null) {
                        existing.setType(TeamType.fromCode(request.type()).getCode());
                    }
                    existing.setCountry(request.country());
                    existing.setCountryPl(request.countryPl());
                    existing.setCountryEn(request.countryEn());
                    existing.setContinent(request.continent());
                    existing.setLogoUrl(request.logoUrl());
                    existing.setPrimaryColor(request.primaryColor());
                    existing.setSecondaryColor(request.secondaryColor());
                    existing.setTertiaryColor(request.tertiaryColor());
                    existing.setQuaternaryColor(request.quaternaryColor());
                    existing.setQuinaryColor(request.quinaryColor());
                    existing.setShapeType(request.shapeType());
                    existing.setPatternType(request.patternType());
                    existing.setTopElement(request.topElement());
                    existing.setCenterElement(request.centerElement());
                    existing.setTopElementColor(request.topElementColor());
                    existing.setCenterElementColor(request.centerElementColor());
                    existing.setCenterText(request.centerText());
                    existing.setBorderStyle(request.borderStyle());
                    existing.setShieldVersion(request.shieldVersion());
                    return mapper.toTeamResponse(adminService.saveTeam(existing));
                })
                .orElseThrow(() -> new NoSuchElementException("Drużyna nie istnieje"));
    }

    @PostMapping("/import")
    @PreAuthorize("hasRole('ADMIN')")
    public void importTeams(@RequestBody @Size(max = 1000) List<@Valid TeamUpsertRequest> requests) {
        List<Team> teams = requests.stream().map(mapper::toTeam).toList();
        adminService.importTeams(teams);
    }
}
