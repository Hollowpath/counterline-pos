# syntax=docker/dockerfile:1
#
# One image for the whole system: the Spring Boot API, which also serves the three web apps
# (POS, customer display, back-office dashboard) built by Vite. One container behind the ALB,
# same origin for the apps and the API, no CORS.
#
#   docker build -t counterline-pos .
#
# Tests are not run here; run them separately (the backend's need Docker for Testcontainers).

# ---- 1. The web apps ----
FROM node:22-alpine AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 2. The Maven distribution ----
# Its own stage, so that CI can cache it between runs instead of depending on Maven Central answering
# every time (.github/workflows/ci.yml). Copy only what decides which Maven is downloaded and how:
# anything else added here would invalidate that cache.
FROM eclipse-temurin:21-jdk AS maven-dist
WORKDIR /backend
COPY backend/.mvn/wrapper/maven-wrapper.properties .mvn/wrapper/
COPY backend/.mvn/fetch-maven.sh .mvn/
COPY backend/mvnw ./
RUN chmod +x mvnw && sh .mvn/fetch-maven.sh

# ---- 3. The API, with the web apps as its static files ----
# Maven artifacts to start from. Empty, unless the build passes a local repository as a context of this name, as CI
# does with its cached one (--build-context m2seed=<directory>). Maven downloads whatever is not in it.
FROM scratch AS m2seed

FROM maven-dist AS backend
COPY --from=m2seed / /root/.m2/repository/
# Dependencies first, so they stay cached while only the source changes. Not from a seeded repository: go-offline
# also fetches several hundred files that the build never uses, and packaging below fetches whatever is missing.
COPY backend/.mvn/ .mvn/
COPY backend/pom.xml ./
RUN [ -d /root/.m2/repository/org ] || ./mvnw -B -q dependency:go-offline
COPY backend/src/ src/
COPY --from=frontend /frontend/dist/ src/main/resources/static/
RUN ./mvnw -B -q -DskipTests package \
    && java -Djarmode=tools -jar target/pos-api-*.jar extract --layers --launcher --destination extracted

# ---- 4. Runtime: a JRE only, as a non-root user ----
FROM eclipse-temurin:21-jre-alpine
# The base image can lag behind Alpine's security fixes for its packages: take the available updates.
RUN apk upgrade --no-cache
RUN addgroup -S pos && adduser -S -G pos pos
WORKDIR /app
# Spring Boot's layers, least to most often changed, so a code change ships a small layer.
COPY --from=backend /backend/extracted/dependencies/ ./
COPY --from=backend /backend/extracted/spring-boot-loader/ ./
COPY --from=backend /backend/extracted/snapshot-dependencies/ ./
COPY --from=backend /backend/extracted/application/ ./
USER pos
EXPOSE 8080
# Size the heap from the container's memory limit (the Fargate task size); restart on OOM.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD wget -qO- http://localhost:8080/actuator/health | grep -q '"status":"UP"' || exit 1
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
