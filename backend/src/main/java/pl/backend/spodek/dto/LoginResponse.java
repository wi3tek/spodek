package pl.backend.spodek.dto;

import java.util.Set;

public record LoginResponse(
        String token,
        String userId,
        String email,
        String name,
        String role,
        String plan,
        boolean onboardingCompleted,
        Set<String> watchedLeagueIds,
        String avatarUrl,
        long expiresIn
) {}
