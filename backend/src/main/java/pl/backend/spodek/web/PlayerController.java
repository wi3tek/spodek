package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.GuestDtos.GuestListResponse;
import pl.backend.spodek.dto.GuestDtos.ManagedGuestResponse;
import pl.backend.spodek.dto.GuestDtos.TransferManagementRequest;
import pl.backend.spodek.dto.RestDtos.MyPlayerResponse;
import pl.backend.spodek.dto.RestDtos.MyPlayersOverviewResponse;
import pl.backend.spodek.dto.RestDtos.PlayerResponse;
import pl.backend.spodek.dto.RestDtos.PlayerUpsertRequest;
import pl.backend.spodek.dto.RestDtos.SelfPlayerUpsertRequest;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.service.AdminService;
import pl.backend.spodek.service.GuestManagementService;
import pl.backend.spodek.service.PlayerSelfService;

import java.util.List;

@RestController
@RequestMapping("/api/players")
@RequiredArgsConstructor
public class PlayerController {

    private final AdminService adminService;
    private final PlayerSelfService playerSelfService;
    private final GuestManagementService guestManagementService;
    private final RestEntityMapper mapper;

    @GetMapping("/me")
    public MyPlayersOverviewResponse getMyPlayers() {
        return playerSelfService.getMyPlayersOverview();
    }

    @PostMapping("/me")
    public ResponseEntity<MyPlayerResponse> createMyPlayer(@Valid @RequestBody SelfPlayerUpsertRequest request) {
        return ResponseEntity.ok(playerSelfService.createMyPlayer(request));
    }

    @PutMapping("/me/{id}")
    public ResponseEntity<MyPlayerResponse> updateMyPlayer(
            @PathVariable String id,
            @Valid @RequestBody SelfPlayerUpsertRequest request
    ) {
        return ResponseEntity.ok(playerSelfService.updateMyPlayer(id, request));
    }

    @GetMapping("/managed")
    public List<ManagedGuestResponse> getManagedGuests() {
        return guestManagementService.listManaged();
    }

    @GetMapping("/managed/overview")
    public GuestListResponse getManagedGuestsOverview() {
        return guestManagementService.getManagedOverview();
    }

    @GetMapping("/friends/{friendUserId}/guests")
    public List<ManagedGuestResponse> getFriendGuests(@PathVariable String friendUserId) {
        return guestManagementService.listFriendGuests(friendUserId);
    }

    @PostMapping("/{id}/transfer-management")
    public ResponseEntity<ManagedGuestResponse> transferManagement(
            @PathVariable String id,
            @Valid @RequestBody TransferManagementRequest request
    ) {
        return ResponseEntity.ok(guestManagementService.transferManagement(id, request.toUserId()));
    }

    @GetMapping
    public List<PlayerResponse> getAll(@RequestParam(required = false) String leagueId) {
        return adminService.getScopedPlayerResponses(leagueId, mapper);
    }

    @PostMapping
    public ResponseEntity<PlayerResponse> create(@Valid @RequestBody PlayerUpsertRequest request) {
        return ResponseEntity.ok(adminService.toPlayerResponse(adminService.savePlayer(mapper.toPlayer(request)), mapper));
    }

    @PutMapping("/{id}")
    public ResponseEntity<PlayerResponse> update(@PathVariable String id, @Valid @RequestBody PlayerUpsertRequest request) {
        Player player = mapper.toPlayer(request);
        player.setId(id);
        return ResponseEntity.ok(adminService.toPlayerResponse(adminService.savePlayer(player), mapper));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deletePlayer(@PathVariable String id) {
        adminService.deletePlayer(id);
        return ResponseEntity.noContent().build();
    }
}
