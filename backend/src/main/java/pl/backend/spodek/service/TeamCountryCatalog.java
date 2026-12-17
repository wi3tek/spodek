package pl.backend.spodek.service;

import pl.backend.spodek.model.Continent;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.model.TeamType;
import pl.backend.spodek.security.InputSanitizer;

import java.text.Normalizer;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Centralny słownik krajów piłkarskich (EN ↔ PL), synchronizacja pól kraju
 * oraz deterministyczne dopasowanie kraju dla reprezentacji i znanych klubów.
 */
public final class TeamCountryCatalog {

    public record CountryPair(String en, String pl, Continent continent) {}

    private static final Pattern DIACRITICS = Pattern.compile("\\p{M}+");
    private static final Pattern MULTI_SPACE = Pattern.compile("\\s+");
    private static final Pattern NATIONAL_SUFFIX = Pattern.compile(
            "(?i)(?:\\s+(?:women's|women|ladies|kobiet|k\\.|k|w|x)|\\s*[\\(\\[]?(?:w|k|women)[\\)\\]]|\\s+u-?(?:17|19|20|21|23))$"
    );
    private static final Pattern WOMEN_NATIONAL_SUFFIX = Pattern.compile(
            "(?i)(?:\\s+(?:women's|women|ladies|kobiet|frauen|femenino|féminines|femminile|femení|vrouwen|damer|kvinner|k\\.|k|w|x)|\\s*[\\(\\[](?:w|k|women)[\\)\\]])$"
    );
    private static final Pattern WOMEN_CLUB_MARKER = Pattern.compile(
            "(?i)(?:\\b(?:women's|women|ladies|kobiet|frauen|femenino|féminines|femminile|femení|vrouwen|damer|kvinner)\\b|[\\(\\[](?:k|w|women)[\\)\\]]|\\s+(?:k\\.|k|w|x)$)"
    );
    private static final Pattern NATIONAL_PREFIX = Pattern.compile("(?i)^(?:reprezentacja|national team)\\s+");
    private static final Pattern CLUB_PREFIX_STRIP = Pattern.compile(
            "(?i)^(?:fc|cf|sc|sk|fk|bk|ac|as|us|ss|uc|ud|cd|sd|rcd|rc|ca|cd|afc|rfc|rsc|krc|kaa|kv|kas|sv|vfl|vfb|tsg|tsv|spvgg|ogc|losc|sl|ssc|acf|ks|mks|gks|lks|wks|rks|zks|kks|ts|eto)\\s+"
    );
    private static final Pattern CLUB_SUFFIX_STRIP = Pattern.compile(
            "(?i)\\s+(?:fc|cf|sc|sk|fk|bk|if|ik|ac|as|us|afc|kulubu|kulübü|1900|1902|1905|1907|1896|1899|1846|1860|04|05|07|08|96|98|29)$"
    );

    private static final Map<String, CountryPair> LOOKUP = new HashMap<>();
    private static final Map<String, String> CLUB_TO_COUNTRY_EN = new HashMap<>();
    private static final Map<String, String> UNAMBIGUOUS_TOKEN_TO_COUNTRY_EN = new LinkedHashMap<>();
    private static Continent sectionContinent;

    static {
        // Europa (UEFA)
        sectionContinent = Continent.EUROPE;
        register("England", "Anglia", "UK England");
        register("Scotland", "Szkocja");
        register("Wales", "Walia");
        register("Northern Ireland", "Irlandia Północna", "N. Ireland");
        register("Republic of Ireland", "Irlandia", "Ireland", "Rep. of Ireland", "Eire");
        register("Poland", "Polska");
        register("Germany", "Niemcy", "Deutschland");
        register("Spain", "Hiszpania", "España", "Espana");
        register("France", "Francja");
        register("Italy", "Włochy", "Italia");
        register("Portugal", "Portugalia");
        register("Netherlands", "Holandia", "Holland", "The Netherlands", "Niderlandy");
        register("Belgium", "Belgia", "België", "Belgique");
        register("Croatia", "Chorwacja", "Hrvatska");
        register("Switzerland", "Szwajcaria", "Schweiz", "Suisse");
        register("Austria", "Austria", "Österreich");
        register("Denmark", "Dania", "Danmark");
        register("Sweden", "Szwecja", "Sverige");
        register("Norway", "Norwegia", "Norge");
        register("Finland", "Finlandia", "Suomi");
        register("Iceland", "Islandia", "Ísland");
        register("Czechia", "Czechy", "Czech Republic");
        register("Slovakia", "Słowacja", "Slovensko");
        register("Hungary", "Węgry", "Magyarország");
        register("Romania", "Rumunia", "România");
        register("Bulgaria", "Bułgaria");
        register("Greece", "Grecja", "Hellas");
        register("Turkey", "Turcja", "Türkiye", "Turkiye");
        register("Ukraine", "Ukraina");
        register("Russia", "Rosja");
        register("Serbia", "Serbia", "Srbija");
        register("Slovenia", "Słowenia", "Slovenija");
        register("Bosnia and Herzegovina", "Bośnia i Hercegowina", "Bosnia & Herzegovina", "Bosnia-Herzegovina", "Bosnia");
        register("Montenegro", "Czarnogóra", "Crna Gora");
        register("North Macedonia", "Macedonia Północna", "FYR Macedonia", "Macedonia");
        register("Albania", "Albania");
        register("Kosovo", "Kosowo");
        register("Lithuania", "Litwa", "Lietuva");
        register("Latvia", "Łotwa", "Latvija");
        register("Estonia", "Estonia", "Eesti");
        register("Georgia", "Gruzja");
        register("Armenia", "Armenia");
        register("Azerbaijan", "Azerbejdżan", "Azərbaycan");
        register("Kazakhstan", "Kazachstan");
        register("Cyprus", "Cypr");
        register("Israel", "Izrael");
        register("Luxembourg", "Luksemburg");
        register("Malta", "Malta");
        register("Moldova", "Mołdawia");
        register("Belarus", "Białoruś");
        register("Andorra", "Andora");
        register("Liechtenstein", "Liechtenstein");
        register("San Marino", "San Marino");
        register("Gibraltar", "Gibraltar");
        register("Faroe Islands", "Wyspy Owcze");

        // Ameryka Południowa (CONMEBOL)
        sectionContinent = Continent.SOUTH_AMERICA;
        register("Brazil", "Brazylia", "Brasil");
        register("Argentina", "Argentyna");
        register("Uruguay", "Urugwaj");
        register("Colombia", "Kolumbia");
        register("Chile", "Chile");
        register("Ecuador", "Ekwador");
        register("Peru", "Peru");
        register("Paraguay", "Paragwaj");
        register("Venezuela", "Wenezuela");
        register("Bolivia", "Boliwia");

        // Ameryka Północna, Środkowa i Karaiby (CONCACAF)
        sectionContinent = Continent.NORTH_AMERICA;
        register("United States", "Stany Zjednoczone", "USA", "U.S.A.", "United States of America", "US");
        register("Mexico", "Meksyk", "México");
        register("Canada", "Kanada");
        register("Costa Rica", "Kostaryka");
        register("Jamaica", "Jamajka");
        register("Panama", "Panama");
        register("Honduras", "Honduras");
        register("El Salvador", "Salwador");
        register("Guatemala", "Gwatemala");
        register("Trinidad and Tobago", "Trynidad i Tobago", "Trinidad & Tobago");
        register("Cuba", "Kuba");
        register("Haiti", "Haiti");
        register("Curaçao", "Curaçao", "Curacao");
        register("Suriname", "Surinam", Continent.SOUTH_AMERICA);
        register("Dominican Republic", "Dominikana");
        register("Nicaragua", "Nikaragua");
        register("Puerto Rico", "Portoryko");
        register("Bermuda", "Bermudy");

        // Afryka (CAF)
        sectionContinent = Continent.AFRICA;
        register("Morocco", "Maroko", "Maroc");
        register("Senegal", "Senegal", "Sénégal");
        register("Nigeria", "Nigeria");
        register("Egypt", "Egipt");
        register("Algeria", "Algieria", "Algérie");
        register("Tunisia", "Tunezja", "Tunisie");
        register("Cameroon", "Kamerun", "Cameroun");
        register("Côte d'Ivoire", "Wybrzeże Kości Słoniowej", "Cote d'Ivoire", "Ivory Coast");
        register("Ghana", "Ghana");
        register("Mali", "Mali");
        register("Burkina Faso", "Burkina Faso");
        register("DR Congo", "Demokratyczna Republika Konga", "Congo DR", "Democratic Republic of the Congo");
        register("Congo", "Kongo", "Republic of the Congo");
        register("Guinea", "Gwinea", "Guinée");
        register("South Africa", "Republika Południowej Afryki", "RPA");
        register("Zambia", "Zambia");
        register("Zimbabwe", "Zimbabwe");
        register("Angola", "Angola");
        register("Gabon", "Gabon");
        register("Togo", "Togo");
        register("Benin", "Benin", "Bénin");
        register("Cape Verde", "Republika Zielonego Przylądka", "Cabo Verde", "Cape Verde Islands");
        register("Kenya", "Kenia");
        register("Uganda", "Uganda");
        register("Tanzania", "Tanzania");
        register("Libya", "Libia");
        register("Sudan", "Sudan");
        register("Mozambique", "Mozambik");
        register("Madagascar", "Madagaskar");
        register("Comoros", "Komory");
        register("Equatorial Guinea", "Gwinea Równikowa");
        register("Mauritius", "Mauritius");
        register("Namibia", "Namibia");
        register("Botswana", "Botswana");
        register("Ethiopia", "Etiopia");
        register("Mauritania", "Mauretania");
        register("Gambia", "Gambia", "The Gambia");
        register("Sierra Leone", "Sierra Leone");
        register("Niger", "Niger");
        register("Guinea-Bissau", "Gwinea Bissau", "Guinea Bissau");
        register("Burundi", "Burundi");
        register("Rwanda", "Rwanda");
        register("Malawi", "Malawi");
        register("Central African Republic", "Republika Środkowoafrykańska");
        register("Liberia", "Liberia");

        // Azja i Bliski Wschód (AFC)
        sectionContinent = Continent.ASIA;
        register("Japan", "Japonia");
        register("Korea Republic", "Korea Południowa", "South Korea", "Republic of Korea");
        register("Korea DPR", "Korea Północna", "North Korea");
        register("Australia", "Australia", Continent.OCEANIA);
        register("Iran", "Iran", "IR Iran");
        register("Saudi Arabia", "Arabia Saudyjska");
        register("Qatar", "Katar");
        register("United Arab Emirates", "Zjednoczone Emiraty Arabskie", "UAE");
        register("Iraq", "Irak");
        register("Uzbekistan", "Uzbekistan");
        register("China PR", "Chiny", "China");
        register("Thailand", "Tajlandia");
        register("Vietnam", "Wietnam");
        register("India", "Indie");
        register("Indonesia", "Indonezja");
        register("Malaysia", "Malezja");
        register("Jordan", "Jordania");
        register("Oman", "Oman");
        register("Bahrain", "Bahrajn");
        register("Kuwait", "Kuwejt");
        register("Syria", "Syria");
        register("Palestine", "Palestyna");
        register("Lebanon", "Liban");
        register("Kyrgyzstan", "Kirgistan");
        register("Tajikistan", "Tadżykistan");
        register("Philippines", "Filipiny");
        register("Singapore", "Singapur");
        register("Hong Kong", "Hongkong");
        register("Chinese Taipei", "Chińskie Tajpej", "Taiwan");
        register("Turkmenistan", "Turkmenistan");
        register("Yemen", "Jemen");

        // Oceania (OFC)
        sectionContinent = Continent.OCEANIA;
        register("New Zealand", "Nowa Zelandia");
        register("Fiji", "Fidżi");
        register("Papua New Guinea", "Papua-Nowa Gwinea");
        register("New Caledonia", "Nowa Kaledonia");
        register("Tahiti", "Tahiti");

        // Specjalne / inne
        register("Other", "Inne", Continent.OTHER, "Others");

        initClubDictionaries();
    }

    private TeamCountryCatalog() {}

    private static void register(String en, String pl, String... aliases) {
        register(en, pl, sectionContinent, aliases);
    }

    private static void register(String en, String pl, Continent continent, String... aliases) {
        CountryPair pair = new CountryPair(en, pl, continent);
        putLookup(en, pair);
        putLookup(pl, pair);
        for (String alias : aliases) {
            putLookup(alias, pair);
        }
    }

    private static void putLookup(String raw, CountryPair pair) {
        String key = normalizeKey(raw);
        if (!key.isEmpty()) {
            LOOKUP.putIfAbsent(key, pair);
        }
        String ascii = foldAscii(key);
        if (!ascii.isEmpty()) {
            LOOKUP.putIfAbsent(ascii, pair);
        }
    }

    public static Optional<CountryPair> find(String raw) {
        if (raw == null || raw.isBlank()) {
            return Optional.empty();
        }
        String key = normalizeKey(raw);
        CountryPair direct = LOOKUP.get(key);
        if (direct != null) {
            return Optional.of(direct);
        }
        return Optional.ofNullable(LOOKUP.get(foldAscii(key)));
    }

    /**
     * Synchronizuje pola `country`, `countryEn`, `countryPl` oraz (gdy brak) `continent` na encji `Team`.
     * Dla reprezentacji (type 1, 3) przy braku jawnie podanego kraju próbuje dopasować z nazwy.
     */
    public static void syncTeamCountries(Team team, TeamType effectiveType) {
        String rawCountry = InputSanitizer.trimBounded(team.getCountry(), "Kraj klubu", 80, false);
        String rawEn = InputSanitizer.trimBounded(team.getCountryEn(), "Kraj (EN)", 80, false);
        String rawPl = InputSanitizer.trimBounded(team.getCountryPl(), "Kraj (PL)", 80, false);

        if (rawCountry == null && rawEn == null && rawPl == null) {
            if (effectiveType != null && effectiveType.isNationalTeam()) {
                Optional<CountryPair> fromName = resolveNationalTeamCountry(
                        team.getNamePl(), team.getNameEn(), team.getName());
                if (fromName.isPresent()) {
                    team.setCountryEn(fromName.get().en());
                    team.setCountryPl(fromName.get().pl());
                    team.setCountry(fromName.get().en());
                    if (team.getContinent() == null) {
                        team.setContinent(fromName.get().continent());
                    }
                    return;
                }
            }
            team.setCountry(null);
            team.setCountryEn(null);
            team.setCountryPl(null);
            return;
        }

        if (rawEn != null && rawPl != null) {
            team.setCountryEn(rawEn);
            team.setCountryPl(rawPl);
            team.setCountry(rawEn);
            if (team.getContinent() == null) {
                find(rawEn).or(() -> find(rawPl))
                        .ifPresent(pair -> team.setContinent(pair.continent()));
            }
            return;
        }

        String candidate = firstNonBlank(rawEn, rawCountry, rawPl);
        Optional<CountryPair> found = find(candidate);
        if (found.isPresent()) {
            CountryPair pair = found.get();
            String resolvedEn = rawEn != null ? rawEn : pair.en();
            String resolvedPl = rawPl != null ? rawPl : pair.pl();
            team.setCountryEn(resolvedEn);
            team.setCountryPl(resolvedPl);
            team.setCountry(resolvedEn);
            if (team.getContinent() == null) {
                team.setContinent(pair.continent());
            }
        } else {
            String fallback = candidate;
            String resolvedEn = rawEn != null ? rawEn : (rawCountry != null ? rawCountry : fallback);
            String resolvedPl = rawPl != null ? rawPl : (rawCountry != null ? rawCountry : fallback);
            team.setCountryEn(resolvedEn);
            team.setCountryPl(resolvedPl);
            team.setCountry(resolvedEn);
        }
    }

    public static Optional<CountryPair> resolveNationalTeamCountry(String namePl, String nameEn, String name) {
        for (String candidate : List.of(
                nameEn != null ? nameEn : "",
                namePl != null ? namePl : "",
                name != null ? name : ""
        )) {
            if (candidate.isBlank()) {
                continue;
            }
            Optional<CountryPair> direct = find(candidate);
            if (direct.isPresent()) {
                return direct;
            }
            String stripped = NATIONAL_PREFIX.matcher(candidate.trim()).replaceAll("");
            stripped = NATIONAL_SUFFIX.matcher(stripped.trim()).replaceAll("").trim();
            if (!stripped.isEmpty()) {
                Optional<CountryPair> afterStrip = find(stripped);
                if (afterStrip.isPresent()) {
                    return afterStrip;
                }
            }
        }
        return Optional.empty();
    }

    /**
     * Deterministyczna klasyfikacja kategorii drużyny (0=CLUB, 1=NATIONAL_TEAM, 2=WOMEN_CLUB, 3=WOMEN_NATIONAL_TEAM)
     * na podstawie nazwy państwa oraz znaczników drużyn kobiecych.
     * Chroni istniejące niezerowe typy (1, 2, 3), jeśli nazwa nie wskazuje inaczej.
     */
    public static TeamType classifyTeamType(Team team) {
        if (team == null) {
            return TeamType.CLUB;
        }
        boolean hasWomenMarker = false;
        for (String candidate : List.of(
                team.getNameEn() != null ? team.getNameEn() : "",
                team.getNamePl() != null ? team.getNamePl() : "",
                team.getName() != null ? team.getName() : ""
        )) {
            String trimmed = candidate.trim();
            if (trimmed.isEmpty()) {
                continue;
            }
            String withoutPrefix = NATIONAL_PREFIX.matcher(trimmed).replaceAll("").trim();
            boolean isWomenSuffix = WOMEN_NATIONAL_SUFFIX.matcher(withoutPrefix).find();
            if (isWomenSuffix) {
                String strippedCountry = WOMEN_NATIONAL_SUFFIX.matcher(withoutPrefix).replaceAll("").trim();
                if (!strippedCountry.isEmpty() && find(strippedCountry).isPresent()) {
                    return TeamType.WOMEN_NATIONAL_TEAM;
                }
            }
            if (find(withoutPrefix).isPresent()) {
                return TeamType.NATIONAL_TEAM;
            }
            String withoutYouthOrWomen = NATIONAL_SUFFIX.matcher(withoutPrefix).replaceAll("").trim();
            if (!withoutYouthOrWomen.isEmpty() && find(withoutYouthOrWomen).isPresent()) {
                return isWomenSuffix ? TeamType.WOMEN_NATIONAL_TEAM : TeamType.NATIONAL_TEAM;
            }
            if (WOMEN_CLUB_MARKER.matcher(trimmed).find()) {
                hasWomenMarker = true;
            }
        }
        if (hasWomenMarker) {
            return TeamType.WOMEN_CLUB;
        }
        if (team.getType() != null && team.getType() != 0) {
            return TeamType.fromCode(team.getType());
        }
        return TeamType.CLUB;
    }

    /**
     * Deterministyczne dopasowanie kraju dla klubów bez przypisanego kraju (type = 0 / 2).
     */
    public static Optional<CountryPair> guessClubCountry(Team team) {
        if (team == null) {
            return Optional.empty();
        }
        for (String candidate : List.of(
                team.getNameEn() != null ? team.getNameEn() : "",
                team.getNamePl() != null ? team.getNamePl() : "",
                team.getName() != null ? team.getName() : "",
                team.getAlias() != null ? team.getAlias() : ""
        )) {
            if (candidate.isBlank()) {
                continue;
            }
            String normalized = foldAscii(normalizeKey(candidate));
            String strippedWomen = foldAscii(normalizeKey(NATIONAL_SUFFIX.matcher(candidate).replaceAll("")));

            String exactEn = lookupClubCountry(normalized);
            if (exactEn == null) {
                exactEn = lookupClubCountry(strippedWomen);
            }
            if (exactEn != null) {
                return find(exactEn);
            }

            if (normalized.startsWith("1. fc ") || normalized.startsWith("1. fsv ")
                    || normalized.startsWith("spvgg ") || normalized.startsWith("tsg ")
                    || normalized.startsWith("vfb ") || normalized.startsWith("vfl ")) {
                return find("Germany");
            }
            if (normalized.startsWith("gks ") || normalized.startsWith("lks ")
                    || normalized.startsWith("mks ") || normalized.startsWith("wks ")
                    || normalized.startsWith("rks ") || normalized.startsWith("zks ")) {
                return find("Poland");
            }

            for (Map.Entry<String, String> tokenEntry : UNAMBIGUOUS_TOKEN_TO_COUNTRY_EN.entrySet()) {
                if (containsWord(normalized, tokenEntry.getKey())) {
                    return find(tokenEntry.getValue());
                }
            }
        }
        return Optional.empty();
    }

    private static String lookupClubCountry(String normalized) {
        if (normalized == null || normalized.isEmpty()) {
            return null;
        }
        String direct = CLUB_TO_COUNTRY_EN.get(normalized);
        if (direct != null) {
            return direct;
        }
        String noSuffix = CLUB_SUFFIX_STRIP.matcher(normalized).replaceAll("").trim();
        if (!noSuffix.equals(normalized)) {
            String found = CLUB_TO_COUNTRY_EN.get(noSuffix);
            if (found != null) {
                return found;
            }
        }
        String noPrefix = CLUB_PREFIX_STRIP.matcher(normalized).replaceAll("").trim();
        if (!noPrefix.equals(normalized)) {
            String found = CLUB_TO_COUNTRY_EN.get(noPrefix);
            if (found != null) {
                return found;
            }
            String noBoth = CLUB_SUFFIX_STRIP.matcher(noPrefix).replaceAll("").trim();
            if (!noBoth.equals(noPrefix)) {
                return CLUB_TO_COUNTRY_EN.get(noBoth);
            }
        }
        return null;
    }

    private static boolean containsWord(String text, String token) {
        int idx = text.indexOf(token);
        while (idx >= 0) {
            boolean leftOk = idx == 0 || !Character.isLetterOrDigit(text.charAt(idx - 1));
            int end = idx + token.length();
            boolean rightOk = end == text.length() || !Character.isLetterOrDigit(text.charAt(end));
            if (leftOk && rightOk) {
                return true;
            }
            idx = text.indexOf(token, idx + 1);
        }
        return false;
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v;
            }
        }
        return null;
    }

    private static String normalizeKey(String raw) {
        if (raw == null) {
            return "";
        }
        return MULTI_SPACE.matcher(raw.trim().toLowerCase(Locale.ROOT)).replaceAll(" ");
    }

    private static String foldAscii(String input) {
        if (input == null || input.isEmpty()) {
            return "";
        }
        String replaced = input.replace('ł', 'l').replace('ø', 'o').replace('đ', 'd');
        return DIACRITICS.matcher(Normalizer.normalize(replaced, Normalizer.Form.NFD)).replaceAll("");
    }

    private static void addClubs(String countryEn, String... clubs) {
        for (String club : clubs) {
            CLUB_TO_COUNTRY_EN.put(foldAscii(normalizeKey(club)), countryEn);
        }
    }

    private static void addTokens(String countryEn, String... tokens) {
        for (String token : tokens) {
            UNAMBIGUOUS_TOKEN_TO_COUNTRY_EN.put(foldAscii(normalizeKey(token)), countryEn);
        }
    }

    private static void initClubDictionaries() {
        addClubs("Poland",
                "Legia Warszawa", "Legia Warsaw", "Lech Poznań", "Lech Poznan", "Raków Częstochowa", "Rakow Czestochowa",
                "Jagiellonia Białystok", "Jagiellonia Bialystok", "Śląsk Wrocław", "Slask Wroclaw", "Pogoń Szczecin", "Pogon Szczecin",
                "Górnik Zabrze", "Gornik Zabrze", "Wisła Kraków", "Wisla Krakow", "Wisła Płock", "Wisla Plock",
                "Cracovia", "Widzew Łódź", "Widzew Lodz", "ŁKS Łódź", "LKS Lodz", "Piast Gliwice",
                "Zagłębie Lubin", "Zaglebie Lubin", "Korona Kielce", "Radomiak Radom", "Stal Mielec",
                "Warta Poznań", "Warta Poznan", "Ruch Chorzów", "Ruch Chorzow", "Puszcza Niepołomice",
                "Motor Lublin", "GKS Katowice", "Lechia Gdańsk", "Lechia Gdansk", "Arka Gdynia",
                "Miedź Legnica", "Miedz Legnica", "Bruk-Bet Termalica Nieciecza", "Termalica Nieciecza",
                "Polonia Warszawa", "Polonia Bytom", "Podbeskidzie Bielsko-Biała", "Odra Opole",
                "Chrobry Głogów", "Znicz Pruszków", "GKS Tychy", "Stal Rzeszów", "Resovia Rzeszów",
                "Górnik Łęczna", "Sandecja Nowy Sącz", "Zagłębie Sosnowiec", "Kotwica Kołobrzeg",
                "Pogoń Siedlce", "Chojniczanka Chojnice", "Olimpia Grudziądz", "Zawisza Bydgoszcz",
                "Stal Stalowa Wola", "Rekord Bielsko-Biała", "Świt Szczecin", "Wieczysta Kraków",
                "Hutnik Kraków", "KKS Kalisz", "Olimpia Elbląg", "Skra Częstochowa",
                "Wisła Puławy", "Siarka Tarnobrzeg", "Garbarnia Kraków", "GKS Bełchatów",
                "GKS Jastrzębie", "Stomil Olsztyn", "Wigry Suwałki", "Elana Toruń", "Górnik Polkowice"
        );
        addClubs("England",
                "Arsenal", "Arsenal FC", "Aston Villa", "AFC Bournemouth", "Bournemouth", "Brentford",
                "Brighton", "Brighton & Hove Albion", "Burnley", "Chelsea", "Chelsea FC", "Crystal Palace",
                "Everton", "Fulham", "Ipswich Town", "Leeds United", "Leicester City", "Liverpool", "Liverpool FC",
                "Luton Town", "Manchester City", "Man City", "Manchester United", "Man Utd", "Manchester Utd",
                "Newcastle United", "Newcastle Utd", "Nottingham Forest", "Nott'm Forest", "Sheffield United",
                "Sheffield Utd", "Sheffield Wednesday", "Southampton", "Tottenham Hotspur", "Tottenham", "Spurs",
                "West Ham United", "West Ham Utd", "West Ham", "Wolverhampton Wanderers", "Wolves",
                "Sunderland", "Middlesbrough", "Coventry City", "West Bromwich Albion", "West Brom",
                "Norwich City", "Watford", "Blackburn Rovers", "Preston North End", "Stoke City",
                "Hull City", "Queens Park Rangers", "QPR", "Millwall", "Plymouth Argyle", "Portsmouth",
                "Derby County", "Oxford United", "Bristol City", "Birmingham City", "Huddersfield Town",
                "Rotherham United", "Charlton Athletic", "Bolton Wanderers", "Barnsley", "Peterborough United",
                "Blackpool", "Reading", "Wigan Athletic", "Wycombe Wanderers", "Stockport County",
                "Mansfield Town", "Exeter City", "Leyton Orient", "Lincoln City", "Northampton Town",
                "Shrewsbury Town", "Stevenage", "Cambridge United", "Burton Albion", "Crawley Town",
                "Bristol Rovers", "AFC Wimbledon", "Bradford City", "MK Dons", "Milton Keynes Dons",
                "Doncaster Rovers", "Notts County", "Port Vale", "Salford City", "Tranmere Rovers",
                "Crewe Alexandra", "Chesterfield", "Colchester United", "Gillingham", "Grimsby Town",
                "Harrogate Town", "Morecambe", "Fleetwood Town", "Carlisle United", "Accrington Stanley",
                "Cheltenham Town", "Bromley", "Barrow", "Walsall", "Swindon Town",
                "Woking", "Hereford", "Hereford FC", "Solihull Moors", "Barnet", "York City",
                "Hartlepool United", "Gateshead", "Oldham Athletic", "Rochdale", "Southend United",
                "Scunthorpe United", "Forest Green Rovers", "Yeovil Town", "Torquay United",
                "Aldershot Town", "Dagenham & Redbridge", "Boreham Wood", "Eastleigh", "FC Halifax Town",
                "Maidenhead United", "Sutton United", "Wealdstone", "Altrincham", "Boston United",
                "Braintree Town", "Ebbsfleet United", "AFC Fylde", "Tamworth", "Kidderminster Harriers",
                "Dorking Wanderers", "Bath City", "Chelmsford City", "Maidstone United", "Worthing",
                "Chester", "Chorley", "Darlington", "King's Lynn Town", "South Shields",
                "Southport", "Spennymoor Town", "Macclesfield", "Oxford City", "Truro City",
                "Tonbridge Angels", "Weymouth", "Havant & Waterlooville", "Farnborough", "Slough Town"
        );
        addClubs("Wales",
                "Cardiff City", "Swansea City", "Wrexham", "Wrexham AFC", "Newport County"
        );
        addClubs("Spain",
                "Real Madrid", "FC Barcelona", "Barcelona", "Atlético de Madrid", "Atlético Madrid", "Atletico Madrid",
                "Athletic Club", "Athletic Bilbao", "Real Sociedad", "Villarreal", "Villarreal CF",
                "Real Betis", "Betis", "Sevilla", "Sevilla FC", "Valencia", "Valencia CF",
                "Girona", "Girona FC", "CA Osasuna", "Osasuna", "RC Celta", "Celta Vigo",
                "RCD Mallorca", "Mallorca", "Rayo Vallecano", "Getafe", "Getafe CF",
                "Deportivo Alavés", "Alavés", "UD Las Palmas", "Las Palmas", "RCD Espanyol", "Espanyol",
                "CD Leganés", "Leganés", "Real Valladolid", "Valladolid", "Granada CF", "Granada",
                "UD Almería", "Almería", "Cádiz CF", "Cádiz", "Real Zaragoza", "Levante UD",
                "Real Oviedo", "Sporting Gijón", "Elche CF", "SD Eibar", "CD Tenerife",
                "Racing Santander", "Burgos CF", "SD Huesca", "CD Mirandés", "Albacete",
                "Deportivo La Coruña", "Málaga CF", "FC Cartagena", "CD Eldense", "Córdoba CF", "CD Castellón",
                "Racing de Ferrol", "FC Barcelona Femení", "Real Madrid Femenino",
                "Gimnàstic de Tarragona", "Ponferradina", "Cultural Leonesa", "Real Murcia", "Hércules",
                "Recreativo de Huelva", "CD Lugo", "CE Sabadell", "UD Ibiza", "CD Alcoyano",
                "Algeciras CF", "Antequera CF", "Atlético Baleares", "Barakaldo CF", "AD Ceuta",
                "CF Fuenlabrada", "Marbella FC", "Mérida AD", "Ourense CF", "Real Unión",
                "Sestao River", "Unionistas de Salamanca", "Zamora CF", "FC Andorra"
        );
        addClubs("Germany",
                "FC Bayern München", "Bayern München", "Bayern Munich", "FC Bayern Munich",
                "Borussia Dortmund", "Dortmund", "RB Leipzig", "Bayer 04 Leverkusen", "Bayer Leverkusen",
                "Eintracht Frankfurt", "VfB Stuttgart", "VfL Wolfsburg", "SC Freiburg",
                "TSG Hoffenheim", "1. FC Union Berlin", "Union Berlin", "1. FC Köln", "FC Köln",
                "SV Werder Bremen", "Werder Bremen", "Borussia Mönchengladbach", "Gladbach",
                "1. FSV Mainz 05", "Mainz 05", "FC Augsburg", "VfL Bochum", "1. FC Heidenheim",
                "FC St. Pauli", "Holstein Kiel", "Hamburger SV", "FC Schalke 04", "Schalke 04",
                "Hertha BSC", "Fortuna Düsseldorf", "Hannover 96", "1. FC Nürnberg", "1. FC Kaiserslautern",
                "Karlsruher SC", "SpVgg Greuther Fürth", "SC Paderborn 07", "SV Darmstadt 98",
                "SV Elversberg", "1. FC Magdeburg", "Eintracht Braunschweig", "SSV Ulm 1846",
                "Preußen Münster", "SSV Jahn Regensburg", "SG Dynamo Dresden", "Arminia Bielefeld",
                "TSV 1860 München", "FC Hansa Rostock", "VfL Osnabrück", "SV Wehen Wiesbaden",
                "Rot-Weiss Essen", "1. FC Saarbrücken", "SV Sandhausen", "FC Ingolstadt 04",
                "Erzgebirge Aue", "Waldhof Mannheim", "Viktoria Köln", "SpVgg Unterhaching", "Energie Cottbus"
        );
        addClubs("Italy",
                "Inter", "Inter Milan", "FC Internazionale", "AC Milan", "Milan", "Juventus", "Juventus FC",
                "SSC Napoli", "Napoli", "AS Roma", "Roma", "SS Lazio", "Lazio", "Atalanta", "Atalanta BC",
                "ACF Fiorentina", "Fiorentina", "Bologna", "Bologna FC", "Torino", "Torino FC",
                "Udinese", "Genoa", "Cagliari", "Hellas Verona", "Verona", "Empoli", "US Lecce", "Lecce",
                "AC Monza", "Monza", "Parma", "Como", "Venezia", "Sassuolo", "Salernitana",
                "Frosinone", "Sampdoria", "Palermo", "Bari", "Brescia", "Cremonese", "Pisa",
                "Spezia", "Modena", "Catanzaro", "Reggiana", "Südtirol", "Cosenza", "Cesena", "Mantova", "Juve Stabia",
                "Lombardia FC", "Milano FC", "Latium", "Bergamo Calcio"
        );
        addClubs("France",
                "Paris Saint-Germain", "PSG", "Olympique de Marseille", "Marseille", "OM",
                "Olympique Lyonnais", "Lyon", "OL", "AS Monaco", "Monaco", "LOSC Lille", "Lille",
                "OGC Nice", "Nice", "RC Lens", "Lens", "Stade Rennais", "Rennes",
                "RC Strasbourg", "Strasbourg", "FC Nantes", "Nantes", "Toulouse FC", "Toulouse",
                "Stade de Reims", "Reims", "Montpellier HSC", "Montpellier", "Stade Brestois", "Brest",
                "AJ Auxerre", "Auxerre", "Angers SCO", "Angers", "AS Saint-Étienne", "Saint-Étienne",
                "Le Havre AC", "Le Havre", "FC Lorient", "FC Metz", "Clermont Foot", "Paris FC",
                "Girondins de Bordeaux", "Bordeaux", "SM Caen", "EA Guingamp", "Bastia", "Grenoble",
                "Amiens SC", "Pau FC", "Rodez AF", "Laval", "Troyes", "AC Ajaccio", "Annecy", "Dunkerque", "Red Star"
        );
        addClubs("Portugal",
                "SL Benfica", "Benfica", "FC Porto", "Porto", "Sporting CP", "Sporting Lisbon",
                "SC Braga", "Braga", "Vitória SC", "Vitória de Guimarães", "FC Famalicão", "Moreirense",
                "Casa Pia", "Boavista", "Estoril Praia", "Gil Vicente", "Rio Ave", "SC Farense",
                "Arouca", "Santa Clara", "Nacional", "Estrela da Amadora", "AVS", "Portimonense", "Vizela", "Chaves"
        );
        addClubs("Netherlands",
                "Ajax", "AFC Ajax", "PSV", "PSV Eindhoven", "Feyenoord", "AZ", "AZ Alkmaar",
                "FC Twente", "Twente", "FC Utrecht", "Utrecht", "NEC Nijmegen", "Go Ahead Eagles",
                "Sparta Rotterdam", "SC Heerenveen", "Heerenveen", "Fortuna Sittard", "PEC Zwolle",
                "Heracles Almelo", "Almere City", "RKC Waalwijk", "NAC Breda", "Willem II", "FC Groningen",
                "Vitesse", "FC Volendam", "Excelsior", "SC Cambuur", "ADO Den Haag", "De Graafschap"
        );
        addClubs("Belgium",
                "Club Brugge", "RSC Anderlecht", "Anderlecht", "KRC Genk", "Genk",
                "Royale Union Saint-Gilloise", "Union SG", "Royal Antwerp", "Antwerp", "KAA Gent", "Gent",
                "Standard de Liège", "Standard Liège", "Cercle Brugge", "KV Mechelen", "Mechelen",
                "KVC Westerlo", "Sint-Truiden", "STVV", "Charleroi", "OH Leuven", "KV Kortrijk", "Dender", "Beerschot",
                "Lommel", "Lommel SK", "SV Zulte Waregem", "Zulte Waregem", "SK Beveren", "Waasland-Beveren",
                "KAS Eupen", "RWDM Brussels", "RFC Seraing", "RAAL La Louvière", "RFC Liège",
                "Royal Francs Borains", "Lierse Kempenzonen", "K Patro Eisden Maasmechelen", "Patro Eisden",
                "KV Oostende", "KSC Lokeren", "KMSK Deinze", "Royal Standard de Liège"
        );
        addClubs("Scotland",
                "Celtic", "Celtic FC", "Rangers", "Rangers FC", "Heart of Midlothian", "Hearts",
                "Hibernian", "Aberdeen", "Dundee", "Dundee United", "Kilmarnock", "Motherwell",
                "St Mirren", "St Johnstone", "Ross County", "Livingston",
                "Falkirk", "Raith Rovers", "Airdrieonians", "Dunfermline Athletic", "Hamilton Academical",
                "Alloa Athletic", "Arbroath", "Clyde", "East Fife", "Forfar Athletic",
                "Inverness Caledonian Thistle", "Queen of the South", "Dumbarton", "Stenhousemuir",
                "Greenock Morton", "Partick Thistle", "Ayr United", "Stirling Albion", "Stranraer",
                "Elgin City", "Peterhead", "Queen's Park", "Montrose", "Cove Rangers",
                "Edinburgh City", "Annan Athletic", "Kelty Hearts", "The Spartans", "Bonnyrigg Rose"
        );
        addClubs("Turkey",
                "Galatasaray", "Fenerbahçe", "Fenerbahce", "Beşiktaş", "Besiktas", "Trabzonspor",
                "Başakşehir", "İstanbul Başakşehir", "Adana Demirspor", "Kasımpaşa", "Sivasspor",
                "Antalyaspor", "Alanyaspor", "Konyaspor", "Rizespor", "Gaziantep FK", "Samsunspor",
                "Kayserispor", "Hatayspor", "Göztepe", "Eyüpspor", "Bodrum FK", "Ankaragücü",
                "Fatih Karagümrük", "Sarıyer", "Ümraniyespor", "Pendikspor", "Kocaelispor",
                "Sakaryaspor", "Gençlerbirliği", "Bandırmaspor", "Boluspor", "Çorum FK",
                "Erzurumspor FK", "Manisa FK", "Şanlıurfaspor", "Yeni Malatyaspor", "Adanaspor",
                "Altay", "Bursaspor", "Denizlispor", "Eskişehirspor", "Giresunspor", "Amed SK"
        );
        addClubs("Greece",
                "Olympiacos", "Olympiacos FC", "PAOK", "AEK Athens", "Panathinaikos", "Aris Thessaloniki", "OFI Crete"
        );
        addClubs("Austria",
                "FC Red Bull Salzburg", "Red Bull Salzburg", "RB Salzburg", "SK Sturm Graz", "Sturm Graz",
                "SK Rapid Wien", "Rapid Wien", "LASK", "FK Austria Wien", "Austria Wien",
                "TSV Hartberg", "Wolfsberger AC", "SCR Altach", "Austria Klagenfurt", "Blau-Weiß Linz", "WSG Tirol", "Grazer AK"
        );
        addClubs("Switzerland",
                "BSC Young Boys", "Young Boys", "FC Basel", "Basel", "FC Zürich", "Zürich",
                "Servette FC", "Servette", "FC Lugano", "Lugano", "FC St. Gallen", "St. Gallen",
                "FC Luzern", "Luzern", "Grasshopper Club Zürich", "Grasshoppers", "FC Lausanne-Sport",
                "FC Winterthur", "FC Sion", "Yverdon-Sport",
                "FC Aarau", "Aarau", "FC Thun", "Thun", "Neuchâtel Xamax FCS", "Neuchâtel Xamax",
                "FC Wil 1900", "AC Bellinzona", "Étoile Carouge", "FC Stade Lausanne Ouchy",
                "FC Rapperswil-Jona", "FC Stade Nyonnais", "FC Schaffhausen", "FC Biel-Bienne", "SC Kriens"
        );
        addClubs("Denmark",
                "F.C. København", "FC Copenhagen", "Copenhagen", "FC Midtjylland", "Midtjylland",
                "Brøndby IF", "Brøndby", "FC Nordsjælland", "Nordsjælland", "AGF", "Aarhus",
                "Silkeborg IF", "Randers FC", "Viborg FF", "AaB", "Lyngby BK", "Vejle BK", "Sønderjyske"
        );
        addClubs("Sweden",
                "Malmö FF", "Malmö", "AIK", "Djurgårdens IF", "Djurgården", "Hammarby IF", "Hammarby",
                "BK Häcken", "IF Elfsborg", "IFK Göteborg", "IFK Norrköping", "IK Sirius", "Mjällby AIF",
                "Kalmar FF", "Halmstads BK", "GAIS", "Västerås SK", "IF Brommapojkarna", "IFK Värnamo"
        );
        addClubs("Norway",
                "FK Bodø/Glimt", "Bodø/Glimt", "Molde FK", "Molde", "Rosenborg BK", "Rosenborg",
                "SK Brann", "Brann", "Viking FK", "Viking", "Lillestrøm SK", "Vålerenga",
                "Fredrikstad FK", "Tromsø IL", "Strømsgodset", "Sarpsborg 08", "Odds BK", "FK Haugesund", "HamKam", "Kristiansund", "Sandefjord", "KFUM Oslo",
                "Kongsvinger IL", "Kongsvinger", "Kjelsås", "Lyn 1896 FK", "Bryne FK", "Aalesunds FK",
                "Hønefoss BK", "Moss FK", "Follo FK", "Stabæk", "IK Start", "Sogndal", "Ranheim",
                "Raufoss", "Mjøndalen", "Åsane", "Skeid", "Levanger", "Egersund", "Sandnes Ulf", "Hødd"
        );
        addClubs("Czechia",
                "SK Slavia Praha", "Slavia Praha", "Slavia Prague", "AC Sparta Praha", "Sparta Praha", "Sparta Prague",
                "FC Viktoria Plzeň", "Viktoria Plzeň", "FC Baník Ostrava", "Baník Ostrava",
                "FK Mladá Boleslav", "FC Slovan Liberec", "SK Sigma Olomouc", "Bohemians 1905", "FK Jablonec", "1. FC Slovácko"
        );
        addClubs("Croatia",
                "GNK Dinamo Zagreb", "Dinamo Zagreb", "HNK Hajduk Split", "Hajduk Split", "HNK Rijeka", "Rijeka", "NK Osijek"
        );
        addClubs("Ukraine",
                "Shakhtar Donetsk", "FC Shakhtar Donetsk", "Dynamo Kyiv", "FC Dynamo Kyiv", "Kryvbas", "Polissya", "Rukh Lviv"
        );
        addClubs("Serbia",
                "Crvena Zvezda", "Red Star Belgrade", "FK Partizan", "Partizan", "TSC Bačka Topola", "Vojvodina"
        );
        addClubs("Romania",
                "FCSB", "Steaua București", "CFR Cluj", "Universitatea Craiova", "Rapid București", "Farul Constanța", "Sepsi OSK", "Dinamo București"
        );
        addClubs("Hungary",
                "Ferencvárosi TC", "Ferencváros", "Puskás Akadémia", "Fehérvár FC", "Debrecen", "Paks",
                "ETO FC Győr", "Győri ETO", "MTK Budapest", "Újpest FC", "Budapest Honvéd",
                "Diósgyőri VTK", "Diósgyőri", "Nyíregyháza Spartacus", "Vasas SC",
                "Zalaegerszegi TE", "Zalaegerszegi", "Szeged-Csanád GA", "Kecskeméti TE", "Kisvárda FC",
                "Mezőkövesd", "Gyirmót", "Budafoki", "Soroksár"
        );
        addClubs("Slovakia",
                "ŠK Slovan Bratislava", "Slovan Bratislava", "FC Spartak Trnava", "MŠK Žilina", "DAC Dunajská Streda"
        );
        addClubs("Saudi Arabia",
                "Al Hilal", "Al-Hilal", "Al Nassr", "Al-Nassr", "Al Ittihad", "Al-Ittihad",
                "Al Ahli", "Al-Ahli", "Al Ettifaq", "Al-Ettifaq", "Al Shabab", "Al-Shabab",
                "Al Qadsiah", "Al Taawoun", "Al Fateh", "Damac", "Al Riyadh", "Al Khaleej", "Al Raed", "Al Fayha"
        );
        addClubs("United States",
                "Inter Miami", "Inter Miami CF", "LA Galaxy", "Los Angeles Galaxy", "LAFC", "Los Angeles FC",
                "Seattle Sounders", "Atlanta United", "Columbus Crew", "New York City FC", "NYCFC",
                "New York Red Bulls", "Philadelphia Union", "FC Cincinnati", "Orlando City",
                "Houston Dynamo", "FC Dallas", "Austin FC", "Sporting Kansas City", "Minnesota United",
                "Portland Timbers", "Real Salt Lake", "Colorado Rapids", "San Jose Earthquakes",
                "Nashville SC", "Charlotte FC", "Chicago Fire", "D.C. United", "New England Revolution", "St. Louis City SC",
                "San Diego FC"
        );
        addClubs("Canada",
                "Toronto FC", "CF Montréal", "Vancouver Whitecaps"
        );
        addClubs("Brazil",
                "Flamengo", "CR Flamengo", "Palmeiras", "SE Palmeiras", "Botafogo", "Atlético Mineiro",
                "São Paulo", "Corinthians", "Fluminense", "Grêmio", "Internacional", "Cruzeiro",
                "Bahia", "Fortaleza", "Athletico Paranaense", "Vasco da Gama", "Red Bull Bragantino", "Santos", "Vitória", "Juventude"
        );
        addClubs("Argentina",
                "River Plate", "Boca Juniors", "Racing Club", "Independiente", "San Lorenzo",
                "Estudiantes de La Plata", "Vélez Sarsfield", "Talleres", "Rosario Central", "Newell's Old Boys",
                "Lanús", "Huracán", "Argentinos Juniors", "Defensa y Justicia", "Godoy Cruz", "Belgrano", "Banfield"
        );
        addClubs("Mexico",
                "Club América", "CD Guadalajara", "Chivas", "CF Monterrey", "Tigres UANL",
                "Cruz Azul", "Pumas UNAM", "Deportivo Toluca", "CF Pachuca", "Club León", "Atlas", "Santos Laguna", "Tijuana", "Necaxa"
        );
        addClubs("Japan",
                "Vissel Kobe", "Yokohama F. Marinos", "Kawasaki Frontale", "Urawa Red Diamonds",
                "Kashima Antlers", "Sanfrecce Hiroshima", "Gamba Osaka", "Cerezo Osaka", "FC Tokyo", "Nagoya Grampus"
        );
        addClubs("Korea Republic",
                "Ulsan HD", "Jeonbuk Hyundai Motors", "Pohang Steelers", "FC Seoul", "Suwon Samsung Bluewings", "Incheon United", "Daegu FC", "Gangwon FC"
        );
        addClubs("Australia",
                "Sydney FC", "Melbourne Victory", "Melbourne City", "Central Coast Mariners", "Western Sydney Wanderers", "Adelaide United", "Brisbane Roar", "Perth Glory"
        );

        // Bezpieczne dopasowanie po jednoznacznym mieście w nazwie klubu
        addTokens("Poland", "warszawa", "krakow", "poznan", "wroclaw", "gdansk", "szczecin", "bialystok",
                "czestochowa", "katowice", "lodz", "zabrze", "lublin", "kielce", "gliwice", "radom",
                "mielec", "chorzow", "gdynia", "bielsko-biala", "rzeszow", "sosnowiec", "pruszkow",
                "opole", "glogow", "leczna", "tychy", "niepolomice", "legnica", "bytom", "kolobrzeg",
                "siedlce", "chojnice", "grudziadz", "bydgoszcz", "olsztyn", "elblag", "kalisz",
                "pulawy", "belchatow", "jastrzebie", "tarnobrzeg", "suwalki", "torun", "polkowice");
        addTokens("England", "manchester", "liverpool", "london", "birmingham", "newcastle", "sheffield",
                "leicester", "nottingham", "southampton", "wolverhampton", "brighton", "bournemouth",
                "brentford", "middlesbrough", "coventry", "ipswich", "norwich", "portsmouth", "plymouth",
                "blackburn", "preston", "sunderland", "watford", "huddersfield", "barnsley", "blackpool",
                "woking", "hereford", "hartlepool", "gateshead", "rochdale", "southend", "scunthorpe",
                "yeovil", "torquay", "aldershot", "eastleigh", "maidenhead", "altrincham", "macclesfield",
                "stevenage", "gillingham", "grimsby", "morecambe", "fleetwood", "carlisle", "accrington",
                "cheltenham", "walsall", "swindon", "chesterfield", "colchester", "peterborough", "shrewsbury",
                "northampton", "rotherham", "wycombe", "stockport", "mansfield", "exeter", "crawley", "salford");
        addTokens("Wales", "cardiff", "swansea", "wrexham");
        addTokens("Spain", "madrid", "barcelona", "sevilla", "valencia", "bilbao", "villarreal", "mallorca",
                "girona", "zaragoza", "malaga", "granada", "getafe", "almeria", "valladolid", "leganes", "osasuna",
                "las palmas", "tarragona", "ponferradina", "murcia", "huelva", "sabadell", "algeciras", "barakaldo", "fuenlabrada");
        addTokens("Germany", "munchen", "munich", "dortmund", "leipzig", "leverkusen", "frankfurt", "stuttgart",
                "wolfsburg", "freiburg", "hoffenheim", "koln", "cologne", "bremen", "monchengladbach",
                "augsburg", "bochum", "heidenheim", "dusseldorf", "hannover", "nurnberg", "kaiserslautern",
                "karlsruhe", "paderborn", "darmstadt", "magdeburg", "braunschweig", "bielefeld", "dresden", "rostock");
        addTokens("Italy", "milano", "torino", "napoli", "roma", "fiorentina", "bergamo", "bologna", "genoa",
                "cagliari", "verona", "empoli", "lecce", "monza", "parma", "venezia", "udine", "palermo", "sassuolo");
        addTokens("France", "paris", "marseille", "lyon", "lille", "strasbourg", "nantes", "toulouse",
                "reims", "montpellier", "auxerre", "saint-etienne", "bordeaux");
        addTokens("Portugal", "lisboa", "benfica", "porto", "braga", "guimaraes");
        addTokens("Netherlands", "amsterdam", "eindhoven", "rotterdam", "alkmaar", "utrecht", "groningen", "heerenveen");
        addTokens("Belgium", "brugge", "bruges", "anderlecht", "antwerp", "liege", "charleroi",
                "mechelen", "gent", "genk", "leuven", "kortrijk", "oostende", "lokeren", "eupen",
                "seraing", "waregem", "beveren", "lommel", "la louviere", "maasmechelen");
        addTokens("Scotland", "glasgow", "edinburgh", "aberdeen", "dundee",
                "falkirk", "dunfermline", "airdrie", "arbroath", "east fife", "forfar", "inverness",
                "dumbarton", "stenhousemuir", "stranraer", "peterhead", "montrose", "annan");
        addTokens("Turkey", "istanbul", "ankara", "trabzon", "antalya", "izmir",
                "gaziantep", "kayseri", "konya", "sivas", "alanya", "hatay", "rize", "bodrum",
                "samsun", "karagumruk", "kocaeli", "sakarya", "erzurum", "malatya", "eskisehir", "bursa", "denizli");
        addTokens("Czechia", "praha", "prague", "plzen", "ostrava");
        addTokens("Austria", "wien", "salzburg", "graz", "innsbruck");
        addTokens("Switzerland", "zurich", "basel", "lausanne",
                "aarau", "neuchatel", "bellinzona", "schaffhausen", "rapperswil", "yverdon", "winterthur",
                "st. gallen", "lugano", "luzern", "servette");
        addTokens("Hungary", "budapest", "gyor", "debrecen", "szeged", "nyiregyhaza", "zalaegerszeg",
                "diosgyor", "kecskemet", "kisvarda", "fehervar");
        addTokens("Norway", "oslo", "bergen", "trondheim", "stavanger", "tromso", "drammen",
                "fredrikstad", "aalesund", "kongsvinger", "kristiansund", "sandefjord", "lillestrom", "haugesund", "bodo");
    }
}
