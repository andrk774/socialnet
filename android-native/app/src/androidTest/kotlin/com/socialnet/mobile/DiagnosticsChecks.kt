package com.socialnet.mobile

import android.content.Context
import org.json.JSONObject

// Explicit opt-in: one real diagnostic ticket for the currently signed-in owner.
suspend fun verifyDiagnosticsDelivery(context: Context): String {
    val api = MobileSync.get(context).api
    check(api.hasSession()) { "Sign-in required" }
    val report = Diagnostics.report(context, api)
    check(report.contains("SocialNet") && report.contains("Android:"))
    check(report.length <= 4200)
    val sensitiveMessage = "DO_NOT_INCLUDE_TOKEN_OR_PASSWORD"
    check(!DiagnosticText.crash(IllegalStateException(sensitiveMessage)).contains(sensitiveMessage))
    val created = api.request("/tickets", JSONObject()
        .put("subject", "QA: проверка доставки диагностики Android")
        .put("message", report))
    val id = created.getLong("id")
    val readback = api.request("/tickets/$id").getJSONArray("items")
    check(readback.length() > 0 && readback.getJSONObject(0).getString("body") == report.trim()) { "Report readback differs" }
    return "PASS: Galaxy generated bounded diagnostic report; exception message excluded; ticket $id accepted and exact report read back by its owner.\n"
}
