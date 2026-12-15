package pl.backend.spodek.model;

import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import pl.backend.spodek.dto.StatsDto;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

// pl.backend.spodek.model.Season
@Document(collection = "seasons")
@Data
@EqualsAndHashCode(callSuper = true)
public class Season extends BaseDocument {

    @Id
    private String id;
    private String name;     // np. "Wiosna 2026", "Edycja Kawalerska"
    @Indexed
    private String leagueId; // Klucz do ligi
    private String status;   // ACTIVE, FINISHED

    @Indexed(unique = true, sparse = true)
    private String liveCode;

    private LocalDateTime startDate;
    private LocalDateTime endDate;
    private LocalDateTime lastMatchAt;

    private String image; // dawniej IMAGE (URL / nazwa pliku)
    private boolean uniqueTeams;

    private Integer minPlayerMatchAmount; // NOWE: Minimalna liczba meczów
    private Integer leagueSeasonCount;
    private String logoUrl;
    private String matchmakingMode; // FAIR_MIX (domyślny), SEASON_RESET, ROTATION_ONLY, BALANCED_ELO

    public static final String STATUS_ACTIVE = "ACTIVE";
    public static final String STATUS_FINISHED = "FINISHED";

    public static final String MATCHMAKING_FAIR_MIX = "FAIR_MIX";
    public static final String MATCHMAKING_SEASON_RESET = "SEASON_RESET";
    public static final String MATCHMAKING_ROTATION_ONLY = "ROTATION_ONLY";
    public static final String MATCHMAKING_BALANCED_ELO = "BALANCED_ELO";

    public static final String COMPETITION_TYPE_SEASON = "SEASON";
    public static final String COMPETITION_TYPE_CUP = "CUP";

    private String competitionType = COMPETITION_TYPE_SEASON; // "SEASON" | "CUP"
    private String matchFormat = LeagueMatchFormat.DEFAULT.name(); // "ONE_VS_ONE" | "TWO_VS_TWO"
    private String tableSortBy = CupConfig.SORT_BY_WIN_RATIO; // "WIN_RATIO" | "POINTS" | "ELO"
    private CupConfig cupConfig;

    @Indexed
    private Set<String> editorUserIds = new HashSet<>();
    private MilestonesSnapshot milestonesSnapshot;
    private CupChampionSummary cupChampionSummary;

    @Data
    public static class CupChampionSummary {
        private String championName;
        private String playerChampionId;
        private String playerChampionAlias;
    }

    @Data
    public static class MilestonesSnapshot {
        private LocalDateTime generatedAt;
        private List<StatsDto.AchievedMilestone> achievedInSeason = new ArrayList<>();
        private List<StatsDto.AchievedDuoMilestone> achievedDuos = new ArrayList<>();
        private List<StatsDto.SeasonDebutant> debutants = new ArrayList<>();
    }

    public LeagueMatchFormat getEffectiveMatchFormat() {
        if (isCup() && cupConfig != null && cupConfig.getMatchFormat() != null) {
            return cupConfig.getMatchFormat();
        }
        return LeagueMatchFormat.fromString(matchFormat);
    }

    public String getEffectiveCompetitionType() {
        return COMPETITION_TYPE_CUP.equalsIgnoreCase(competitionType)
                ? COMPETITION_TYPE_CUP
                : COMPETITION_TYPE_SEASON;
    }

    public boolean isCup() {
        return COMPETITION_TYPE_CUP.equalsIgnoreCase(getEffectiveCompetitionType());
    }

    public String getEffectiveMatchmakingMode() {
        if (MATCHMAKING_SEASON_RESET.equalsIgnoreCase(matchmakingMode)) return MATCHMAKING_SEASON_RESET;
        if (MATCHMAKING_ROTATION_ONLY.equalsIgnoreCase(matchmakingMode)) return MATCHMAKING_ROTATION_ONLY;
        if (MATCHMAKING_BALANCED_ELO.equalsIgnoreCase(matchmakingMode)) return MATCHMAKING_BALANCED_ELO;
        return MATCHMAKING_FAIR_MIX;
    }

    public String getEffectiveTableSortBy() {
        if (CupConfig.SORT_BY_POINTS.equalsIgnoreCase(tableSortBy)) return CupConfig.SORT_BY_POINTS;
        if (CupConfig.SORT_BY_ELO.equalsIgnoreCase(tableSortBy)) return CupConfig.SORT_BY_ELO;
        return CupConfig.SORT_BY_WIN_RATIO;
    }

    public Set<String> getEditorUserIdsSafe() {
        if (editorUserIds == null) {
            editorUserIds = new HashSet<>();
        }
        return editorUserIds;
    }

    @Data
    public static class CupConfig {
        public static final String BRACKET_MODE_CLUB_TEAMS = "CLUB_TEAMS";
        public static final String BRACKET_MODE_PARTICIPANTS = "PARTICIPANTS";

        public static final String BRACKET_PAIRING_RANDOM = "RANDOM";
        public static final String BRACKET_PAIRING_CLASSIC = "CLASSIC";
        public static final String BRACKET_PAIRING_MANUAL = "MANUAL";

        public static final String STAGE_BRACKET_ONLY = "BRACKET_ONLY";
        public static final String STAGE_GROUPS_PLUS_BRACKET = "GROUPS_PLUS_BRACKET";
        public static final String STAGE_SWISS_PLUS_BRACKET = "SWISS_PLUS_BRACKET";

        public static final String TIE_BREAKER_UEFA_H2H_FIRST = "UEFA_H2H_FIRST";
        public static final String TIE_BREAKER_FIFA_GD_FIRST = "FIFA_GD_FIRST";

        public static final String CROSS_GROUP_UEFA_DROP_LAST = "UEFA_DROP_LAST";
        public static final String CROSS_GROUP_PPG = "PPG";

        public static final String SORT_BY_ELO = "ELO";
        public static final String SORT_BY_WIN_RATIO = "WIN_RATIO";
        public static final String SORT_BY_POINTS = "POINTS";

        public static final String DRAW_STATUS_PENDING = "PENDING";
        public static final String DRAW_STATUS_IN_PROGRESS = "IN_PROGRESS";
        public static final String DRAW_STATUS_COMPLETED = "COMPLETED";

        private String presetId;
        private String bracketMode = BRACKET_MODE_CLUB_TEAMS;
        private LeagueMatchFormat matchFormat;
        private String playerFormat = "TWO_VS_TWO";
        private String stageStructure = STAGE_GROUPS_PLUS_BRACKET;
        private String bracketPairingMethod = BRACKET_PAIRING_CLASSIC;
        private Integer knockoutTargetSize = 16;
        private Integer swissRounds = 8;
        private boolean thirdPlaceMatch;
        private boolean twoLeggedKnockout;
        private boolean singleMatchFinal = true;
        private String groupTieBreaker = TIE_BREAKER_UEFA_H2H_FIRST;
        private String crossGroupRankingMethod = CROSS_GROUP_UEFA_DROP_LAST;
        private boolean eloEnabled = true;
        private boolean playerTableEnabled = true;
        private String playerTableSortBy = SORT_BY_ELO;
        private Integer potCount = 4;
        private Map<String, Integer> potByEntryId = new LinkedHashMap<>();
        private String drawStatus = DRAW_STATUS_COMPLETED;
        private List<Integer> drawnPots = new ArrayList<>();
        private List<String> drawnEntryIds = new ArrayList<>();
        private CupDrawEvent lastDrawEvent;

        private List<CupGroupConfig> cupGroups = new ArrayList<>();
        private List<CupGroupFixture> groupFixtures = new ArrayList<>();
        private List<CupBracketSlot> cupBracketSlots = new ArrayList<>();
        private List<CupEntry> entries = new ArrayList<>();
        private Map<String, List<String>> manualTieResolutions = new LinkedHashMap<>();
        private boolean tieResolutionRequired;

        public boolean isDrawCompleted() {
            return drawStatus == null || drawStatus.isBlank() || DRAW_STATUS_COMPLETED.equalsIgnoreCase(drawStatus);
        }

    }

    @Data
    public static class CupDrawEvent {
        private String entryId;
        private String displayName;
        private String teamId;
        private Integer potNumber;
        private String targetType;
        private String targetId;
        private String targetLabel;
        private String targetSide;
        private int ballNumber;
        private int totalBalls;
        private LocalDateTime drawnAt;
    }

    @Data
    public static class CupGroupFixture {
        public static final String STATUS_SCHEDULED = "SCHEDULED";
        public static final String STATUS_PLAYED = "PLAYED";
        public static final String STATUS_WALKOVER = "WALKOVER";

        private String fixtureId;
        private int order;
        private String groupId;
        private int matchday;
        private String homeEntryId;
        private String awayEntryId;
        private String status = STATUS_SCHEDULED;
        private String matchId;
        private Integer homeGoals;
        private Integer awayGoals;
        private String walkoverReason;
        private String walkoverNote;
        private Integer playedSeq;
    }

    @Data
    public static class CupEntry {
        private String entryId;
        private String teamId;
        private String displayName;
        private List<String> playerIds = new ArrayList<>();
        private Integer seed;
        private Integer groupOrder;
    }

    @Data
    public static class CupGroupConfig {
        private String groupId;
        private String name;
        private Integer maxSize;
        private List<CupEntry> entries = new ArrayList<>();
    }

    @Data
    public static class CupBracketSlot {
        private String slotId;
        private String round;
        private int slotIndex;
        private String homeEntryId;
        private String awayEntryId;
        private String homeTeamId;
        private String awayTeamId;
        private String homeName;
        private String awayName;
        private List<String> homePlayerIds = new ArrayList<>();
        private List<String> awayPlayerIds = new ArrayList<>();
        private boolean homeBye;
        private boolean awayBye;
        private boolean walkover;
        private String walkoverReason;
        private String walkoverNote;
        private String winnerEntryId;
        private String tieId;
        private String nextSlotId;
        private String nextSlotSide;
        private Integer playedSeq;
    }
}