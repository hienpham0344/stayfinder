#!/usr/bin/env python3
"""Local/LAN control page and HTTP API for SePay sandbox & local webhook simulation."""
import argparse
import hmac
import html
import importlib.util
import ipaddress
import json
import os
from pathlib import Path
import secrets
import subprocess
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
SEPAY_SPEC = importlib.util.spec_from_file_location("dev_sepay", ROOT / "scripts/dev-sepay.py")
SEPAY = importlib.util.module_from_spec(SEPAY_SPEC)
SEPAY_SPEC.loader.exec_module(SEPAY)
ASSETS = {
    "/assets/room.jpg": ROOT / "Frontend/assets/figma/se121-parity/room-selection/deluxe-ocean-view.jpeg",
    "/assets/suite.jpg": ROOT / "Frontend/assets/figma/se121-parity/room-selection/premium-suite.jpeg",
}


def _is_private_or_loopback_ipv4(hostname):
    if hostname in ("127.0.0.1", "localhost"):
        return True
    try:
        addr = ipaddress.ip_address(hostname)
        return addr.version == 4 and (addr.is_loopback or addr.is_private)
    except ValueError:
        return False


def resolve_bind_host(cli_host=None, env=None):
    source = os.environ if env is None else env
    host = (cli_host or source.get("STAYFINDER_BIND_HOST") or "127.0.0.1").strip()
    if host == "0.0.0.0" or _is_private_or_loopback_ipv4(host):
        return host
    raise ValueError(f"Địa chỉ bind không hợp lệ cho trình mô phỏng thanh toán: {host}")


def configuration(env):
    if env.get("PGHOST") not in ("127.0.0.1", "localhost") or env.get("PGDATABASE") != "stayfinder_demo":
        raise ValueError("Trang thanh toán chỉ dùng PostgreSQL cục bộ của stayfinder_demo.")
    api = env.get("DEV_API_URL", "http://127.0.0.1:" + env.get("STAYFINDER_DEV_API_PORT", "49517"))
    parsed = urlsplit(api)
    lan_enabled = (env.get("STAYFINDER_BIND_HOST") or "127.0.0.1").strip() not in ("", "127.0.0.1", "localhost")
    host_ok = _is_private_or_loopback_ipv4(parsed.hostname or "") if lan_enabled else (parsed.hostname == "127.0.0.1")
    if (parsed.scheme != "http" or not host_ok or not parsed.port
            or parsed.username or parsed.password or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
        raise ValueError("Backend thanh toán thử phải là địa chỉ HTTP loopback.")
    port = int(env.get("DEV_PAYMENT_PORT", env.get("STAYFINDER_DEV_PAYMENT_PORT", "49518")))
    if not 1024 <= port <= 65535:
        raise ValueError("Cổng thanh toán thử không hợp lệ.")
    if not env.get("SEPAY_WEBHOOK_SECRET") or not env.get("SEPAY_BANK_ACCOUNT_NUMBER"):
        raise ValueError("Chạy bash dev.sh để tạo cấu hình thanh toán thử.")
    return api.rstrip("/"), port


def payment_code(payment_id):
    value = uuid.UUID(payment_id).int
    alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUV"
    digits = ""
    while value:
        value, remainder = divmod(value, 32)
        digits = alphabet[remainder] + digits
    return "SF" + digits.rjust(26, "0")


class PaymentStore:
    def __init__(self, env):
        self.env = env

    def payments(self, payment_id=None):
        # UUID parsing ensures only a canonical identifier reaches SQL.
        condition = "WHERE p.id = '" + str(uuid.UUID(payment_id)) + "'::uuid" if payment_id else ""
        query = """SELECT COALESCE(json_agg(row_to_json(x)), '[]'::json) FROM (
          SELECT p.id, p.booking_id, p.amount::bigint, p.status,
                 b.status AS booking_status, b.expires_at,
                 (p.status='pending' AND b.status='pending' AND b.expires_at > now()
                   AND p.amount=b.total_price AND p.amount > 0) AS payable
          FROM public.payments p JOIN public.bookings b ON b.id=p.booking_id
          """ + condition + " ORDER BY p.created_at DESC, p.id DESC LIMIT 30) x"
        result = subprocess.run(["psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", query],
                                env=self.env, capture_output=True, text=True, timeout=10)
        if result.returncode:
            raise RuntimeError("Không đọc được cơ sở dữ liệu thử.")
        return json.loads(result.stdout)


def _parse_positive_int(raw_value, field_name="amount"):
    if isinstance(raw_value, bool):
        raise ValueError(f"Trường {field_name} không hợp lệ.")
    if isinstance(raw_value, int):
        val = raw_value
    elif isinstance(raw_value, str) and raw_value.strip():
        cleaned = raw_value.strip().replace(".", "").replace(",", "").replace("_", "")
        if not cleaned.isdigit():
            raise ValueError(f"Trường {field_name} phải là số nguyên dương.")
        val = int(cleaned)
    else:
        raise ValueError(f"Trường {field_name} phải là số nguyên dương.")
    if not 1 <= val <= 100_000_000_000:
        raise ValueError(f"Trường {field_name} ngoài phạm vi hợp lệ.")
    return val


def _clean_optional_str(raw_value):
    if raw_value is None:
        return None
    if not isinstance(raw_value, str):
        raise ValueError("Giá trị chuỗi không hợp lệ.")
    stripped = raw_value.strip()
    if not stripped:
        return None
    if len(stripped) > 255 or any(ord(ch) < 32 for ch in stripped):
        raise ValueError("Chuỗi vượt quá 255 ký tự hoặc chứa ký tự điều khiển.")
    return stripped


def resolve_simulation_params(base_payment, *, raw_amount=None, raw_code=None, raw_content=None,
                              code_explicit=False, omit_code=False, scenario=None):
    scenario_norm = (scenario or "exact").strip().lower()
    if scenario_norm not in ("", "exact", "underpaid", "overpaid", "memo_only", "unmatched"):
        raise ValueError("Kịch bản mô phỏng không hợp lệ.")

    expected_amount = int(base_payment["amount"]) if base_payment else None
    expected_code = payment_code(base_payment["id"]) if base_payment else None

    has_custom_amount = raw_amount is not None and (not isinstance(raw_amount, str) or bool(raw_amount.strip()))
    if has_custom_amount:
        amount = _parse_positive_int(raw_amount, "amount")
    elif expected_amount is not None:
        if scenario_norm == "underpaid":
            delta = min(50_000, max(1, expected_amount // 10))
            amount = max(1, expected_amount - delta)
        elif scenario_norm == "overpaid":
            amount = expected_amount + 50_000
        else:
            amount = expected_amount
    else:
        raise ValueError("Cần nhập số tiền chuyển khoản (amount) cho giao dịch tùy chỉnh.")

    custom_code = _clean_optional_str(raw_code)
    custom_content = _clean_optional_str(raw_content)

    if scenario_norm == "memo_only" or omit_code:
        effective_code = None
        effective_content = custom_content or (
            f"Chuyen khoan dat phong {expected_code}" if expected_code else None
        )
        if effective_content is None:
            raise ValueError("Chế độ memo-only cần nội dung chuyển khoản (content).")
    elif scenario_norm == "unmatched":
        effective_code = custom_code if (code_explicit and custom_code is not None) else (
            None if omit_code else "SFUNMATCHED0000000000000000"
        )
        effective_content = custom_content or "Chuyen khoan khong khop ma don StayFinder"
    else:
        if custom_code is not None:
            effective_code = custom_code
            effective_content = custom_content
        elif code_explicit and raw_code in (None, ""):
            # Caller explicitly cleared/nulled `code` to send a memo-only `content` transfer.
            effective_code = None
            effective_content = custom_content
        elif custom_content is not None:
            # Custom `content` supplied without `code` -> test Backend memo fallback / unmatched memo.
            effective_code = None
            effective_content = custom_content
        else:
            effective_code = expected_code
            effective_content = None

    if effective_code is None and effective_content is None:
        raise ValueError("Cần cung cấp code hoặc content cho giao dịch mô phỏng.")

    is_exact_expected = (
        base_payment is not None
        and amount == expected_amount
        and (
            effective_code == expected_code
            or (effective_code is None and expected_code in (effective_content or ""))
        )
    )
    return amount, effective_code, effective_content, is_exact_expected


def page(payments, csrf, notice="", app_url="http://127.0.0.1:49519/", mode_label="SePay Sandbox", bank_account=""):
    cards = []
    for item in payments:
        payment_id = str(uuid.UUID(item["id"]))
        booking_id = str(uuid.UUID(item["booking_id"]))
        expected_code = payment_code(payment_id)
        raw_amt = int(item["amount"])
        amount = f"{raw_amt:,}".replace(",", ".")
        status = "Chờ thanh toán" if item["payable"] else {
            "confirmed": "Đã xác nhận", "completed": "Đã hoàn tất", "cancelled": "Đã hủy",
        }.get(item["booking_status"], "Đã hết hạn hoặc đã xử lý")
        controls = ""
        if item["payable"]:
            under_amt = max(1, raw_amt - min(50_000, max(1, raw_amt // 10)))
            over_amt = raw_amt + 50_000
            controls = (
                f'<form method="post" action="/confirm" class="sim-form">'
                f'<input type="hidden" name="csrf" value="{csrf}">'
                f'<input type="hidden" name="payment_id" value="{payment_id}">'
                f'<div class="btn-row">'
                f'<button type="submit" name="scenario" value="exact">Thanh toán đúng ({amount} ₫)</button>'
                f'<button type="submit" name="scenario" value="underpaid" class="btn-warn">Chuyển thiếu ({under_amt:,} ₫)</button>'
                f'<button type="submit" name="scenario" value="overpaid" class="btn-warn">Chuyển dư ({over_amt:,} ₫)</button>'
                f'<button type="submit" name="scenario" value="memo_only" class="btn-sec">Chỉ ghi memo (ẩn code)</button>'
                f'<button type="submit" name="scenario" value="unmatched" class="btn-err">Sai mã (UNMATCHED)</button>'
                f'</div>'
                f'<details><summary>Tùy chỉnh số tiền / mã code / nội dung chuyển khoản</summary>'
                f'<div class="field-grid">'
                f'<label>Số tiền chuyển (₫)<input type="number" name="amount" min="1" step="1" placeholder="{raw_amt}"></label>'
                f'<label>Mã code SePay<input type="text" name="code" maxlength="255" placeholder="{expected_code}"></label>'
                f'<label>Nội dung chuyển khoản (content)<input type="text" name="content" maxlength="255" placeholder="Chuyen khoan {expected_code}"></label>'
                f'<label class="chk"><input type="checkbox" name="omit_code" value="1"> Ẩn trường <code>code</code> (chỉ gửi nội dung memo)</label>'
                f'<button type="submit" class="btn-sec">Gửi giao dịch theo thông số tùy chỉnh</button>'
                f'</div></details></form>'
            ).replace(",", ".")
            # Restore commas only inside HTML attributes if any; digits+dots in labels are fine.
        cards.append(
            f'<article><h2>{amount} ₫</h2><p class="badge">{status}</p>'
            f'<p>Mã đơn: <code>{booking_id}</code></p>'
            f'<p>Mã thanh toán chuẩn: <code>{expected_code}</code></p>{controls}</article>'
        )

    unmatched_card = (
        f'<article class="custom-card"><h2>Giao dịch độc lập / Không khớp đơn (UNMATCHED)</h2>'
        f'<p>Dùng để demo chuyển khoản vãng lai không gắn mã đơn hoặc nhập tay mã/nội dung bất kỳ.</p>'
        f'<form method="post" action="/confirm" class="sim-form">'
        f'<input type="hidden" name="csrf" value="{csrf}">'
        f'<div class="field-grid">'
        f'<label>Số tiền chuyển (₫)<input type="number" name="amount" min="1" step="1" value="500000" required></label>'
        f'<label>Mã code (tùy chọn)<input type="text" name="code" maxlength="255" placeholder="Để trống hoặc nhập mã sai, vd: SFWRONG001"></label>'
        f'<label>Nội dung chuyển khoản (content)<input type="text" name="content" maxlength="255" value="Chuyen khoan vang lai khong ma don"></label>'
        f'<label class="chk"><input type="checkbox" name="omit_code" value="1"> Ẩn trường <code>code</code></label>'
        f'<button type="submit" class="btn-err">Gửi giao dịch vãng lai</button>'
        f'</div></form></article>'
    )

    bank_info = f" · Tài khoản nhận: <code>{html.escape(bank_account)}</code>" if bank_account else ""
    return (
        """<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Thanh toán thử StayFinder</title><style>
body{font:15px/1.55 system-ui,sans-serif;background:#f4f7f5;color:#183b32;margin:0;padding:24px}
main{max-width:740px;margin:auto}h1{font-size:25px;line-height:1.3;margin-bottom:8px}h2{font-size:20px;margin:0 0 6px}
article{background:white;border:1px solid #d8e3dc;border-radius:16px;padding:20px;margin:16px 0}
.custom-card{border-style:dashed;background:#fafcfb}
button,a,input{font:inherit}button{background:#17634e;color:white;border:0;border-radius:10px;padding:10px 14px;cursor:pointer}
.btn-warn{background:#9a5b13}.btn-err{background:#9e2a2b}.btn-sec{background:#2d5a7b}
.btn-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
details{margin-top:12px;border-top:1px solid #edf2ef;padding-top:10px}
summary{cursor:pointer;font-weight:600;color:#17634e}
.field-grid{display:grid;gap:10px;margin-top:10px}
label{display:grid;gap:4px;font-size:14px}
label.chk{display:flex;align-items:center;gap:8px}
input[type=text],input[type=number]{padding:8px 10px;border:1px solid #bfd0c6;border-radius:8px}
a{color:#17634e}code{overflow-wrap:anywhere;background:#eef4f0;padding:2px 6px;border-radius:5px}
aside{background:#e1eee7;padding:12px 14px;border-radius:10px;margin:12px 0;font-weight:500}
.badge{display:inline-block;background:#e8f2ec;padding:2px 10px;border-radius:999px;font-size:13px;margin:4px 0}
</style><main><h1>Trình mô phỏng thanh toán SePay</h1>
<p>Chế độ hiện tại: <strong>"""
        + html.escape(mode_label)
        + """</strong>"""
        + bank_info
        + """. Hỗ trợ kiểm thử trực tiếp 5 kịch bản: <strong>Exact Pay</strong>, <strong>UNDERPAID</strong>, <strong>OVERPAID</strong>, <strong>Memo-only content</strong> và <strong>UNMATCHED</strong>.</p>
<p><a href=\""""
        + html.escape(app_url, quote=True)
        + """\" target="_blank" rel="noopener">Mở StayFinder</a> · <a href="/">Tải lại danh sách</a></p>"""
        + ('<aside role="status">' + html.escape(notice) + "</aside>" if notice else "")
        + "".join(cards)
        + ("<article>Chưa có đơn chờ thanh toán. Hãy tạo đơn trong app rồi tải lại trang, hoặc gửi giao dịch độc lập bên dưới.</article>" if not cards else "")
        + unmatched_card
        + "</main></html>"
    ).encode("utf-8")


def handler(store, api, port, secret, account, env=None, bind_host="127.0.0.1"):
    csrf = secrets.token_urlsafe(32)
    runtime_env = dict(os.environ if env is None else env)
    runtime_env.setdefault("DEV_API_URL", api)
    runtime_env.setdefault("SEPAY_WEBHOOK_SECRET", secret)
    runtime_env.setdefault("SEPAY_BANK_ACCOUNT_NUMBER", account)
    lan_open = bind_host not in ("127.0.0.1", "localhost")
    web_port = runtime_env.get("STAYFINDER_DEV_WEB_PORT", "49519")
    mode_label = "SePay Local Webhook Simulator" if runtime_env.get("DEV_PAYMENT_MODE") == "local" else "SePay Cloud Sandbox"
    mutation = threading.Lock()

    def host_permitted(host_header):
        if not host_header:
            return False
        if host_header in (f"127.0.0.1:{port}", f"localhost:{port}"):
            return True
        if not lan_open or ":" not in host_header:
            return False
        hostname, host_port = host_header.rsplit(":", 1)
        if host_port != str(port):
            return False
        if bind_host == "0.0.0.0":
            return _is_private_or_loopback_ipv4(hostname)
        return hostname == bind_host

    def execute_simulation(payment_id_raw, *, raw_amount=None, raw_code=None, raw_content=None,
                           code_explicit=False, omit_code=False, scenario=None, replay=False, idempotency_key=None):
        payment_id = str(uuid.UUID(payment_id_raw)) if payment_id_raw else None
        if payment_id is not None:
            payments = store.payments(payment_id)
            if not payments or not payments[0]["payable"]:
                return 409, {
                    "error": "PAYMENT_NOT_PAYABLE",
                    "message": "Đơn đã xử lý hoặc hết hạn. Tải lại app để xem trạng thái.",
                    "notice": "Đơn đã xử lý hoặc hết hạn. Tải lại app để xem trạng thái.",
                }
        with mutation:
            base_payment = None
            if payment_id is not None:
                payments = store.payments(payment_id)
                if not payments or not payments[0]["payable"]:
                    return 409, {
                        "error": "PAYMENT_NOT_PAYABLE",
                        "message": "Đơn đã được xử lý. Tải lại app để xem trạng thái.",
                        "notice": "Đơn đã được xử lý. Tải lại app để xem trạng thái.",
                    }
                base_payment = payments[0]

            amount, effective_code, effective_content, is_exact_expected = resolve_simulation_params(
                base_payment,
                raw_amount=raw_amount,
                raw_code=raw_code,
                raw_content=raw_content,
                code_explicit=code_explicit,
                omit_code=omit_code,
                scenario=scenario,
            )
            sim_kwargs = {}
            if replay:
                sim_kwargs["replay"] = True
            if idempotency_key:
                sim_kwargs["idempotency_key"] = idempotency_key
            if effective_content is not None:
                sim_kwargs["content"] = effective_content
            SEPAY.simulate(payment_id, amount, effective_code, runtime_env, **sim_kwargs)

        confirmed = False
        payment_status = None
        booking_status = None
        if payment_id is not None:
            wait_seconds = 15 if (is_exact_expected and runtime_env.get("DEV_PAYMENT_MODE") != "local") else (
                2.0 if is_exact_expected else 0.4
            )
            deadline = time.monotonic() + wait_seconds
            while True:
                current = store.payments(payment_id)
                if current:
                    payment_status = current[0]["status"]
                    booking_status = current[0]["booking_status"]
                    if payment_status == "success":
                        break
                if time.monotonic() >= deadline:
                    break
                time.sleep(0.25)
            confirmed = payment_status == "success" and booking_status in ("confirmed", "completed")

        if confirmed:
            notice = f"Backend đã xác nhận thanh toán ({amount:,} ₫). Quay lại app để xem biên nhận.".replace(",", ".")
        elif payment_id is None or not is_exact_expected:
            desc = f"số tiền {amount:,} ₫".replace(",", ".")
            code_desc = f"code={effective_code}" if effective_code else "ẩn code (memo-only)"
            notice = (
                f"Đã gửi giao dịch bất thường/tùy chỉnh ({desc}, {code_desc}). "
                f"Kiểm tra trạng thái đơn hoặc mở tab Đối soát & Bất thường trong cổng Admin."
            )
        else:
            notice = "SePay đã nhận giao dịch thử. Tải lại app để kiểm tra trạng thái đơn."

        return 200, {
            "status": "SENT",
            "paymentId": payment_id,
            "amount": amount,
            "code": effective_code,
            "content": effective_content,
            "confirmed": confirmed,
            "paymentStatus": payment_status,
            "bookingStatus": booking_status,
            "notice": notice,
        }

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, code, content, content_type="text/html; charset=utf-8"):
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(content)

        def reply_json(self, code, payload):
            self.reply(code, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

        def allowed(self):
            return host_permitted(self.headers.get("Host"))

        def current_app_url(self):
            host_header = self.headers.get("Host") or f"127.0.0.1:{port}"
            hostname = host_header.rsplit(":", 1)[0]
            return f"http://{hostname}:{web_port}/"

        def do_GET(self):
            if not self.allowed():
                self.reply(403, b"Forbidden")
                return
            if self.path in ASSETS:
                self.reply(200, ASSETS[self.path].read_bytes(), "image/jpeg")
                return
            if self.path == "/health":
                self.reply(200, b'{"status":"UP"}', "application/json")
                return
            if self.path == "/api/payments":
                try:
                    rows = [
                        {**row, "paymentCode": payment_code(row["id"])}
                        for row in store.payments()
                    ]
                    self.reply_json(200, {"mode": runtime_env.get("DEV_PAYMENT_MODE", "official"),
                                          "bankAccount": account, "payments": rows})
                except (RuntimeError, ValueError, subprocess.SubprocessError):
                    self.reply_json(503, {"error": "DB_UNAVAILABLE"})
                return
            if self.path != "/":
                self.reply(404, b"Not found")
                return
            try:
                self.reply(200, page(store.payments(), csrf, app_url=self.current_app_url(),
                                     mode_label=mode_label, bank_account=account))
            except (RuntimeError, ValueError, subprocess.SubprocessError):
                self.reply(503, page([], csrf, "Chưa đọc được dữ liệu. Kiểm tra terminal đang chạy dev.sh.",
                                     app_url=self.current_app_url(), mode_label=mode_label, bank_account=account))

        def do_POST(self):
            if not self.allowed():
                self.reply(403, b"Forbidden")
                return
            expected_origin = "http://" + self.headers.get("Host", "")
            content_type = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()

            if self.path == "/api/simulate":
                origin_hdr = self.headers.get("Origin")
                if origin_hdr is not None and origin_hdr != expected_origin:
                    self.reply_json(403, {"error": "FORBIDDEN_ORIGIN"})
                    return
                if content_type != "application/json":
                    self.reply_json(400, {"error": "INVALID_CONTENT_TYPE"})
                    return
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 4096:
                        raise ValueError()
                    payload = json.loads(self.rfile.read(size).decode("utf-8"))
                    if not isinstance(payload, dict):
                        raise ValueError()
                    status_code, result = execute_simulation(
                        payload.get("payment_id") or payload.get("paymentId"),
                        raw_amount=payload.get("amount"),
                        raw_code=payload.get("code"),
                        raw_content=payload.get("content"),
                        code_explicit=("code" in payload),
                        omit_code=bool(payload.get("omit_code") or payload.get("omitCode")),
                        scenario=payload.get("scenario"),
                        replay=bool(payload.get("replay")),
                        idempotency_key=payload.get("idempotency_key") or payload.get("idempotencyKey"),
                    )
                    self.reply_json(status_code, result)
                except (ValueError, UnicodeError):
                    self.reply_json(400, {"error": "INVALID_REQUEST"})
                except (OSError, TimeoutError, RuntimeError, subprocess.SubprocessError):
                    self.reply_json(503, {"error": "BACKEND_UNREACHABLE"})
                return

            if self.headers.get("Origin") != expected_origin:
                self.reply(403, b"Forbidden")
                return
            if self.path != "/confirm" or content_type != "application/x-www-form-urlencoded":
                self.reply(400, b"Invalid request")
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 4096:
                    raise ValueError()
                fields = parse_qs(
                    self.rfile.read(size).decode("utf-8"),
                    keep_blank_values=True,
                    max_num_fields=10,
                    strict_parsing=True,
                )
                if not hmac.compare_digest(fields.get("csrf", [""])[0].encode("utf-8"), csrf.encode("utf-8")):
                    self.reply(403, b"Forbidden")
                    return
                payment_id_raw = (fields.get("payment_id", [""])[0] or "").strip() or None
                raw_amount = fields["amount"][0] if "amount" in fields else None
                raw_code = fields["code"][0] if "code" in fields else None
                raw_content = fields["content"][0] if "content" in fields else None
                omit_code = fields.get("omit_code", [""])[0] == "1"
                scenario = fields.get("scenario", [""])[0]
                replay = fields.get("replay", [""])[0] == "1"

                status_code, result = execute_simulation(
                    payment_id_raw,
                    raw_amount=raw_amount,
                    raw_code=raw_code,
                    raw_content=raw_content,
                    code_explicit=(omit_code or ("code" in fields and bool((raw_code or "").strip()))),
                    omit_code=omit_code,
                    scenario=scenario,
                    replay=replay,
                )
                self.reply(
                    status_code,
                    page(store.payments(), csrf, result["notice"], app_url=self.current_app_url(),
                         mode_label=mode_label, bank_account=account),
                )
            except (ValueError, UnicodeError):
                self.reply(400, b"Invalid request")
            except (OSError, TimeoutError, RuntimeError, subprocess.SubprocessError):
                self.reply(
                    503,
                    page([], csrf, "Chưa nhận được xác nhận từ backend. Tải lại danh sách để xem kết quả trước khi thử lại.",
                         app_url=self.current_app_url(), mode_label=mode_label, bank_account=account),
                )

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default=None, help="Bind host (127.0.0.1, 0.0.0.0, or private LAN IPv4)")
    args = parser.parse_args()
    env = dict(os.environ)
    bind_host = resolve_bind_host(args.host, env)
    env["STAYFINDER_BIND_HOST"] = bind_host
    api, port = configuration(env)
    server = ThreadingHTTPServer(
        (bind_host, port),
        handler(PaymentStore(env), api, port, env["SEPAY_WEBHOOK_SECRET"],
                env["SEPAY_BANK_ACCOUNT_NUMBER"], env, bind_host=bind_host),
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
