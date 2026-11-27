package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;

public record MatchCommentRequest(
        @NotBlank(message = "Komentarz nie może być pusty")
        String comment
) {}
