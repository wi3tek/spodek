package pl.backend.spodek.dto;

import pl.backend.spodek.model.Team;

public record TeamShieldDto(
        String primaryColor,
        String secondaryColor,
        String tertiaryColor,
        String quaternaryColor,
        String quinaryColor,
        String shapeType,
        String patternType,
        String topElement,
        String centerElement,
        String topElementColor,
        String centerElementColor,
        String centerText,
        String borderStyle,
        Integer shieldVersion
) {
    public static TeamShieldDto fromTeam(Team team) {
        if (team == null || team.getPrimaryColor() == null || team.getShapeType() == null) {
            return null;
        }
        return new TeamShieldDto(
                team.getPrimaryColor(),
                team.getSecondaryColor(),
                team.getTertiaryColor(),
                team.getQuaternaryColor(),
                team.getQuinaryColor(),
                team.getShapeType(),
                team.getPatternType(),
                team.getTopElement(),
                team.getCenterElement(),
                team.getTopElementColor(),
                team.getCenterElementColor(),
                team.getCenterText(),
                team.getBorderStyle(),
                team.getShieldVersion()
        );
    }
}
