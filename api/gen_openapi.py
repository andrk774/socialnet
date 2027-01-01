#!/usr/bin/env python3
"""Генератор api/openapi.json.

Источник правды — описания ниже. После добавления маршрута в server.go
добавьте его сюда и запустите:  python3 api/gen_openapi.py
Тест TestOpenAPICoversRoutes упадёт, если спецификация и роутер разошлись.
"""
import json, os, re
from pathlib import Path

def api_token_access():
    """Read the actual middleware allowlist; never infer scopes from API tags."""
    source = (Path(__file__).resolve().parents[1] / "internal/httpapi/scopes.go").read_text(encoding="utf-8")
    block = source.split("var scopeRoutes = map[string][]string{", 1)[1].split("\n}", 1)[0]
    routes, scope, depth = {}, None, 0
    for token in re.findall(r'"(?:[^"\\]|\\.)*"|[{}]', block):
        if token == "{": depth += 1
        elif token == "}": depth -= 1
        elif depth == 0: scope = json.loads(token)
        else:
            route = json.loads(token)
            if route in routes: raise ValueError("Duplicate API route: " + route)
            routes[route] = scope
    bot_scopes = set(re.findall(r'"([^"\n]+)"', source.split("var botScopes = []string{", 1)[1].split("}", 1)[0]))
    denied = set(re.findall(r'"([^"\n]+)"\s*:\s*true', source.split("var botDenied = map[string]bool{", 1)[1].split("\n}", 1)[0]))
    return routes, bot_scopes, denied

S = lambda name: {"$ref": f"#/components/schemas/{name}"}

def obj(**props):
    req = [k.rstrip("?") for k in props if not k.endswith("?")]
    p = {k.rstrip("?"): v for k, v in props.items()}
    o = {"type": "object", "properties": p}
    if req:
        o["required"] = req
    return o

str_ = {"type": "string"}
int_ = {"type": "integer", "format": "int64"}
bool_ = {"type": "boolean"}
num = {"type": "number"}
def enum_int(*v): return {"type": "integer", "enum": list(v)}
uuid = {"type": "string", "format": "uuid"}
dt = {"type": "string", "format": "date-time"}
b64 = {"type": "string", "format": "byte", "description": "base64"}
def arr(x): return {"type": "array", "items": x}
def enum(*v): return {"type": "string", "enum": list(v)}
def nullable(x): return {**x, "nullable": True}
def lst(item): return obj(items=arr(item), next_cursor=nullable(int_))

schemas = {
    "Error": obj(error=obj(code=str_, message=str_, **{"fields?": {"type": "object", "additionalProperties": str_}})),
    "UserCard": obj(id=int_, username=str_, first_name=str_, last_name=str_, avatar_url=nullable(str_)),
    "Privacy": obj(online_visibility=enum("everyone", "friends", "only_me"),
                   profile_visibility=enum("everyone", "friends", "only_me"),
                   friends_visibility=enum("everyone", "friends", "only_me"),
                   message_privacy=enum("everyone", "friends", "nobody"), searchable=bool_),
    "Self": obj(id=int_, consent_required=bool_, plus=bool_, email=str_, email_verified=bool_, username=str_, first_name=str_, last_name=str_,
                status_text=str_, city=str_, about=str_, avatar_url=nullable(str_), role=enum("user", "moderator", "admin"),
                two_factor_enabled=bool_, privacy=S("Privacy"), created_at=dt),
    "Presence": obj(user_id=int_, **{"online?": bool_, "last_seen?": dt,
                                     "last_seen_approx?": enum("recently", "within_week", "within_month", "long_ago")}),
    "Profile": obj(id=int_, plus=bool_, username=str_, first_name=str_, last_name=str_, avatar_url=nullable(str_), closed=bool_,
                   **{"status_text?": str_, "city?": str_, "about?": str_, "created_at?": dt},
                   relationship=obj(status=enum("self", "friends", "request_sent", "request_received", "none"),
                                    i_blocked=bool_, can_write=bool_),
                   presence=S("Presence")),
    "Auth": obj(access_token=str_, token_type=str_, expires_at=dt, **{"user?": S("Self")}),
    "MFARequired": obj(mfa_required=bool_, mfa_token=str_),
    "Photo": obj(id=uuid, url=str_, thumb_url=str_),
    "ContentLocation": obj(lat={"type": "number", "minimum": -90, "maximum": 90}, lon={"type": "number", "minimum": -180, "maximum": 180}, **{"name?": {"type": "string", "maxLength": 160}}),
    "GeoHit": obj(kind=enum("photo", "post"), id=str_, author=S("UserCard"), text=str_, location=S("ContentLocation"), created_at=dt, distance_m=num, **{"post_id?": int_, "photo?": S("Photo")}),
    "PostTrack": obj(id=uuid, title=str_, artist=str_, duration_sec=int_, url=str_),
    "PostVideo": obj(id=uuid, views=int_, title=str_, duration_sec=int_, poster_url=str_, hls_url=str_, **{"mp4_url?": str_}),
    "PostDocument": obj(id=uuid, title=str_, ext=str_, size=int_, url=str_),
    "Document": obj(id=uuid, owner_id=int_, title=str_, ext=str_, size=int_, url=str_, created_at=dt),
    "Route": obj(id=uuid, owner_id=int_, title=str_, distance_m=int_, gain_m=int_, loss_m=int_,
                 min_ele=nullable(num), max_ele=nullable(num), duration_sec=int_, moving_sec=int_, points=int_,
                 hidden_ends_m=enum_int(0, 200, 500, 1000), bbox=arr(num), preview=arr(arr(num)),
                 profile=arr(obj(d=num, e=num)), gpx_url=str_, public=bool_, public_note=str_, created_at=dt,
                 **{"detail?": arr(arr(arr(num))), "waypoints?": arr(obj(lat=num, lon=num, name=str_, **{"ele?": num})),
                    "marks?": arr(S("RouteMark")), "notices?": arr(S("AreaNotice"))}),
    "RouteMark": obj(id=int_, route_id=uuid, author=S("UserCard"), kind=enum("spring", "camp", "ford", "danger", "view", "other"),
                     lat=num, lon=num, title=str_, note=str_, photo_url=nullable(str_), thumb_url=nullable(str_),
                     verified_on={"type": "string", "format": "date"}, checks=int_, my_check=bool_, created_at=dt),
    "Poll": obj(id=int_, question=str_, multiple=bool_, anonymous=bool_, closes_at={"type": ["string", "null"], "format": "date-time"}, closed=bool_,
                voters_count=int_, results_hidden=bool_, my_votes=arr(int_),
                options=arr(obj(id=int_, text=str_, votes=nullable(int_)))),
    "Post": obj(id=int_, views=int_, author=S("UserCard"), **{"studio?":{"type":"object"},"community?": obj(id=int_, slug=str_, name=str_)}, text=str_,
                photos=arr(S("Photo")), tracks=arr(S("PostTrack")), videos=arr(S("PostVideo")),
                documents=arr(S("PostDocument")), routes=arr(S("Route")), poll=nullable(S("Poll")),
                audience=enum("everyone", "friends", "only_me", "list"), bookmarked=bool_,
                likes_count=int_, comments_count=int_, shares_count=int_, liked_by_me=bool_,
                my_reaction=nullable(enum("like", "love", "haha", "wow", "sad", "angry")),
                reactions={"type": "object", "additionalProperties": int_},
                created_at=dt, **{"edited_at?": dt, "location?": S("ContentLocation"), "recommendation_reason?": str_}),
    "Comment": obj(id=int_, post_id=int_, **{"parent_id?": int_, "reply_to?": S("UserCard")}, replies_count=int_,
                   author=S("UserCard"), text=str_, created_at=dt, photos=arr(S("Photo")), tracks=arr(S("PostTrack")), videos=arr(S("PostVideo")), documents=arr(S("PostDocument")), sticker=str_, likes_count=int_, my_reaction=str_),
    "Attachment": obj(kind=enum("photo", "track", "voice", "document"), id=uuid, url=str_,
                      **{"thumb_url?": str_, "title?": str_, "artist?": str_, "duration_sec?": int_, "ext?": str_, "size?": int_}),
    "ChatMember": obj(id=int_, username=str_, first_name=str_, last_name=str_, avatar_url=nullable(str_),
                      role=enum("owner", "admin", "member")),
    "Story": obj(id=int_, author_id=int_, **{"photo?": S("Photo"), "video?": S("PostVideo"), "views_count?": int_,
                 "music?": obj(id=uuid,title=str_,artist=str_,url=str_), "options?": arr(str_), "tallies?": arr(int_), "choice?": int_},
                 caption=str_, created_at=dt, expires_at=dt, seen=bool_),
    "StoryGroup": obj(author=S("UserCard"), all_seen=bool_, stories=arr(S("Story"))),
    "Event": obj(id=int_, creator_id=int_, **{"community?": obj(id=int_, slug=str_, name=str_), "ends_at?": dt},
                 kind=enum("event", "hike"), title=str_, description=str_, place=str_, starts_at=dt,
                 difficulty=nullable(enum_int(1, 2, 3, 4, 5)), capacity=nullable(int_), gear=str_, route_id=nullable(str_),
                 meeting_point=str_, approval=bool_,
                 going_count=int_, maybe_count=int_, pending_count=int_, waitlist_count=int_,
                 my_status=nullable(enum("going", "maybe", "pending", "waitlist")), **{"my_waitlist_position?": int_},
                 control_at={"type": ["string", "null"], "format": "date-time"}, returned_at={"type": ["string", "null"], "format": "date-time"}, alert_sent=bool_, created_at=dt, **{"chat_id?": int_, "can_review?": bool_, "my_review?": S("Review"), "notices?": arr(S("AreaNotice"))}),
    "CompanionAd": obj(id=int_, author=S("UserCard"), region=str_, title=str_, body=str_,
                       date_from={"type": "string", "format": "date"}, date_to={"type": "string", "format": "date"},
                       difficulty=nullable(enum_int(1, 2, 3, 4, 5)), seats=int_, route_id=nullable(str_), closed=bool_, created_at=dt),
    "Span": obj(t=enum("text", "b", "i", "a"), text=str_, **{"href?": str_}),
    "Block": obj(kind=enum("h2", "h3", "p", "ul", "ol", "quote", "hr", "img"),
                 **{"spans?": arr(S("Span")), "items?": arr(arr(S("Span"))), "media_id?": uuid, "caption?": str_}),
    "Article": obj(id=int_, author=S("UserCard"), title=str_, cover_url=nullable(str_), cover_thumb_url=nullable(str_),
                   cover_media_id=nullable(uuid), route_id=nullable(uuid), status=enum("draft", "published"), excerpt=str_,
                   created_at=dt, updated_at=dt, published_at={"type": ["string", "null"], "format": "date-time"}, **{"body?": str_, "blocks?": arr(S("Block"))}),
    "Ride": obj(id=int_, driver=S("UserCard"), event_id=nullable(int_), **{"from": str_}, to=str_, departs_at=dt, seats=int_,
                taken=int_, pending=int_, note=str_, my_status=nullable(enum("pending", "accepted")), created_at=dt),
    "Application": obj(user=S("UserCard"), note=str_, created_at=dt),
    "Notification": obj(id=int_, type=str_, **{"actor?": S("UserCard"), "post_id?": int_, "comment_id?": int_, "event_id?": int_, "ride_id?": int_, "body?": str_, "conversation_id?": int_, "ticket_id?": int_, "ticket_staff?": bool_},
                        created_at=dt, read=bool_),
    "AdminNotificationReceipt": obj(email_queued=bool_, notification_id=int_, message_id=int_, conversation_id=int_, replayed=bool_),
    "AdminNotificationBatch": obj(send_email=bool_, email_queued=int_, request_id=uuid, total=int_, processed=int_, skipped=int_, status=enum("queued", "completed", "cancelled"), replayed=bool_),
    "Message": obj(id=int_, conversation_id=int_, sender_id=int_, kind=enum("text", "service"),
                   **{"body?": str_, "ciphertext?": b64, "nonce?": b64, "reply?":obj(id=int_,deleted=bool_,**{"author_id?":int_,"author?":str_,"snippet?":{"type":"string","maxLength":160}})},
                   encrypted=bool_, attachments=arr(S("Attachment")), created_at=dt),
    "Conversation": obj(id=int_, kind=enum("direct", "group"), **{"title?": str_, "members_count?": int_, "event_id?": int_, "peer?": S("UserCard")},
                        last_message=S("Message"), unread=int_, first_unread_id=int_, peer_delivered_id=int_, peer_read_id=int_),
    "Community": obj(id=int_, slug=str_, name=str_, description=str_, owner_id=int_, members_count=int_,
                     my_role=enum("", "member", "editor", "admin", "owner"), visibility=enum("open", "closed"), created_at=dt),
    "Member": obj(id=int_, username=str_, first_name=str_, last_name=str_, avatar_url=nullable(str_),
                  role=enum("owner", "admin", "editor", "member")),
    "Session": obj(id=uuid, user_agent=str_, ip=nullable(str_), started_at=dt, last_active=dt, current=bool_),
    "SecurityEvent": obj(id=int_, type=str_, ip=nullable(str_), user_agent=str_, created_at=dt),
    "Report": obj(id=int_, reporter=S("UserCard"), target_type=str_, target_id=int_, **{"target_uuid?": uuid,"submitted_excerpt?":str_},
                  reason=str_, status=enum("open", "resolved", "dismissed"), created_at=dt,
                  **{"target?": obj(title=str_, snippet=str_, author_id=int_, author=str_, hidden=bool_, **{"ref?": str_})}),
    "Review": obj(id=int_, author=S("UserCard"), kind=enum("organizer", "route"), **{"event_id?": int_, "event_title?": str_, "route_id?": str_},
                  rating=enum_int(1, 2, 3, 4, 5), text=str_, created_at=dt, updated_at=dt),
    "Rating": obj(avg=num, count=int_),
    "AreaNotice": obj(id=int_, kind=enum("fire", "closure", "flood", "other"), title=str_, body=str_, source_url=str_,
                      bbox=arr(num), starts_on=str_, ends_on=nullable(str_), updated_at=dt),
    "ModAction": obj(id=int_, moderator_id=int_, action=str_, target_type=str_, target_id=int_, note=str_, created_at=dt),
    "VulnReport": obj(id=int_, contact=str_, title=str_, description=str_, status=str_, created_at=dt),
    "NotificationSettings": obj(muted_types=arr(str_), email_digest=bool_, push_enabled=bool_,
                                quiet_start=nullable(int_), quiet_end=nullable(int_), timezone=str_, **{"digest?":obj(frequency=enum("daily","weekly"),categories=arr(str_))}),
    "Tx": obj(id=int_, kind=str_, direction=enum("in", "out"), amount=int_,
              counterparty=obj(type=enum("user", "community", "system"), id=int_, name=str_), memo=str_, created_at=dt),
    "TxResult": obj(transaction_id=int_, amount=int_, replayed=bool_, balance=int_),
    "Gift": obj(id=int_, gift=obj(id=int_, name=str_, price=int_), sender=nullable(S("UserCard")), message=str_, created_at=dt),
    "Track": obj(id=uuid, title=str_, artist=str_, duration_sec=int_, url=str_, uploader_id=int_, in_my_music=bool_, created_at=dt),
    "Playlist": obj(id=int_, owner_id=int_, title=str_, track_count=int_, **{"tracks?": arr(S("Track"))}, created_at=dt),
    "App": obj(id=int_, owner_id=int_, name=str_, client_id=str_, confidential=bool_, redirect_uris=arr(str_),
               **{"client_secret?": str_}, created_at=dt),
    "AuthorizedApp": obj(app_id=int_, name=str_, scopes=arr(str_), granted_at=dt, last_used_at={"type": ["string", "null"], "format": "date-time"}),
    "BotToken": obj(id=int_, name=str_, scopes=arr(str_), created_at=dt, last_used_at={"type": ["string", "null"], "format": "date-time"}),
    "CallbackServer": obj(community_id=int_, url=str_, events=arr(str_), status=enum("unconfirmed", "active", "failing"),
                          last_error=str_, updated_at=dt),
    "Video": obj(id=uuid, owner_id=int_, title=str_, description=str_, status=enum("processing", "ready", "failed"),
                 **{"duration_sec?": int_, "width?": int_, "height?": int_, "poster_url?": str_, "hls_url?": str_, "mp4_url?": str_, "mp4_sources?": {"type":"object","additionalProperties":str_}},
                 qualities=arr(str_), created_at=dt),
}

money = dict(amount=int_, **{"memo?": str_}, idempotency_key=str_)
upload_form = lambda **extra: {"multipart/form-data": {"schema": obj(file={"type": "string", "format": "binary"}, **extra)}}

# метод, путь: (тег, описание, тело запроса | None, ответ | None, код ответа)
R = {}
def r(method, path, tag, summary, body=None, resp=None, code=200, auth=True, content=None, parameters=None):
    R[(method, path)] = dict(tag=tag, summary=summary, body=body, resp=resp, code=code, auth=auth, content=content, parameters=parameters)

A = "/api/v1"
SCOPES = {"profile": "Профиль, друзья, поиск", "friends": "Заявки в друзья", "wall": "Публикации и комментарии",
          "photos": "Загрузка фото", "messages": "Сообщения", "notifications": "Уведомления", "music": "Музыка",
          "video": "Видео", "communities": "Сообщества", "stories": "Истории", "events": "Мероприятия",
          "docs": "Документы", "routes": "Маршруты", "bookmarks": "Закладки", "offline": "Токен без срока действия"}
# --- служебные ---
r("GET", "/health", "service", "Проверка живости", resp=obj(status=str_), auth=False)
r("GET", "/.well-known/security.txt", "service", "security.txt (RFC 9116)", auth=False, resp="text")
r("GET", "/trails", "service", "Открытый каталог маршрутов (HTML без входа): ?page=", auth=False, resp="text")
r("GET", "/trails/{id}", "service", "Страница маршрута (HTML); {id}.gpx — очищенный GPX", auth=False, resp="text")
r("GET", "/robots.txt", "service", "robots.txt: в поиск — каталог и документы", auth=False, resp="text")
r("GET", "/sitemap.xml", "service", "Карта сайта: каталог и документы", auth=False, resp="text")
r("GET", "/sw.js", "service", "Сервис-воркер (офлайн-режим приложения)", auth=False, resp="text")
r("GET", "/manifest.webmanifest", "service", "Манифест веб-приложения", auth=False, resp="json")
r("GET", A + "/openapi.json", "service", "Эта спецификация", auth=False, resp="json")
legal_doc = obj(key=enum("terms", "privacy", "consent", "community", "moderation"), title=str_, version=str_, url=str_)
r("GET", A + "/legal", "service", "Юридические документы и текущая редакция", auth=False, resp=obj(revision=int_, documents=arr(legal_doc), test_operator=bool_, demo_details=str_, operator_name=str_))
r("GET", "/legal/{doc}", "service", "Документ HTML-страницей: terms, privacy, consent, community, moderation", auth=False, resp="text")
r("GET", A + "/users/me/consents", "auth", "Принятые документы, журнал согласий; required — нужно принять новую редакцию",
  resp=obj(required=bool_, revision=int_, accepted_revision=int_, documents=arr(legal_doc),
           log=arr(obj(document=str_, version=str_, action=enum("accept", "revoke"), created_at=dt))))
r("POST", A + "/users/me/consents", "auth", "Принять действующую редакцию (до этого изменения запрещены: 428 consent_required)",
  obj(age_confirmed=bool_, accept_terms=bool_, pd_consent=bool_, **{"legal_revision?": int_}), code=204)
r("DELETE", A + "/users/me", "auth", "Удалить аккаунт и отозвать согласие на обработку ПДн: публикации удаляются, аккаунт обезличивается",
  obj(password=str_, **{"reason?":str_}), code=204)
design = obj(name=str_,mark=str_,tagline=str_,palette=enum("blue","forest","plum","sunset"),home=arr(str_),disabled=arr(str_))
published = obj(revision=int_,design=design)
design_admin = obj(revision=int_,design=design,**{"previous?":design})
r("GET", A + "/admin/network-design","admin","Оформление и разделы сети",resp=design_admin)
r("PUT", A + "/admin/network-design","admin","Публикация или возврат оформления и разделов сети",{"oneOf":[published,obj(revision=int_,revert={"type":"boolean","enum":[True]})]},design_admin)
r("GET", A + "/client-config", "service", "Что включено на сервере (карта: адрес тайлов, атрибуция, максимальный масштаб)", auth=False,
  resp=obj(network=published,map=obj(enabled=bool_, tiles=str_, attribution=str_, max_zoom=int_), weather=obj(enabled=bool_), captcha=obj(enabled=bool_, site_key=str_)))
r("GET", "/tiles/{z}/{x}/{y}", "service", "Тайл карты через кеширующий прокси ({y} с суффиксом .png); 404 — карта выключена или неверные координаты", auth=False, resp="binary")
# --- аккаунт ---
r("POST", A + "/auth/register", "auth", "Регистрация (18+; три отдельные отметки: возраст, соглашение и политика, согласие на обработку ПДн)",
  obj(email=str_, username=str_, password=str_, age_confirmed=bool_, accept_terms=bool_, pd_consent=bool_, **{"legal_revision?": int_},
      **{"first_name?": str_, "last_name?": str_, "captcha_token?": str_, "source?": str_}), S("Auth"), 201, auth=False)
r("POST", A + "/auth/login", "auth", "Вход (шаг 1). При 2FA вернёт mfa_token", obj(email=str_, password=str_), {"oneOf": [S("Auth"), S("MFARequired")]}, auth=False)
r("POST", A + "/auth/2fa/verify", "auth", "Вход (шаг 2): код 2FA или резервный код", obj(mfa_token=str_, **{"code?": str_, "backup_code?": str_}), S("Auth"), auth=False)
r("POST", A + "/auth/refresh", "auth", "Новый access-токен по refresh-cookie", resp=S("Auth"), auth=False)
r("POST", A + "/auth/logout", "auth", "Выход", code=204, auth=False)
r("POST", A + "/auth/email/verify", "auth", "Подтвердить email токеном из письма", obj(token=str_), code=204, auth=False)
r("POST", A + "/auth/password/forgot", "auth", "Запросить сброс пароля (всегда 202)", obj(email=str_, **{"captcha_token?": str_}), obj(message=str_), 202, auth=False)
r("POST", A + "/auth/password/reset", "auth", "Сбросить пароль токеном из письма", obj(token=str_, password=str_), code=204, auth=False)
r("POST", A + "/users/me/email/verification", "auth", "Отправить письмо подтверждения ещё раз", code=202)
r("POST", A + "/users/me/password", "auth", "Сменить пароль", obj(current_password=str_, new_password=str_), code=204)
r("POST", A + "/users/me/2fa/setup", "auth", "Начать настройку 2FA", obj(password=str_), obj(secret=str_, otpauth_uri=str_))
r("POST", A + "/users/me/2fa/enable", "auth", "Включить 2FA кодом из приложения", obj(code=str_), obj(backup_codes=arr(str_)))
r("POST", A + "/users/me/2fa/disable", "auth", "Отключить 2FA", obj(password=str_, **{"code?": str_, "backup_code?": str_}), code=204)
r("POST", A + "/users/me/2fa/backup-codes", "auth", "Новые резервные коды", obj(password=str_, **{"code?": str_, "backup_code?": str_}), obj(backup_codes=arr(str_)))
r("GET", A + "/sessions", "auth", "Активные сеансы", resp=obj(items=arr(S("Session"))))
r("DELETE", A + "/sessions/{sid}", "auth", "Завершить сеанс", code=204)
r("POST", A + "/sessions/revoke-others", "auth", "Завершить все сеансы, кроме текущего", code=204)
r("GET", A + "/security/events", "auth", "Журнал безопасности", resp=lst(S("SecurityEvent")))
# --- профиль ---
effect = enum("classic", "spark", "glow", "bubbles", "off")
loader_style = enum("ring", "bar", "wave", "dots", "off")
cursor_style = enum("glow", "spark", "bubbles", "ribbons")
animation_fields = dict(heart=effect, bookmark=effect, cursor_trail=bool_, cursor_style=cursor_style, page_loader=loader_style, download=loader_style,
                        carousel=enum("slide", "coverflow", "fade", "off"), cart=enum("fly", "pulse", "off"), enabled=bool_,
                        messages=enum("lift", "pop", "fade", "off"),
                        receipts=enum("draw", "glow", "pop", "off"),
                        notifications=enum("swing", "pop", "glow", "off"),
                        friends=enum("pop", "lift", "glow", "off"),
                        subscriptions=enum("glow", "pop", "lift", "off"),
                        stories=enum("zoom", "slide", "fade", "off"),
                        music=enum("slide", "spin", "fade", "off"),
                        comments=enum("lift", "fade", "pop", "off"),
                        navigation=enum("glow", "slide", "pop", "off"),
                        gifts=enum("swing", "lift", "pop", "off"),
                        coins=enum("spin", "pop", "glow", "off"), search=enum("scan", "zoom", "swing", "off"))
schemas["ActionAnimations"] = obj(**animation_fields, revision=int_)
schemas["Self"]["properties"]["animations"] = S("ActionAnimations")
learn_profile = obj(lessons={"type":"object","additionalProperties":obj(best=int_,level=int_,day=str_)},
                    words=arr(str_), days=arr(str_), team=bool_)
learn_state = dict(owner=int_, revision=int_, profile=learn_profile)
learn_result = obj(**learn_state, friendDays=int_)
r("GET", A + "/users/me/learn", "users", "Личный прогресс Mango Learn", resp=learn_result)
r("PUT", A + "/users/me/learn", "users", "Сохранить прогресс Mango Learn с проверкой версии (409 при конфликте)",
  obj(**learn_state), learn_result)
r("GET", A + "/users/me/animations", "users", "Анимации интерфейса и индикаторы загрузки", resp=S("ActionAnimations"))
r("PATCH", A + "/users/me/animations", "users", "Изменить анимации интерфейса и индикаторы загрузки",
  {**obj(**{field+"?": value for field,value in animation_fields.items()}), "minProperties": 1, "additionalProperties": False}, S("ActionAnimations"))
r("GET", A + "/users/me", "users", "Свой профиль", resp=S("Self"))
preview_card = obj(id=int_, kind=str_, text=str_)
before_param = {"name":"before","in":"query","required":False,"schema":int_}
r("GET", A + "/users/me/preview", "users", "Свой профиль и коллекции от лица выбранной аудитории",
  resp=obj(profile=S("Profile"), searchable=bool_, collections=arr(obj(id=int_, owner_id=int_, title=str_, visibility=str_)), posts=arr(preview_card),
           **{"items?": arr(preview_card), "before?": int_}),
  parameters=[{"name":"as","in":"query","required":True,"schema":enum("guest","subscriber","friend")},
              {"name":"collection","in":"query","required":False,"schema":int_}, before_param])
r("PATCH", A + "/users/me", "users", "Изменить профиль", obj(**{"first_name?": str_, "last_name?": str_, "status_text?": str_, "city?": str_, "about?": str_}), S("Self"))
# Insert next to /users/me/privacy
family_link = obj(id=int_, username=str_, role=enum("owner","guardian"), active=bool_, mode=enum("friends","private"))
r("GET", A+"/users/me/family", "users", "Семейные связи и приглашения текущего пользователя", resp=obj(items=arr(family_link)))
r("POST", A+"/users/me/family", "users", "Семейная защита 18+. Владелец приглашает друга по username. Друг подтверждает с PIN из 6 цифр и меняет режим по PIN. Выйти можно с обеих сторон. Для invite и accept требуется consent=true.", body=obj(action=enum("invite","accept","mode","leave"), **{"id?":int_, "username?":str_, "mode?":enum("friends","private"), "consent?":bool_, "pin?":{"type":"string","pattern":"^[0-9]{6}$","writeOnly":True}}), code=204)
r("POST", A+"/users/me/android-health", "users", "Добровольный отчёт о стабильности текущей сборки Android", body=obj(channel=enum("debug","release"),versionCode=int_,status=enum("ok","crash"),consent=bool_), code=204)

r("GET",A+"/conversations/{id}/translation","messages","Настройки перевода сообщений через Mango AI",resp=obj(available=bool_,consent=bool_))
r("PUT",A+"/conversations/{id}/translation","messages","Разрешить перевод моих новых сообщений через Mango AI",obj(consent=bool_),code=204)
r("POST",A+"/conversations/{id}/messages/{mid}/translate","messages","Перевести входящее сообщение с согласием автора",obj(target=str_,consent=bool_),obj(text=str_))
creator_kind = enum("subscription", "digital")
creator_product = obj(id=int_, author_id=int_, username=str_, kind=creator_kind, title=str_, description=str_, price=int_, archived=bool_, **{"body?":str_, "expires_at?":dt, "sales?":int_})
r("GET", A + "/creator-products", "wallet", "Магазин цифровых товаров и подписки авторов. ?author=<id> для профиля, ?library=1 для своих покупок, ?before=&limit= для страниц", resp=lst(creator_product))
r("POST", A + "/creator-products", "wallet", "Опубликовать цифровой товар или подписку на 30 дней", obj(kind=creator_kind, title=str_, description=str_, price=int_, body=str_), obj(id=int_), 201)
r("POST", A + "/creator-products/{id}/buy", "wallet", "Купить за указанную цену в монетах без автопродления", obj(price=int_, idempotency_key=uuid), S("TxResult"), 201)
r("POST", A + "/creator-products/{id}/notes", "wallet", "Добавить материал для подписчиков", obj(body=str_), code=204)
r("DELETE", A + "/creator-products/{id}", "wallet", "Остановить продажу с сохранением оплаченного доступа", code=204)

r("PATCH", A + "/users/me/privacy", "users", "Настройки приватности", S("Privacy"), S("Self"))
r("GET", A + "/users/me/public-posts", "posts", "Проверить свои личные записи с аудиторией «Все» и получить до пяти последних ID", resp=obj(count=int_, revision=str_, sample=arr(int_)))
r("PATCH", A + "/users/me/public-posts", "posts", "Ограничить проверенный список записей друзьями. При изменении списка требуется новая проверка", obj(revision=str_, confirm=bool_), obj(changed=int_))
r("PUT", A + "/users/me/avatar", "users", "Установить аватар", obj(media_id=nullable(uuid)), S("Self"))
r("GET", A + "/users/{id}", "users", "Профиль пользователя", resp=S("Profile"))
r("GET", A + "/users/by-username/{username}", "users", "Профиль по username", resp=S("Profile"))
r("POST", A + "/presence", "users", "Онлайн-статусы (до 100)", obj(ids=arr(int_)), obj(items=arr(S("Presence"))))
# --- друзья ---
r("POST", A + "/users/{id}/friend", "friends", "Отправить заявку / принять", resp=obj(status=str_))
r("DELETE", A + "/users/{id}/friend", "friends", "Отменить заявку / удалить из друзей", resp=obj(status=str_))
r("POST", A + "/users/{id}/friend/reject", "friends", "Отклонить заявку", code=204)
r("GET", A + "/users/{id}/friends", "friends", "Друзья", resp=lst(S("UserCard")))
r("GET", A + "/friends/requests", "friends", "Заявки: ?direction=incoming|outgoing", resp=lst(S("UserCard")))
r("POST", A + "/users/{id}/block", "friends", "Заблокировать", code=204)
r("DELETE", A + "/users/{id}/block", "friends", "Разблокировать", code=204)
r("GET", A + "/blocks", "friends", "Чёрный список", resp=lst(S("UserCard")))
# --- посты ---
audience = enum("everyone", "friends", "only_me", "list")
new_poll = obj(question=str_, options=arr(str_), **{"multiple?": bool_, "anonymous?": bool_, "closes_at?": dt})
promo = obj(demo=bool_, version=str_, starts_at=dt, ends_at=dt, restriction=str_, **{"amount?": int_})
r("GET", A + "/coin-promotion", "wallet", "Персональные условия демонстрационной акции", resp=promo)
r("POST", A + "/coin-promotion/preview", "wallet", "Сверить условия без начислений или списаний", obj(version=str_), promo)
post_body = obj(**{"studio_video_guard?":bool_,"text?": str_, "photo_ids?": arr(uuid), "track_ids?": arr(uuid), "video_ids?": arr(uuid),
                   "document_ids?": arr(uuid), "route_ids?": arr(uuid), "community_id?": int_, "audience?": audience, "audience_ids?": arr(int_),
                   "trial?":bool_, "poll?": new_poll, "publish_at?": dt, "location?": nullable(S("ContentLocation"))})
scheduled = obj(id=int_, author_id=int_, **{"community_id?": int_, "post_id?": int_, "error?": str_}, publish_at=dt,
                payload={"type": "object"}, status=enum("pending", "published", "failed", "canceled"), created_at=dt)
r("POST", A + "/posts", "posts", "Опубликовать пост (с publish_at — отложить: ответ 202 и отложенный пост)", post_body, S("Post"), 201)
r("GET", A + "/posts/{id}", "posts", "Пост", resp=S("Post"))
r("PATCH", A + "/posts/{id}", "posts", "Изменить текст и/или аудиторию поста",
  obj(**{"text?": str_, "audience?": audience, "audience_ids?": arr(int_)}), S("Post"))
r("GET", A + "/posts/{id}/audience", "posts", "Кому виден пост (только автору)", resp=obj(audience=audience, user_ids=arr(int_)))
r("POST", A + "/posts/{id}/poll/votes", "posts", "Проголосовать в опросе", obj(option_ids=arr(int_)), S("Poll"))
r("DELETE", A + "/posts/{id}/poll/votes", "posts", "Отозвать голос", resp=S("Poll"))
r("GET", A + "/posts/{id}/poll/options/{oid}/voters", "posts", "Кто выбрал вариант (не в анонимных опросах)", resp=lst(S("UserCard")))
r("GET", A + "/scheduled-posts", "posts", "Отложенные посты: свои или ?community_id= (редакторам)", resp=obj(items=arr(scheduled)))
r("PATCH", A + "/scheduled-posts/{sid}", "posts", "Перенести отложенный пост", obj(publish_at=dt), scheduled)
r("DELETE", A + "/scheduled-posts/{sid}", "posts", "Отменить отложенный пост", code=204)
# --- маршруты ---
r("POST", A + "/routes", "routes", "Загрузить GPX (до 15 МБ): сервер считает статистику и хранит очищенный трек — без автора, устройства, времени и без концов (hidden_ends_m, по умолчанию 200 м)",
  resp=S("Route"), code=201, content=upload_form(**{"title?": str_, "hidden_ends_m?": enum("0", "200", "500", "1000")}))
r("GET", A + "/routes", "routes", "Мои маршруты", resp=lst(S("Route")))
r("GET", A + "/routes/catalog", "routes", "Открытые маршруты с учётом блокировок", resp=lst(S("Route")),
  parameters=[{"name":"q","in":"query","schema":{"type":"string","maxLength":100}},
              {"name":"limit","in":"query","schema":int_},{"name":"before","in":"query","schema":int_}])
r("GET", A + "/routes/{rid}", "routes", "Маршрут с подробной геометрией (владелец и зрители записи)", resp=S("Route"))
r("PATCH", A + "/routes/{rid}", "routes", "Название; public — показать в открытом каталоге /trails (без входа и поисковикам)",
  obj(**{"title?": str_, "public?": bool_, "public_note?": str_}), S("Route"))
r("DELETE", A + "/routes/{rid}", "routes", "Удалить (пропадёт из записей)", code=204)
r("GET", A + "/routes/{rid}/gpx", "routes", "Скачать очищенный GPX", resp="binary")
r("POST", A + "/routes/{rid}/marks", "routes", "Отметить точку: родник, стоянка, брод, опасность, вид (не дальше 2 км от трека; фото — своё)",
  obj(kind=enum("spring", "camp", "ford", "danger", "view", "other"), lat=num, lon=num, title=str_,
      **{"note?": str_, "photo_id?": nullable(uuid)}), S("RouteMark"), 201)
r("POST", A + "/routes/{rid}/marks/{pid}/check", "routes", "«На месте»: дата проверки — сегодня", resp=S("RouteMark"))
r("DELETE", A + "/routes/{rid}/marks/{pid}", "routes", "Удалить (автор точки или владелец маршрута)", code=204)
# --- закладки ---
bookmark = obj(id=int_, kind=enum("post", "video", "track"), created_at=dt,
               **{"post?": S("Post"), "video?": S("Video"), "track?": S("Track")})
r("GET", A + "/bookmarks", "bookmarks", "Закладки: ?kind=post|video|track", resp=lst(bookmark))
r("PUT", A + "/bookmarks/{kind}/{target}", "bookmarks", "Добавить в закладки (kind: post|video|track)", code=204)
r("DELETE", A + "/bookmarks/{kind}/{target}", "bookmarks", "Убрать из закладок", code=204)
# --- документы ---
r("POST", A + "/documents", "documents", "Загрузить документ (PDF, DOC(X), XLS(X), PPT(X), ODF, EPUB, DjVu, RTF, TXT, ZIP, 7Z, RAR… до 50 МБ)",
  resp=S("Document"), code=201, content=upload_form(**{"title?": str_}))
r("GET", A + "/documents", "documents", "Мои файлы: q — поиск, kind — all/text/gif/archive", resp=obj(items=arr(S("Document")),next_cursor=nullable(int_),total=int_))
r("PATCH", A + "/documents/{did}", "documents", "Переименовать", obj(title=str_), S("Document"))
r("DELETE", A + "/documents/{did}", "documents", "Удалить (пропадёт из постов и сообщений)", code=204)
r("GET", A + "/documents/{did}/download", "documents", "Скачать (владелец, зрители поста, участники беседы)", resp="binary")
r("DELETE", A + "/posts/{id}", "posts", "Удалить пост", code=204)
r("PUT", A + "/posts/{id}/share", "posts", "Учесть пользователя, поделившегося ссылкой на доступную запись, один раз", resp=obj(shares_count=int_))
r("POST", A + "/posts/{id}/like", "posts", "Лайк", resp=obj(likes_count=int_, liked_by_me=bool_))
r("DELETE", A + "/posts/{id}/like", "posts", "Убрать лайк", resp=obj(likes_count=int_, liked_by_me=bool_))
r("GET", A + "/posts/{id}/comments", "posts", "Комментарии", resp=lst(S("Comment")))
r("POST", A + "/posts/{id}/comments", "posts", "Comment with text and/or attachments (10 maximum) or a built-in sticker", obj(**{"text?":str_,"reply_to_id?":int_,"photo_ids?":arr(uuid),"track_ids?":arr(uuid),"video_ids?":arr(uuid),"document_ids?":arr(uuid),"sticker?":enum("hello","thanks","hug","wow","yes","sad")}), obj(id=int_, post_id=int_, text=str_), 201)
r("DELETE", A + "/comments/{id}", "posts", "Удалить комментарий", code=204)
r("GET", A + "/comments/{id}/reactions", "posts", "Comment reactions, after user ID cursor", resp=lst(obj(user=S("UserCard"),reaction=str_)))
r("POST", A + "/comments/{id}/reactions", "posts", "Set comment reaction", obj(reaction=enum("like","love","haha","wow","sad","angry")), code=204)
r("DELETE", A + "/comments/{id}/reactions", "posts", "Remove comment reaction", code=204)
r("GET", A + "/users/{id}/posts", "posts", "Стена", resp=obj(items=arr(S("Post")),next_cursor=nullable(int_),can_pin=bool_,**{"pinned_post?":S("Post")}))
r("GET", A + "/feed/discover", "posts", "Популярные открытые записи и авторы с учётом настроек ленты",resp=obj(popular=arr(obj(id=int_, title=str_, reactions=int_, comments=int_)),authors=arr(obj(username=str_, name=str_, posts=int_))))
r("GET", A + "/feed/ideas", "posts", "Идеи из открытых публикаций с фото или видео",
  resp=obj(items=arr(S("Post")), topics=arr(obj(id=str_,title=str_)), **{"next_cursor?":str_}),
  parameters=[
    {"name":"mode","in":"query","schema":{**enum("day","trending","personal"),"default":"day"},"description":"Подборка дня, тренды за семь дней или личные рекомендации"},
    {"name":"topic","in":"query","schema":enum("","art","design","photo","style","home","travel","nature","food","sport","tech","music","diy"),"description":"Пустое значение включает все темы"},
    {"name":"q","in":"query","schema":{"type":"string","maxLength":64},"description":"Фрагмент текста записи или названия видео"},
    {"name":"limit","in":"query","schema":{"type":"integer","minimum":1,"maximum":50,"default":24}},
    {"name":"before","in":"query","schema":{"type":"string","maxLength":4096},"description":"Непрозрачный курсор предыдущей страницы при тех же фильтрах. Срок действия 24 часа с начала просмотра."}])
r("GET", A + "/feed/ideas/saved", "bookmarks", "Сохранённые видимые идеи из личной подборки. Без подборки возвращается нулевой ID",resp=obj(collection_id=int_,post_ids=arr(int_)))
r("PUT", A + "/feed/ideas/saved/{id}", "bookmarks", "Сохранить открытую запись в личную подборку идей",resp=obj(collection_id=int_,saved=bool_))
r("DELETE", A + "/feed/ideas/saved/{id}", "bookmarks", "Убрать запись из личной подборки идей",resp=obj(collection_id=int_,saved=bool_))
r("GET", A + "/feed", "posts", "Лента: mode=subscriptions|recommendations|friends|communities|interests; recommendations персонально сортирует каждую страницу, before — минимальный id страницы", resp=lst(S("Post")))
r("PUT", A + "/posts/{id}/recommendation-hide", "posts", "Не интересно: скрыть доступную запись только из своих рекомендаций; повтор безопасен", resp=obj(hidden=bool_))
r("DELETE", A + "/posts/{id}/recommendation-hide", "posts", "Отменить скрытие записи из своих рекомендаций", resp=obj(hidden=bool_))
r("GET", A + "/clips", "posts", "Клипы до 3 минут, новые первыми", resp=lst(S("Post")),
  parameters=[{"name":"mode","in":"query","schema":enum("all","subscriptions","friends","mine")},{"name":"rank","in":"query","schema":enum("watch"),"description":"Учитывать просмотр на текущей странице общей ленты без поискового запроса"}])
r("GET", A + "/hashtags/{tag}/posts", "posts", "Посты по хэштегу", resp=lst(S("Post")))
# --- уведомления ---
r("GET", A + "/notifications", "notifications", "Уведомления", resp={"allOf": [lst(S("Notification")), obj(unread=int_)]})
r("POST", A + "/notifications/read", "notifications", "Прочитать (пустой ids — все)", obj(**{"ids?": arr(int_)}), code=204)
r("GET", A + "/users/me/notification-settings", "notifications", "Настройки уведомлений", resp=obj(settings=S("NotificationSettings"), available_types=arr(str_)))
r("PUT", A + "/users/me/notification-settings", "notifications", "Изменить настройки уведомлений", S("NotificationSettings"), obj(settings=S("NotificationSettings")))
r("GET", A + "/push/vapid-public-key", "notifications", "Ключ VAPID для Web Push", resp=obj(public_key=str_))
r("POST", A + "/push/subscriptions", "notifications", "Подписать браузер на push", obj(endpoint=str_, keys=obj(p256dh=str_, auth=str_)), code=204)
r("DELETE", A + "/push/subscriptions", "notifications", "Отписать браузер", obj(endpoint=str_), code=204)
r("POST", A + "/push/fcm/devices", "notifications", "Зарегистрировать устройство FCM текущего пользователя", obj(token=str_, binding=uuid), resp=obj(registered=bool_, user_id=int_, sender_configured=bool_))
r("POST", A + "/push/fcm/remove", "notifications", "Удалить свою регистрацию FCM", obj(token=str_, binding=uuid), code=204)
r("POST", A + "/push/fcm/test", "notifications", "Отправить тест на своё устройство FCM (не подтверждает доставку)", obj(token=str_, binding=uuid), resp=obj(status=str_, message_id=str_))
# --- сообщения ---
call_schema=obj(id=int_,caller_id=int_,callee_id=int_,video=bool_,status=str_,created_at=dt,peer=S("UserCard"),**{"offer?":str_,"answer?":str_,"answered_at?":dt,"ended_at?":dt})
r("GET", A + "/calls/config", "messages", "WebRTC ICE configuration with temporary TURN credentials", resp=obj(ice_servers=arr(obj(urls=str_,**{"username?":str_,"credential?":str_})),relay_configured=bool_))
r("GET", A + "/calls", "messages", "Own call history, optional before ID cursor", resp=obj(items=arr(call_schema),next_cursor=nullable(int_)))
r("GET", A + "/calls/{id}", "messages", "Call signaling for participants only", resp=call_schema)
r("POST", A + "/users/{id}/calls", "messages", "Start a personal call", obj(video=bool_,offer=str_),obj(id=int_),201)
r("POST", A + "/calls/{id}/action", "messages", "Answer, decline, end or heartbeat a call", obj(action=str_,**{"answer?":str_}),code=204)
r("DELETE", A + "/calls/history", "messages", "Clear own completed call history",code=204)
message_attachments = {**arr(obj(kind=enum("photo", "track", "voice", "document", "video"), id=uuid)), "maxItems": 20}

# Session-only room operations. REST clients never supply the acting user's id.
def room_object(**fields):
    return {"type": "object", "properties": fields}

space_candidate = room_object(candidate=str_, sdpMid=str_, sdpMLineIndex=int_, usernameFragment=str_)
space_packet = room_object(type={"type": "string", "enum": ["offer", "answer", "ice"]}, sdp=str_, candidate=space_candidate)
space_role = room_object(title=str_, post=bool_, speak=bool_, share=bool_, moderate=bool_)
space_command = room_object(
    op={"type": "string", "enum": (
        "home community create join leave state role assign kick mute unban interests channel archive rotate rules "
        "feed send solution pin hide vote connect pulse signal disconnect approval request answer"
    ).split()},
    sid=int_, community=int_, ch=int_, mid=int_, name=str_, code=uuid, category=str_,
    kind={"type": "string", "enum": ["chat", "voice", "forum"]}, topics=arr(str_),
    badge=str_, enabled=bool_, post=bool_, speak=bool_, share=bool_, moderate=bool_,
    keywords=str_, links=bool_, bot=str_, intro=str_, command=str_, reply=str_, text=str_, yes=bool_,
    tag=str_, nonce=uuid, q=str_, thread=int_, before={**int_, "nullable": True},
    peer=uuid, to=uuid, packet=space_packet, ack=int_, mic=bool_, screen=bool_,
)
space_command["required"] = ["op"]
space_message = room_object(
    id=int_, name={**str_, "nullable": True}, title=str_, body=str_, created=dt, tag=str_, mine=bool_,
    parent={**int_, "nullable": True}, bot={**str_, "nullable": True}, pinned=bool_,
    solved={**int_, "nullable": True}, replies=int_, agree=int_, disagree=int_, vote={**bool_, "nullable": True},
)
space_result = room_object(
    sid=int_, ch=int_, id=int_, me=str_, approval=bool_, title=str_, owner=bool_, canPost=bool_,
    speak=bool_, share=bool_, moderate=bool_, muted=bool_, ready=bool_, topics=arr(str_), badge=str_,
    invite={**uuid, "nullable": True}, expires=dt, bot=str_, intro=str_, command=str_, reply=str_,
    keywords=str_, links=bool_, banned=arr(str_), roles=arr(space_role),
    inbox=arr(room_object(name=str_, note=str_, created=dt)), outbox=arr(room_object(name=str_, status=str_)),
    spaces=arr(room_object(id=int_, title=str_, owner=bool_)),
    channels=arr(room_object(id=int_, group=str_, name=str_, kind=str_, live=arr(str_))),
    members=arr(room_object(name=str_, badge=str_, owner=bool_, muted=bool_)),
    posts=arr(space_message), root={**space_message, "nullable": True},
    peer=uuid, peers=arr(room_object(peer=uuid, name=str_, mic=bool_, screen=bool_, share=bool_)),
    packets=arr(room_object(id=int_, src=uuid, packet=space_packet)),
)
r("POST", A + "/spaces", "messages", "Закрытые серверы, каналы, голосовые комнаты и запросы на переписку", space_command, space_result)

r("POST", A + "/users/{id}/messages", "messages", "Отправить сообщение", obj(**{"client_id?": uuid, "body?": str_, "ciphertext?": b64, "nonce?": b64, "attachments?": message_attachments,"reply_to_id?":{"type":"integer","minimum":1},"forward_message_id?":{"type":"integer","minimum":1,"description":"ID доступного исходного сообщения. Передаётся без текста, вложений, шифротекста и reply_to_id."}}), S("Message"), 201)
r("GET", A + "/conversations", "messages", "Диалоги", resp=lst(S("Conversation")))
r("GET", A+"/conversations/{id}/trash","messages","Корзина автора за 30 дней",resp=obj(items=arr(obj(id=int_,body=str_,encrypted=bool_,files=int_,expires_at=dt)),more=bool_),parameters=[{"name":key,"in":"query","schema":int_} for key in ("before","limit")])
r("POST", A+"/conversations/{id}/messages/{mid}/restore","messages","Вернуть своё сообщение в исходный чат",resp=S("Message"))
r("GET", A + "/conversations/{id}/messages", "messages", "История диалога", resp=lst(S("Message")), parameters=[{"name":"around","in":"query","schema":{"type":"integer","minimum":1},"description":"ID доступного сообщения для перехода к оригиналу"}])
r("POST", A + "/conversations/{id}/read", "messages", "Отметить прочитанным", obj(up_to=int_), obj(last_read_id=int_))
r("POST", A + "/conversations/{id}/typing", "messages", "«Печатает…»", code=204)
r("PUT", A + "/users/me/keys", "messages", "Публичный ключ X25519 для E2E", obj(identity_key=b64), code=204)
r("GET", A + "/users/{id}/keys", "messages", "Ключ собеседника", resp=obj(user_id=int_, identity_key=b64, updated_at=dt))
r("POST", A + "/ws/ticket", "messages", "Одноразовый тикет WebSocket", resp=obj(ticket=str_))
r("GET", A + "/ws", "messages", "WebSocket: ?ticket=… События: message, delivered, read, typing, notification", auth=False, code=101)
# --- фото ---
r("POST", A + "/media", "media", "Загрузить фото (JPEG/PNG/GIF до 10 МБ)", resp=obj(id=uuid, url=str_, thumb_url=str_, width=int_, height=int_, mime=str_), code=201, content=upload_form())
r("DELETE", A + "/media/{id}", "media", "Удалить фото", code=204)
# Existing TV routes are included when regenerating the media API specification.
r("GET", "/tv", "music", "Экран проигрывателя для телевизора", resp="html", auth=False)
r("POST", A+"/tv/open", "music", "Открыть экран проигрывателя", obj(), obj(screen=str_,code=str_,qr=str_), auth=False)
r("POST", A+"/tv/link", "music", "Связать пульт с экраном", obj(code=str_), obj(controller=str_,challenge=str_))
r("POST", A+"/tv/control", "music", "Управлять проигрывателем", obj(controller=str_,action=str_,**{"paths?":arr(str_),"index?":int_,"position?":int_}), resp="json")
r("POST", A+"/tv/pulse", "music", "Обновить состояние экрана", obj(screen=str_,action=str_,**{"applied?":int_,"index?":int_,"position?":int_,"duration?":int_,"state?":str_}), resp="json",auth=False)
r("POST", A+"/tv/lyrics", "music", "Текст текущей песни", obj(screen=str_,url=str_), resp="json",auth=False)

r("GET", A + "/photos", "media", "My photo library (UUID after cursor, 200 per page)", parameters=[{"name":"view","in":"query","schema":enum("profile"),"description":"Profile preview of up to six distinct recent photos. Omits archived photos and does not paginate."}], resp=obj(items=arr(obj(id=uuid,url=str_,thumb_url=str_,album_id=nullable(int_),archived=bool_,created_at=dt,description=str_, **{"location?": S("ContentLocation")})),next_cursor=nullable(uuid)))
r("PUT", A + "/photos/{id}/location", "media", "Set or remove an owned library photo location; null removes it", obj(location=nullable(S("ContentLocation"))), code=204)
r("PUT", A + "/posts/{id}/location", "posts", "Set or remove an owned post location visible to its audience; null removes it", obj(location=nullable(S("ContentLocation"))), code=204)
r("GET", A + "/search/geo", "search", "Search accessible geotagged posts and photos; inclusive from, exclusive until; private message photos excluded", resp=obj(items=arr(S("GeoHit")), next_offset=nullable(int_)), parameters=[
    {"name": "lat", "in": "query", "required": True, "schema": {"type": "number", "minimum": -90, "maximum": 90}},
    {"name": "lon", "in": "query", "required": True, "schema": {"type": "number", "minimum": -180, "maximum": 180}},
    {"name": "radius", "in": "query", "required": True, "schema": {"type": "number", "minimum": 100, "maximum": 100000}},
    {"name": "kind", "in": "query", "schema": enum("all", "photos", "posts")},
    {"name": "sort", "in": "query", "schema": enum("newest", "distance")},
    {"name": "q", "in": "query", "schema": {"type": "string", "maxLength": 100}},
    {"name": "offset", "in": "query", "schema": {"type": "integer", "minimum": 0, "maximum": 9990}},
    {"name": "from", "in": "query", "schema": dt}, {"name": "until", "in": "query", "schema": dt},
])
r("PATCH", A + "/photos", "media", "Organize 1-200 owned photos; album_id 0 clears album", obj(ids=arr(uuid), **{"album_id?":int_, "archived?":bool_}), code=204)
r("PATCH", A + "/photos/{id}", "media", "Edit owned photo description (up to 2000 characters)", obj(description=str_), code=204)
r("GET", A + "/photos/{id}/comments", "media", "List photo comments; owner or visible containing post required")
r("POST", A + "/photos/{id}/comments", "media", "Add photo comment (1-2000 characters)", obj(text=str_), code=201)
r("GET", A + "/users/me/comments", "users", "Own retained comments; optional after ID cursor, pages of 200", resp=obj(items=arr(obj(id=int_,post_id=int_,text=str_,created_at=str_)),next_cursor=nullable(int_)))
r("GET", A + "/studio", "users", "Кабинет автора, фильтры community, panel и area",resp={"type":"object"})
r("POST", A + "/studio", "users", "Управление публикацией, подпиской и правилами",obj(action=enum("invite","accept","leave","remove","publish","product","progress","rules","note","pass"),**{"post_id?":int_,"community_id?":int_,"product_id?":int_,"username?":str_,"video_id?":str_,"percent?":int_,"words?":str_,"auto_days?":int_,"links?":bool_,"city?":str_,"body?":str_,"price?":int_,"key?":str_}),code=204)
r("GET", A + "/users/me/statistics", "users", "Personal statistics, UTC start/end dates, maximum 367 days", resp=obj(items=arr(obj(id=int_,kind=str_,text=str_,created_at=str_,archived=bool_,likes=int_,comments=int_,viewers=int_)),truncated=bool_))
r("GET", A + "/photo-albums", "media", "My photo albums", resp=obj(items=arr(obj(id=int_,title=str_,count=int_,cover_url=nullable(str_)))))
r("POST", A + "/photo-albums", "media", "Create photo album", obj(title=str_), obj(id=int_,title=str_),201)
r("GET", A + "/communities/popular", "communities", "Public communities ranked by membership", resp=obj(items=arr(S("Community"))))
r("GET", "/media/{id}/{size}", "media", "Файл фото: size = full | thumb", auth=False, resp="binary")
# --- безопасность / модерация ---
r("POST", A + "/reports", "moderation", "Жалоба с добровольным фрагментом для зашифрованного сообщения", obj(target_type=enum("message","post", "comment", "user", "community", "track", "video", "document", "route", "companion", "route_point", "article", "review"), **{"target_id?": int_, "target_uuid?": uuid,"share_excerpt?":bool_,"submitted_excerpt?":{"type":"string","maxLength":4000}}, reason=str_), obj(id=int_, status=str_), 201)
receipt = obj(id=int_,target_type=str_,status=str_,created_at=dt,reason=str_,explanation=str_,appeal=str_,appeal_state=str_,appeal_reply=str_)
receipt_page = obj(items=arr(receipt), **{"before?": int_})
r("GET", A + "/reports/mine", "moderation", "Мои жалобы и ответы", resp=receipt_page, parameters=[before_param])
r("GET", A + "/mod/appeals", "moderation", "Обжалования для независимой проверки", resp=receipt_page, parameters=[before_param])
r("POST", A + "/reports/{id}/appeal", "moderation", "Обжаловать решение по своей жалобе", obj(text=str_), code=204)
r("POST", A + "/mod/reports/{id}/review-appeal", "moderation", "Рассмотреть обжалование", obj(action=enum("upheld","reopened"),reply=str_),code=204)
r("GET", A + "/mod/reports", "moderation", "Очередь жалоб (модератор)", resp=lst(S("Report")))
r("POST", A + "/mod/reports/{id}/resolve", "moderation", "Решение по жалобе", obj(action=enum("dismiss", "hide", "ban"), **{"note?": str_, "explanation?":str_}), code=204)
r("POST", A + "/mod/users/{id}/ban", "moderation", "Забанить", obj(**{"reason?": str_}), code=204)
r("POST", A + "/mod/users/{id}/unban", "moderation", "Разбанить", code=204)
r("POST", A + "/mod/{type}/{id}/hide", "moderation", "Скрыть: posts|comments|communities|tracks|videos|documents|routes", code=204)
r("POST", A + "/mod/{type}/{id}/unhide", "moderation", "Вернуть скрытое", code=204)
r("GET", A + "/mod/log", "moderation", "Журнал модерации", resp=lst(S("ModAction")))
r("PUT", A + "/admin/users/{id}/role", "moderation", "Назначить роль (админ)", obj(role=enum("user", "moderator", "admin")), code=204)
r("GET", A + "/admin/vulnerability-reports", "moderation", "Сообщения об уязвимостях (админ)", resp=lst(S("VulnReport")))
r("PATCH", A + "/admin/vulnerability-reports/{id}", "moderation", "Статус сообщения об уязвимости", obj(status=enum("new", "triaged", "fixed", "rejected")), code=204)
r("POST", A + "/security/vulnerability-reports", "moderation", "Сообщить об уязвимости (без входа)", obj(contact=str_, title=str_, description=str_), obj(id=int_, message=str_), 202, auth=False)
# --- сообщества ---
r("POST", A + "/communities", "communities", "Создать сообщество", obj(slug=str_, name=str_, **{
    "description?": {**str_, "maxLength": 2000, "description": "Можно переопределить описание шаблона, в том числе пустой строкой."},
    "visibility?": {**enum("open","closed"), "description": "По умолчанию closed для school и company, иначе open."},
    "template?": {**enum("club","school","company"), "description": "Добавляет две темы от имени создателя и закрепляет первую. Без шаблона темы не создаются."},
    "template_locale?": {**enum("ru","en"), "default":"ru"}
}), S("Community"), 201)
r("GET", A + "/communities", "communities", "Мои сообщества", resp=lst(S("Community")))
r("GET", A + "/communities/by-slug/{slug}", "communities", "Сообщество по адресу", resp=S("Community"))
r("GET", A + "/communities/{id}", "communities", "Сообщество", resp=S("Community"))
r("PATCH", A + "/communities/{id}", "communities", "Изменить (админ)", obj(**{"name?": str_, "description?": str_}), S("Community"))
r("POST", A + "/communities/{id}/join", "communities", "Вступить", code=204)
r("POST", A + "/communities/{id}/leave", "communities", "Выйти", code=204)
r("GET", A + "/communities/{id}/members", "communities", "Участники", resp=lst(S("Member")))
r("PUT", A + "/communities/{id}/members/{userID}/role", "communities", "Роль участника", obj(role=enum("admin", "editor", "member")), obj(user_id=int_, role=str_))
r("DELETE", A + "/communities/{id}/members/{userID}", "communities", "Исключить участника", code=204)
r("GET", A + "/communities/{id}/posts", "communities", "Стена сообщества", resp=obj(items=arr(S("Post")),next_cursor=nullable(int_),can_pin=bool_,**{"pinned_post?":S("Post")}))
r("GET", A + "/showcase", "service", "Витрина для гостей: ближайшие походы (без мест сбора и участников) и свежие маршруты каталога; без входа, кеш минута",
  resp=obj(hikes=arr(obj(id=int_, title=str_, place=str_, starts_at=dt, difficulty=nullable(int_), capacity=nullable(int_), going_count=int_)),
           routes=arr(obj(id=str_, title=str_, distance_m=int_, gain_m=int_, author=S("UserCard"), url=str_))), auth=False)
r("GET", A + "/notices", "routes", "Действующие предупреждения на территории (?all=1 — и прошедшие)", resp=obj(items=arr(S("AreaNotice"))))
r("POST", A + "/mod/notices", "moderation", "Добавить предупреждение: противопожарный режим, закрытая тропа…", obj(kind=enum("fire", "closure", "flood", "other"), title=str_, **{"body?": str_, "source_url?": str_, "ends_on?": nullable(str_)}, bbox=arr(num), starts_on=str_), S("AreaNotice"), 201)
r("PATCH", A + "/mod/notices/{id}", "moderation", "Изменить предупреждение", obj(kind=enum("fire", "closure", "flood", "other"), title=str_, **{"body?": str_, "source_url?": str_, "ends_on?": nullable(str_)}, bbox=arr(num), starts_on=str_), S("AreaNotice"))
r("DELETE", A + "/mod/notices/{id}", "moderation", "Удалить предупреждение", code=204)
r("POST", A + "/auth/qr/start", "auth", "Вход по QR-коду: новое устройство получает код (2 минуты) и секрет опроса", resp=obj(id=str_, poll_token=str_, url=str_, expires_at=dt, qr_svg=str_), auth=False, code=201)
r("POST", A + "/auth/qr/poll", "auth", "Вход по QR-коду: опрос; 202 — ждём телефон, 200 — сеанс (как вход), 403 — отклонено, 410 — код истёк", obj(id=str_, poll_token=str_), S("Auth"), auth=False)
r("GET", A + "/qr-login/{id}", "auth", "Вход по QR-коду: телефону — какое устройство просит вход", resp=obj(id=str_, user_agent=str_, **{"ip?": str_}, created_at=dt, expires_at=dt))
r("POST", A + "/qr-login/{id}/approve", "auth", "Подтвердить вход на другом устройстве (только из сеанса)", code=204)
r("POST", A + "/qr-login/{id}/reject", "auth", "Отклонить вход на другом устройстве", code=204)
r("GET", A + "/search", "search", "Поиск: ?q=…&type=users|communities|tracks|hikes|articles|routes — {items}; type=quick — до 3 людей со статусом дружбы и 3 сообществ. type=all — по 5 из каждого раздела: {hikes, routes, articles, users, communities}", resp={"type": "object"})
# --- кошелёк ---
r("GET", A + "/wallet", "wallet", "Баланс и история", resp=obj(balance=int_, debt=int_, transactions=lst(S("Tx"))))
r("POST", A + "/wallet/transfer", "wallet", "Перевод", obj(to_user_id=int_, **money), S("TxResult"), 201)
r("POST", A + "/wallet/daily-bonus", "wallet", "Ежедневный бонус", resp=S("TxResult"), code=201)
r("GET", A + "/gifts/catalog", "wallet", "Каталог подарков", resp=obj(items=arr(obj(id=int_, name=str_, price=int_))))
r("POST", A + "/users/{id}/gifts", "wallet", "Подарить", obj(gift_id=int_, **{"message?": str_, "anonymous?": bool_}, idempotency_key=str_), obj(gift_id=int_, replayed=bool_, balance=int_), 201)
r("GET", A + "/users/{id}/gifts", "wallet", "Подарки в профиле", resp=lst(S("Gift")))
r("POST", A + "/communities/{id}/donate", "wallet", "Поддержать сообщество", obj(**money), S("TxResult"), 201)
r("GET", A + "/communities/{id}/wallet", "wallet", "Кошелёк сообщества (админ)", resp=obj(balance=int_, transactions=lst(S("Tx"))))
r("POST", A + "/communities/{id}/wallet/payout", "wallet", "Вывод участнику (владелец)", obj(to_user_id=int_, **money), S("TxResult"), 201)
r("POST", A + "/admin/users/{id}/balance", "wallet", "Adjust user balance (admin)", obj(amount=int_, direction=enum("add", "remove"), memo=str_, idempotency_key=str_), S("TxResult"), 201)
r("GET", A + "/conversations/{id}/pin", "messages", "Pinned message", resp={"type":"object"})
r("PUT", A + "/conversations/{id}/pin", "messages", "Pin message or unpin with zero", obj(message_id=int_), None, 204)
r("GET", A + "/stickers", "messages", "Own custom stickers", resp={"type":"object"})
r("POST", A + "/stickers", "messages", "Create sticker from own uploaded image", obj(id=str_,title=str_), None, 204)
r("POST", A + "/stickers/remove", "messages", "Remove own sticker", obj(id=str_), None, 204)
r("POST", A + "/videos/{vid}/view", "videos", "Count unique viewer", resp={"type":"object"})
r("GET", A + "/users/{id}/cover", "users", "Profile cover", resp={"type":"object"})
r("PUT", A + "/users/me/cover", "users", "Update own cover", {"type":"object"}, None, 204)
r("GET", A + "/admin/site", "admin", "Site URL and HTTPS deployment settings", resp={"type":"object"})
r("PUT", A + "/admin/site", "admin", "Save site URL and HTTPS deployment settings", {"type":"object"}, None, 204)
view_counter = obj(kind=enum("post","video","clip"),target=str_,actual=int_,adjustment={**int_,"minimum":-1000000000,"maximum":1000000000},displayed={**int_,"minimum":0},revision={**int_,"minimum":0})
r("GET",A+"/admin/view-counts/{kind}/{target}","admin","Счётчик доступного материала; требуется system.manage",resp=view_counter)
r("PUT",A+"/admin/view-counts/{kind}/{target}","admin","Абсолютная корректировка отображения с аудитом; конфликт revision возвращает 409. Реальная аналитика не меняется",obj(adjustment={**int_,"minimum":-1000000000,"maximum":1000000000},revision={**int_,"minimum":0},reason={**str_,"minLength":10,"maxLength":1000}),view_counter)
ai_config = obj(**{"rag_mode?":str_,"rag_local?":bool_,"rag_no_files?":bool_,"rag_limit?":int_,"rag_input_usd_million?":num,"rag_output_usd_million?":num},mode=enum("off","direct","gateway"),provider=enum("openai","compatible","yandex"),enabled=bool_,allow_users=bool_,base_url=str_,text_model=str_,image_model=str_,monthly_microusd=int_,request_microusd=int_,**{"auto_captions?":bool_,"speech_model?":{**str_,"maxLength":128}})
r("GET", A + "/admin/ai", "admin", "AI provider settings without API key", resp=obj(**ai_config['properties'],key_set=bool_,pdf_ready=bool_,doc_ready=bool_))
r("PUT", A + "/admin/ai", "admin", "Save encrypted AI provider settings; automatic captions require a direct OpenAI-compatible timestamps model", obj(**ai_config['properties'],**{"api_key?":str_,"clear_key?":bool_}), None, 204)
# Advertising is strictly a sandbox: no wallet/payment mutations.
ad_input=obj(title=str_,body=str_,target_url=str_,advertiser=str_,budget_kopecks=int_,starts_at=dt,ends_at=dt)
ad_campaign=obj(**ad_input['properties'],id=int_,owner_id=int_,cpm_kopecks=int_,spent_milli_kopecks=int_,impressions=int_,clicks=int_,status=enum('draft','pending','active','paused','rejected'),review_note=str_)
ad_settings=obj(enabled=bool_,cpm_kopecks=int_,mode=enum('test'),billing_enabled=bool_)
r("GET", A+"/ads/settings", "advertising", "Test advertising availability and tariff", resp=ad_settings)
r("GET", A+"/ads/campaigns", "advertising", "Own campaigns and aggregate statistics (max 200)",resp=obj(items=arr(ad_campaign),mode=enum('test')))
r("POST", A+"/ads/campaigns", "advertising", "Create test campaign draft; never charges wallet",body=ad_input,resp=obj(id=int_,status=enum('draft')),code=201)
r("PUT", A+"/ads/campaigns/{id}", "advertising", "Edit own draft or rejected campaign",body=ad_input,code=204)
r("POST", A+"/ads/campaigns/{id}/action", "advertising", "Submit, pause or resume own test campaign",body=obj(action=enum('submit','pause','resume')),code=204)
r("POST", A+"/ads/serve", "advertising", "Issue viewer-bound test ad; 204 when no eligible campaign",resp=obj(id=int_,token=str_,title=str_,body=str_,target_url=str_,advertiser=str_,label=str_,mode=enum('test')))
r("POST", A+"/ads/events", "advertising", "Idempotent impression/click for issued viewer-bound token; sandbox budget enforced",body=obj(token=str_,kind=enum('impression','click')),code=204)
r("GET", A+"/mod/ads/campaigns", "moderation", "Staff campaign review and statistics",resp=obj(items=arr(ad_campaign),mode=enum('test')))
r("POST", A+"/mod/ads/campaigns/{id}/action", "moderation", "Approve another advertiser or reject/stop campaign",body=obj(action=enum('approve','reject'),note=str_),code=204)
r("GET", A+"/admin/ads/settings", "moderation", "Read test advertising settings",resp=ad_settings)
r("PUT", A+"/admin/ads/settings", "moderation", "Configure test-only CPM and enablement",body=obj(enabled=bool_,cpm_kopecks=int_),resp=ad_settings)
r("GET", A + "/ai/status", "messages", "AI feature availability", resp=obj(community_search=bool_,community_ai=bool_,text=bool_,images=bool_,image_references=bool_,auto_captions=bool_))
r("POST", A + "/ai/generate", "messages", "Generate text, sticker, contextual chat or grounded news answer; chat/news share text quota", obj(kind=enum("text","image","chat","news","publication"),prompt=str_,**{"request_id?":str_,"source_text?":str_,"source_media_id?":uuid,"history?":arr(obj(role=enum("user","assistant"),content=str_))}), {"type":"object"})
news_preferences=obj(enabled=bool_,collapsed=bool_,shared=bool_,career=bool_,sources={"type":"array","maxItems":6,"items":str_})
r("GET",A+"/feed/news/preferences","posts","Personal news sources and shared technology/career selections",resp=news_preferences)
r("PUT",A+"/feed/news/preferences","posts","Save own news preferences; HTTPS feeds only",body=news_preferences,resp=news_preferences)
r("GET",A+"/feed/news","posts","RSS/Atom news with partial-source errors; cached 10 minutes",resp=obj(items=arr(obj(title=str_,url=str_,source=str_,excerpt=str_,topic=enum('tech','career','personal'),**{'published?':dt})),failed_sources=arr(str_)))
operator_fields = dict(name=str_, inn=str_, address=str_, email=str_, revision=int_)
checkout_fields = dict(version=int_, shop_id=str_, vat_code=int_, tax_system_code=int_, webhook_confirmed=bool_, enabled=bool_)
checkout_view = obj(**checkout_fields, key_set=bool_, source=str_, webhook_url=str_, is_test=bool_, shop_active=bool_,
                    verified_at=nullable(dt), receipts_enabled=bool_, receipt_provider=str_, operator=obj(**operator_fields),
                    operator_ready=bool_, inn_mismatch=bool_, last_event=str_, last_event_at=nullable(dt),
                    last_receipt=str_, last_receipt_at=nullable(dt))
r("GET", A + "/admin/finance", "admin", "Финансовый отчёт, журнал заказов и чеков. days=1|7|30|365, page, q, status, export=xlsx",resp="json")
r("POST", A + "/admin/finance/compare", "admin", "Сверить ожидающие заказы с ЮKassa без изменения баланса. Требуется finance.manage",
  obj(ids={**arr(uuid), "minItems":1, "maxItems":10, "uniqueItems":True}),
  obj(pending=int_,paid=int_,canceled=int_,mismatch=int_,unknown=int_,changed=int_))
r("POST", A + "/admin/finance/{pid}/refund", "admin", "Возврат всей оставшейся суммы с чеком по заказу",obj(confirm_id=uuid,amount_kopecks=int_),code=204)
r("POST", A + "/admin/finance/{pid}/sync", "admin", "Сверить уже созданный платёж и возврат",obj(),code=204)
r("GET", A + "/admin/yookassa", "admin", "ЮKassa и оператор без секретного ключа", resp=checkout_view)
r("PUT", A + "/admin/yookassa", "admin", "Проверить магазин через /me и сохранить настройки",
  obj(**checkout_fields, **{"secret_key?": {"type":"string","writeOnly":True,"format":"password"}}), checkout_view)
r("POST", A + "/admin/yookassa/pause", "admin", "Остановить новые продажи, сохранив уведомления и возвраты", resp=checkout_view)
r("PUT", A + "/admin/yookassa/operator", "admin", "Опубликовать реквизиты с повторным принятием документов",
  obj(**operator_fields, publish=bool_), code=204)
r("GET", A + "/admin/smtp", "admin", "SMTP settings without password", None, obj(host=str_, port=int_, username=str_, sender=str_, tls_mode=str_, password_set=bool_, source=str_))
r("PUT", A + "/admin/smtp", "admin", "Save encrypted SMTP settings", obj(host=str_, port=int_, username=str_, sender=str_, tls_mode=str_, password=str_, clear_password=bool_), None, 204)
r("GET", A + "/admin/turn", "admin", "TURN settings without secret", None, obj(enabled=bool_, stun_url=str_, turn_url=str_, secret_set=bool_, source=str_))
r("PUT", A + "/admin/turn", "admin", "Save TURN settings", obj(enabled=bool_, stun_url=str_, turn_url=str_, secret=str_), None, 204)
r("GET", A + "/admin/kubernetes", "admin", "Kubernetes namespace status (read only)", None, obj(enabled=bool_, namespace=str_, at=dt, errors=arr(str_), truncated=bool_, pods=arr(obj(name=str_, phase=str_, node=str_, ready=int_, containers=int_, restarts=int_, reasons=arr(str_))), deployments=arr(obj(name=str_, desired=int_, ready=int_, updated=int_)), events=arr(obj(type=str_, reason=str_, object=str_, count=int_, at=str_))))
r("PUT", A + "/admin/users/{id}/profile", "admin", "Edit user profile", obj(first_name=str_, last_name=str_, email=str_, birthday={"type":["string","null"]}, created_at=dt), None, 204)
r("PUT", A + "/admin/users/{id}/password", "admin", "Assign a temporary password, revoke sessions and require email reset before login", obj(password=str_), None, 204)
r("POST", A + "/admin/wallet/mint", "wallet", "Начислить монеты (админ)", obj(user_id=int_, **money), S("TxResult"), 201)
# --- музыка ---
r("POST", A + "/tracks", "music", "Загрузить трек (до 50 МБ); повтор import_key возвращает существующий трек (200), другой файл с тем же ключом — 409", resp=S("Track"), code=201, content=upload_form(**{"title?": str_, "artist?": str_, "import_key?": {"type":"string", "pattern":r"^(?:file:auto|file:[a-f0-9]{64}|vk:-?[0-9]{1,20}_[0-9]{1,20})$"}}))
music_entry = obj(kind=enum("track","artist","album"),artist=str_,**{"title?":str_,"track_id?":str_,"playlist?":str_,"skip?":bool_})
music_source = enum("txt","csv","json","m3u","m3u8","deezer","deezer-tracks","deezer-albums","deezer-artists","audius")
music_preview = obj(item=music_entry,status=enum("ready","missing","choose","duplicate","existing"),
                    **{"choices?":arr(obj(id=uuid,seconds=int_)),"next_choice_offset?":int_})
music_result = obj(item=music_entry,status=enum("imported","skipped","missing"))
r("POST", A + "/music/imports/preview", "music", "Предпросмотр списка UTF-8 до 512 КиБ или открытой подборки по ID, до 1000 записей",
  obj(format=music_source,**{"text?":str_,"name?":str_,"source_id?":str_,"choice_offset?":{"type":"integer","minimum":0,"maximum":1000000}}),resp=obj(items=arr(music_preview)))
r("POST", A + "/music/imports/apply", "music", "Добавить выбранные совпадения и личное избранное. Вернуть отчёт",
  obj(source=str_,items={**arr(music_entry),"minItems":1,"maxItems":1000},**{"request_id?":uuid}),resp=obj(items=arr(music_result),counts=obj(imported=int_,missing=int_,skipped=int_)))
r("GET", A + "/music/imports/favorites", "music", "Личные исполнители и альбомы, offset от 0, limit до 50",resp=obj(items=arr(music_entry),more=bool_))
r("POST", A + "/music/imports/favorites/remove", "music", "Убрать исполнителя или альбом из своего избранного",music_entry,code=204)
r("GET", A + "/music/imports/capabilities", "music", "Версия и возможности протокола импорта", resp=obj(version=int_,features=arr(str_),minimum_extension=str_))
r("GET", A + "/music/imports/tracks/{key}", "music", "Результат импорта по ключу источника текущего пользователя; 404 — нет записи, 410 — трек снят", resp=S("Track"))
r("POST", A + "/music/imports/playlists", "music", "Синхронизировать известный порядок; сохранить остальные треки. Не более 1000 треков", obj(import_key={"type":"string","pattern":r"^(vk|package)-playlist:[a-f0-9]{64}$"},title=str_,track_ids=arr(uuid),**{"playlist_id?":int_,"previous_import_key?":str_}), resp=obj(id=int_))
r("POST", A + "/music/imports/inspect", "music", "Проверить до 100 собственных импортов без записи на сервере", obj(items={**arr(obj(key=str_,**{"track_id?":str_})),"maxItems":100}), resp=obj(items=arr(obj(key=str_,state=enum("new","imported","removed"),**{"track?":S("Track")}))))
r("POST", A + "/music/imports/restore", "music", "Восстановить связь источника по точному SHA-256 единственного собственного исходника; полный сеанс, scoped API-токены запрещены. Музыка не загружается. 409 import_conflict, 422 validation_failed", obj(key={"type":"string","pattern":r"^vk:-?[0-9]{1,20}_[0-9]{1,20}$"},source_sha256={"type":"string","pattern":r"^[a-fA-F0-9]{64}$"},title={"type":"string","minLength":1},artist={"type":"string","minLength":1}), resp={"oneOf":[obj(key=str_,state=enum("imported"),track=S("Track")),obj(key=str_,state=enum("missing","ambiguous"))]})
r("GET", A + "/music/imports/duplicates", "music", "До 100 групп по 50 треков с одинаковым хешем исходного файла в своей библиотеке", resp=obj(groups=arr(arr(S("Track"))),more=bool_))
r("POST", A + "/music/imports/duplicates/merge", "music", "Объединить только свою библиотеку и плейлисты; исходные файлы и чужие ссылки сохраняются", obj(keep_id=uuid,duplicate_ids={**arr(uuid),"minItems":1,"maxItems":49,"uniqueItems":True}), resp=obj(id=uuid,merged=int_,originals_preserved=bool_))
r("GET", A + "/tracks/{tid}", "music", "Трек", resp=S("Track"))
track_lyrics = obj(text=str_,can_edit=bool_,**{"cues?":arr(obj(ms=int_,line=str_)),
  "lookup_status?":enum("found","not_found","unavailable","missing_metadata","instrumental"),"source?":str_,"source_url?":str_})
concert = obj(**{"ticket_url?": {"type":"string","maxLength":2048}}, date={"type": "string", "format": "date"}, place={"type": "string", "maxLength": 80}, venue={"type": "string", "maxLength": 160})
concert_result = obj(concert=nullable(concert))
release_meta = obj(album={"type": "string", "maxLength": 120}, position={"type": "integer", "minimum": 0, "maximum": 999}, explicit=bool_, adult=bool_)
r("GET", A + "/tracks/{tid}/concert", "music", "Актуальный концерт трека или null", resp=concert_result)
r("PUT", A + "/tracks/{tid}/concert", "music", "Опубликовать анонс для своего трека", body=concert, resp=concert_result)
r("DELETE", A + "/tracks/{tid}/concert", "music", "Снять свой анонс", resp=concert_result)
r("GET", A + "/tracks/{tid}/release", "music", "Данные релиза или список треков альбома того же загрузчика", resp={"oneOf": [release_meta, obj(album=str_,items=arr({"type":"object"}))]}, parameters=[{"name":"tracks","in":"query","schema":{"type":"string","enum":["1"]}}])
r("PUT", A + "/tracks/{tid}/release", "music", "Сохранить сведения о своём релизе", body=release_meta, resp=release_meta)
r("GET", A + "/tracks/{tid}/lyrics", "music", "Текст или LRC, отметки в миллисекундах и права на редактирование",resp=track_lyrics)
r("PUT", A + "/tracks/{tid}/lyrics", "music", "Сохранить текст песни автором загрузки", body=obj(text={"type":"string","maxLength":20000}),resp=track_lyrics)
r("GET", A + "/friends/categories", "social", "Приватные списки моих друзей")
r("PUT", A + "/friends/{id}/categories", "social", "Назначить списки своему другу", body=obj(categories={"type":"array","items":{"type":"string"}}))
r("DELETE", A + "/tracks/{tid}", "music", "Удалить свой трек", code=204)
r("POST", A + "/tracks/{tid}/my-music", "music", "Добавить в «Мою музыку»", code=204)
r("DELETE", A + "/tracks/{tid}/my-music", "music", "Убрать из «Моей музыки»", code=204)
r("GET", A + "/users/{id}/music", "music", "«Моя музыка» пользователя", resp=lst(S("Track")))
r("GET", A + "/users/{id}/playlists", "music", "Плейлисты", resp=obj(items=arr(S("Playlist"))))
r("POST", A + "/playlists", "music", "Создать плейлист", obj(title=str_), S("Playlist"), 201)
r("GET", A + "/playlists/{id}", "music", "Плейлист с треками", resp=S("Playlist"))
r("PATCH", A + "/playlists/{id}", "music", "Переименовать", obj(title=str_), code=204)
r("PATCH", A + "/playlists/{id}/order", "music", "Сохранить порядок треков владельца. expected_ids — текущий порядок, track_ids — перестановка того же состава (до 1000 UUID); 409 при изменении плейлиста. Повтор уже применённого порядка идемпотентен.", obj(expected_ids={"type":"array","items":uuid,"maxItems":1000,"uniqueItems":True}, track_ids={"type":"array","items":uuid,"maxItems":1000,"uniqueItems":True}), code=204)
r("DELETE", A + "/playlists/{id}", "music", "Удалить плейлист", code=204)
r("POST", A + "/playlists/{id}/tracks", "music", "Добавить трек", obj(track_id=uuid), code=204)
r("DELETE", A + "/playlists/{id}/tracks/{tid}", "music", "Убрать трек", code=204)
r("GET", "/audio/{file}", "music", "MP3 для <audio>, поддерживает Range", auth=False, resp="binary")
# --- видео ---
r("POST", A + "/videos", "video", "Загрузить видео (до 1 ГБ), обработка в фоне", resp=S("Video"), code=202, content=upload_form(**{"title?": str_, "description?": str_}))
r("GET", A + "/videos/{vid}", "video", "Видео", resp=S("Video"))
r("PATCH", A + "/videos/{vid}", "video", "Изменить", obj(**{"title?": str_, "description?": str_}), S("Video"))
r("DELETE", A + "/videos/{vid}", "video", "Удалить", code=204)
r("GET", A + "/users/{id}/videos", "video", "Видео пользователя", resp=obj(items=arr(S("Video"))))
r("GET", "/video/{vid}/{file}", "video", "HLS: master.m3u8, 360p.m3u8, сегменты .ts, poster.jpg", auth=False, resp="binary")

# --- ветки комментариев и реакции ---
r("GET", A + "/comments/{id}/replies", "posts", "Ответы в ветке комментария", resp=lst(S("Comment")))
r("GET", A + "/posts/{id}/reactions", "posts", "List users who reacted", resp=lst(obj(user=S("UserCard"), reaction=str_)))
r("POST", A + "/posts/{id}/reactions", "posts", "Поставить или сменить реакцию",
  obj(reaction=enum("like", "love", "haha", "wow", "sad", "angry")), obj(likes_count=int_, my_reaction=str_))
r("DELETE", A + "/posts/{id}/reactions", "posts", "Убрать реакцию", resp=obj(likes_count=int_, liked_by_me=bool_))
# --- групповые чаты и голосовые ---
msg_body = obj(**{"client_id?": uuid, "body?": str_, "ciphertext?": b64, "nonce?": b64, "attachments?": message_attachments,"reply_to_id?":{"type":"integer","minimum":1},"forward_message_id?":{"type":"integer","minimum":1,"description":"ID доступного исходного сообщения. Передаётся без текста, вложений, шифротекста и reply_to_id."}})
r("POST", A + "/conversations/{id}/messages", "messages", "Сообщение в диалог или беседу", msg_body, S("Message"), 201)
r("POST", A + "/chats", "messages", "Создать беседу", obj(title=str_, member_ids=arr(int_)), obj(id=int_, title=str_, members_count=int_), 201)
r("PATCH", A + "/conversations/{id}", "messages", "Переименовать беседу (админы)", obj(title=str_), code=204)
r("GET", A + "/conversations/{id}/members", "messages", "Участники", resp=obj(items=arr(S("ChatMember"))))
r("POST", A + "/conversations/{id}/members", "messages", "Добавить в беседу (админы)", obj(user_id=int_), code=204)
r("DELETE", A + "/conversations/{id}/members/{uid}", "messages", "Выйти или исключить", code=204)
r("PUT", A + "/conversations/{id}/members/{uid}/role", "messages", "Роль в беседе (владелец)", obj(role=enum("admin", "member")), code=204)
r("POST", A + "/voice", "messages", "Загрузить голосовое (до 5 минут)", resp=obj(id=uuid, duration_sec=int_, url=str_), code=201, content=upload_form())
r("GET", A + "/voice/{vid}", "messages", "Голосовое (только участникам чата)", resp="binary")
# --- закрытые сообщества ---
r("GET", A + "/communities/{id}/requests", "communities", "Заявки на вступление (админы)", resp=lst(S("UserCard")))
r("POST", A + "/communities/{id}/requests/{userID}/approve", "communities", "Принять заявку", code=204)
r("POST", A + "/communities/{id}/requests/{userID}/reject", "communities", "Отклонить заявку", code=204)
emoji_s = obj(id=int_, community_id=int_, shortcode=str_, url=str_, reaction=str_, created_at=dt)
fund = obj(id=int_, community=obj(id=int_, slug=str_, name=str_), title=str_, description=str_, goal=int_, raised=int_,
           donors=int_, deadline=dt, open=bool_, closed_at={"type": ["string", "null"], "format": "date-time"}, created_at=dt)
r("GET", A + "/communities/{id}/fundraisers", "communities", "Сборы сообщества", resp=obj(items=arr(fund)))
r("POST", A + "/communities/{id}/fundraisers", "communities", "Объявить сбор (админ): цель в монетах, срок до 180 дней",
  obj(title=str_, goal=int_, deadline=dt, **{"description?": str_}), fund, 201)
r("GET", A + "/fundraisers", "communities", "Открытые сборы", resp=obj(items=arr(fund)))
r("GET", A + "/fundraisers/{id}", "communities", "Сбор и последние пожертвования (анонимные — без имени)",
  resp=obj(fundraiser=fund, donations=arr(obj(user=nullable(S("UserCard")), amount=int_, message=str_, created_at=dt))))
r("POST", A + "/fundraisers/{id}/donate", "wallet", "Пожертвовать монеты (на счёт сообщества; ключ идемпотентности)",
  obj(amount=int_, idempotency_key=str_, **{"memo?": str_, "anonymous?": bool_}), obj(transaction_id=int_, amount=int_, replayed=bool_, balance=int_), 201)
r("POST", A + "/fundraisers/{id}/close", "communities", "Завершить сбор досрочно (админ)", resp=fund)
r("GET", A + "/communities/{id}/emoji", "communities", "Эмодзи сообщества (реакция e:<id> — на записях сообщества)", resp=obj(items=arr(emoji_s)))
r("POST", A + "/communities/{id}/emoji", "communities", "Добавить эмодзи (админ; картинка — своё фото; до 50)", obj(shortcode=str_, media_id=uuid), emoji_s, 201)
r("DELETE", A + "/communities/{id}/emoji/{eid}", "communities", "Удалить эмодзи (реакции им станут «нравится»)", code=204)
r("GET", A + "/communities/{id}/events", "events", "Мероприятия сообщества", resp=obj(items=arr(S("Event"))))
# --- истории ---
r("POST", A + "/stories/video", "stories", "Загрузить видео истории (до 20 МиБ, от 1 до 31 секунды), обработка в фоне", resp=S("Video"), code=202, content=upload_form(**{"title?": str_, "description?": str_}))
r("POST", A + "/stories", "stories", "Опубликовать историю на 24 часа", obj(**{"photo_id?": uuid, "video_id?": uuid, "caption?": str_,
  "music_id?":uuid, "options?":{"type":"array","minItems":2,"maxItems":5,"uniqueItems":True,"items":{"type":"string","minLength":1,"maxLength":60}}}), obj(id=int_, expires_in_hours=int_), 201)
r("PUT", A + "/stories/{id}/vote", "stories", "Выбрать или заменить ответ в доступной чужой истории. Нумерация с единицы", obj(choice={"type":"integer","minimum":1,"maximum":5}), obj(choice=int_,tallies=arr(int_)))
r("GET", A + "/stories/feed", "stories", "Истории друзей и подписок", resp=obj(items=arr(S("StoryGroup"))))
r("GET", A + "/users/{id}/stories", "stories", "Истории пользователя", resp=obj(items=arr(S("StoryGroup"))))
r("POST", A + "/stories/{id}/view", "stories", "Отметить просмотр", code=204)
r("GET", A + "/stories/{id}/viewers", "stories", "Кто смотрел (автору)", resp=obj(items=arr(S("UserCard"))))
r("DELETE", A + "/stories/{id}", "stories", "Удалить историю", code=204)
# --- мероприятия ---
ev = obj(**{"kind?": enum("event", "hike"), "title?": str_, "description?": str_, "place?": str_, "starts_at?": dt,
            "ends_at?": {"type": ["string", "null"], "format": "date-time"}, "community_id?": int_, "difficulty?": nullable(enum_int(1, 2, 3, 4, 5)),
            "capacity?": nullable(int_), "gear?": str_, "route_id?": nullable(str_), "meeting_point?": str_, "approval?": bool_,
            "control_at?": {"type": ["string", "null"], "format": "date-time"}})
r("POST", A + "/events", "events", "Создать мероприятие", ev, S("Event"), 201)
r("GET", A + "/events", "events", "Мои предстоящие мероприятия", resp=obj(items=arr(S("Event"))))
r("GET", A + "/events/{id}", "events", "Мероприятие", resp=S("Event"))
r("PATCH", A + "/events/{id}", "events", "Изменить (организатор)", ev, S("Event"))
r("DELETE", A + "/events/{id}", "events", "Удалить (организатор)", code=204)
r("POST", A + "/events/{id}/rsvp", "events", "Пойду / Возможно. Поход: место, лист ожидания (мест нет) или заявка организатору (approval); «возможно» нельзя",
  obj(status=enum("going", "maybe"), **{"note?": str_, "source?": enum("qr")}), obj(status=enum("going", "maybe", "pending", "waitlist")))
r("DELETE", A + "/events/{id}/rsvp", "events", "Не пойду (место — первому в очереди)", code=204)
r("GET", A + "/events/{id}/attendees", "events", "Участники: ?status=going|maybe|waitlist", resp=lst(S("UserCard")))
r("DELETE", A + "/events/{id}/attendees/{uid}", "events", "Убрать участника (организатор)", code=204)
r("GET", A + "/events/{id}/applications", "events", "Заявки на участие (организатор)", resp=obj(items=arr(S("Application"))))
r("POST", A + "/events/{id}/applications/{uid}", "events", "Принять или отклонить заявку; принятый без мест встаёт в очередь",
  obj(approve=bool_), obj(status=enum("going", "waitlist", "rejected")))
date_ = {"type": "string", "format": "date"}
r("POST", A + "/companions", "events", "«Ищу попутчиков»: объявление (не больше 5 открытых)",
  obj(region=str_, title=str_, date_from=date_, **{"date_to?": date_, "body?": str_, "difficulty?": nullable(enum_int(1, 2, 3, 4, 5)),
                                                   "seats?": int_, "route_id?": nullable(str_)}), S("CompanionAd"), 201)
r("GET", A + "/companions", "events", "Открытые объявления: ?region=&from=&to=&max_difficulty=", resp=obj(items=arr(S("CompanionAd"))))
r("GET", A + "/companions/mine", "events", "Мои объявления", resp=obj(items=arr(S("CompanionAd"))))
r("GET", A + "/companions/{id}", "events", "Объявление", resp=S("CompanionAd"))
r("PATCH", A + "/companions/{id}", "events", "Закрыть (нашёл попутчиков) или открыть снова", obj(closed=bool_), S("CompanionAd"))
r("DELETE", A + "/companions/{id}", "events", "Удалить", code=204)
r("POST", A + "/companions/{id}/reply", "messages", "Откликнуться: личное сообщение автору (даже если он принимает сообщения только от друзей)",
  obj(text=str_), S("Message"), 201)
hike_contact = obj(id=int_, name=str_, email=str_, created_at=dt)
r("GET", A + "/events/{id}/contacts", "events", "Мои доверенные контакты в походе (чужие не видны никому)", resp=obj(items=arr(hike_contact)))
r("POST", A + "/events/{id}/contacts", "events", "Добавить доверенный контакт (до 3; нужен контрольный срок, участие и подтверждённая почта)",
  obj(name=str_, email=str_, consent=bool_), hike_contact, 201)
r("DELETE", A + "/events/{id}/contacts/{cid}", "events", "Удалить контакт", code=204)
r("POST", A + "/events/{id}/returned", "events", "Группа вернулась: контакты удаляются; если тревога уже ушла — им «отбой»", code=204)
art = obj(**{"title?": str_, "body?": str_, "cover_media_id?": nullable(uuid), "route_id?": nullable(uuid),
            "status?": enum("draft", "published")})
antenna = obj(id=int_, name=str_, keywords=arr(str_), excludes=arr(str_), unread=int_, created_at=dt)
antenna_body = obj(name=str_, keywords=arr(str_), **{"excludes?": arr(str_)})
r("GET", A + "/antennas", "wall", "Мои ленты по ключевым словам («антенны») с числом новых записей", resp=obj(items=arr(antenna)))
r("POST", A + "/antennas", "wall", "Новая лента: 1–10 слов (русские словоформы), до 10 исключений; до 5 лент", antenna_body, antenna, 201)
r("PUT", A + "/antennas/{id}", "wall", "Изменить ленту", antenna_body, antenna)
r("DELETE", A + "/antennas/{id}", "wall", "Удалить ленту", code=204)
r("GET", A + "/antennas/{id}/posts", "wall", "Записи ленты (только видимые); первая страница отмечает их просмотренными", resp=lst(S("Post")))
plus_s = obj(active=bool_, expires_at={"type": ["string", "null"], "format": "date-time"}, auto_renew=bool_, price=int_, days=int_, limits=obj())
r("GET", A + "/plus", "wallet", "Подписка «Плюс»: состояние, цена в монетах, лимиты (обычный и с «Плюсом»)", resp=plus_s)
r("POST", A + "/plus/buy", "wallet", "Купить или продлить на 30 дней за монеты (ключ идемпотентности обязателен)",
  obj(idempotency_key=str_, **{"price?":int_}), {"allOf": [plus_s, obj(replayed=bool_, balance=int_)]}, 201)
r("PATCH", A + "/plus", "wallet", "Автопродление", obj(auto_renew=bool_), plus_s)
r("POST", A + "/events/{id}/review", "events", "Отзыв участника об организаторе (после похода, 90 дней; повторно — исправить)", obj(rating=enum_int(1, 2, 3, 4, 5), **{"text?": str_}), obj(id=int_))
r("DELETE", A + "/events/{id}/review", "events", "Удалить свой отзыв о походе", code=204)
r("GET", A + "/users/{id}/reviews", "users", "Отзывы об организаторе и средняя оценка", resp=obj(rating=S("Rating"), items=arr(S("Review")), next_cursor=nullable(int_)))
r("GET", A + "/routes/{rid}/reviews", "routes", "Отзывы о маршруте и средняя оценка", resp=obj(rating=S("Rating"), items=arr(S("Review")), next_cursor=nullable(int_)))
r("POST", A + "/routes/{rid}/reviews", "routes", "Отзыв о маршруте каталога (не своём; повторно — исправить)", obj(rating=enum_int(1, 2, 3, 4, 5), **{"text?": str_}), obj(id=int_))
r("DELETE", A + "/routes/{rid}/reviews", "routes", "Удалить свой отзыв о маршруте", code=204)
r("GET", A + "/events/{id}/qr.svg", "events", "QR-код мероприятия (SVG): ведёт на /qr/e/{id}, где считается скан", resp="text")
r("GET", A + "/events/{id}/qr-stats", "events", "Статистика QR-кода организатору: сканы, записи после скана, по дням", resp=obj(scans=int_, joins=int_, scans_week=int_, days=arr(obj(day=str_, scans=int_, joins=int_))))
r("GET", "/qr/e/{id}", "events", "Переход по QR-коду мероприятия: считает скан и перенаправляет на /events/{id}?from=qr", auth=False, code=302)
r("GET", A + "/events/{id}/calendar.ics", "events", "Мероприятие файлом iCalendar: добавить в календарь телефона, с напоминаниями", resp="text")
r("GET", A + "/events/{id}/participants.csv", "events", "Список группы CSV для регистрации в МЧС (организатору с «Плюсом»)", resp="text")
r("POST", A + "/articles", "wall", "Статья: разметка ## ### - 1. > --- **жирный** *курсив* [ссылка](https://…) ![подпись](media:UUID); фото и маршрут — свои",
  art, S("Article"), 201)
r("GET", A + "/articles", "wall", "Опубликованные статьи (без текста, с анонсом)", resp=lst(S("Article")))
r("GET", A + "/articles/mine", "wall", "Мои статьи и черновики", resp=obj(items=arr(S("Article"))))
r("POST", A + "/articles/preview", "wall", "Предпросмотр разметки", obj(body=str_), obj(blocks=arr(S("Block"))))
r("GET", A + "/articles/{id}", "wall", "Статья с деревом блоков (черновик — только автору)", resp=S("Article"))
r("PATCH", A + "/articles/{id}", "wall", "Изменить, опубликовать (status=published) или снять в черновики", art, S("Article"))
r("DELETE", A + "/articles/{id}", "wall", "Удалить", code=204)
r("POST", A + "/rides", "events", "Подвоз к началу маршрута: места в машине (деньги приложение не принимает)",
  obj(**{"from": str_}, to=str_, departs_at=dt, seats=int_, **{"event_id?": int_, "note?": str_}), S("Ride"), 201)
r("GET", A + "/rides", "events", "Предстоящие поездки: ?event_id=&to=", resp=obj(items=arr(S("Ride"))))
r("GET", A + "/rides/{id}", "events", "Поездка", resp=S("Ride"))
r("DELETE", A + "/rides/{id}", "events", "Отменить (водитель); попутчикам — уведомление", code=204)
r("POST", A + "/rides/{id}/request", "events", "Попроситься", obj(**{"note?": str_}), S("Ride"))
r("DELETE", A + "/rides/{id}/request", "events", "Отозвать заявку или выйти", code=204)
r("GET", A + "/rides/{id}/requests", "events", "Заявки и попутчики (водителю)",
  resp=obj(items=arr(obj(user=S("UserCard"), status=enum("pending", "accepted"), note=str_, created_at=dt))))
r("POST", A + "/rides/{id}/requests/{uid}", "events", "Принять (если есть место) или отказать/высадить", obj(accept=bool_), S("Ride"))
r("GET", A + "/weather", "routes", "Прогноз на 10 дней (Open-Meteo через сервер, кеш час, район ~5 км): ?lat=&lon=&elevation=",
  resp=obj(lat=num, lon=num, elevation=nullable(num), source=str_, fetched_at=dt,
           days=arr(obj(date={"type": "string", "format": "date"}, code=int_, t_max=nullable(num), t_min=nullable(num),
                        precip_mm=nullable(num), precip_prob=nullable(num), wind_max=nullable(num), gust_max=nullable(num)))))
r("GET", A + "/hikes", "events", "Ближайшие походы: ?max_difficulty=1..5", resp=obj(items=arr(S("Event"))))
# --- журнал аудита и тревоги ---
audit = obj(id=int_, actor_id=int_, actor_role=str_, action=str_, target=str_, **{"details?": {"type": "object"}},
            status=int_, ip=str_, user_agent=str_, request_id=str_, created_at=dt)
alert = obj(id=int_, rule=str_, subject=str_, severity=enum("low", "medium", "high"), details={"type": "object"},
            created_at=dt, acknowledged_by=nullable(int_))
admin_user = obj(id=int_, username=str_, email=str_, first_name=str_, last_name=str_, avatar_url=nullable(str_),
                 role=enum("user", "moderator", "admin"), email_verified=bool_, is_bot=bool_, created_at=dt,
                 **{"banned_at?": dt, "ban_reason?": str_, "last_seen_at?": dt})
scanner_state = obj(shared=bool_, invalid=bool_, disabled=bool_, target=str_, timeout=int_, **{"targets?": arr(str_)})
scanner_selection = obj(target=str_, timeout={**int_, "minimum": 5, "maximum": 180})
r("GET", A + "/admin/antivirus", "admin", "Режим проверки файлов и доступные сканеры (system.manage)", resp=scanner_state)
r("PUT", A + "/admin/antivirus", "admin", "Проверить и сохранить автономный сканер (system.manage)", body=scanner_selection, resp=scanner_state)
r("POST", A + "/admin/antivirus/test", "admin", "Проверить тестовый файл без сохранения. Для общей службы передайте {} (system.manage)",
  body={"type": "object", "properties": scanner_selection["properties"], "additionalProperties": False,
        "oneOf": [{"required": ["target", "timeout"]}, {"maxProperties": 0}]}, resp=scanner_state)
r("GET", A + "/admin/system", "admin", "System monitoring (admin only)", resp={"type":"object"})
r("GET", A + "/admin/stats", "moderation", "Сводка: пользователи, активность, жалобы, тревоги, платежи",
  resp=obj(users=int_, users_new_24h=int_, users_new_7d=int_, active_24h=int_, banned=int_, posts_24h=int_,
           comments_24h=int_, messages_24h=int_, open_reports=int_, open_alerts=int_, new_vulnerability_reports=int_,
           scheduled_posts_pending=int_, documents=int_, paid_kopecks_30d=int_))
r("GET", A + "/admin/user-cities", "admin", "Города пользователей и число профилей в каждом городе (право users.read)", resp=obj(items=arr(obj(name=str_, total=int_))))
r("GET", A + "/admin/users", "moderation", "Поиск пользователей: ?q= (id, email, username, имя)&filter=all|banned|staff|unverified", resp=lst(admin_user))
r("GET", A + "/admin/notification-recipients", "admin", "Количество доступных получателей рассылки (админ)", resp=obj(total=int_))
r("POST", A + "/admin/notifications", "admin", "Поставить рассылку выбранным или всем пользователям в очередь; request_id защищает от повторов (админ)",
  obj(**{"send_email?":bool_}, request_id=uuid, kind=enum("service", "team"), body={"type":"string", "minLength":1, "maxLength":4000}, **{"user_ids?": arr(int_), "all?": bool_}), S("AdminNotificationBatch"), 202)
r("GET", A + "/admin/notifications/{request}", "admin", "Состояние собственной рассылки (админ)", resp=S("AdminNotificationBatch"))
r("POST", A + "/admin/users/{id}/notifications", "admin", "Уведомление и сообщение одному пользователю (админ); повтор request_id возвращает прежний результат",
  obj(**{"send_email?":bool_}, request_id=uuid, kind=enum("service", "team"), body={"type":"string", "minLength":1, "maxLength":4000}), S("AdminNotificationReceipt"), 201)
r("GET", A + "/admin/users/{id}", "moderation", "Карточка пользователя (без пароля и секретов — их нет в открытом виде)",
  resp={"allOf": [admin_user, obj(two_factor_enabled=bool_, active_sessions=int_, posts=int_, comments=int_, friends=int_,
                                  open_reports_against=int_, reports_filed=int_, balance=int_, debt=int_,
                                  **{"last_login_at?": dt}, birthday={"type":["string","null"]}, subscription=obj(active=bool_, expires_at={"type": ["string", "null"], "format": "date-time"}, auto_renew=bool_), recent_security_events=arr(S("SecurityEvent")))]})
r("POST", A + "/admin/users/{id}/password-reset", "moderation", "Отправить пользователю письмо со ссылкой на сброс пароля",
  obj(**{"revoke_sessions?": bool_,"require_change?":bool_}), obj(sent_to=str_, sessions_revoked=bool_,require_change=bool_), 202)
r("POST", A + "/admin/users/{id}/revoke-sessions", "moderation", "Завершить все сеансы и токены приложений пользователя", code=204)
r("GET", A + "/admin/audit", "moderation", "Журнал действий модераторов и админов: ?actor_id=&before=", resp=lst(audit))
r("GET", A + "/admin/audit/verify", "moderation", "Проверить цепочку хешей журнала", resp=obj(ok=bool_, checked=int_, broken_at=int_))
r("GET", A + "/admin/alerts", "moderation", "Тревоги детектора аномалий: ?status=all", resp=lst(alert))
r("POST", A + "/admin/alerts/{id}/ack", "moderation", "Отметить тревогу разобранной", code=204)

# --- покупка монет ---
pay = obj(id=uuid, package_id=str_, coins=int_, amount_kopecks=int_, refunded_kopecks=int_, currency=str_,
          status=enum("created", "pending", "succeeded", "canceled", "error", "refunded", "partially_refunded"),
          **{"confirmation_url?": str_}, created_at=dt)
r("GET", A + "/wallet/packages", "wallet", "Пакеты монет и цены", resp=obj(enabled=bool_, items=arr(obj(id=str_, coins=int_, price_kopecks=int_, price=str_))))
r("POST", A + "/wallet/purchases", "wallet", "Купить монеты: вернёт confirmation_url страницы оплаты ЮKassa", obj(package_id=str_), pay, 201)
r("GET", A + "/wallet/purchases", "wallet", "Мои покупки", resp=obj(items=arr(pay)))
r("GET", A + "/wallet/purchases/{pid}", "wallet", "Статус покупки (сверяется с ЮKassa)", resp=pay)
r("POST", A + "/payments/yookassa", "wallet", "Уведомления ЮKassa: payment.*, refund.succeeded (только с её адресов; всё перепроверяется через API)",
  obj(type=str_, event=str_, object={"type": "object"}), auth=False)

# --- API для разработчиков ---
authz = obj(response_type=enum("code"), client_id=str_, redirect_uri=str_, scope=str_, **{"state?": str_},
            code_challenge=str_, code_challenge_method=enum("S256"), approve=bool_)
form = lambda **f: {"application/x-www-form-urlencoded": {"schema": obj(**f)}}
r("GET", A + "/oauth/authorize", "developers", "Страница согласия: что запрашивает приложение (те же параметры в query)",
  resp=obj(app=obj(name=str_, client_id=str_, developer=str_), scopes=arr(obj(name=str_, description=str_)), redirect_uri=str_))
r("POST", A + "/oauth/authorize", "developers", "Разрешить/отклонить доступ; ответ — куда перенаправить браузер", authz, obj(redirect_to=str_))
r("POST", A + "/oauth/token", "developers", "Обмен кода на токен (PKCE обязателен; секрет — Basic или client_secret)",
  resp=obj(access_token=str_, token_type=str_, scope=str_, user_id=int_, **{"expires_in?": int_}), auth=False,
  content=form(grant_type=enum("authorization_code"), code=str_, redirect_uri=str_, client_id=str_, code_verifier=str_, **{"client_secret?": str_}))
r("POST", A + "/oauth/revoke", "developers", "Отозвать токен (RFC 7009)", auth=False,
  content=form(token=str_, client_id=str_, **{"client_secret?": str_}))
r("GET", A + "/apps", "developers", "Мои приложения", resp=obj(items=arr(S("App"))))
r("POST", A + "/apps", "developers", "Создать приложение (секрет показывается один раз)",
  obj(name=str_, redirect_uris=arr(str_), **{"confidential?": bool_}), S("App"), 201)
r("GET", A + "/apps/{id}", "developers", "Приложение", resp=S("App"))
r("PATCH", A + "/apps/{id}", "developers", "Изменить приложение", obj(**{"name?": str_, "redirect_uris?": arr(str_)}), S("App"))
r("DELETE", A + "/apps/{id}", "developers", "Удалить приложение (все его токены отзываются)", code=204)
r("POST", A + "/apps/{id}/secret", "developers", "Новый секрет приложения", resp=obj(client_secret=str_))
r("GET", A + "/users/me/authorized-apps", "developers", "Приложения с доступом к аккаунту", resp=obj(items=arr(S("AuthorizedApp"))))
r("DELETE", A + "/users/me/authorized-apps/{id}", "developers", "Отозвать доступ приложения", code=204)
r("GET", A + "/communities/{id}/bot/tokens", "developers", "Токены бота сообщества (админ)", resp=obj(bot_user_id=nullable(int_), items=arr(S("BotToken"))))
r("POST", A + "/communities/{id}/bot/tokens", "developers", "Новый токен бота: scopes из messages, wall, photos",
  obj(**{"name?": str_}, scopes=arr(str_)), obj(id=int_, token=str_, scopes=arr(str_), bot_user_id=int_), 201)
r("DELETE", A + "/communities/{id}/bot/tokens/{tid}", "developers", "Отозвать токен бота", code=204)
for method, path in [("GET",""),("POST",""),("GET","/{project}"),("PATCH","/{project}"),("GET","/{project}/submissions"),("POST","/{project}/submissions"),("PATCH","/{project}/submissions/{submission}")]:
    r(method, A + "/programs/{kind}" + path, "developers", "Testers/Crowd: проекты, ответы и проверка владельцем", **({"body":obj()} if method in ("POST","PATCH") else {}), resp=obj())

r("GET", A + "/users/me/profile-sections", "profile", "Мои разделы профиля", resp=obj(items=arr(obj())))
r("PUT", A + "/users/me/profile-sections/{section}", "profile", "Сохранить раздел профиля с проверкой revision", body=obj(fields=obj(),items=arr(obj()),visibility=enum("only_me","friends","everyone"),revision=int_), resp=obj())
r("GET", A + "/users/{id}/profile-sections", "profile", "Видимые разделы профиля", resp=obj(items=arr(obj())))

# Community management console.
r("GET", A + "/community-invitations", "communities", "Мои приглашения в сообщества", resp=obj(items=arr(obj())))
r("POST", A + "/communities/{id}/invitation", "communities", "Принять или отклонить приглашение", body=obj(accept=bool_), resp=obj(ok=bool_))
for endpoint in ["management", "invitations", "bans", "audit", "longpoll"]:
    r("GET", A + "/communities/{id}/" + endpoint, "communities", "Управление сообществом: " + endpoint, resp=obj())
r("PUT", A + "/communities/{id}/management", "communities", "Настройки сообщений, бота и Long Poll", body=obj(messages_enabled=bool_, bot_enabled=bool_, longpoll_enabled=bool_, events=arr(str_)), resp=obj())
for endpoint in ["invitations", "bans"]:
    r("POST", A + "/communities/{id}/" + endpoint, "communities", "Приглашение или блокировка: добавить / удалить", body=obj(username=str_, remove=bool_, reason=str_), resp=obj(ok=bool_))

r("GET", A + "/communities/{id}/callback", "developers", "Callback-сервер и последние доставки",
  resp=obj(server=S("CallbackServer"), confirmation_code=str_, recent=arr({"type": "object"})))
r("PUT", A + "/communities/{id}/callback", "developers", "Задать Callback-сервер: message_new, wall_post_new, wall_reply_new, group_join, group_leave",
  obj(url=str_, events=arr(str_), **{"secret?": str_}), obj(status=str_, confirmation_code=str_, **{"secret?": str_}, next=str_))
r("POST", A + "/communities/{id}/callback/confirm", "developers", "Проверить сервер событием confirmation", resp=obj(status=str_))
r("DELETE", A + "/communities/{id}/callback", "developers", "Отключить Callback API", code=204)


# Social extensions. Fine-grained authorization is checked on every resource read.
android_session = obj(id=str_, state=enum("starting","ready","failed","stopped"), **{"view_url?":str_,"expires_at?":str_})
r("GET", A+"/app-directory/{id}/android", "developers", "Проверить подключение Android: авторизованный доступ к карточке", resp=obj(available=bool_,root_available=bool_))
r("POST", A+"/app-directory/{id}/android", "developers", "Создать приватную Android-сессию (не более одной на пользователя)", body=obj(**{"root?":bool_}), resp=android_session)
r("POST", A+"/app-directory/{id}/android/{session}", "developers", "Продлить аренду Android-сессии с повторной проверкой входа", body={"type":"object"}, resp=android_session)
r("DELETE", A+"/app-directory/{id}/android/{session}", "developers", "Завершить Android-сессию и удалить её временные данные", resp=obj(state=str_))
for method,path,summary in [
 ("GET","/app-directory","Каталог или view=owned/managed/invitations; kind/category/q"),
 ("GET","/app-directory/categories","Типы и категории приложений"),
 ("POST","/app-directory/nocode","Создать страницу без кода: name и category"),
 ("GET","/app-directory/{id}","Опубликованная карточка или предпросмотр редактора"),
 ("PUT","/app-directory/{id}","Сохранить карточку с revision; публикует только владелец"),
 ("GET","/app-directory/{id}/editors","Редакторы и приглашения: только владелец"),
 ("POST","/app-directory/{id}/editors","Пригласить username или отозвать remove=true"),
 ("POST","/app-directory/{id}/invitation","Принять accept=true или отклонить приглашение"),
 ("GET","/communities/{cid}/apps","Опубликованные плагины сообщества"),
 ("POST","/communities/{cid}/apps","Добавить app_id или убрать remove=true, администратор")
]:
    r(method,A+path,"developers",summary,body={"type":"object"} if method in ("POST","PUT") else None,resp="json",code=201 if path.endswith('/nocode') else 200)
collection_body = obj(title=str_, **{"visibility?": enum("private", "public")})
r("GET", A+"/collections", "bookmarks", "Мои коллекции", resp="json")
r("POST", A+"/collections", "bookmarks", "Создать коллекцию", collection_body, "json", 201)
r("GET", A+"/collections/{cid}", "bookmarks", "Коллекция с доступными зрителю материалами", resp="json")
r("PATCH", A+"/collections/{cid}", "bookmarks", "Название и приватность коллекции", obj(**{"title?":str_,"visibility?":enum("private","public")}), "json")
r("DELETE", A+"/collections/{cid}", "bookmarks", "Удалить свою коллекцию", code=204)
r("POST", A+"/collections/{cid}/items", "bookmarks", "Добавить материал", obj(kind=enum("post","photo","video","link"),target=str_), "json")
r("DELETE", A+"/collections/{cid}/items/{item}", "bookmarks", "Удалить материал", code=204)
channels=A+"/communities/{cid}/channels"
channel_item=obj(id=int_,title=str_,badge=str_,subscribed=bool_)
r("GET",channels,"communities","Каналы интересов и мои подписки",resp=obj(items=arr(channel_item),admin=bool_,member=bool_))
r("POST",channels,"communities","Создать канал интересов. До 30 каналов в сообществе",
  obj(title={**str_,"minLength":1,"maxLength":48},badge={**str_,"minLength":1,"maxLength":32}),obj(id=int_),201)
r("PUT",channels+"/{channel}","communities","Изменить свою подписку на канал",obj(subscribed=bool_),code=204)
r("DELETE",channels+"/{channel}","communities","Удалить канал с сохранением тем",code=204)
topics=A+"/communities/{cid}/topics"
topic_reply=obj(id=int_,author_id=int_,body=str_,created_at=dt)
topic_tag=enum("discussion","question","announcement")
topic=obj(**topic_reply["properties"],title=str_,pinned=bool_,closed=bool_,tag=topic_tag,
          channel_id=nullable(int_),solution_id=nullable(int_))
topic_filters=[{"name":"channel","in":"query","schema":str_,"description":"Номер канала или mine для моих подписок"},
               {"name":"tag","in":"query","schema":enum(*topic_tag["enum"],"unresolved","solved")},
               {"name":"q","in":"query","schema":{**str_,"maxLength":120}}]
for suffix,item in [("",topic),("/{tid}/replies",topic_reply)]:
    r("GET",topics+suffix,"communities","Темы или ответы по правам раздела",resp=obj(items=arr(item),next_offset=nullable(int_),can_write=bool_,can_moderate=bool_),parameters=[{"name":k,"in":"query","schema":int_} for k in ["offset","limit"]] + ([] if suffix else topic_filters))
r("POST",topics,"communities","Создать тему",obj(title=str_,body=str_,**{"tag?":topic_tag,"channel_id?":int_}),obj(id=int_),201)
r("POST",topics+"/{tid}/replies","communities","Ответить в открытой теме",obj(body=str_),obj(id=int_),201)
r("PUT",topics+"/{tid}","communities","Изменить закрепление и статус темы или выбрать ответ. Ноль снимает отметку ответа",{"oneOf":[{**obj(**{"pinned?":bool_,"closed?":bool_}),"minProperties":1,"additionalProperties":False},obj(solution_id=int_)]},code=204)
for wall in ["/users/{id}/posts/pin","/communities/{id}/posts/pin"]:
    r("PUT",A+wall,"posts","Закрепить доступную публикацию этой стены",obj(post_id=int_),code=204)
    r("DELETE",A+wall,"posts","Снять закрепление",code=204)
album=A+"/shared-albums"
r("GET",album,"media","Личные и доступные совместные альбомы",resp=obj(items=arr(obj(id=int_,title=str_,owner_id=int_))))
r("GET",album+"/{aid}","media","Участники, фотографии и последние действия",resp=obj(owner_id=int_,members=arr(int_),items=arr(obj(media_id=uuid,caption=str_,author_id=int_,url=str_,can_edit=bool_)),history=arr(obj(id=int_,actor_id=int_,action=str_,media_id=nullable(uuid),created_at=dt))))
r("PUT",album+"/{aid}/members/{uid}","media","Открыть участнику доступ",code=204)
r("DELETE",album+"/{aid}/members/{uid}","media","Отозвать доступ и убрать вклад участника",code=204)
r("PUT",album+"/{aid}/photos/{photo}","media","Добавить своё фото или изменить подпись",obj(caption=str_),code=204)
r("DELETE",album+"/{aid}/photos/{photo}","media","Убрать фото без удаления оригинала",code=204)
reminder=obj(minutes={"type":"integer","minimum":0,"maximum":10080})
r("GET",A+"/events/due","events","Мои актуальные напоминания до начала встреч",resp=obj(items=arr(S("Event"))))
r("GET",A+"/events/{id}/reminder","events","За сколько минут напомнить (0 — выключено)",resp=reminder)
r("PUT",A+"/events/{id}/reminder","events","Изменить личное напоминание",reminder,reminder)
r("GET",A+"/route-teams","routes","Мои маршруты и команды",resp=obj(items=arr(obj(id=uuid,title=str_))))
team=A+"/routes/{rid}/team"
team_role=enum("viewer","editor")
entry_kind=enum("proposal","report")
decision=enum("draft","approved","rejected")
r("GET",team,"routes","План и общий отчёт команды",resp=obj(role=enum("viewer","editor","owner"),members=arr(obj(user_id=int_,role=team_role)),items=arr(obj(id=int_,author_id=int_,kind=entry_kind,state=decision,body=str_,photo_id=nullable(uuid))),gpx_url=str_))
r("POST",team,"routes","Предложение или часть отчёта",obj(kind=entry_kind,body=str_,**{"photo_id?":nullable(uuid)}),obj(id=int_),201)
r("PUT",team+"/members/{uid}","routes","Назначить роль",obj(role=team_role),code=204)
r("DELETE",team+"/members/{uid}","routes","Отозвать доступ к команде",code=204)
r("PUT",team+"/entries/{entry}","routes","Решение владельца",obj(state=decision),code=204)
r("POST",A+"/communities/{cid}/answers","communities","Поиск по видимым материалам, ai=true отправляет фрагменты настроенной модели",obj(query={"type":"string","minLength":2,"maxLength":300},**{"ai?":bool_}),obj(answer=str_,metrics=obj(chunks=int_,skipped=int_,latency_ms=int_,reserved_microusd=int_,prompt_tokens=int_,completion_tokens=int_,quote_verified=bool_,**{"estimated_usd?":num}),sources=arr(obj(kind=enum("post","document","wiki","files"),url=str_,text=str_))))
section=A+"/communities/{cid}/sections/{section}"
r("GET",section,"communities","Материалы и права раздела",resp="json")
r("POST",section,"communities","Создать материал раздела",obj(title=str_,body=str_),"json")
r("PUT",section+"/permissions","communities","Права чтения и записи раздела",obj(read_role=str_,write_role=str_),"json")
r("PUT",section+"/{page}","communities","Редактировать материал с проверкой версии",obj(title=str_,body=str_,revision=int_),"json")
r("DELETE",section+"/{page}","communities","Удалить материал",code=204)
r("GET",section+"/{page}/history","communities","История редакций",resp="json")
chat=A+"/conversations/{id}"
r("GET",chat+"/topics","messages","Темы беседы",resp="json")
r("POST",chat+"/topics","messages","Создать тему",obj(title=str_),"json")
r("PATCH",chat+"/topics/{topic}","messages","Название и закрытие темы",obj(**{"title?":str_,"closed?":bool_}),"json")
r("GET",chat+"/topics/{topic}/messages","messages","Последние сообщения темы",resp="json")
r("GET",chat+"/scheduled-messages","messages","Мои отложенные сообщения",resp="json")
r("POST",chat+"/scheduled-messages","messages","Запланировать текстовое сообщение",obj(body=str_,send_at=dt,**{"topic_id?":int_}),"json",201)
r("DELETE",chat+"/scheduled-messages/{scheduled}","messages","Отменить отправку",code=204)
r("GET",A+"/videos/{vid}/experience","video","Позиция, субтитры и доступ к редактору",resp="json")
r("PUT",A+"/videos/{vid}/progress","video","Сохранить позицию",obj(position=num,watched=num),"json")
r("POST",A+"/videos/{vid}/captions/retry","video","Повтор автоматического распознавания: только владелец, до трёх попыток, общий бюджет ИИ; 409 если недоступно",obj(),obj(state=enum("queued")),202)
r("PUT",A+"/videos/{vid}/captions","video","Субтитры WebVTT владельца",obj(content=str_,**{"revision?":int_}),obj(ok=bool_,revision=int_))
r("PUT",A+"/videos/{vid}/audience","video","Аудитория видео",obj(audience=enum("everyone","friends","only_me")),"json")
r("POST",A+"/videos/{vid}/edit-media","video","Выбор обложки или обрезка в новый ролик",obj(action=enum("cover","trim"),start=num,**{"end?":num}),"json")
r("POST",A+"/videos/{vid}/retry","video","Повтор обработки сохранённого исходника",resp="json",code=202)
r("GET",A+"/video-history","video","Последние 100 просмотренных видео",resp="json")
r("DELETE",A+"/video-history","video","Очистить историю, позиции видео и данные о просмотре клипов",code=204)
r("POST",A+"/resumable-videos","video","Создать сессию загрузки до 1 ГБ",obj(name=str_,title=str_,size=int_),"json",201)
r("GET",A+"/resumable-videos/{upload}","video","Сохранённые части и SHA-256",resp="json")
r("DELETE",A+"/resumable-videos/{upload}","video","Отменить загрузку",code=204)
r("PUT",A+"/resumable-videos/{upload}/chunks/{part}","video","Загрузить часть до 512 КиБ",obj(data=b64),"json")
r("POST",A+"/resumable-videos/{upload}/complete","video","Собрать файл и отправить в обработку; auto_captions=false отключает передачу аудио провайдеру",body=obj(**{"auto_captions?":bool_}),resp="json",code=202)
r("GET",A+"/live","video","Доступные эфиры",resp="json")
r("POST",A+"/live","video","Запланировать эфир",obj(title=str_,**{"starts_at?":dt}),"json",201)
r("GET",A+"/live/{lid}","video","Эфир, чат и сигналы собственного соединения",resp="json")
r("GET",A+"/live/{lid}/preview","video","Карточка эфира: доступные метаданные, напоминание пользователя и время сервера",resp="json")
r("POST",A+"/live/{lid}/action","video","Управление эфиром, сигналами и модерацией",obj(action=enum("start","end","join","offer","answer","beat","leave","chat","moderator","delete","pin","react","remind","recording"),**{"user_id?":int_,"generation?":int_,"sdp?":str_,"body?":str_,"message_id?":int_,"video_id?":uuid}),"json")
r("GET",A+"/author-studio","posts","Статистика автора или community_id; format=csv для экспорта записей",resp="json")
r("POST",A+"/posts/{id}/view","posts","Зафиксировать уникальный просмотр",code=204)

feed_terms={"type":"array","items":{"type":"string","maxLength":64},"maxItems":100}
feed_authors={"type":"array","items":{"type":"integer","minimum":1},"maxItems":100}
feed_fields=dict(topics=feed_terms,reduced_topics=feed_terms,hidden_topics=feed_terms,hidden_words=feed_terms,hidden_authors=feed_authors)
feed_prefs=obj(**feed_fields,onboarding_done=bool_)
feed_confirmation={"type":"boolean","enum":[True]}
r("POST",A+"/feed/recommendations/reset","posts","Сбросить интересы и отметки «Не интересно», сохранив фильтры тем, слов и авторов",obj(confirm=feed_confirmation),obj(reset=feed_confirmation))
r("GET",A+"/feed/preferences","posts","Настройки ленты",resp=feed_prefs)
r("PUT",A+"/feed/preferences","posts","Заменить интересы и исключения. Пропущенные списки очищаются, кроме reduced_topics",obj(**{k+"?":v for k,v in feed_fields.items()}),feed_prefs)
# Routes introduced by the existing local feature work, previously undocumented.
for method,path,tag,summary in [

 ("GET","/post-drafts/{scope}","posts","Черновик публикации"),("PUT","/post-drafts/{scope}","posts","Сохранить версию черновика"),
 ("PUT","/conversations/{id}/messages/{mid}","messages","Редактировать сообщение"),("DELETE","/conversations/{id}/messages/{mid}","messages","Удалить сообщение"),
 ("GET","/nearby","users","Люди рядом"),("POST","/nearby","users","Обновить геопозицию"),("DELETE","/nearby","users","Удалить геопозицию"),
 ("POST","/product-events","service","События продукта"),("GET","/admin/monetization","moderation","Отчёт монетизации"),("PUT","/admin/monetization/plan","moderation","План монетизации"),
 ("GET","/tickets","service","Обращения"),("POST","/tickets","service","Создать обращение"),("GET","/tickets/{ticket}","service","Обращение"),("POST","/tickets/{ticket}","service","Ответить в обращении"),("PATCH","/tickets/{ticket}","service","Изменить обращение"),
 ("GET","/admin/tickets","moderation","Очередь обращений"),("GET","/admin/tickets/{ticket}","moderation","Обращение для поддержки"),("POST","/admin/tickets/{ticket}","moderation","Ответ поддержки"),("PATCH","/admin/tickets/{ticket}","moderation","Изменить статус обращения"),
 ("POST","/tracks/{tid}/cover","music","Загрузить обложку"),("POST","/video-messages","messages","Загрузить видеосообщение"),("GET","/video-messages/{vid}","messages","Прочитать видеосообщение")
]:
    r(method,A+path,tag,summary,body={"type":"object"} if method in ("POST","PUT","PATCH") else None,resp="json")
r("GET","/audio-covers/{file}","music","Обложка трека",resp="binary",auth=False)

schemas["Self"]["properties"]["permissions"] = arr(str_)
schemas["Self"]["properties"]["search_history_enabled"] = {**bool_,"description":"Общий веб-поиск. Включён для новых аккаунтов с миграции 0134. Отключение удаляет историю."}
history = obj(items=arr(obj(query=str_,created_at=dt)))
r("DELETE", A+"/search/history", "search", "Очистить мою историю поиска с сохранением настройки", code=204)
r("GET", A+"/search/history", "search", "Мои последние 100 запросов общего поиска за 30 дней", resp=history)
r("PUT", A+"/search/history", "search", "Включить историю общего поиска или отключить с удалением всех записей", obj(enabled=bool_), code=204)
r("POST", A+"/search/history", "search", "Сохранить отправленный запрос (2–64 символа) при включённой истории", obj(query={"type":"string","minLength":2,"maxLength":64}),code=204)
r("GET", A+"/staff/search/statistics", "moderation", "Общие итоги сохранённых поисков за 30 дней. Группы до пяти аккаунтов скрыты, значения округлены вниз до пяти", resp=obj(suppressed={"type":"boolean"},accounts_min=int_,searches_min=int_))
r("GET", A+"/staff/private/reviews/{review}/search", "moderation", "История поиска по основанию. Администратор с users.read и private.search.read, аудит до выдачи", resp=history)
grant = obj(user_id=int_, permissions=arr(str_), revision=int_)
review = obj(id=uuid, subject_id=int_, scope=enum("messages", "photos", "search", "logins", "videos", "music"), reason=str_, expires_at=dt)
r("POST", A+"/links/check", "security", "Проверить адрес по локально загруженной базе фишинга; адрес не отправляется поставщику базы", obj(url=str_), obj(status=enum("blocked","no_known_threats","unavailable"),provider=str_,checked_at=dt,**{"feed_updated_at?":dt}), auth=False)
r("GET", A+"/staff/permissions", "moderation", "Каталог локальных полномочий (access.manage)", resp="json")
r("GET", A+"/staff/users/{id}/permissions", "moderation", "Полномочия сотрудника (access.manage)", resp=grant)
r("PUT", A+"/staff/users/{id}/permissions", "moderation", "Изменить полномочия с проверкой ревизии и аудитом", obj(permissions=arr(str_),revision=int_,reason=str_),grant)
r("POST", A+"/staff/private/reviews", "moderation", "Открыть служебный просмотр на 30 минут: отдельное разрешение для каждого раздела", obj(subject_id=int_,scope=enum("messages","photos","search","logins","videos","music"),reason=str_),review,code=201)
r("DELETE", A+"/staff/private/reviews/{review}", "moderation", "Закрыть собственный служебный просмотр", code=204)
r("GET", A+"/staff/private/reviews/{review}/conversations", "moderation", "Диалоги выбранного пользователя: private.messages.read, аудит до ответа", resp="json")
r("GET", A+"/staff/private/reviews/{review}/conversations/{conversation}", "moderation", "Переписка выбранного пользователя; E2EE не расшифровывается", resp="json")
r("GET", A+"/staff/private/reviews/{review}/photos", "moderation", "Фотографии выбранного пользователя: private.photos.read, аудит до ответа", resp="json")
r("GET", A+"/staff/private/reviews/{review}/photos/{media}", "moderation", "Открыть фотографию в служебном просмотре с отдельной записью аудита", resp="binary")

def build(routes_file=None):
    paths = {}
    token_routes, bot_scopes, bot_denied = api_token_access()
    missing = set(token_routes) - {method + " " + path for method, path in R}
    if missing: raise ValueError("API allowlist absent from OpenAPI: " + repr(sorted(missing)))
    for (method, path), d in sorted(R.items(), key=lambda x: (x[0][1], x[0][0])):
        # числовые id, кроме /mod/{type}/{id}: там бывает и UUID трека или видео
        params = [{"name": n, "in": "path", "required": True,
                   "schema": int_ if (n in ("id", "userID", "uid", "tid", "oid") or (n == "sid" and "scheduled" in path)) and "/tracks/" not in path and "{type}" not in path else str_}
                  for n in re.findall(r"{(\w+)}", path)]
        op = {"tags": [d["tag"]], "summary": d["summary"], "operationId": (method.lower() + re.sub(r"[^a-zA-Z0-9]+", "_", path)).strip("_")}
        params.extend(d.get("parameters") or [])
        if params:
            op["parameters"] = params
        if not d["auth"]:
            op["security"] = []
        if path == A+"/workflow-hooks/{id}":
            op["security"] = [{"workflowKey": []}]
        if path == A+"/error-ingest":
            op["security"] = [{"errorProducer": []}]
        if d["content"]:
            op["requestBody"] = {"required": True, "content": d["content"]}
        elif d["body"] is not None:
            op["requestBody"] = {"required": True, "content": {"application/json": {"schema": d["body"]}}}
        resp = d["resp"]
        if resp in ("svg","html"):
            ok = {"description":"Документ", "content":{("image/svg+xml" if resp=="svg" else "text/html"): {"schema": str_}}}
        elif resp == "binary":
            ok = {"description": "Файл", "content": {"application/octet-stream": {"schema": {"type": "string", "format": "binary"}}}}
        elif resp == "text":
            ok = {"description": "Текст", "content": {"text/plain": {"schema": str_}}}
        elif resp == "json":
            ok = {"description": "JSON", "content": {"application/json": {"schema": {"type": "object"}}}}
        elif resp is None:
            ok = {"description": "Успешно"}
        else:
            ok = {"description": "Успешно", "content": {"application/json": {"schema": resp}}}
        op["responses"] = {str(d["code"]): ok, "default": {"description": "Ошибка", "content": {"application/json": {"schema": S("Error")}}}}
        if method=="POST" and path in (A+"/tickets", A+"/forms/submissions"):
            op["responses"]["200"] = {**ok, "description":"Повтор принятого обращения с тем же ключом"}
        if path == A+"/music/imports/restore":
            op["description"] = "Full user session and current consents required. Scoped API tokens are denied. Only a unique, non-removed track uploaded by the caller with the exact source SHA-256 can be bound. No music file is uploaded. Existing conflicting or removed receipts return 409; foreign matches return missing."
            op["requestBody"]["content"]["application/json"]["example"] = {"key":"vk:12_34","source_sha256":"a"*64,"title":"Song","artist":"Artist"}
            op["responses"]["200"]["content"]["application/json"]["example"] = {"key":"vk:12_34","state":"missing"}
            for status, description in {"400":"Invalid JSON", "401":"Authentication required", "403":"API token or account is not permitted", "409":"import_conflict: key already belongs to different or removed content", "422":"validation_failed: invalid key, SHA-256 or empty title/artist", "428":"Current consents required", "429":"Request rate limit"}.items():
                op["responses"][status] = {"description":description,"content":{"application/json":{"schema":S("Error")}}}
        if path == A+"/connections/events":
            op["responses"]["200"] = {"description": "Поток событий; соединение остаётся открытым",
                "content": {"text/event-stream": {"schema": str_}}}
        if path == A+"/auth/oidc/{provider}/{action}":
            op["description"] = "Браузерный вход: action=start или callback. Состояние и PKCE проверяются сервером; cookie транзакции обязательна для callback."
            for status in ("302", "303"):
                op["responses"][status] = {"description": "Переход к провайдеру или обратно в приложение",
                    "headers": {"Location": {"schema": str_, "description": "Адрес перехода"}}}
        if path == A+"/call-rooms/{rid}/recordings/{recording}" and method == "POST":
            op["responses"]["200"] = {"description": "Повторная загрузка уже сохранённой записи", "content": {"application/json": {"schema": obj(id=uuid)}}}
        if path == "/video/live/{lid}/recording":
            op["responses"]["200"]["content"] = {"video/mp4": {"schema": {"type":"string","format":"binary"}}}
        if path.startswith("/mini-app-"):
            op["description"] = "Доступ по подписанному билету либо временной ссылке. Отсутствие Bearer в описании не означает неограниченный доступ."
            op["responses"]["302"] = {"description":"Переход к входному файлу приложения", "headers":{"Location":{"schema":str_}}}
        if path == A+"/app-directory/{id}/content":
            op["responses"]["302"] = {"description":"Переход к размещённому приложению", "headers":{"Location":{"schema":str_}}}
        if d.get("description"):
            op["description"] = d["description"]
        for status, description in d.get("errors", {}).items():
            op["responses"][str(status)] = {"description": description, "content": {"application/json": {"schema": S("Error")}}}
        if d.get("request_example") is not None:
            op["requestBody"]["content"]["application/json"]["example"] = d["request_example"]
        if d.get("response_example") is not None:
            ok["content"]["application/json"]["example"] = d["response_example"]
        if path.endswith("/localization/{locale}") and not d["auth"]:
            op["responses"]["304"] = {"description": "Версия из If-None-Match актуальна; тело отсутствует"}
        route = method + " " + path
        scope = token_routes.get(route)
        op["x-api-token"] = {"allowed": scope is not None}
        if scope:
            bot_allowed = scope in bot_scopes and route not in bot_denied
            op["x-api-token"].update(scope=scope, bot_allowed=bot_allowed)
            op["security"] = [{"bearer": []}, {"oauth": [scope]}]
            note = f"API-токен: нужен scope {scope}. Проверки владельца, приватности и роли сохраняются. "
            note += "Боту маршрут доступен с дополнительными ограничениями бота." if bot_allowed else "Ботам сообщества маршрут недоступен."
            op["description"] = (op.get("description", "") + "\n\n" + note).strip()
            for status, description in {"401":"invalid_token: токен истёк, отозван или неизвестен", "403":"insufficient_scope, not_available, banned, bot_disabled либо запрет обработчика", "429":"rate_limited: ограничение частоты токена"}.items():
                op["responses"].setdefault(status, {"description":description,"content":{"application/json":{"schema":S("Error")}}})
        elif d["auth"]:
            op["description"] = (op.get("description", "") + "\n\nScoped API-токены приложений и ботов не допускаются; нужен пользовательский сеанс с правами этой операции.").strip()
        paths.setdefault(path, {})[method.lower()] = op
    return {
        "openapi": "3.0.3",
        "info": {"title": "Socialnet API", "version": "5.0",
                 "description": "Социальная сеть SocialNet. Авторизация: `Authorization: Bearer <access_token>` "
                                "из /auth/login; refresh-токен — в HttpOnly-cookie. Ошибки — схема Error."},
        "servers": [{"url": "/"}],
        "tags": [{"name": n, "description": d} for n, d in [
            ("auth", "Вход, регистрация, пароль, 2FA, сеансы"), ("users", "Профиль, приватность, статус"),
            ("friends", "Друзья и блокировки"), ("posts", "Посты, лента, комментарии"),
            ("messages", "Личные сообщения и WebSocket"), ("notifications", "Уведомления и push"),
            ("media", "Фото"), ("documents", "Документы"), ("routes", "Маршруты GPX"), ("bookmarks", "Закладки"), ("music", "Музыка и плейлисты"), ("video", "Видео"),
            ("stories", "Истории"), ("events", "Мероприятия"), ("communities", "Сообщества"), ("wallet", "Монеты, подарки"), ("search", "Поиск"),
            ("developers", "OAuth-приложения, боты сообществ, Callback API"),
            ("moderation", "Жалобы, модерация, администрирование"), ("service", "Служебное")]],
        "security": [{"bearer": []}],
        "components": {"securitySchemes": {
                           "workflowKey": {"type": "http", "scheme": "bearer", "description": "Одноразово показанный ключ конкретного сценария; не пользовательский JWT"},
                           "errorProducer": {"type": "http", "scheme": "bearer", "description": "Серверный ключ product.hex64; отдельный для каждого продукта, не передаётся браузеру или APK"},
                           "bearer": {"type": "http", "scheme": "bearer",
                                      "description": "JWT из /auth/login или токен приложения/бота snt_…"},
                           "oauth": {"type": "oauth2", "flows": {"authorizationCode": {
                               "authorizationUrl": "/oauth/authorize", "tokenUrl": "/api/v1/oauth/token",
                               "scopes": {k: v for k, v in SCOPES.items()}}}}},
                       "schemas": schemas},
        "paths": paths,
    }



r("POST", A + "/admin/alerts/clear", "moderation", "Очистить список тревог", code=204)
r("POST", A + "/admin/users/{id}/security-events/clear", "moderation", "Очистить журнал безопасности пользователя", code=204)

r("GET", A + "/mod/alerts", "moderation", "Тревоги", resp=lst(alert))
r("POST", A + "/mod/alerts/clear", "moderation", "Очистить тревоги", code=204)
r("POST", A + "/mod/alerts/{id}/ack", "moderation", "Разобрать тревогу", code=204)
r("GET", A + "/mod/users/{id}/security-events", "moderation", "Журнал безопасности пользователя")
r("POST", A + "/mod/users/{id}/security-events/clear", "moderation", "Очистить журнал", code=204)
r("POST", A + "/wallet/history/clear", "wallet", "Очистить видимую историю кошелька", code=204)
r("GET", A+"/admin/android-runtime", "moderation", "KVM capabilities and Android runtime settings (admin)")
r("PUT", A+"/admin/android-runtime", "moderation", "Configure Android runtime and guest root for all users",body=obj(enabled=bool_,root_enabled=bool_),code=204)

# Identity, calls and hosted applications added since the original API inventory.
# Explicit entries keep route coverage meaningful: do not generate undocumented
# routes from the router merely to make TestOpenAPICoversRoutes pass.
r("GET", A+"/auth/providers", "auth", "Доступные способы входа", resp="json", auth=False)
r("GET", A+"/auth/oidc/{provider}/{action}", "auth", "Начало входа или callback OIDC", code=302, auth=False)
r("POST", A+"/auth/oidc/{provider}/backchannel", "auth", "Проверенный OIDC logout_token провайдера", auth=False,
  content={"application/x-www-form-urlencoded": {"schema": obj(logout_token=str_)}})
r("POST", A+"/auth/oidc/logout", "auth", "Завершить сеанс и получить адрес выхода Mango ID", resp=obj(url=str_))
r("POST", A+"/auth/oidc/{provider}/link", "auth", "Привязать провайдера с подтверждением пароля и 2FA",
  body=obj(password=str_, **{"code?": str_, "backup_code?": str_}), resp=obj(url=str_))
r("POST", A+"/auth/mobile/exchange", "auth", "Обменять одноразовый мобильный код с PKCE",
  body=obj(code=str_, verifier=str_), resp=S("Auth"), auth=False)
r("GET", A+"/users/me/security-methods", "auth", "Способы защиты текущего аккаунта",
  resp=obj(local_password=bool_, mango_linked=bool_, mango_security_url=str_))
r("GET", A+"/connections/events", "messages", "Поток событий подключённого приложения (SSE)")
r("DELETE", A+"/notifications", "notifications", "Очистить свои уведомления", code=204)
r("GET", A+"/call-rooms", "messages", "Доступные комнаты звонков", resp="json")
r("POST", A+"/call-rooms", "messages", "Создать комнату для своей беседы",
  body=obj(conversation_id=int_, **{"title?": str_}), resp=obj(id=uuid, conversation_id=int_), code=201)
r("GET", A+"/call-rooms/{rid}", "messages", "Состояние комнаты для участника", resp="json")
r("POST", A+"/call-rooms/{rid}/action", "messages", "Действие участника комнаты",
  body=obj(action=str_, client=uuid, **{k+"?": v for k,v in {
      "target":int_,"zone":int_,"text":str_,"description":str_,"value":bool_,"mic":bool_,"camera":bool_,
      "viewer":bool_,"record_consent":bool_,"broadcast_consent":bool_,"to":str_,"type":str_,
      "sdp":str_,"key":str_,"video":uuid,"position":num}.items()}), resp="json")
r("GET", A+"/call-rooms/{rid}/recordings", "messages", "Записи комнаты, доступные участнику", resp="json")
r("GET", A+"/call-rooms/{rid}/recordings/{recording}", "messages", "Получить запись комнаты", resp="binary")
r("POST", A+"/call-rooms/{rid}/recordings/{recording}", "messages", "Сохранить запись WebM или MP4 (организатор)",
  code=201, resp=obj(id=uuid), content={"multipart/form-data":{"schema":obj(file={"type":"string","format":"binary"})}})
r("POST", A+"/live/{lid}/media", "video", "Обмен SDP для трансляции", body=obj(sdp=str_), resp=obj(sdp=str_))
r("DELETE", A+"/live/{lid}/media", "video", "Завершить медиасессию трансляции", resp=obj(ok=bool_))
r("GET", A+"/live/{lid}/recordings", "video", "Список доступных записей трансляции", resp="json")
r("GET", "/video/live/{lid}/recording", "video", "Видеозапись трансляции", resp="binary")
r("GET", A+"/artist/me", "music", "Кабинет текущего исполнителя", resp="json")
r("PUT", A+"/artist/me", "music", "Изменить профиль исполнителя", body=obj(name=str_,bio=str_), resp="json")
r("POST", A+"/users/me/screen-minute", "profile", "Добровольная статистика открытого экрана. Одна отметка в минуту", body=obj(section=str_,platform=str_,model=str_,os=str_,version=str_),code=204)
r("GET", A+"/users/me/statistics/audience", "profile", "Публичные группы читателей и зрителей от 10 человек",resp=obj(groups=arr(obj(kind=str_,label=str_,count=int_))),parameters=[{"in":"query","required":True,"name":q,"schema":str_} for q in ("start","end","kind")])
r("GET", A+"/admin/audience", "moderation", "Сводная статистика пользователей за 7, 30 или 90 дней", resp="json",parameters=[{"in":"query","name":"days","schema":{"type":"integer","enum":[7,30,90]}}])
r("GET", A+"/admin/users/{id}/audience", "moderation", "Данные профиля, активность, устройства и доступный журнал",resp="json")
r("POST", A+"/music/recognize", "music", "Поиск музыки по аудиоотпечатку",body=obj(fingerprint=str_),resp=obj(track=nullable({"type":"object"}),indexed=int_))
r("GET", A+"/music/stats", "music", "Личная статистика прослушиваний за период", resp=obj(period=str_,year=int_,days=int_,tracks=int_,artists=int_,top_tracks=arr({"type":"object"}),top_artists=arr({"type":"object"}),months=arr(obj(month=str_,days=int_,tracks=int_)),years=arr(int_)),parameters=[{"name":"period","in":"query","schema":{"type":"string","enum":["30","90","all","year"]}},{"name":"year","in":"query","schema":int_}])
r("GET", A+"/music/listen", "music", "Сохранённая очередь и друзья в эфире",resp=obj(state=nullable({"type":"object"}),friends=arr(obj(id=int_,name=str_))))
r("GET", A+"/music/listen/{id}", "music", "Совместное прослушивание или музыкальный статус профиля",resp={"oneOf":[obj(track={"type":"object"},position_ms=int_,playing=bool_),obj(status=nullable({"type":"object"}))]},parameters=[{"name":"status","in":"query","schema":enum("1")}])
r("PUT", A+"/music/listen", "music", "Сохранить очередь и режим совместного прослушивания",body=obj(ids={**arr({"type":"string","format":"uuid"}),"minItems":1,"maxItems":200},index=int_,position_ms=int_,playing=bool_,sharing=bool_,**{"profile_status?":bool_,"revision?":str_, "poll?":arr(uuid)}),resp=obj(revision=str_))
r("DELETE", A+"/music/listen", "music", "Удалить сохранённую очередь и прекратить передачу",code=204)
r("GET", A+"/music/year", "music", "Личные итоги за календарный год UTC. Один трек учитывается раз в день.", resp=obj(year=int_,days=int_,tracks=int_,top_tracks=arr(obj(id=str_,title=str_,artist=str_,days=int_)),top_artists=arr(obj(artist=str_,days=int_))))
r("GET", A+"/music/catalog", "music", "Каталог доступной музыки", resp="json")
r("GET", A+"/music/artist", "music", "Треки по полному имени исполнителя без учёта регистра и внешних пробелов; 50 записей на страницу, новые загрузки первыми",
  resp=obj(name=str_, items=arr(S("Track")), next_offset=nullable(int_)),
  parameters=[{"name":"name", "in":"query", "required":True, "schema":{"type":"string", "minLength":1, "maxLength":256}},
              {"name":"offset", "in":"query", "required":False, "schema":{"type":"integer", "minimum":0, "maximum":100000, "default":0}}])
r("POST", A+"/tracks/{tid}/listen", "music", "Зафиксировать прослушивание доступного трека", code=204)
r("GET", A+"/stories/preferences", "stories", "Аудитория историй", resp=obj(audience=str_))
r("PUT", A+"/stories/preferences", "stories", "Изменить аудиторию историй", body=obj(audience=str_), resp=obj(audience=str_))
r("POST", A+"/videos/{vid}/summary", "video", "Краткое содержание видео по субтитрам", resp=obj(text=str_,source=str_))
r("GET", A+"/app-directory/hosting-limits", "developers", "Лимиты размещения мини-приложений", resp=obj(max_bytes=int_,max_files=int_))
hosted_code = obj(html=str_,css=str_,js=str_, **{"entry?":str_,"files?":arr(obj(name=str_,content=str_))})
r("POST", A+"/app-directory/hosted", "developers", "Создать размещаемое мини-приложение",
  body=obj(name=str_,category=str_,kind=str_,hosted_code=hosted_code), resp=obj(id=int_), code=201)
r("GET", A+"/app-directory/{id}/content", "developers", "Содержимое мини-приложения или переход к запуску", resp="json")
r("POST", A+"/app-directory/{id}/launch", "developers", "Получить ограниченную ссылку запуска", resp=obj(url=str_))
r("GET", A+"/app-directory/{id}/previews", "developers", "Список предварительных просмотров", resp="json")
r("POST", A+"/app-directory/{id}/previews", "developers", "Создать временный предварительный просмотр",
  body=obj(**{"code?":hosted_code}), resp="json", code=201)
r("DELETE", A+"/app-directory/{id}/previews/{preview}", "developers", "Отозвать предварительный просмотр", code=204)
for path,summary in [
    ("/mini-app-content/{id}","Страница запуска по билету"),
    ("/mini-app-files/{id}/{ticket}","Файлы приложения по билету; путь файла следует после ticket"),
    ("/mini-app-preview/{token}","Страница по временной ссылке просмотра"),
    ("/mini-app-preview/{token}/content","Содержимое временного просмотра"),
    ("/mini-app-preview/{token}/files","Файлы просмотра; путь файла следует после files")]:
    r("GET",path,"developers",summary,auth=False,resp="binary")
for path,summary in [
    ("/admin/live/health","Проверка инфраструктуры трансляций"),
    ("/admin/media-analytics","Статистика медиа"),
    ("/admin/security-events","Журнал безопасности"),
    ("/mod/reports/{id}/conversation","Сообщения, доступные модератору по жалобе")]:
    r("GET",A+path,"moderation",summary,resp="json")
for path,summary in [("/admin/security-events/clear","Очистить видимый журнал безопасности"),
                     ("/admin/audit/clear","Очистить видимый журнал действий")]:
    r("POST",A+path,"moderation",summary,code=204)
r("POST",A+"/admin/ai/test","moderation","Проверить настроенное подключение ИИ (возможен расход)",body=obj(kind=enum("text")),resp="json")
maps=obj(osm_enabled=bool_,twogis_enabled=bool_,twogis_key=str_,yandex_enabled=bool_,yandex_key=str_,default_provider=enum("osm","2gis","yandex"))
r("GET",A+"/admin/maps","moderation","Настройки карт",resp=maps)
r("PUT",A+"/admin/maps","moderation","Сохранить настройки карт",body=maps,resp=maps)
r("POST",A+"/admin/maps/check","moderation","Проверить переданные настройки карт",body=maps,resp="json")

# Discovery services: field contracts and examples in docs/DISCOVERY_SERVICES.md.
r("GET", A+"/dating", "discovery", "Подбор анкет и списки симпатий", resp="json")
r("GET", A+"/dating/me", "discovery", "Своя анкета", resp="json")
r("PUT", A+"/dating/me", "discovery", "Сохранить анкету 18+", body={"type":"object"}, code=204)
r("POST", A+"/dating/{id}/like", "discovery", "Симпатия, суперлайк или пропуск", body={"type":"object"}, code=204)
r("POST", A+"/dating/boost", "discovery", "Бесплатное продвижение раз в сутки", body={"type":"object"}, code=204)
r("GET", A+"/market", "discovery", "Каталог товаров", resp="json")
r("POST", A+"/market/products", "discovery", "Создать товар", body={"type":"object"}, code=201)
r("PUT", A+"/market/products/{id}", "discovery", "Изменить свой товар", body={"type":"object"}, code=204)
r("GET", A+"/market/cart", "discovery", "Своя корзина", resp="json")
r("PUT", A+"/market/cart", "discovery", "Изменить количество товара", body={"type":"object"}, code=204)
r("GET", A+"/market/orders", "discovery", "Свои покупки и продажи", resp="json")
r("POST", A+"/market/orders", "discovery", "Оплатить корзину монетами с резервированием",
  body={"type":"object","description":"Как и в предыдущих версиях, сервер требует request_key и expected_total. Для сверки состава добавьте expected_items.","properties":{
      "request_key":{"type":"string","minLength":8,"maxLength":64},
      "expected_total":{"type":"integer","minimum":1},
      "expected_items":{"type":"array","minItems":1,"maxItems":50,
        "description":"Подтверждённые позиции в порядке ID товара. При изменении корзины сервер возвращает 409.",
        "items":{"type":"object","additionalProperties":False,"required":["id","seller_id","title","price","quantity"],
                 "properties":{"id":int_,"seller_id":int_,"title":str_,"price":{"type":"integer","minimum":1,"maximum":1000000},
                               "quantity":{"type":"integer","minimum":1,"maximum":99}}}}
  }},code=201)
r("POST", A+"/market/orders/{id}/status", "discovery", "Перевести заказ на следующий этап", body={"type":"object"}, code=204)
r("GET", A+"/loyalty", "discovery", "Баллы и история кешбэка", resp="json")
r("POST", A+"/loyalty/redeem", "discovery", "Обменять 50 баллов на продвижение", body={"type":"object"}, code=204)
r("GET", A+"/spoken", "discovery", "Каталог подкастов и аудиокниг", resp="json")
r("GET", A+"/spoken/uploads", "discovery", "Собственные записи для эпизодов", resp="json")
r("POST", A+"/spoken", "discovery", "Создать серию", body={"type":"object"}, code=201)
r("GET", A+"/spoken/{id}", "discovery", "Серия и эпизоды", resp="json")
r("PUT", A+"/spoken/{id}", "discovery", "Изменить свою серию", body={"type":"object"}, code=204)
r("POST", A+"/spoken/{id}/episodes", "discovery", "Добавить свою аудиозапись", body={"type":"object"}, code=201)
r("POST", A+"/spoken/{id}/subscribe", "discovery", "Управление подпиской", body={"type":"object"}, code=204)
r("PUT", A+"/spoken/episodes/{id}/progress", "discovery", "Сохранить позицию прослушивания", body={"type":"object"}, code=204)
r("GET", A+"/games/rankings", "discovery", "Игры и личные рекорды", resp="json")
r("GET", A+"/games/{id}/ranking", "discovery", "Рейтинг и достижения", resp="json")
r("POST", A+"/games/{id}/achievements", "discovery", "Создать достижение (владелец игры)", body={"type":"object"}, code=201)
r("POST", A+"/games/{id}/scores", "discovery", "Подтвердить рекорд (владелец игры)", body={"type":"object"}, code=204)

# Existing services also exposed by the current router.
r("GET", A+"/account-labels", "users", "Официальные метки аккаунтов; ids — до 100 ID через запятую",
  resp=obj(items=arr(obj(id=int_, kind=enum("", "team", "service"), is_bot=bool_, verified=bool_))))
r("PUT", A+"/admin/users/{id}/account-label", "moderation", "Установить или снять метку аккаунта (кроме системных отправителей)",
  body=obj(kind=enum("", "team", "service")), code=204)
message_emoji=enum("👍","❤️","😂","😮","😢","🔥","💩")
r("GET", A+"/conversations/{id}/reactions", "messages", "Реакции участников на доступные сообщения беседы", resp=obj(items=arr(obj(message_id=int_, user_id=int_, name=str_, emoji=message_emoji))), parameters=[{"in":"query","name":"ids","required":True,"schema":{"type":"array","minItems":1,"maxItems":100,"items":{"type":"integer","minimum":1}},"style":"form","explode":False}])
r("PUT", A+"/conversations/{id}/messages/{mid}/reaction", "messages", "Установить или заменить собственную реакцию", body={**obj(emoji=message_emoji),"required":["emoji"]},code=204)
r("DELETE", A+"/conversations/{id}/messages/{mid}/reaction", "messages", "Снять собственную реакцию",code=204)
r("GET", A+"/conversations/{id}/important", "messages", "Личные важные сообщения: ID доступных неудалённых сообщений текущего пользователя", resp=obj(message_ids=arr(int_)))
r("PUT", A+"/conversations/{id}/messages/{mid}/important", "messages", "Отметить сообщение как важное для текущего пользователя; повтор идемпотентен", code=204)
r("DELETE", A+"/conversations/{id}/messages/{mid}/important", "messages", "Убрать личную отметку; повтор идемпотентен", code=204)
r("GET", A+"/messages/important","messages","Личные отметки по всем доступным беседам, от новых к старым",resp=lst({"allOf":[S("Message"),obj(conversation_title=str_)]}),parameters=[{"in":"query","name":k,"schema":v} for k,v in [("q",{"type":"string","maxLength":200}),("conversation_id",int_),("limit",int_),("before",int_)]])
r("GET", A+"/messages/search", "messages", "Поиск по доступной переписке: q (2–200 символов), conversation_id, limit, before", resp="json")
r("GET", A+"/forms", "discovery", "Свои заявки, их состояние и доступность приёма", resp="json")
vk_lead = obj(lead_id=int_,form_id=int_, **{"group_id?":int_, "answers?":arr(obj(**{"key?":str_,"question?":str_,"answer?":str_}))})
r("POST", A+"/integrations/vk/callback","discovery","Подтверждение сервера и приём заявок разрешённых форм VK",
  body=obj(type=enum("confirmation","lead_forms_new"), group_id=int_, secret=str_, **{"event_id?":str_, "object?":vk_lead}),resp="text",auth=False)
r("POST", A+"/forms/submissions", "discovery", "Отправить заявку; повтор с тем же id возвращает 200",
  body=obj(id=uuid, title=str_, text=str_, consent=bool_, **{"context?":obj(build=str_, **{"article?":str_,"link?":str_}),"files?": arr(obj(name=str_, data={"type":"string", "format":"byte"}))}),
  resp=obj(id=uuid), code=202)
r("GET", A+"/forms/submissions/{id}", "discovery", "Прочитать заявку и ответ")
r("PUT", A+"/forms/submissions/{id}/answer", "discovery", "Ответить на полученную заявку", body={"type":"object","required":["answer"],"properties":{"answer":{"type":"string","minLength":1,"maxLength":4000}}})
r("POST", A+"/forms/submissions/{id}/retry", "discovery", "Повторить свою незавершённую заявку", code=204)
arcade_data = obj(v=int_, stats={"type":"object"}, settings={"type":"object"})
r("GET", A+"/arcade/saves/{game}", "discovery", "Сохранение игры; до первого сохранения data=null и revision=0", resp="json")
r("PUT", A+"/arcade/saves/{game}", "discovery", "Сохранить игру с проверкой ревизии; data.v=1",
  body=obj(revision=int_, data=arcade_data), resp=obj(revision=int_))
r("POST", A+"/arcade/runs", "discovery", "Начать рейтинговую партию",
  body=obj(mode=enum("classic", "sprint")), resp=obj(id=uuid, seed=int_, mode=str_, rules=int_), code=201)
r("POST", A+"/arcade/runs/{id}", "discovery", "Проверить запись рейтинговой партии",
  body=obj(events=arr({"type":"object"}), ticks=int_), resp=obj(score=int_, verified=bool_))
r("GET", A+"/arcade/ranking", "discovery", "Рейтинг: обязательный mode=classic или sprint", resp="json")


# Social navigation and account-scoped discovery.
r("GET", A+"/video-feed", "discovery", "Общая видеолента: mode=all|subscriptions|saved|recommended (персональный порядок внутри страницы); q, topic, author, before, limit", resp="json")
r("GET", A+"/discover/communities", "discovery", "Рекомендации открытых сообществ по интересам", resp="json")
r("GET", A+"/videos/{vid}/saved", "discovery", "Состояние сохранения доступного видео", resp="json")
r("PUT", A+"/videos/{vid}/saved", "discovery", "Добавить видео в Смотреть позже", body={"type":"object"}, code=204)
r("DELETE", A+"/videos/{vid}/saved", "discovery", "Убрать собственное сохранённое видео", code=204)
r("DELETE", A+"/notifications/{id}", "discovery", "Убрать только своё уведомление", code=204)
r("POST", A+"/notifications/{id}/mute", "discovery", "Отключить будущие уведомления этого типа", code=204)
r("GET", A+"/users/me/verification", "discovery", "Своя заявка на верификацию", resp="json")
r("PUT", A+"/users/me/verification", "discovery", "Подать заявку: category, evidence_url, statement", body={"type":"object"}, code=204)
r("GET", A+"/admin/verifications", "discovery", "Заявки на верификацию: status, before, limit; только администратор", resp="json")
r("PUT", A+"/admin/verifications/{id}", "discovery", "Решение по чужой заявке: status и reason", body={"type":"object"}, code=204)
r("PUT", A+"/communities/{id}/appearance", "discovery", "Аватар или обложка: kind и media_id; администратор сообщества", body={"type":"object"}, code=204)
r("GET", A+"/music/preferences", "discovery", "Личные жанры, скрытые треки, история прослушиваний и подписки", resp="json")
r("PUT", A+"/music/preferences/{id}", "discovery", "Жанр или исключение из рекомендаций: genre, hidden", body={"type":"object"}, code=204)
r("GET", A+"/music/artist/subscription", "discovery", "Состояние подписки по полному имени исполнителя name", resp="json")
r("PUT", A+"/music/artist/subscription", "discovery", "Подписаться на исполнителя name", body={"type":"object"}, code=204)
r("DELETE", A+"/music/artist/subscription", "discovery", "Отписаться от исполнителя name", code=204)

r("GET", A+"/friends/suggestions", "users", "Общие знакомства только по публичным спискам друзей", resp="json")
android_apk = obj(packageName=enum("com.socialnet.mobile"), versionName=str_, versionCode=int_,
                  minSdk=int_, channel=enum("release", "debug"), signer=str_, size=int_,
                  sha256=str_, notes=str_, **{"url?":str_, "updatedAt?":str_})
android_rollout = obj(percent=int_,revision=int_,paused=bool_,reports=int_,crashes=int_)
r("GET", A+"/admin/android-releases/{channel}", "moderation", "Выпуск, черновик и локальная раздача APK. Требуется releases.manage", resp=obj(current=nullable(android_apk),draft=nullable(android_apk),ecosystem=bool_,rollout=nullable(android_rollout)))
r("POST", A+"/admin/android-releases/{channel}/publish", "moderation", "Опубликовать APK или удалить черновик. Доля по умолчанию 100%", body=obj(sha256=str_, **{"notes?":str_, "discard?":bool_, "percent?":int_}), resp=obj(release=android_apk,published=bool_))
r("PUT", A+"/admin/android-releases/{channel}/rollout", "moderation", "Доля раздачи APK (0–100). После автоостановки необходимо resume=true для нового периода наблюдения.", body=obj(sha256=str_,revision=int_,percent=int_,**{"resume?":bool_}), code=204)
r("POST", A+"/admin/android-releases/{channel}/draft", "moderation", "Загрузить подписанный APK в черновик. Проверяются ClamAV, пакет, канал, подпись и версия", code=201, content=upload_form(), resp=android_apk)
r("GET", A+"/admin/communication-limits", "moderation", "Лимиты звонков и эфиров", resp="json")
r("PUT", A+"/admin/communication-limits", "moderation", "Сохранить лимиты: call_speakers 2–32, call_viewers и peer_live_viewers 1–128, server_live_viewers 0–100000", body={"type":"object"}, resp="json")


# Support/Bug Tracker and reviewed interface translations: exact contracts.
ticket_status=enum("open","triaged","in_progress","waiting","resolved","closed")
ticket_kind=enum("support","bug","appeal")
ticket_priority=enum("low","normal","high","critical")
short_text={"type":"string","minLength":1,"maxLength":200}
long_text={"type":"string","minLength":1,"maxLength":5000}
schemas["SupportTicket"]=obj(id=int_,owner_id=int_,subject=short_text,status=ticket_status,kind=ticket_kind,priority=ticket_priority,assignee_id=nullable(int_),revision=int_,created_at=dt,updated_at=dt)
schemas["SupportReply"]=obj(id=int_,author_id=int_,staff=bool_,internal=bool_,body=long_text,created_at=dt)
schemas["SupportThread"]=obj(ticket=S("SupportTicket"),items=arr(S("SupportReply")),next_cursor=int_,permissions=obj(reply=bool_,assign=bool_,internal=bool_))
def contract(method,path,description,errors=None,request=None,response=None):
    d=R[(method,A+path)];d.update(description=description,errors=errors or {400:"Неверный JSON или параметры",401:"Нет активного сеанса",403:"Недостаточно полномочий",404:"Объект не существует или недоступен",422:"Ошибка проверки полей",428:"Нужно принять текущие условия",429:"Превышен лимит запросов"})
    if request is not None:d["request_example"]=request
    if response is not None:d["response_example"]=response

def qparam(name,schema,description):return {"name":name,"in":"query","schema":schema,"description":description}
for prefix,staff in [("/tickets",False),("/admin/tickets",True)]:
    access="Сеанс пользователя; API-токены приложений не допускаются. " + ("Нужно локальное полномочие support.read. " if staff else "Доступны только собственные обращения; чужие возвращают 404. ")
    r("GET",A+prefix,"service","Очередь обращений" if staff else "Мои обращения",resp=obj(items=arr(S("SupportTicket")),next_cursor=int_),parameters=[qparam("before",int_,"id последней записи; 0 — начало"),qparam("status",ticket_status,"Фильтр статуса"),qparam("kind",ticket_kind,"Тип обращения"),qparam("priority",ticket_priority,"Приоритет"),qparam("assignee_id",int_,"ID ответственного; 0 — не назначен"),qparam("q",{"type":"string","maxLength":200},"Номер, тема или доступный текст")])
    contract("GET",prefix,access+"До 50 записей, по убыванию id. next_cursor=0 означает конец. Закрытые комментарии участвуют в поиске только с support.internal.")
    path=prefix+"/{ticket}"
    r("GET",A+path,"service","Переписка обращения",resp=S("SupportThread"),parameters=[qparam("after",int_,"id последнего ответа; 0 — начало")])
    contract("GET",path,access+"До 100 ответов по возрастанию id; next_cursor=0 — конец. Закрытые комментарии доступны только сотрудникам с support.internal.")
    r("POST",A+path,"service","Ответить в обращении",body=obj(message=long_text,**{"internal?":bool_}),code=204)
    contract("POST",path,access+("Нужно support.reply; internal=true дополнительно требует support.internal. " if staff else "internal=true запрещено. ")+"В resolved/closed ответ запрещён: 409 closed. Уведомление и ответ сохраняются атомарно.",request={"message":"Исправление проверено, спасибо.","internal":False})
    R[("POST",A+path)]["errors"][409]="closed: сначала откройте обращение снова"
    r("PATCH",A+path,"service","Изменить обращение",body=obj(**{"status?":ticket_status,"priority?":ticket_priority,"assignee_id?":int_,"revision?":int_}),code=204)
    contract("PATCH",path,access+("Для статуса нужно support.reply; для приоритета и назначения — support.assign. Ответственный должен иметь support.read и support.reply; assignee_id=0 снимает назначение. " if staff else "Автор может только закрыть (closed) или открыть (open) своё обращение. ")+"Нужно хотя бы одно изменение. Передавайте revision из GET для защиты от перезаписи; без неё сохраняется совместимость со старыми клиентами.",request={"status":"closed","revision":3})
    R[("PATCH",A+path)]["errors"][409]="version_conflict: обновите карточку и повторите изменение"
r("POST",A+"/tickets","service","Создать обращение или сообщение об ошибке",body=obj(subject=short_text,message=long_text,**{"kind?":ticket_kind,"request_id?":uuid,"context?":obj(build=str_,**{"article?":str_,"link?":str_})}),resp=obj(id=int_),code=201)
contract("POST","/tickets","Только пользовательский сеанс. kind по умолчанию support; bug включает обращение в Bug Tracker. Пробельные тема/сообщение запрещены.",request={"kind":"bug","subject":"Не открывается фото","message":"Открываю профиль и нажимаю на фотографию. Ожидаю просмотрщик, вижу ошибку."},response={"id":42})
r("GET",A+"/admin/tickets/assignees","service","Сотрудники, которым можно назначить обращение",resp=obj(items=arr(obj(id=int_,username=str_,first_name=str_,last_name=str_)),more=bool_))
contract("GET","/admin/tickets/assignees","Только сеанс с support.assign. До 200 неблокированных несистемных аккаунтов с support.read и support.reply; more=true означает, что список усечён.")
schemas["Translation"]=obj(key=str_,source=str_,value=str_,revision=int_,reviewed_revision=int_,published_revision=int_,published_value=str_,updated_at=nullable(dt))
r("GET",A+"/localization/{locale}","service","Опубликованные строки интерфейса",resp=obj(locale=enum("ru","en"),version=str_,strings={"type":"object","additionalProperties":str_}),auth=False,parameters=[{"name":"If-None-Match","in":"header","schema":str_,"description":"ETag предыдущего ответа"}])
contract("GET","/localization/{locale}","Без входа. Поддержаны ru и en. Только подключённые к словарю ключи; неопубликованные изменения не возвращаются. version — SHA-256 содержимого; ETag и Cache-Control: public,max-age=60.",errors={404:"Неподдерживаемый язык",429:"Превышен лимит запросов"})
r("GET",A+"/admin/localization/{locale}","moderation","Черновики, проверка и опубликованные переводы",resp=obj(locale=enum("ru","en"),items=arr(S("Translation")),permissions=obj(edit=bool_,publish=bool_)))
contract("GET","/admin/localization/{locale}","Сеанс с localization.edit ИЛИ localization.publish. items отсортированы по key. revision=0 — встроенный текст без черновика. Ответ не кэшируется.")
r("PUT",A+"/admin/localization/{locale}/{key}","moderation","Сохранить черновик перевода",body=obj(value={"type":"string","minLength":1,"maxLength":4000},revision=int_),resp=obj(revision=int_))
contract("PUT","/admin/localization/{locale}/{key}","Нужно localization.edit. Ключ должен быть в каталоге. Значение не может быть пустым, содержать HTML или менять набор {placeholders}. revision обязателен, 0 при первом сохранении. Изменение сбрасывает проверку, прежняя публикация сохраняется.",request={"value":"News feed","revision":0},response={"revision":1})
R[("PUT",A+"/admin/localization/{locale}/{key}")]["errors"][409]="version_conflict: черновик изменён другим сотрудником"
for action in ["review","publish"]:
    path="/admin/localization/{locale}/{key}/"+action
    r("POST",A+path,"moderation","Подтвердить проверку перевода" if action=="review" else "Опубликовать проверенный перевод",body=obj(revision=int_),resp=obj(revision=int_))
    contract("POST",path,"Нужно localization.publish. Действие относится только к указанной текущей revision. Публикация разрешена после проверки этой же версии. Запись аудита и изменение сохраняются одной транзакцией.",request={"revision":1},response={"revision":1})
    R[("POST",A+path)]["errors"][409]="version_conflict, no_draft или review_required: перечитайте текущую версию"

# The remaining three scoped responses formerly used an unspecified object.
schemas["ScheduledPayload"] = obj(text=str_,photo_ids=nullable(arr(uuid)),track_ids=nullable(arr(uuid)),
    video_ids=nullable(arr(uuid)),document_ids=nullable(arr(uuid)),route_ids=nullable(arr(uuid)),community_id=nullable(int_),
    **{"audience?":audience,"audience_ids?":arr(int_),"poll?":new_poll,"publish_at?":dt,"location?":S("ContentLocation")})
scheduled["properties"]["payload"] = S("ScheduledPayload")
R[("GET",A+"/scheduled-posts")]["resp"] = obj(items=nullable(arr(scheduled)))
R[("GET",A+"/scheduled-posts")]["parameters"] = [qparam("community_id",int_,"Без параметра — личные публикации; для сообщества нужна роль editor или выше")]
contract("GET","/scheduled-posts","До 200 pending/failed по времени публикации. В личном списке нет публикаций сообществ. Поле payload — сохранённое тело публикации; необязательные массивы могут быть null.",errors={401:"Нет активного токена",403:"Нужна роль editor сообщества",404:"Неверный community_id",429:"Ограничение частоты"},response={"items":[]})
contract("PATCH","/scheduled-posts/{sid}","Автор либо admin сообщества. Новая дата: от 30 секунд до 365 дней вперёд; опрос должен закрываться позже публикации хотя бы на минуту. Перенос возможен только для pending.",errors={400:"Неверный JSON или ID",401:"Нет активного токена",404:"Не найдено или нет доступа",409:"not_pending: уже опубликовано или отменено",422:"validation_failed: недопустимое время",429:"Ограничение частоты"},request={"publish_at":"2027-01-01T12:00:00Z"})
search_models={"users":S("UserCard"),"communities":S("Community"),"tracks":S("Track"),"hikes":S("Event"),"articles":S("Article"),
    "routes":obj(id=uuid,title=str_,distance_m=int_,gain_m=int_,author=S("UserCard"),url=str_),"posts":S("Post"),"clips":S("Post"),"videos":S("Video")}
search_all=obj(**{key:arr(model) for key,model in search_models.items()})
R[("GET",A+"/search")].update(summary="Поиск доступных пользователей, сообществ и материалов",resp={"anyOf":[search_all]+[obj(items=nullable(arr(model)) if key in ("tracks","communities") else arr(model)) for key,model in search_models.items()]},parameters=[
    qparam("q",{"type":"string","maxLength":64},"Для users начальный @ необязателен. Запрос от 2 до 64 символов, с фильтром пользователей от 0 до 64"),
    qparam("type",enum("users","communities","tracks","hikes","articles","routes","posts","clips","videos","all"),"По умолчанию users; all — до 5 результатов каждого раздела, без отдельного clips"),
    qparam("limit",{"type":"integer","default":20,"minimum":1,"maximum":50},"До 50 результатов"),
    qparam("after",int_,"Курсор id только для users с активными фильтрами; ответ содержит next_cursor"),
    *[qparam(k,{"type":"string","maxLength":100},desc) for k,desc in {"city":"Город профиля или видимого раздела контактов","work":"Название места работы","school":"Учебное заведение","school_city":"Город учебного заведения","username":"Часть имени пользователя с начальным @ или без него","family":"Семейное положение, точное значение видимого раздела профиля"}.items()],
    qparam("gender",enum("Мужской","Женский"),"Пол из видимого раздела профиля"),
    qparam("education",enum("Среднее и дополнительное","Высшее"),"Уровень образования; параметры образования должны совпасть в одной записи"),
    qparam("graduation_year",str_,"Год выпуска от 1900 до текущего года + 10"),
    *[qparam(k,{"type":"integer","minimum":1,"maximum":120},"Возраст по дате рождения в видимом разделе профиля; закрытая дата учётной записи не используется") for k in ("age_from","age_to")],
    qparam("with_photo",bool_,"Только с аватаром"), qparam("friends_only",bool_,"Только взаимные друзья текущего пользователя; включает скрытых из общего поиска друзей")])
contract("GET","/search","Для type=all возвращаются девять именованных массивов; иначе {items:[…]}. Фильтры людей применяются только к type=users и учитывают видимость профиля и его разделов. Фильтрованный ответ users содержит next_cursor (id). В tracks/communities пустой результат может быть null. Доступ определяется приватностью и блокировками.",errors={400:"bad_request или bad_filter: неверный запрос, фильтр или диапазон возраста",401:"Нет активного токена",403:"Недостаточно полномочий",429:"Ограничение частоты"},response={"items":[]})

booking_slot=obj(id=int_,owner_id=int_,title=str_,starts_at=dt,ends_at=dt,username=str_,closed=bool_,booking_id=nullable(int_))
booking=obj(id=int_,slot_id=int_,owner_id=int_,guest_id=int_,title=str_,starts_at=dt,ends_at=dt,owner_name=str_,guest_name=str_,note=str_,status=enum("booked","cancelled"))
r("GET",A+"/booking","service","Свободное время, своё расписание и записи",resp=obj(slots=arr(booking_slot),schedule=arr(booking_slot),bookings=arr(booking)))
contract("GET","/booking","Свободные интервалы доступны с учётом блокировок. Расписание — только своё; записи и заметки — только организатору и гостю. Время ISO 8601, отображение в часовом поясе клиента.",response={"slots":[],"schedule":[],"bookings":[]})
r("POST",A+"/booking/slots","service","Открыть время для записи",body=obj(title=short_text,starts_at=dt,ends_at=dt,**{
    "recurrence?":obj(frequency=enum("daily","weekly"),count={"type":"integer","minimum":2,"maximum":26},
        time_zone={**str_,"maxLength":64,"description":"Часовой пояс IANA, например Europe/Moscow"})
}),resp=obj(id=int_,**{"ids?":arr(int_)}),code=201)
contract("POST","/booking/slots","Будущее время до 6 месяцев, длительность 15 минут–8 часов. Пересечения своих активных интервалов запрещены. До 300 будущих интервалов. Для серии count включает первый интервал. Местное время начала и длительность сохраняются. Серия создаётся целиком. id обозначает первый интервал, ids возвращаются для серии в порядке дат.",errors={401:"Нет сеанса",409:"Пересечение или лимит",422:"Некорректное время"},request={"title":"Консультация","starts_at":"2027-01-10T09:00:00Z","ends_at":"2027-01-10T10:00:00Z"})
r("POST",A+"/booking/slots/{id}/reserve","service","Записаться на свободное время",body=obj(**{"note?":str_}),resp=obj(id=int_),code=201)
contract("POST","/booking/slots/{id}/reserve","Один активный гость на интервал, защищено транзакцией и уникальным индексом. Повтор того же гостя возвращает 200 и тот же id; занятое время — 409. До 50 будущих записей.",request={"note":"Консультация по проекту"})
for path,summary in [("/booking/{id}/cancel","Отменить свою запись"),("/booking/slots/{id}/close","Закрыть свой интервал")]:
    r("POST",A+path,"service",summary,code=204)
    contract("POST",path,"Отмена доступна гостю и организатору, закрытие — только владельцу интервала. Закрытие атомарно отменяет активную запись.")
step=obj(label=short_text,approver_id=int_)
workflow_trigger=obj(kind=enum("manual","interval","webhook"),**{"minutes?":{"type":"integer","minimum":5,"maximum":10080},"title?":{"type":"string","maxLength":160},"description?":{"type":"string","maxLength":4000},"rotate_token?":bool_})
flow=obj(id=int_,name=short_text,steps=arr(step),enabled=bool_,trigger=obj(kind=enum("manual","interval","webhook"),minutes=int_,title=str_,description=str_,next_run_at=nullable(dt),last_error=str_))
run=obj(id=uuid,workflow_id=int_,initiator_id=int_,title=str_,description=str_,steps=arr(step),current_step=int_,status=enum("pending","approved","rejected","cancelled"),decisions=arr(obj(step=int_,actor_id=int_,decision=enum("approve","reject","cancel"),comment=str_,at=dt)),updated_at=dt)
r("GET",A+"/communities/{id}/workflows","service","Сценарии сообщества и доступные заявки",resp=obj(can_edit=bool_,flows=arr(flow),members=arr(obj(id=int_,username=str_)),runs=arr(run)))
contract("GET","/communities/{id}/workflows","Участник сообщества; Bot API токены не допускаются. Заявки видны инициатору, назначенным согласующим и администраторам. До 50 сценариев и 100 последних доступных заявок.")
r("POST",A+"/communities/{id}/workflows","service","Создать или изменить сценарий согласования",body=obj(name=short_text,steps=arr(step),enabled=bool_,**{"id?":int_,"trigger?":workflow_trigger}),resp=obj(id=int_,**{"trigger_token?":str_}))
contract("POST","/communities/{id}/workflows","Администратор сообщества. От 1 до 10 последовательных этапов; согласующие должны быть действующими участниками. Изменения не меняют снимки уже запущенных заявок. trigger отсутствует — настройка сохраняется. interval: 5–10080 минут, первая заявка через интервал после сохранения; пропущенные интервалы объединяются. webhook: ключ возвращается один раз при создании/замене, старый ключ при замене отзывается. Автоматическая заявка выполняется от имени сохраняющего администратора; его права и действительность согласующих проверяются при каждом новом запуске.")
r("POST",A+"/workflow-hooks/{id}","service","Запустить согласование входящим событием",body=obj(event_id={"type":"string","minLength":1,"maxLength":128},**{"title?":{"type":"string","maxLength":160},"description?":{"type":"string","maxLength":4000}}),resp=obj(id=uuid,created=bool_),code=201,auth=False)
contract("POST","/workflow-hooks/{id}","Bearer-ключ конкретного включённого webhook-сценария. Пустые тема/описание берутся из настроек. Повтор event_id с тем же содержимым возвращает 200 и исходный id; другое содержимое — 409. До 20 запусков в час на администратора вместе с ручными и запланированными. Тело до 32 КиБ. Данные события не запускают команды или произвольный код.",errors={401:"Неверный/отозванный ключ или сценарий выключен",409:"Содержимое события изменилось или участники недоступны",413:"Тело слишком большое",422:"Неверные поля",429:"Лимит запросов или запусков"},request={"event_id":"ticket-123","title":"Согласование заявки"},response={"id":"12345678-1234-4234-9234-123456789abc","created":True})
r("POST",A+"/communities/{id}/workflow-runs","service","Начать согласование",body=obj(id=uuid,workflow_id=int_,title=short_text,**{"description?":str_}),resp=obj(id=uuid),code=201)
contract("POST","/communities/{id}/workflow-runs","Участник сообщества. До 20 запусков в час; повтор UUID с тем же содержимым возвращает 200, с другим — 409. Неактивный согласующий запрещает запуск. Снимок этапов и уведомление сохраняются транзакционно.")
r("POST",A+"/communities/{id}/workflow-runs/{run}/decision","service","Решение по текущему этапу",body=obj(step=int_,decision=enum("approve","reject","cancel"),**{"comment?":str_}),code=204)
contract("POST","/communities/{id}/workflow-runs/{run}/decision","approve/reject — только текущий назначенный согласующий; cancel — инициатор или администратор. Текущий step обязателен, повтор/устаревшее решение возвращает 409. История и уведомление следующему участнику атомарны.")
error_event=obj(type=enum("Error","TypeError","ReferenceError","SyntaxError","RangeError","URIError","UnhandledRejection"),component=enum("feed","messages","video","music","booking","workflows","other"),frames=arr(str_))
r("POST",A+"/error-events","service","Сохранить обезличенное событие ошибки интерфейса",body=error_event,code=204)
contract("POST","/error-events","Авторизованный пользователь. Не передавайте текст исключения, содержимое страницы, имена пользователей или URL с параметрами. Принимаются только пути /static/app/*.js:строка:колонка, до 12 кадров. Отдельный лимит частоты.",request={"type":"TypeError","component":"music","frames":["/static/app/music.js:123:45"]})
r("POST",A+"/error-ingest","service","Принять метаданные ошибки подключённого продукта",body=obj(source=enum("server","web","android","worker"),event=obj(type={"type":"string","maxLength":120},component=enum("api","web","android","background","docs","forms","attachments","notifications","sync","other"),frames={"type":"array","maxItems":12,"items":str_})),code=204,auth=False)
contract("POST","/error-ingest","Только серверный ключ продукта из файла настроек оператора. До 8 КиБ; разрешены типы и места в коде, без текста исключений, содержимого файлов, пользовательских данных и полных URL. Успешный ответ означает сохранение группы. Отправители используют ограниченную очередь без гарантии доставки. Перехват ошибок уровня ERROR не заменяет мониторинг завершения процессов.",errors={400:"Неверный JSON или неизвестные поля",401:"Нет действующего ключа продукта",413:"Слишком большое тело",422:"Недопустимые метаданные",429:"Лимит частоты",503:"Хранилище недоступно"},request={"source":"worker","event":{"type":"IOException","component":"background","frames":[]}})
r("GET",A+"/error-groups","moderation","Группы ошибок подключённых продуктов",resp=obj(items=arr(obj(fingerprint=str_,product=enum("socialnet","messenger","cloudbox"),source=str_,exception_type=str_,component=str_,frames=arr(str_),occurrences=int_,first_seen=dt,last_seen=dt,resolved_at=nullable(dt)))))
contract("GET","/error-groups","Требуется system.read. Последние 200 групп; тексты исключений и параметры запросов не сохраняются. Источники server/web/android/worker. Фактический охват зависит от настройки отправителей; недоступность ОС, принудительная остановка процесса и неперехваченные ошибки вне подключённых обработчиков не гарантируют отчёт.")
r("POST",A+"/error-groups/{fingerprint}/resolve","moderation","Отметить группу решённой",code=204)
contract("POST","/error-groups/{fingerprint}/resolve","Требуется system.manage. Новое повторение автоматически открывает группу снова.")

# SocialNet 0.2.15
consent=obj(enabled=bool_)
r("GET",A+"/users/me/audience-consent","profile","Участие в демографической статистике",resp=consent)
r("PUT",A+"/users/me/audience-consent","profile","Согласиться или отозвать согласие",consent,consent)
showcase=obj(theme=enum("default","sea","forest","sunset","plum"),blocks=arr(str_),cover_video=str_,avatar_video=str_,track=str_,revision=int_)
r("GET",A+"/users/{id}/showcase","profile","Оформление страницы и видимые разделы",resp="json",parameters=[qparam("preview",enum("guest","friend"),"Предпросмотр владельца")])
r("PUT",A+"/users/me/showcase","profile","Настроить страницу",showcase,showcase)
r("GET",A+"/users/me/profile-qr.svg","profile","Код со ссылкой на свой профиль",resp="svg")
r("GET",A+"/users/me/memories","profile","Мои воспоминания",resp="json",parameters=[qparam("kind",enum("stories","posts"),"Тип"),qparam("day",str_,"Месяц и день MM-DD"),qparam("before",int_,"До записи")])
r("GET",A+"/users/me/login-history","profile","Мои входы",resp="json")
draft=obj(user_id=int_,enabled=bool_,body=str_,revision=int_)
r("GET",A+"/conversations/{id}/draft","messages","Личный черновик",resp="json")
r("PUT",A+"/conversations/{id}/draft","messages","Изменить хранение или текст черновика",draft,"json")
r("PUT",A+"/conversations/{id}/folder","messages","Назначить рабочую папку",obj(folder=enum("work","")),code=204)
r("GET",A+"/conversations/{id}/channel","messages","Показатели канала",resp="json")
r("PUT",A+"/conversations/{id}/channel","messages","Включить или отключить канал",consent,code=204)
business=obj(auto_reply=str_,templates=arr(str_))
r("GET",A+"/messages/business","messages","Шаблоны и автоответ",resp=business)
r("PUT",A+"/messages/business","messages","Обновить шаблоны и автоответ",business,business)
r("PUT",A+"/voice/{vid}/transcription-consent","messages","Разрешение автора на расшифровку",obj(allowed=bool_),code=204)
r("POST",A+"/conversations/{id}/messages/{mid}/transcribe","messages","Расшифровать голосовое с разрешения",obj(voice_id=uuid,consent=bool_),obj(text=str_))
r("POST",A+"/conversations/{id}/messages/{mid}/local-voice-access","messages","Проверить разрешение на расшифровку на устройстве",obj(voice_id=uuid),obj(allowed=bool_))
R[("GET",A+"/conversations")]["parameters"]=[qparam("folder",enum("personal","work","groups","channels","drafts"),"Папка"),qparam("conversation_id",int_,"Диалог")]
r("GET",A+"/music/listen/{id}/votes","music","Голосование друзей",resp="json")
r("PUT",A+"/music/listen/{id}/votes","music","Выбрать трек",obj(round=uuid,track_id=uuid),code=204)
r("GET",A+"/music/concerts","music","Персональная афиша",resp="json")
policy=obj(mode=enum("balanced","recent","diverse"),rollout=int_,revision=int_)
r("GET",A+"/admin/recommendations","moderation","Настройки рекомендаций",resp=policy)
r("PUT",A+"/admin/recommendations","moderation","Изменить правила рекомендаций",policy,policy)
r("GET",A+"/mail/unsubscribe/{key}","notifications","Подтверждение отписки",auth=False,resp="html")
r("POST",A+"/mail/unsubscribe/{key}","notifications","Отказ от сводок",auth=False,resp="html",
  content={t:{"schema":obj(**{"List-Unsubscribe":enum("One-Click")})} for t in ("application/x-www-form-urlencoded","multipart/form-data")})

r("PATCH",A+"/conversations/{id}/scheduled-messages/{scheduled}","messages","Перенести отправку сообщения",obj(send_at=dt),code=204)
r("POST",A+"/shared-albums/{aid}/plans","media","Изменить список дел общего альбома с проверкой версии",
  obj(action=enum("add","edit","check","remove"),**{"id?":int_,"title?":str_,"event_at?":nullable(dt),"revision?":int_,"done?":bool_}),obj(id=int_))
feedback=A+"/market/products/{id}/feedback"
rating={"type":"integer","minimum":1,"maximum":5}
r("GET",feedback,"discovery","Отзывы покупателей и право оставить отзыв",
  resp=obj(eligible=bool_,items=arr(obj(mine=bool_,rating=rating,body=str_,updated_at=dt))))
r("PUT",feedback,"discovery","Опубликовать или изменить свой отзыв после завершённого заказа",
  obj(rating=rating,body={"type":"string","minLength":1,"maxLength":800}),code=204)
r("DELETE",feedback,"discovery","Удалить свой отзыв",code=204)
r("POST",A+"/ai/extract","messages","Извлечь текст или речь из одного файла",
  content=upload_form(),resp=obj(kind=str_,text=str_,scope=str_))
sharing=obj(videos=nullable(dt),music=nullable(dt))
r("GET",A+"/users/me/support-sharing","security","Сроки доступа поддержки к моим разделам",resp=sharing)
r("PUT",A+"/users/me/support-sharing","security","Разрешить доступ на 30 минут или отозвать согласие",
  obj(scope=enum("videos","music"),enabled=bool_),sharing)
r("POST",A+"/staff/activity/resolve","moderation","Проверить ссылку на профиль для служебного запроса",obj(link=str_),obj(id=int_))
review_path=A+"/staff/private/reviews/{review}/"
r("GET",review_path+"access/{scope}","moderation","Проверить полномочия на раздел служебного просмотра",code=204)
r("GET",review_path+"logins","moderation","Входы в рамках разрешённого служебного просмотра",
  resp=obj(as_of=dt,geo_available=bool_,items=arr(obj(type=str_,at=dt,ip=nullable(str_),agent=str_,**{"place?":str_}))))
r("GET",review_path+"videos","moderation","Просмотры при действующем согласии пользователя и полномочиях сотрудника",
  resp=obj(as_of=dt,items=arr(obj(title=str_,at=dt,position=int_,duration=int_))))
r("GET",review_path+"music","moderation","Музыка при действующем согласии пользователя и полномочиях сотрудника",
  resp=obj(as_of=dt,items=arr(obj(title=str_,artist=str_,day=str_)),**{"playing?":obj(title=str_,artist=str_,saved_at=dt)}))

if __name__ == "__main__":
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "openapi.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(build(), f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"{out}: {len(R)} operations")
