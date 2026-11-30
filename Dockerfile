FROM eclipse-temurin:21-jdk AS build
WORKDIR /app

COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw -B -DskipTests dependency:go-offline

COPY src ./src
RUN ./mvnw -B -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/medical-system-0.0.1-SNAPSHOT.jar app.jar
COPY deployment/render-entrypoint.sh /app/render-entrypoint.sh
ENV SERVER_PORT=10000
EXPOSE 10000
ENTRYPOINT ["/bin/sh", "/app/render-entrypoint.sh"]
