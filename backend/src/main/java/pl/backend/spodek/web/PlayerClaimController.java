package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.ClaimDtos.AcceptClaimRequest;
import pl.backend.spodek.dto.ClaimDtos.ClaimResponse;
import pl.backend.spodek.dto.ClaimDtos.PullClaimRequest;
import pl.backend.spodek.dto.ClaimDtos.PushClaimRequest;
import pl.backend.spodek.dto.ClaimDtos.UndoableClaimResponse;
import pl.backend.spodek.service.PlayerClaimService;

import java.util.List;

@RestController
@RequestMapping("/api/player-claims")
@RequiredArgsConstructor
public class PlayerClaimController {

    private final PlayerClaimService claimService;

    @GetMapping
    public List<ClaimResponse> list() {
        return claimService.list();
    }

    @GetMapping("/undoable")
    public List<UndoableClaimResponse> undoable() {
        return claimService.listUndoable();
    }

    @PostMapping("/push")
    public ClaimResponse push(@Valid @RequestBody PushClaimRequest request) {
        return claimService.requestPush(request.playerId(), request.friendUserId(), request.chosenAlias());
    }

    @PostMapping("/pull")
    public ClaimResponse pull(@Valid @RequestBody PullClaimRequest request) {
        return claimService.requestPull(request.playerId(), request.chosenAlias());
    }

    @PostMapping("/{id}/accept")
    public ClaimResponse accept(@PathVariable String id, @Valid @RequestBody(required = false) AcceptClaimRequest request) {
        return claimService.accept(id, request != null ? request.chosenAlias() : null);
    }

    @PostMapping("/{id}/swap")
    public ClaimResponse swap(@PathVariable String id, @Valid @RequestBody(required = false) AcceptClaimRequest request) {
        return claimService.swap(id, request != null ? request.chosenAlias() : null);
    }

    @PostMapping("/{id}/reject")
    public ClaimResponse reject(@PathVariable String id) {
        return claimService.reject(id);
    }

    @PostMapping("/{id}/cancel")
    public ClaimResponse cancel(@PathVariable String id) {
        return claimService.cancel(id);
    }

    @PostMapping("/undo/{playerId}")
    public ResponseEntity<Void> undo(@PathVariable String playerId) {
        claimService.undo(playerId);
        return ResponseEntity.noContent().build();
    }
}
