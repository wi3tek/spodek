package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.SupportDtos;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.SupportThread;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SupportThreadRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class SupportService {

    private final SupportThreadRepository threadRepository;
    private final UserRepository userRepository;
    private final PlayerRepository playerRepository;
    private final MatchRepository matchRepository;
    private final LeagueAccessService accessService;
    private final CacheManager cacheManager;
    private final NotificationService notificationService;
    private final PlayerLinkService playerLinkService;

    public SupportThread createThreadForUser(
            AppUser user,
            String type,
            String requestedPlayerAlias,
            String messageText
    ) {
        String normalizedType = SupportThread.TYPE_LINK_PLAYER.equalsIgnoreCase(type)
                ? SupportThread.TYPE_LINK_PLAYER
                : SupportThread.TYPE_SUPPORT;

        SupportThread.ThreadMessage firstMsg = SupportThread.ThreadMessage.builder()
                .senderId(user.getId())
                .senderName(user.getName())
                .senderRole("USER")
                .text(messageText.trim())
                .createdAt(LocalDateTime.now())
                .build();

        SupportThread thread = SupportThread.builder()
                .userId(user.getId())
                .userEmail(user.getEmail())
                .userName(user.getName())
                .type(normalizedType)
                .requestedPlayerAlias(requestedPlayerAlias != null ? requestedPlayerAlias.trim() : null)
                .status(SupportThread.STATUS_OPEN)
                .unreadByAdmin(true)
                .unreadByUser(false)
                .messages(new ArrayList<>(List.of(firstMsg)))
                .build();

        return threadRepository.save(thread);
    }

    public List<SupportDtos.SupportThreadResponse> getMyThreads() {
        AppUser user = accessService.getCurrentUser();
        List<SupportThread> threads = threadRepository.findByUserIdOrderByUpdatedAtDesc(user.getId());
        threads.forEach(t -> {
            if (t.isUnreadByUser()) {
                t.setUnreadByUser(false);
                threadRepository.save(t);
            }
        });
        return threads.stream().map(this::toResponse).toList();
    }

    private static final int MAX_OPEN_THREADS_PER_USER = 10;
    private static final int MAX_MESSAGES_PER_THREAD = 50;

    public SupportDtos.SupportThreadResponse createMyThread(SupportDtos.CreateThreadRequest request) {
        AppUser user = accessService.getCurrentUser();
        if (!accessService.isAdmin(user)) {
            long openCount = threadRepository.findByUserIdOrderByUpdatedAtDesc(user.getId()).stream()
                    .filter(t -> SupportThread.STATUS_OPEN.equals(t.getStatus()))
                    .count();
            if (openCount >= MAX_OPEN_THREADS_PER_USER) {
                throw new IllegalStateException("Osiągnięto limit " + MAX_OPEN_THREADS_PER_USER + " otwartych zgłoszeń.");
            }
        }
        SupportThread created = createThreadForUser(
                user,
                request.type(),
                request.requestedPlayerAlias(),
                request.message()
        );
        return toResponse(created);
    }

    public SupportDtos.SupportThreadResponse replyToMyThread(String threadId, SupportDtos.ReplyRequest request) {
        AppUser user = accessService.getCurrentUser();
        SupportThread thread = threadRepository.findById(threadId)
                .orElseThrow(() -> new NoSuchElementException("Zgłoszenie nie istnieje"));

        if (!user.getId().equals(thread.getUserId()) && !accessService.isAdmin(user)) {
            throw new org.springframework.security.access.AccessDeniedException("Brak dostępu do tego zgłoszenia");
        }

        boolean isAdminSender = accessService.isAdmin(user) && !user.getId().equals(thread.getUserId());
        if (!isAdminSender && thread.getMessages() != null && thread.getMessages().size() >= MAX_MESSAGES_PER_THREAD) {
            throw new IllegalStateException("Osiągnięto limit " + MAX_MESSAGES_PER_THREAD + " wiadomości w tym zgłoszeniu.");
        }
        SupportThread.ThreadMessage msg = SupportThread.ThreadMessage.builder()
                .senderId(user.getId())
                .senderName(user.getName())
                .senderRole(isAdminSender ? "ADMIN" : "USER")
                .text(request.message().trim())
                .createdAt(LocalDateTime.now())
                .build();

        thread.getMessages().add(msg);
        if (isAdminSender) {
            thread.setUnreadByUser(true);
            thread.setUnreadByAdmin(false);
        } else {
            thread.setUnreadByAdmin(true);
            thread.setUnreadByUser(false);
            thread.setStatus(SupportThread.STATUS_OPEN);
        }

        return toResponse(threadRepository.save(thread));
    }

    public List<SupportDtos.SupportThreadResponse> getAllThreadsForAdmin() {
        return threadRepository.findAllByOrderByUpdatedAtDesc().stream()
                .map(this::toResponse)
                .toList();
    }

    public SupportDtos.SupportThreadResponse replyAsAdmin(String threadId, SupportDtos.ReplyRequest request) {
        AppUser admin = accessService.getCurrentUser();
        SupportThread thread = threadRepository.findById(threadId)
                .orElseThrow(() -> new NoSuchElementException("Zgłoszenie nie istnieje"));

        thread.getMessages().add(SupportThread.ThreadMessage.builder()
                .senderId(admin.getId())
                .senderName(admin.getName())
                .senderRole("ADMIN")
                .text(request.message().trim())
                .createdAt(LocalDateTime.now())
                .build());
        thread.setUnreadByAdmin(false);
        thread.setUnreadByUser(true);

        return toResponse(threadRepository.save(thread));
    }

    public SupportDtos.SupportThreadResponse linkPlayerAndResolve(
            String threadId,
            SupportDtos.LinkAndResolveRequest request
    ) {
        AppUser admin = accessService.getCurrentUser();
        SupportThread thread = threadRepository.findById(threadId)
                .orElseThrow(() -> new NoSuchElementException("Zgłoszenie nie istnieje"));

        linkUserToPlayer(thread.getUserId(), request.playerId());

        String note = (request.replyMessage() != null && !request.replyMessage().isBlank())
                ? request.replyMessage().trim()
                : "Twój profil gracza został powiązany z kontem. Możesz już przeglądać swoje mecze i statystyki!";

        thread.getMessages().add(SupportThread.ThreadMessage.builder()
                .senderId(admin.getId())
                .senderName(admin.getName())
                .senderRole("ADMIN")
                .text(note)
                .createdAt(LocalDateTime.now())
                .build());
        thread.setLinkedPlayerId(request.playerId());
        thread.setStatus(SupportThread.STATUS_RESOLVED);
        thread.setUnreadByAdmin(false);
        thread.setUnreadByUser(true);

        return toResponse(threadRepository.save(thread));
    }

    public SupportDtos.SupportThreadResponse closeThreadAsAdmin(String threadId) {
        SupportThread thread = threadRepository.findById(threadId)
                .orElseThrow(() -> new NoSuchElementException("Zgłoszenie nie istnieje"));
        thread.setStatus(SupportThread.STATUS_RESOLVED);
        thread.setUnreadByAdmin(false);
        return toResponse(threadRepository.save(thread));
    }

    public Player linkUserToPlayer(String userId, String playerId) {
        AppUser targetUser = userRepository.findById(userId)
                .orElseThrow(() -> new NoSuchElementException("Użytkownik nie istnieje"));
        Player player = playerRepository.findById(playerId)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));

        if (player.getUserId() != null && !player.getUserId().equals(userId)) {
            throw new IllegalStateException("Ten profil gracza jest już powiązany z innym kontem użytkownika.");
        }

        playerRepository.findByUserId(userId).stream()
                .filter(existing -> !existing.getId().equals(playerId))
                .findFirst()
                .ifPresent(existing -> {
                    throw new IllegalStateException(
                            "Użytkownik ma już powiązany profil gracza: " + existing.getAlias() + ". Konto może mieć tylko jeden profil."
                    );
                });

        Player saved = userId.equals(player.getUserId())
                ? player
                : playerLinkService.linkToUser(player, userId, "ADMIN");

        if (!targetUser.isOnboardingDone() || targetUser.hasLegacyPlayerRole()) {
            if (targetUser.hasLegacyPlayerRole()) {
                targetUser.setRole(AppUser.ROLE_USER);
            }
            targetUser.setOnboardingCompleted(true);
            userRepository.save(targetUser);
            evictUserDetailsCache(targetUser);
        }

        evictPlayersCache();
        notificationService.createAndPush(
                userId,
                AppNotification.TYPE_ACCOUNT_LINKED,
                "Konto potwierdzone i powiązane",
                "Twoje konto zostało zweryfikowane, a gracz " + saved.getAlias()
                        + " został pozytywnie podpięty. Przeloguj się (wyloguj i zaloguj ponownie), aby zobaczyć pełną zmianę oraz swoje ligi.",
                null,
                null,
                "/dashboard"
        );
        return saved;
    }

    /** Akcja ADMIN (bez limitu czasu). Opiekun: wskazany -> poprzedni (previousManagedByUserId) -> właściciel ligi z największą liczbą meczów. */
    public void unlinkPlayer(String playerId, String newManagerId) {
        Player player = playerRepository.findById(playerId)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));
        String formerUserId = player.getUserId();
        String managerId;
        if (newManagerId != null && !newManagerId.isBlank()) {
            managerId = userRepository.findById(newManagerId)
                    .orElseThrow(() -> new NoSuchElementException("Wskazany opiekun nie istnieje")).getId();
        } else {
            String previous = player.getPreviousManagedByUserId();
            managerId = previous != null && !previous.isBlank() && !previous.equals(formerUserId)
                    && userRepository.existsById(previous)
                    ? previous
                    : playerLinkService.resolveFallbackManager(playerId, formerUserId);
        }
        playerLinkService.unlinkToGuest(player, managerId);
    }

    public void evictUserDetailsCache(AppUser user) {
        Cache cache = cacheManager.getCache("userDetailsCache");
        if (cache != null) {
            if (user.getEmail() != null) cache.evict(user.getEmail());
            if (user.getName() != null) cache.evict(user.getName());
        }
    }

    private void evictPlayersCache() {
        Cache cache = cacheManager.getCache("playersCache");
        if (cache != null) cache.clear();
    }

    public SupportDtos.SupportThreadResponse toResponse(SupportThread thread) {
        List<SupportDtos.ThreadMessageDto> msgs = (thread.getMessages() != null ? thread.getMessages() : List.<SupportThread.ThreadMessage>of())
                .stream()
                .map(m -> new SupportDtos.ThreadMessageDto(
                        m.getSenderId(),
                        m.getSenderName(),
                        m.getSenderRole(),
                        m.getText(),
                        m.getCreatedAt()
                ))
                .toList();

        return new SupportDtos.SupportThreadResponse(
                thread.getId(),
                thread.getUserId(),
                thread.getUserEmail(),
                thread.getUserName(),
                thread.getType(),
                thread.getRequestedPlayerAlias(),
                thread.getStatus(),
                thread.isUnreadByAdmin(),
                thread.isUnreadByUser(),
                thread.getLinkedPlayerId(),
                msgs,
                thread.getCreatedAt(),
                thread.getUpdatedAt()
        );
    }
}
