package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.service.AdminService;

import java.util.List;

@RestController
@RequestMapping("/api/players")
@RequiredArgsConstructor
public class PlayerController {

    private final AdminService adminService;

    @GetMapping
    public List<Player> getAll(@RequestParam(required = false) String leagueId) {
        return adminService.getPlayersForScope(leagueId);
    }

    @PostMapping
    public ResponseEntity<Player> create(@RequestBody Player player) {
        return ResponseEntity.ok(adminService.savePlayer(player));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Player> update(@PathVariable String id, @RequestBody Player player) {
        player.setId(id);
        return ResponseEntity.ok(adminService.savePlayer(player));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deletePlayer(@PathVariable String id) {
        adminService.deletePlayer(id);
        return ResponseEntity.noContent().build();
    }
}
