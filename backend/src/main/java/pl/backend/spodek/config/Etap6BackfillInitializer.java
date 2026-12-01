package pl.backend.spodek.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.model.TeamType;
import pl.backend.spodek.repository.TeamRepository;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Jednorazowo-idempotentny backfill Etapu 6 dla istniejących drużyn:
 * wykrywa kategorię (CLUB / NATIONAL_TEAM / WOMEN_CLUB / WOMEN_NATIONAL_TEAM),
 * uzupełnia nazwy PL/EN oraz zeruje kraj dla reprezentacji narodowych.
 */
@Slf4j
@Component
@Order(3)
@RequiredArgsConstructor
public class Etap6BackfillInitializer implements CommandLineRunner {

    private static final Pattern WOMEN_MARKER = Pattern.compile(
            "(?i)(\\bwomen'?s?\\b|\\bfemenin[ao]\\b|\\bfemminile\\b|\\bfrauen\\b|\\bf[eé]minines?\\b|\\bladies\\b|\\bdamen\\b|\\bvrouwen\\b|\\bkobiety\\b|\\bkobieca\\b|\\bwfc\\b|\\bfcw\\b|\\(\\s*[wk]\\s*\\))"
    );

    private static final Map<String, CountryPair> COUNTRIES = Map.ofEntries(
            Map.entry("poland", new CountryPair("Polska", "Poland")),
            Map.entry("polska", new CountryPair("Polska", "Poland")),
            Map.entry("germany", new CountryPair("Niemcy", "Germany")),
            Map.entry("niemcy", new CountryPair("Niemcy", "Germany")),
            Map.entry("spain", new CountryPair("Hiszpania", "Spain")),
            Map.entry("hiszpania", new CountryPair("Hiszpania", "Spain")),
            Map.entry("france", new CountryPair("Francja", "France")),
            Map.entry("francja", new CountryPair("Francja", "France")),
            Map.entry("england", new CountryPair("Anglia", "England")),
            Map.entry("anglia", new CountryPair("Anglia", "England")),
            Map.entry("italy", new CountryPair("Włochy", "Italy")),
            Map.entry("wlochy", new CountryPair("Włochy", "Italy")),
            Map.entry("włochy", new CountryPair("Włochy", "Italy")),
            Map.entry("portugal", new CountryPair("Portugalia", "Portugal")),
            Map.entry("portugalia", new CountryPair("Portugalia", "Portugal")),
            Map.entry("netherlands", new CountryPair("Holandia", "Netherlands")),
            Map.entry("holland", new CountryPair("Holandia", "Netherlands")),
            Map.entry("holandia", new CountryPair("Holandia", "Netherlands")),
            Map.entry("brazil", new CountryPair("Brazylia", "Brazil")),
            Map.entry("brazylia", new CountryPair("Brazylia", "Brazil")),
            Map.entry("argentina", new CountryPair("Argentyna", "Argentina")),
            Map.entry("argentyna", new CountryPair("Argentyna", "Argentina")),
            Map.entry("belgium", new CountryPair("Belgia", "Belgium")),
            Map.entry("belgia", new CountryPair("Belgia", "Belgium")),
            Map.entry("croatia", new CountryPair("Chorwacja", "Croatia")),
            Map.entry("chorwacja", new CountryPair("Chorwacja", "Croatia")),
            Map.entry("switzerland", new CountryPair("Szwajcaria", "Switzerland")),
            Map.entry("szwajcaria", new CountryPair("Szwajcaria", "Switzerland")),
            Map.entry("austria", new CountryPair("Austria", "Austria")),
            Map.entry("denmark", new CountryPair("Dania", "Denmark")),
            Map.entry("dania", new CountryPair("Dania", "Denmark")),
            Map.entry("norway", new CountryPair("Norwegia", "Norway")),
            Map.entry("norwegia", new CountryPair("Norwegia", "Norway")),
            Map.entry("sweden", new CountryPair("Szwecja", "Sweden")),
            Map.entry("szwecja", new CountryPair("Szwecja", "Sweden")),
            Map.entry("finland", new CountryPair("Finlandia", "Finland")),
            Map.entry("finlandia", new CountryPair("Finlandia", "Finland")),
            Map.entry("iceland", new CountryPair("Islandia", "Iceland")),
            Map.entry("islandia", new CountryPair("Islandia", "Iceland")),
            Map.entry("scotland", new CountryPair("Szkocja", "Scotland")),
            Map.entry("szkocja", new CountryPair("Szkocja", "Scotland")),
            Map.entry("wales", new CountryPair("Walia", "Wales")),
            Map.entry("walia", new CountryPair("Walia", "Wales")),
            Map.entry("northern ireland", new CountryPair("Irlandia Północna", "Northern Ireland")),
            Map.entry("irlandia polnocna", new CountryPair("Irlandia Północna", "Northern Ireland")),
            Map.entry("ireland", new CountryPair("Irlandia", "Ireland")),
            Map.entry("republic of ireland", new CountryPair("Irlandia", "Republic of Ireland")),
            Map.entry("irlandia", new CountryPair("Irlandia", "Ireland")),
            Map.entry("ukraine", new CountryPair("Ukraina", "Ukraine")),
            Map.entry("ukraina", new CountryPair("Ukraina", "Ukraine")),
            Map.entry("czech republic", new CountryPair("Czechy", "Czech Republic")),
            Map.entry("czechia", new CountryPair("Czechy", "Czechia")),
            Map.entry("czechy", new CountryPair("Czechy", "Czechia")),
            Map.entry("slovakia", new CountryPair("Słowacja", "Slovakia")),
            Map.entry("slowacja", new CountryPair("Słowacja", "Slovakia")),
            Map.entry("slovenia", new CountryPair("Słowenia", "Slovenia")),
            Map.entry("slowenia", new CountryPair("Słowenia", "Slovenia")),
            Map.entry("hungary", new CountryPair("Węgry", "Hungary")),
            Map.entry("wegry", new CountryPair("Węgry", "Hungary")),
            Map.entry("romania", new CountryPair("Rumunia", "Romania")),
            Map.entry("rumunia", new CountryPair("Rumunia", "Romania")),
            Map.entry("greece", new CountryPair("Grecja", "Greece")),
            Map.entry("grecja", new CountryPair("Grecja", "Greece")),
            Map.entry("turkey", new CountryPair("Turcja", "Turkey")),
            Map.entry("türkiye", new CountryPair("Turcja", "Türkiye")),
            Map.entry("turkiye", new CountryPair("Turcja", "Türkiye")),
            Map.entry("turcja", new CountryPair("Turcja", "Turkey")),
            Map.entry("serbia", new CountryPair("Serbia", "Serbia")),
            Map.entry("uruguay", new CountryPair("Urugwaj", "Uruguay")),
            Map.entry("urugwaj", new CountryPair("Urugwaj", "Uruguay")),
            Map.entry("colombia", new CountryPair("Kolumbia", "Colombia")),
            Map.entry("kolumbia", new CountryPair("Kolumbia", "Colombia")),
            Map.entry("chile", new CountryPair("Chile", "Chile")),
            Map.entry("mexico", new CountryPair("Meksyk", "Mexico")),
            Map.entry("meksyk", new CountryPair("Meksyk", "Mexico")),
            Map.entry("united states", new CountryPair("USA", "United States")),
            Map.entry("usa", new CountryPair("USA", "USA")),
            Map.entry("canada", new CountryPair("Kanada", "Canada")),
            Map.entry("kanada", new CountryPair("Kanada", "Canada")),
            Map.entry("japan", new CountryPair("Japonia", "Japan")),
            Map.entry("japonia", new CountryPair("Japonia", "Japan")),
            Map.entry("south korea", new CountryPair("Korea Południowa", "South Korea")),
            Map.entry("korea republic", new CountryPair("Korea Południowa", "Korea Republic")),
            Map.entry("korea poludniowa", new CountryPair("Korea Południowa", "South Korea")),
            Map.entry("australia", new CountryPair("Australia", "Australia")),
            Map.entry("morocco", new CountryPair("Maroko", "Morocco")),
            Map.entry("maroko", new CountryPair("Maroko", "Morocco")),
            Map.entry("senegal", new CountryPair("Senegal", "Senegal")),
            Map.entry("nigeria", new CountryPair("Nigeria", "Nigeria")),
            Map.entry("egypt", new CountryPair("Egipt", "Egypt")),
            Map.entry("egipt", new CountryPair("Egipt", "Egypt")),
            Map.entry("cameroon", new CountryPair("Kamerun", "Cameroon")),
            Map.entry("kamerun", new CountryPair("Kamerun", "Cameroon")),
            Map.entry("ghana", new CountryPair("Ghana", "Ghana")),
            Map.entry("algeria", new CountryPair("Algieria", "Algeria")),
            Map.entry("algieria", new CountryPair("Algieria", "Algeria")),
            Map.entry("tunisia", new CountryPair("Tunezja", "Tunisia")),
            Map.entry("tunezja", new CountryPair("Tunezja", "Tunisia")),
            Map.entry("ivory coast", new CountryPair("Wybrzeże Kości Słoniowej", "Ivory Coast")),
            Map.entry("cote d'ivoire", new CountryPair("Wybrzeże Kości Słoniowej", "Côte d'Ivoire")),
            Map.entry("côte d'ivoire", new CountryPair("Wybrzeże Kości Słoniowej", "Côte d'Ivoire")),
            Map.entry("ecuador", new CountryPair("Ekwador", "Ecuador")),
            Map.entry("paraguay", new CountryPair("Paragwaj", "Paraguay")),
            Map.entry("peru", new CountryPair("Peru", "Peru")),
            Map.entry("venezuela", new CountryPair("Wenezuela", "Venezuela")),
            Map.entry("bolivia", new CountryPair("Boliwia", "Bolivia")),
            Map.entry("costa rica", new CountryPair("Kostaryka", "Costa Rica")),
            Map.entry("saudi arabia", new CountryPair("Arabia Saudyjska", "Saudi Arabia")),
            Map.entry("qatar", new CountryPair("Katar", "Qatar")),
            Map.entry("iran", new CountryPair("Iran", "Iran")),
            Map.entry("south africa", new CountryPair("RPA", "South Africa")),
            Map.entry("new zealand", new CountryPair("Nowa Zelandia", "New Zealand")),
            Map.entry("china", new CountryPair("Chiny", "China")),
            Map.entry("chiny", new CountryPair("Chiny", "China")),
            Map.entry("china pr", new CountryPair("Chiny", "China PR")),
            Map.entry("bulgaria", new CountryPair("Bułgaria", "Bulgaria")),
            Map.entry("bulgaria ", new CountryPair("Bułgaria", "Bulgaria")),
            Map.entry("albania", new CountryPair("Albania", "Albania")),
            Map.entry("georgia", new CountryPair("Gruzja", "Georgia")),
            Map.entry("gruzja", new CountryPair("Gruzja", "Georgia")),
            Map.entry("bosnia and herzegovina", new CountryPair("Bośnia i Hercegowina", "Bosnia and Herzegovina")),
            Map.entry("north macedonia", new CountryPair("Macedonia Północna", "North Macedonia")),
            Map.entry("montenegro", new CountryPair("Czarnogóra", "Montenegro")),
            Map.entry("israel", new CountryPair("Izrael", "Israel")),
            Map.entry("izrael", new CountryPair("Izrael", "Israel")),
            Map.entry("russia", new CountryPair("Rosja", "Russia")),
            Map.entry("rosja", new CountryPair("Rosja", "Russia")),
            Map.entry("india", new CountryPair("Indie", "India")),
            Map.entry("jamaica", new CountryPair("Jamajka", "Jamaica")),
            Map.entry("panama", new CountryPair("Panama", "Panama"))
    );

    private static final Map<String, String> CLUB_PL_REPLACEMENTS = Map.ofEntries(
            Map.entry("Real Madrid", "Real Madryt"),
            Map.entry("Atlético Madrid", "Atletico Madryt"),
            Map.entry("Atletico Madrid", "Atletico Madryt"),
            Map.entry("Bayern Munich", "Bayern Monachium"),
            Map.entry("FC Bayern München", "Bayern Monachium"),
            Map.entry("FC Bayern Munich", "Bayern Monachium"),
            Map.entry("Inter Milan", "Inter Mediolan"),
            Map.entry("AS Roma", "AS Roma"),
            Map.entry("Dynamo Kyiv", "Dynamo Kijów"),
            Map.entry("Shakhtar Donetsk", "Szachtar Donieck"),
            Map.entry("Red Star Belgrade", "Crvena Zvezda Belgrad"),
            Map.entry("Slavia Prague", "Slavia Praga"),
            Map.entry("Sparta Prague", "Sparta Praga"),
            Map.entry("Viktoria Plzeň", "Viktoria Pilzno"),
            Map.entry("Red Bull Salzburg", "RB Salzburg"),
            Map.entry("FC Copenhagen", "FC Kopenhaga"),
            Map.entry("F.C. Copenhagen", "FC Kopenhaga"),
            Map.entry("Olympiacos", "Olympiakos"),
            Map.entry("Young Boys", "BSC Young Boys")
    );

    private static final Map<String, String> CLUB_EN_REPLACEMENTS = Map.ofEntries(
            Map.entry("Real Madryt", "Real Madrid"),
            Map.entry("Atletico Madryt", "Atletico Madrid"),
            Map.entry("Bayern Monachium", "Bayern Munich"),
            Map.entry("Inter Mediolan", "Inter Milan"),
            Map.entry("Dynamo Kijów", "Dynamo Kyiv"),
            Map.entry("Szachtar Donieck", "Shakhtar Donetsk"),
            Map.entry("Slavia Praga", "Slavia Prague"),
            Map.entry("Sparta Praga", "Sparta Prague"),
            Map.entry("FC Kopenhaga", "FC Copenhagen")
    );

    private final TeamRepository teamRepository;

    @Override
    public void run(String... args) {
        List<Team> teams = teamRepository.findAll();
        int updated = 0;

        for (Team team : teams) {
            boolean changed = false;
            String rawName = team.getName() != null ? team.getName().trim() : "";
            if (rawName.isBlank()) {
                continue;
            }

            if (team.getAssetId() != null && team.getAssetId() <= 0) {
                team.setAssetId(null);
                changed = true;
            }

            boolean isWomen = isWomenTeam(rawName);
            String strippedForCountry = stripWomenSuffix(rawName).toLowerCase(Locale.ROOT);
            CountryPair countryMatch = COUNTRIES.get(strippedForCountry);

            if (team.getType() == null) {
                TeamType detected;
                if (countryMatch != null) {
                    detected = isWomen ? TeamType.WOMEN_NATIONAL_TEAM : TeamType.NATIONAL_TEAM;
                } else {
                    detected = isWomen ? TeamType.WOMEN_CLUB : TeamType.CLUB;
                }
                team.setType(detected.getCode());
                changed = true;
            }

            if (team.getEffectiveType().isNationalTeam() && team.getCountry() != null) {
                team.setCountry(null);
                changed = true;
            }

            if (team.getNamePl() == null || team.getNamePl().isBlank()) {
                team.setNamePl(resolvePolishName(rawName, countryMatch, isWomen));
                changed = true;
            }

            if (team.getNameEn() == null || team.getNameEn().isBlank()) {
                team.setNameEn(resolveEnglishName(rawName, countryMatch, isWomen));
                changed = true;
            }

            if (changed) {
                teamRepository.save(team);
                updated++;
            }
        }

        if (updated > 0) {
            log.info(">>> Backfill Etap 6: zaktualizowano {} drużyn (type, namePl, nameEn)", updated);
        }
    }

    private boolean isWomenTeam(String name) {
        return WOMEN_MARKER.matcher(name).find();
    }

    private String stripWomenSuffix(String name) {
        Matcher matcher = WOMEN_MARKER.matcher(name);
        String cleaned = matcher.replaceAll(" ");
        return cleaned.replaceAll("\\s+", " ").trim();
    }

    private String resolvePolishName(String rawName, CountryPair countryMatch, boolean isWomen) {
        if (countryMatch != null) {
            return isWomen ? countryMatch.pl() + " (K)" : countryMatch.pl();
        }
        String translated = rawName;
        for (Map.Entry<String, String> e : CLUB_PL_REPLACEMENTS.entrySet()) {
            if (translated.equalsIgnoreCase(e.getKey())) {
                translated = e.getValue();
                break;
            }
        }
        if (isWomen && !translated.contains("(K)") && !translated.toLowerCase(Locale.ROOT).contains("kobiety")) {
            translated = WOMEN_MARKER.matcher(translated).replaceAll("").replaceAll("\\s+", " ").trim() + " (K)";
        }
        return translated;
    }

    private String resolveEnglishName(String rawName, CountryPair countryMatch, boolean isWomen) {
        if (countryMatch != null) {
            return isWomen ? countryMatch.en() + " Women" : countryMatch.en();
        }
        String translated = rawName;
        for (Map.Entry<String, String> e : CLUB_EN_REPLACEMENTS.entrySet()) {
            if (translated.equalsIgnoreCase(e.getKey())) {
                translated = e.getValue();
                break;
            }
        }
        if (translated.endsWith(" (K)")) {
            translated = translated.substring(0, translated.length() - 4).trim() + " Women";
        }
        return translated;
    }

    private record CountryPair(String pl, String en) {}
}
