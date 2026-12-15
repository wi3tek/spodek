package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Pola playedBefore/requestedPlayerAlias/description są przestarzałe i ignorowane (przejęcie profilu = PlayerClaimService). */
public record OnboardingRequest(
        @NotBlank(message = "Wybierz unikalny nick")
        @Size(min = 2, max = 24, message = "Nick musi mieć od 2 do 24 znaków")
        String nickname,
        Boolean allowLeagueAutoAdd,
        @Deprecated Boolean playedBefore,
        @Deprecated @Size(max = 60, message = "Ksywka może mieć maksymalnie 60 znaków") String requestedPlayerAlias,
        @Deprecated @Size(max = 1000, message = "Opis może mieć maksymalnie 1000 znaków") String description
) {
    public OnboardingRequest(
            String nickname,
            Boolean playedBefore,
            String requestedPlayerAlias,
            String description
    ) {
        this(nickname, null, playedBefore, requestedPlayerAlias, description);
    }
}
