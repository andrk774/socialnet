package com.socialnet.tv;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;
import org.json.JSONException;

final class ScreenApi {
    static final class Expired extends IOException {}
    static JSONObject post(String endpoint, JSONObject data) throws IOException, JSONException {
        URL url = new URL(ScreenRules.ORIGIN + "/api/v1/tv/" + endpoint);
        HttpsURLConnection c = (HttpsURLConnection)url.openConnection();
        try {
            c.setUseCaches(false);
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(5000);
            c.setReadTimeout(7000);
            c.setRequestProperty("Content-Type","application/json");
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            byte[] bytes = data.toString().getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream out = c.getOutputStream()) { out.write(bytes); }
            if (c.getResponseCode() == 404) throw new Expired();
            if (c.getResponseCode() != 200) throw new IOException();
            try (InputStream input = c.getInputStream(); ByteArrayOutputStream body = new ByteArrayOutputStream()) {
                byte[] chunk = new byte[8192];
                int n;
                while ((n = input.read(chunk)) != -1) {
                    if (body.size() + n > 4194304) throw new IOException();
                    body.write(chunk, 0, n);
                }
                return new JSONObject(body.toString("UTF-8"));
            }
        } finally { c.disconnect(); }
    }
}
