# Etap 1: Budowanie za pomocą oficjalnego obrazu Maven (wersja pełna, bez alpine)
FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /app
COPY pom.xml .
COPY src ./src
RUN mvn clean package -DskipTests

# Etap 2: Uruchomienie aplikacji (używamy stabilnego obrazu JRE opartego na Ubuntu/Debian)
FROM eclipse-temurin:25-jre
WORKDIR /app
RUN addgroup --system appgroup && adduser --system --ingroup appgroup appuser
ENV SPRING_PROFILES_ACTIVE=prod
COPY --from=build --chown=appuser:appgroup /app/target/*.jar app.jar
USER appuser
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 CMD curl -fsS http://localhost:${PORT:-8080}/api/public/health || exit 1
ENTRYPOINT ["java", "-Xms96m", "-Xmx320m", "-XX:MaxMetaspaceSize=144m", "-XX:+UseG1GC", "-XX:+UseCompactObjectHeaders", "-XX:+UseStringDeduplication", "-XX:+ExitOnOutOfMemoryError", "-jar", "app.jar"]