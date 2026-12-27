FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod data.json main.go logik.go simulation.go render.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /umfrage .

# Keep the UID used by the existing root-owned Railway data volume.
FROM gcr.io/distroless/static-debian12:latest
WORKDIR /app
COPY --from=build /umfrage /app/umfrage
COPY public /app/public
ENV GOMEMLIMIT=16MiB GOGC=50
EXPOSE 8080 8081 8082
ENTRYPOINT ["/app/umfrage"]
