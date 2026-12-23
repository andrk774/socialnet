package com.socialnet.tv;

import java.util.regex.Pattern;

final class ScreenRules {
    static final String ORIGIN = "https://social.mangoecosystem.ru";
    private static final String UUID = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
    private static final Pattern CONTENT = Pattern.compile(
        "/audio/" + UUID + "\\.mp3|/video/" + UUID + "/(?:(?:360|720)p\\.mp4|master\\.m3u8)");

    static String media(String path) {
        if (path == null || !CONTENT.matcher(path).matches()) throw new IllegalArgumentException();
        return ORIGIN + path;
    }

    static boolean validLoad(int count, int index, int ms) {
        return count > 0 && count <= 2000 && index >= 0 && index < count && ms >= 0 && ms <= 86400000;
    }

    static int seek(long time, int duration) {
        return (int)Math.max(0, Math.min(time, duration > 0 ? Math.min(duration, 86400000) : 86400000));
    }

    static boolean canApply(boolean confirmed, long revision, long applied) {
        return confirmed && applied >= 0 && revision > applied;
    }
}
