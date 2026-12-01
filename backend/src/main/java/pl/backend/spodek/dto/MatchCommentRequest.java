package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record MatchCommentRequest(
        @NotBlank(message = "Komentarz nie może być pusty")
        @Size(max = 400, message = "Komentarz może mieć maksymalnie 400 znaków")
        String comment
) {}
