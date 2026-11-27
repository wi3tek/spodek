package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.TeamRepository;
import pl.backend.spodek.service.AdminService;

import java.util.List;
import java.util.NoSuchElementException;

@RestController
@RequestMapping("/api/teams")
@RequiredArgsConstructor
public class TeamController {
    private final TeamRepository teamRepository;
    private final AdminService adminService;

    @GetMapping
    public List<Team> getAllTeams() {
        return teamRepository.findAll(Sort.by(Sort.Direction.DESC, "overallRating"));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public Team createTeam(@RequestBody Team team) {
        if (team.getAssetId() == null) team.setAssetId(0);
        if (team.getOverallRating() == null) team.setOverallRating(75);
        if (team.getAttackRating() == null) team.setAttackRating(75);
        if (team.getMidfieldRating() == null) team.setMidfieldRating(75);
        if (team.getDefenseRating() == null) team.setDefenseRating(75);

        return adminService.saveTeam(team);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public Team updateTeam(@PathVariable String id, @RequestBody Team team) {
        return teamRepository.findById(id)
                .map(existing -> {
                    existing.setAlias(team.getAlias());
                    existing.setName(team.getName());
                    existing.setPrimaryColor(team.getPrimaryColor());
                    existing.setSecondaryColor(team.getSecondaryColor());
                    existing.setTertiaryColor(team.getTertiaryColor());
                    existing.setQuaternaryColor(team.getQuaternaryColor());
                    existing.setQuinaryColor(team.getQuinaryColor());
                    existing.setShapeType(team.getShapeType());
                    existing.setPatternType(team.getPatternType());
                    existing.setTopElement(team.getTopElement());
                    existing.setCenterElement(team.getCenterElement());
                    existing.setTopElementColor(team.getTopElementColor());
                    existing.setCenterElementColor(team.getCenterElementColor());
                    return adminService.saveTeam(existing);
                })
                .orElseThrow(() -> new NoSuchElementException("Drużyna nie istnieje"));
    }

    @PostMapping("/import")
    @PreAuthorize("hasRole('ADMIN')")
    public void importTeams(@RequestBody List<Team> teams) {
        adminService.importTeams(teams);
    }
}
