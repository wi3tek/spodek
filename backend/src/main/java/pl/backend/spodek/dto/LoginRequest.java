package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;

public record LoginRequest(
        @NotBlank(message = "Login jest wymagany") String login,
        @NotBlank(message = "Hasło jest wymagane") String password
) {}
