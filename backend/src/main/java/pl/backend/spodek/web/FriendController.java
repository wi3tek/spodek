package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.SocialDtos.FriendCandidateDto;
import pl.backend.spodek.dto.SocialDtos.FriendUserSummary;
import pl.backend.spodek.dto.SocialDtos.FriendsOverviewResponse;
import pl.backend.spodek.dto.SocialDtos.SendFriendRequestBody;
import pl.backend.spodek.service.FriendService;

import java.util.List;

@RestController
@RequestMapping("/api/friends")
@RequiredArgsConstructor
public class FriendController {

    private final FriendService friendService;

    @GetMapping
    public FriendsOverviewResponse getOverview() {
        return friendService.getOverview();
    }

    @GetMapping("/search")
    public List<FriendCandidateDto> search(@RequestParam String q) {
        return friendService.searchCandidates(q);
    }

    @PostMapping("/requests")
    public ResponseEntity<FriendUserSummary> sendRequest(@Valid @RequestBody SendFriendRequestBody body) {
        return ResponseEntity.ok(friendService.sendRequest(body));
    }

    @PostMapping("/requests/{friendshipId}/accept")
    public ResponseEntity<FriendUserSummary> acceptRequest(@PathVariable String friendshipId) {
        return ResponseEntity.ok(friendService.acceptRequest(friendshipId));
    }

    @DeleteMapping("/{friendshipId}")
    public ResponseEntity<Void> removeOrDecline(@PathVariable String friendshipId) {
        friendService.removeOrDecline(friendshipId);
        return ResponseEntity.noContent().build();
    }
}
