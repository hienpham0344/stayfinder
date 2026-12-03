#!/usr/bin/env python3
"""Provision and use the official SePay sandbox for the local StayFinder app."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import uuid

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / ".local/stayfinder"
STATE = RUNTIME / "sepay-config.json"
PROFILE = "stayfinder-dev"


class SepayError(RuntimeError):
    def __init__(self, command, code):
        self.code = code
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
        raise SepayError(" ".join(args[:2]), result.returncode)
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

    if not config.get("webhook_xid"):
        name = "StayFinder local " + config["installation"][:8]
        existing = [row for row in records(run(["webhook", "list"], env)) if row.get("name") == name and "id" in row]
        if len(existing) > 1:
            raise RuntimeError("Có nhiều webhook thử cùng tên. Kiểm tra SePay sandbox.")
        if existing:
            webhook = existing[0]
        else:
            created = run(["--idempotency-key", "stayfinder-webhook-" + config["installation"], "webhook", "create",
                           "--name", name, "--listen-only", "--bank-mode", "single", "--bank-account", config["bank_xid"],
                           "--bank-config", config["bank_xid"] + "=on:none", "--event-type", "in",
                           "--content-type", "json", "--auth-type", "hmac", "--secret", "-"], env, secret + "\n")
            webhook = resource(created, ("id", "name"))
        config["webhook_xid"] = webhook["id"]
    save(config)
    return config


def listen_command(config, api_url):
    if api_url != "http://127.0.0.1:49517":
        raise ValueError("Webhook thử chỉ được chuyển tới backend cục bộ đã cấu hình.")
    args = command(["webhook", "listen", "--webhook", config["webhook_xid"], "--events", "payment_in",
                    "--forward", api_url + "/api/payments/webhook/sepay", "--forward-retries", "0"])
    args.remove("--json")
    return args


def simulate(payment_id, amount, code, env):
    payment_id = str(uuid.UUID(payment_id))
    if type(amount) is not int or amount <= 0 or not code.startswith("SF") or len(code) != 28:
        raise ValueError("Thông tin thanh toán thử không hợp lệ.")
    config = json.loads(STATE.read_text())
    return run(["--idempotency-key", "stayfinder-payment-" + payment_id, "sandbox", "simulate", "payment_in",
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
