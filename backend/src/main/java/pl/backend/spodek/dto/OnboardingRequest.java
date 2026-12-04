package pl.backend.spodek.dto;

import jakarta.validation.constraints.Size;

/** Pola playedBefore/requestedPlayerAlias/description są przestarzałe i ignorowane (przejęcie profilu = PlayerClaimService). */
public record OnboardingRequest(
        @Deprecated boolean playedBefore,
        @Size(max = 60, message = "Ksywka może mieć maksymalnie 60 znaków") String requestedPlayerAlias,
        @Size(max = 1000, message = "Opis może mieć maksymalnie 1000 znaków") String description
) {}
