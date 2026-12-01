package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.RestDtos.PlayerResponse;
import pl.backend.spodek.dto.RestDtos.PlayerUpsertRequest;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.service.AdminService;

import java.util.List;

@RestController
@RequestMapping("/api/players")
@RequiredArgsConstructor
public class PlayerController {

    private final AdminService adminService;
    private final RestEntityMapper mapper;

    @GetMapping
    public List<PlayerResponse> getAll(@RequestParam(required = false) String leagueId) {
        return adminService.getPlayersForScope(leagueId).stream()
                .map(mapper::toPlayerResponse)
                .toList();
    }

    @PostMapping
    public ResponseEntity<PlayerResponse> create(@Valid @RequestBody PlayerUpsertRequest request) {
        return ResponseEntity.ok(mapper.toPlayerResponse(adminService.savePlayer(mapper.toPlayer(request))));
    }

    @PutMapping("/{id}")
    public ResponseEntity<PlayerResponse> update(@PathVariable String id, @Valid @RequestBody PlayerUpsertRequest request) {
        Player player = mapper.toPlayer(request);
        player.setId(id);
        return ResponseEntity.ok(mapper.toPlayerResponse(adminService.savePlayer(player)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deletePlayer(@PathVariable String id) {
        adminService.deletePlayer(id);
        return ResponseEntity.noContent().build();
    }
}
