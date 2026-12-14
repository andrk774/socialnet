"""Local, single-purpose first-run wizard for an isolated SocialNet Compose project."""
import html
from http.server import BaseHTTPRequestHandler, HTTPServer
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
from urllib.parse import parse_qs

ROOT = Path(__file__).resolve().parents[1]
FILES = "docker-compose.yml" + os.pathsep + "docker-compose.antivirus.yml"
SECRET_NAMES = ["POSTGRES_PASSWORD", "REDIS_PASSWORD", "JWT_SECRET", "TOTP_ENC_KEY", "BACKUP_ENC_KEY"]
PORT_NAMES = ["SOCIALNET_HTTP_PORT", "SOCIALNET_DB_PORT", "SOCIALNET_MAIL_PORT"]


def configuration(values):
    name = values.get("name", "")
    if not re.fullmatch("[a-z][a-z0-9-]{0,30}", name):
        raise ValueError("Имя проекта должно начинаться с латинской буквы.")
    ports = [values.get(key, "") for key in PORT_NAMES]
    if len(set(ports)) != 3 or not all(re.fullmatch("[1-9][0-9]{3,4}", v) and 1024 <= int(v) <= 65535 for v in ports):
        raise ValueError("Выберите три разных порта от 1024 до 65535.")
    return {
        "COMPOSE_PROJECT_NAME": name,
        "COMPOSE_FILE": FILES,
        **dict(zip(PORT_NAMES, ports)),
        "APP_URL": "http://localhost:" + ports[0],
        "COOKIE_SECURE": "false", "SMTP_HOST": "mailpit", "SMTP_PORT": "1025",
        **{key: secrets.token_hex(32) for key in SECRET_NAMES}
    }


def install(values, root=ROOT):
    config = configuration(values)
    dest = root / ".env"
    if dest.exists() or dest.is_symlink():
        raise ValueError("В этой папке уже есть .env. Для новой сети нужна отдельная копия проекта.")
    if shutil.disk_usage(root).free < 2 * 1024**3:
        raise ValueError("Для начала сборки освободите минимум 2 ГиБ на диске с проектом.")
    for key in PORT_NAMES:
        with socket.socket() as sock:
            try:
                sock.bind(("127.0.0.1", int(config[key])))
            except OSError:
                raise ValueError("Порт " + config[key] + " занят.") from None
    name = config["COMPOSE_PROJECT_NAME"]
    # Keep project selection independent of global Compose variables.
    env = {k: v for k, v in os.environ.items() if not k.startswith("COMPOSE_") and k not in config}
    def run(*args, capture=False):
        return subprocess.run(["docker", *args], cwd=root, env=env, check=True,
                              text=True, stdout=subprocess.PIPE if capture else None, timeout=1800)
    for action in (["ps", "-aq"], ["volume", "ls", "-q"], ["network", "ls", "-q"]):
        if run(*action, "--filter", "label=com.docker.compose.project="+name, capture=True).stdout.strip():
            raise ValueError("Это имя уже используется в Docker. Выберите другое.")
    with os.fdopen(os.open(dest, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600), "w", encoding="utf-8") as out:
        for key, value in config.items():
            out.write(f"{key}={value}\n")
    run("compose", "config", "--quiet")
    run("compose", "up", "-d", "--build", "--wait", "--wait-timeout", "600")
    return config["APP_URL"]


PAGE = """<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Установка SocialNet</title><style>
body{margin:0;padding:5vh 16px;background:#eff4fc;color:#182e4c;font:16px/1.55 system-ui}
main{max-width:530px;margin:auto;background:white;padding:clamp(18px,5vw,40px);border-radius:24px;box-shadow:0 12px 50px #25487012}
strong{color:#2266bd}h1{line-height:1.15}input,button{box-sizing:border-box;display:block;width:100%;font:inherit;border:1px solid #c8d6e9;padding:10px;border-radius:10px;margin:5px 0 16px}
button{background:#185db6;color:white;font-weight:600;cursor:pointer}small,p{color:#4a6282}code{overflow-wrap:anywhere}
</style><main><strong>SocialNet Engine</strong>"""
FORM = """<h1>Создайте локальную сеть</h1>
<p>Мастер создаст новый файл .env и запустит SocialNet, PostgreSQL, Redis, Mailpit и ClamAV через Docker Compose. Порты доступны только на этом компьютере.</p>
<form method="post"><input type="hidden" name="nonce" value="{nonce}">
<label>Имя проекта Docker<input required name="name" pattern="[a-z][a-z0-9\\-]{{0,30}}" value="socialnet"></label>
<label>Сайт<input type="number" name="SOCIALNET_HTTP_PORT" required min="1024" max="65535" value="3080"></label>
<label>PostgreSQL<input type="number" name="SOCIALNET_DB_PORT" required min="1024" max="65535" value="5432"></label>
<label>Тестовая почта<input type="number" name="SOCIALNET_MAIL_PORT" required min="1024" max="65535" value="8025"></label>
<button>Установить и запустить</button></form><small>Первый запуск загружает образы. Ход установки виден в терминале. Сохраните защищённую копию .env после завершения.</small>"""


class Wizard(BaseHTTPRequestHandler):
    def reply(self, status, content):
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write((PAGE+content+"</main></html>").encode())

    def valid(self):
        return self.path == "/" and self.headers.get("Host") == self.server.authority

    def do_GET(self):
        if not self.valid():
            return self.send_error(404)
        self.reply(200, FORM.format(nonce=self.server.nonce))

    def do_POST(self):
        if not self.valid() or self.headers.get("Origin") != "http://" + self.server.authority:
            return self.send_error(403)
        size = self.headers.get("Content-Length", "")
        if not re.fullmatch("[0-9]{1,4}", size) or int(size)>2048:
            return self.send_error(400)
        fields = parse_qs(self.rfile.read(int(size)).decode("utf8", "replace"))
        if fields.get("nonce") != [self.server.nonce]:
            return self.send_error(403)
        try:
            url = install({k:v[0] for k,v in fields.items()})
        except ValueError as exc:
            return self.reply(422, "<p>"+html.escape(str(exc))+"</p>"+FORM.format(nonce=self.server.nonce))
        except (OSError,subprocess.SubprocessError):
            return self.reply(500, "<h1>Запуск прерван</h1><p>Проверьте Docker и сообщения в терминале. Если .env уже создан, сохраните его и повторите запуск командой <code>docker compose up -d --build --wait</code>.</p>")
        self.server.finished=True
        self.reply(200, f'<h1>Сеть запущена</h1><a href="{url}">Открыть SocialNet</a><p>Зарегистрируйтесь и подтвердите адрес через Mailpit. Назначьте администратора в терминале из папки проекта.</p><code>docker compose exec api /api make-admin ваш-адрес</code>')


if __name__ == "__main__":
    with HTTPServer(("127.0.0.1",0),Wizard) as server:
        server.authority="127.0.0.1:"+str(server.server_port)
        server.nonce=secrets.token_urlsafe(32)
        server.finished=False
        server.timeout=600
        server.handle_timeout=lambda: setattr(server,"finished",True)
        print(f"Откройте http://{server.authority}/ на этом компьютере",flush=True)
        while not server.finished:
            server.handle_request()
