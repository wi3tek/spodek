package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.AdminUserDtos;
import pl.backend.spodek.dto.SupportDtos;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.service.SupportService;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class AdminUserController {

    private final UserRepository userRepository;
    private final LeagueRepository leagueRepository;
    private final PlayerRepository playerRepository;
    private final SupportService supportService;

    @GetMapping("/users")
    public List<AdminUserDtos.UserSummaryResponse> getAllUsers() {
        List<AppUser> users = userRepository.findAll();
        Map<String, String> leagueNames = leagueRepository.findAll().stream()
                .collect(Collectors.toMap(League::getId, League::getName, (a, b) -> a));

        Map<String, Long> ownedCounts = leagueRepository.findAll().stream()
                .filter(l -> l.getOwnerId() != null)
                .collect(Collectors.groupingBy(League::getOwnerId, Collectors.counting()));

        Map<String, List<AdminUserDtos.LinkedPlayerSummary>> linkedByUser = new HashMap<>();
        for (Player p : playerRepository.findAll()) {
            if (p.getUserId() != null && !p.getUserId().isBlank()) {
                String lName = p.getLeagueId() != null
                        ? leagueNames.getOrDefault(p.getLeagueId(), "Liga")
                        : "Globalna / Historyczna";
                linkedByUser.computeIfAbsent(p.getUserId(), ignored -> new ArrayList<>())
                        .add(new AdminUserDtos.LinkedPlayerSummary(p.getId(), p.getAlias(), p.getLeagueId(), lName));
            }
        }

        return users.stream()
                .sorted(Comparator.comparing(AppUser::getEmail, String.CASE_INSENSITIVE_ORDER))
                .map(u -> new AdminUserDtos.UserSummaryResponse(
                        u.getId(),
                        u.getEmail(),
                        u.getName(),
                        u.getEffectiveRole(),
                        u.getEffectivePlan(),
                        u.isOnboardingDone(),
                        u.getAvatarUrl(),
                        ownedCounts.getOrDefault(u.getId(), 0L),
                        linkedByUser.getOrDefault(u.getId(), List.of())
                ))
                .toList();
    }

    @PutMapping("/users/{userId}/access")
    public AdminUserDtos.UserSummaryResponse updateUserAccess(
            @PathVariable String userId,
            @Valid @RequestBody AdminUserDtos.UpdateUserAccessRequest request
    ) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> new NoSuchElementException("Użytkownik nie istnieje"));

        if (AppUser.ROLE_ADMIN.equals(user.getEffectiveRole())) {
            String nextPlan = AppUser.PLAN_PRO.equalsIgnoreCase(request.plan()) ? AppUser.PLAN_PRO : AppUser.PLAN_FREE;
            user.setPlan(nextPlan);
        } else {
            String nextRole = switch (request.role().toUpperCase()) {
                case AppUser.ROLE_PLAYER, "PLAYER" -> AppUser.ROLE_PLAYER;
                case AppUser.ROLE_USER, "USER" -> AppUser.ROLE_USER;
                default -> throw new IllegalArgumentException("Nieprawidłowa rola (dozwolone: ROLE_USER, ROLE_PLAYER)");
            };
            String nextPlan = AppUser.PLAN_PRO.equalsIgnoreCase(request.plan()) ? AppUser.PLAN_PRO : AppUser.PLAN_FREE;
            user.setRole(nextRole);
            user.setPlan(nextPlan);
            user.setOnboardingCompleted(true);
        }

        AppUser saved = userRepository.save(user);
        supportService.evictUserDetailsCache(saved);

        Map<String, String> leagueNames = leagueRepository.findAll().stream()
                .collect(Collectors.toMap(League::getId, League::getName, (a, b) -> a));
        List<AdminUserDtos.LinkedPlayerSummary> linked = playerRepository.findByUserId(saved.getId()).stream()
                .map(p -> new AdminUserDtos.LinkedPlayerSummary(
                        p.getId(),
                        p.getAlias(),
                        p.getLeagueId(),
                        p.getLeagueId() != null ? leagueNames.getOrDefault(p.getLeagueId(), "Liga") : "Globalna / Historyczna"
                ))
                .toList();

        return new AdminUserDtos.UserSummaryResponse(
                saved.getId(),
                saved.getEmail(),
                saved.getName(),
                saved.getEffectiveRole(),
                saved.getEffectivePlan(),
                saved.isOnboardingDone(),
                saved.getAvatarUrl(),
                leagueRepository.countByOwnerId(saved.getId()),
                linked
        );
    }

    @PostMapping("/users/link-player")
    public Player linkUserToPlayer(@Valid @RequestBody AdminUserDtos.LinkPlayerRequest request) {
        return supportService.linkUserToPlayer(request.userId(), request.playerId());
    }

    @DeleteMapping("/users/unlink-player/{playerId}")
    public void unlinkPlayer(@PathVariable String playerId) {
        supportService.unlinkPlayer(playerId);
    }

    @GetMapping("/support/threads")
    public List<SupportDtos.SupportThreadResponse> getAllSupportThreads() {
        return supportService.getAllThreadsForAdmin();
    }

    @PostMapping("/support/threads/{threadId}/reply")
    public SupportDtos.SupportThreadResponse replyToSupportThread(
            @PathVariable String threadId,
            @Valid @RequestBody SupportDtos.ReplyRequest request
    ) {
        return supportService.replyAsAdmin(threadId, request);
    }

    @PostMapping("/support/threads/{threadId}/link-resolve")
    public SupportDtos.SupportThreadResponse linkAndResolve(
            @PathVariable String threadId,
            @Valid @RequestBody SupportDtos.LinkAndResolveRequest request
    ) {
        return supportService.linkPlayerAndResolve(threadId, request);
    }

    @PostMapping("/support/threads/{threadId}/close")
    public SupportDtos.SupportThreadResponse closeThread(@PathVariable String threadId) {
        return supportService.closeThreadAsAdmin(threadId);
    }
}
