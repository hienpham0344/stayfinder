#!/usr/bin/env python3
"""Provision and use the official SePay sandbox for the local StayFinder app."""
import hashlib
import itertools
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / ".local/stayfinder"
STATE = RUNTIME / "sepay-config.json"
PROFILE = "stayfinder-dev"
_SIMULATION_SEQUENCE = itertools.count(1)
_LAST_SIMULATION_KEYS = {}


class SepayError(RuntimeError):
    def __init__(self, command, code, error_code=None):
        self.code = code
        self.error_code = error_code
        super().__init__(f"SePay sandbox chưa hoàn tất {command} (mã thoát {code}). Kiểm tra kết nối và đăng nhập rồi chạy lại dev.sh.")


def binary():
    cached = ROOT / "Backend/target/verification-runtime/sepay-cli/sepay"
    found = shutil.which("sepay")
    if found:
        return found
    if cached.is_file():
        return str(cached)
    raise RuntimeError("Cần cài SePay CLI chính thức để chạy sandbox.")


def cli_environment(env):
    selected = {name: env[name] for name in ("PATH", "HOME", "USER", "LANG", "TERM", "DISPLAY", "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR") if name in env}
    selected.update({"SEPAY_CONFIG_DIR": str(RUNTIME / "sepay"), "SEPAY_NO_UPDATE_NOTIFIER": "1", "SEPAY_LANG": "vi"})
    return selected


def command(args):
    return [binary(), "--env", "sandbox", "--profile", PROFILE, "--no-color", "--no-input", "--json", *args]


def run(args, env, secret=None):
    result = subprocess.run(command(args), env=cli_environment(env), input=secret,
                            capture_output=True, text=True, timeout=60)
    if result.returncode:
        try:
            detail = json.loads(result.stderr)
        except ValueError:
            detail = {}
        error_code = detail.get("error_code") if isinstance(detail, dict) else None
        raise SepayError(" ".join(args[:2]), result.returncode, error_code)
    return json.loads(result.stdout) if result.stdout.strip() else {}


def records(value):
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from records(child)
    elif isinstance(value, list):
        for child in value:
            yield from records(child)


def resource(value, required):
    matches = [row for row in records(value) if all(key in row for key in required)]
    if len(matches) != 1:
        raise RuntimeError("Phản hồi SePay sandbox thiếu thông tin tài nguyên cần thiết.")
    return matches[0]


def save(config):
    RUNTIME.mkdir(parents=True, exist_ok=True)
    temporary = STATE.with_suffix(".tmp")
    with temporary.open("w") as handle:
        os.chmod(temporary, 0o600)
        json.dump(config, handle)
    temporary.replace(STATE)


def webhook_drifted(webhook, bank_xid, secret):
    settings = {"auth_type": "hmac", "event_type": "in", "content_type": "json", "bank_mode": "single"}
    if any(key in webhook and webhook[key] != expected for key, expected in settings.items()):
        return True
    if any(webhook.get(key) in (False, "0", "false") for key in ("listen_only", "active", "enabled")):
        return True
    for key in ("bank_account", "bank_account_id", "bank_xid"):
        if key not in webhook:
            continue
        account = webhook[key]
        if isinstance(account, dict):
            account = account.get("xid", account.get("id"))
        if account != bank_xid:
            return True
    remote_secret = webhook.get("secret")
    if not isinstance(remote_secret, str) or not remote_secret or remote_secret == secret:
        return False
    return not (re.search(r"\*{3,}|•{3,}", remote_secret)
                or remote_secret.lower() in ("redacted", "<redacted>", "[redacted]", "masked", "..."))


def prepare_webhook(config, env, secret):
    name = "StayFinder local " + config["installation"][:8]
    bank_xid = config["bank_xid"]
    flags = ["--name", name, "--listen-only", "--bank-mode", "single", "--bank-account", bank_xid,
             "--bank-config", bank_xid + "=on:none", "--event-type", "in", "--content-type", "json",
             "--auth-type", "hmac", "--secret", "-"]
    secret_sha256 = hashlib.sha256(secret.encode("utf-8")).hexdigest()
    cached_xid = config.get("webhook_xid")
    webhooks = None
    if cached_xid:
        try:
            response = run(["webhook", "get", cached_xid], env)
        except SepayError as failure:
            if failure.code != 1 or failure.error_code in (
                    "network_error", "server_error", "rate_limited", "quota_exceeded", "multiple_companies"):
                raise
            if str(failure.error_code) not in ("not_found", "404"):
                webhooks = run(["webhook", "list"], env)
                if any(row.get("id") == cached_xid for row in records(webhooks)):
                    raise
            config.pop("webhook_xid")
            config.pop("webhook_secret_sha256", None)
            config["webhook_revision"] = config.get("webhook_revision", 0) + 1
            save(config)
        else:
            webhook = next((row for row in records(response) if row.get("id") == cached_xid), None)
            if webhook is None:
                raise RuntimeError("Phản hồi SePay sandbox không khớp webhook đã lưu.")
            if config.get("webhook_secret_sha256") != secret_sha256 or webhook_drifted(webhook, bank_xid, secret):
                run(["webhook", "update", cached_xid, *flags], env, secret + "\n")
            config["webhook_secret_sha256"] = secret_sha256
            return

    if webhooks is None:
        webhooks = run(["webhook", "list"], env)
    existing = [row for row in records(webhooks) if row.get("name") == name and "id" in row and row["id"] != cached_xid]
    if len(existing) > 1:
        raise RuntimeError("Có nhiều webhook thử cùng tên. Kiểm tra cấu hình SePay sandbox.")
    if existing:
        webhook = existing[0]
        run(["webhook", "update", webhook["id"], *flags], env, secret + "\n")
    else:
        key = "stayfinder-webhook-" + config["installation"]
        if revision := config.get("webhook_revision"):
            key += f"-{revision}"
        created = run(["--idempotency-key", key, "webhook", "create", *flags], env, secret + "\n")
        webhook = resource(created, ("id", "name"))
    config.update(webhook_xid=webhook["id"], webhook_secret_sha256=secret_sha256)


def prepare(env, secret, allow_login=True):
    try:
        run(["bank-account", "list", "--per-page", "1"], env)
    except SepayError as failure:
        if failure.code != 4 or not allow_login:
            raise
        print("Đăng nhập SePay và cấp quyền sandbox trên trang được mở.", flush=True)
        login = [binary(), "--env", "sandbox", "--profile", PROFILE, "login", "--insecure-storage",
                 "--scopes", "read,webhook:write,bank-account:write,paycode:write"]
        if subprocess.run(login, env=cli_environment(env)).returncode:
            raise RuntimeError("Đăng nhập SePay chưa hoàn tất. Chạy lại dev.sh khi sẵn sàng.")
        run(["bank-account", "list", "--per-page", "1"], env)
    config = json.loads(STATE.read_text()) if STATE.exists() else {"installation": str(uuid.uuid4())}
    config.pop("secret", None)
    config.pop("webhook_secret", None)
    save(config)
    if not config.get("bank_xid"):
        label = "StayFinder local " + config["installation"][:8]
        existing = [row for row in records(run(["bank-account", "list", "--search", label, "--per-page", "100"], env))
                    if row.get("label") == label and "account_number" in row]
        if len(existing) > 1:
            raise RuntimeError("Có nhiều tài khoản thử cùng tên. Kiểm tra cấu hình SePay sandbox.")
        if existing:
            account = existing[0]
        else:
            created = run(["--idempotency-key", "stayfinder-bank-" + config["installation"], "bank-account", "create",
                           "--bank", "ACB", "--account-type", "individual", "--holder-name", "STAYFINDER DEMO",
                           "--label", label], env)
            account = resource(created, ("id", "account_number"))
        config.update({"bank_xid": account["id"], "bank_account": account["account_number"]})
        save(config)
    else:
        account = resource(run(["bank-account", "get", config["bank_xid"]], env), ("id", "account_number"))
        config["bank_account"] = account["account_number"]

    structures = list(records(run(["paycode", "list"], env)))
    if not any(str(row.get("prefix", "")).upper() == "SF" for row in structures):
        run(["paycode", "create", "SF", "--suffix-from", "26", "--suffix-to", "26", "--character-type", "NumberAndLetter", "--active"], env)
    run(["paycode", "update", "--structure", "SF", "--suffix-from", "26", "--suffix-to", "26",
         "--character-type", "NumberAndLetter", "--active", "--enable"], env)

    prepare_webhook(config, env, secret)
    save(config)
    return config


def listen_command(config, api_url):
    if api_url != "http://127.0.0.1:49517":
        raise ValueError("Webhook thử chỉ được chuyển tới backend cục bộ đã cấu hình.")
    args = command(["webhook", "listen", "--webhook", config["webhook_xid"], "--events", "payment_in",
                    "--forward", api_url + "/api/payments/webhook/sepay", "--forward-retries", "0"])
    args.remove("--json")
    return args


def simulate(payment_id, amount, code, env, *, idempotency_key=None, replay=False):
    payment_id = str(uuid.UUID(payment_id))
    if type(amount) is not int or amount <= 0 or not code.startswith("SF") or len(code) != 28:
        raise ValueError("Thông tin thanh toán thử không hợp lệ.")
    config = json.loads(STATE.read_text())
    prefix = "stayfinder-payment-" + payment_id
    if idempotency_key is None:
        if replay:
            idempotency_key = _LAST_SIMULATION_KEYS.get(payment_id, prefix)
        else:
            idempotency_key = f"{prefix}-{time.time_ns()}-{next(_SIMULATION_SEQUENCE)}"
            _LAST_SIMULATION_KEYS[payment_id] = idempotency_key
    elif not isinstance(idempotency_key, str) or not idempotency_key.strip():
        raise ValueError("Khóa chống trùng lặp thanh toán thử không hợp lệ.")
    else:
        _LAST_SIMULATION_KEYS[payment_id] = idempotency_key
    return run(["--idempotency-key", idempotency_key, "sandbox", "simulate", "payment_in",
                "--bank-account", config["bank_xid"], "--amount", str(amount), "--override", "content=" + code], env)


if __name__ == "__main__":
    try:
        os.umask(0o077)
        env = dict(os.environ)
        if len(sys.argv) == 2 and sys.argv[1] == "setup":
            secret = json.loads((RUNTIME / "credentials.json").read_text())["webhook"]
            prepare(env, secret, allow_login=False)
            print("Đã cấu hình tài khoản và webhook SePay sandbox.")
        else:
            raise RuntimeError("Dùng bash dev.sh để chạy SePay sandbox cùng app.")
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as failure:
        print(str(failure), file=sys.stderr)
        sys.exit(1)
