package pl.backend.spodek.dto;

import pl.backend.spodek.model.Season;

import java.util.List;

public record LiveResponse(
        Season season,
        List<MatchDTO> matches,
        List<SeasonTableEntryDTO> table
) {}
