# Build and publish one operator-approved image per APK. Pin the base by digest.
ARG ANDROID_BASE
FROM ${ANDROID_BASE}
COPY --chmod=0444 app.apk /opt/socialnet/app.apk
