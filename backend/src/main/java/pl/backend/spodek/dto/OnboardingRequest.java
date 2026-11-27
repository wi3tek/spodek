package pl.backend.spodek.dto;

public record OnboardingRequest(
        boolean playedBefore,
        String requestedPlayerAlias,
        String description
) {}
