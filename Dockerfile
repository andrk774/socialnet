# --- сборка ---
FROM golang:1.27.5-alpine AS build
WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

# --- рантайм: Alpine с ffmpeg (музыка и видео) и клиентом PostgreSQL 17
# (pg_dump/pg_restore для резервных копий), запуск не от root ---
FROM alpine:3.25
# apk upgrade: исправления безопасности, вышедшие после сборки базового образа
RUN apk upgrade --no-cache \
    && apk add --no-cache poppler-utils ffmpeg tesseract-ocr tesseract-ocr-data-eng tesseract-ocr-data-rus whisper.cpp ca-certificates postgresql17-client \
    && adduser -D -H -u 65532 app \
    && mkdir -p /data/media /data/android-releases /backups \
    && chown -R 65532:65532 /data /backups
# Model weights are pinned at build time. Runtime inference needs no download.
ADD --checksum=sha256:818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7 --chmod=0444 https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny-q5_1.bin /opt/models/whisper-tiny.bin
COPY --chmod=0444 WHISPER-LICENSE /opt/models/WHISPER-LICENSE
# BuildKit may also apply ADD --chmod to the new parent directory.
RUN chmod 0755 /opt/models
ENV SOCIAL_SUMMARY_WHISPER_MODEL=/opt/models/whisper-tiny.bin
COPY --from=build /out/api /api
# pg_dump/pg_restore 17 в Alpine лежат здесь
ENV PATH=/usr/libexec/postgresql17:$PATH
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/api"]
