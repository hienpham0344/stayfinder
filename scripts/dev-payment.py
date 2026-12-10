#!/usr/bin/env python3
"""Loopback control page for official SePay sandbox transactions."""
import hmac
import html
import importlib.util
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


def configuration(env):
    if env.get("PGHOST") not in ("127.0.0.1", "localhost") or env.get("PGDATABASE") != "stayfinder_demo":
        raise ValueError("Trang thanh toán chỉ dùng PostgreSQL cục bộ của stayfinder_demo.")
    api = env.get("DEV_API_URL", "http://127.0.0.1:" + env.get("STAYFINDER_DEV_API_PORT", "49517"))
    parsed = urlsplit(api)
    if (parsed.scheme != "http" or parsed.hostname != "127.0.0.1" or not parsed.port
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


def page(payments, csrf, notice=""):
    cards = []
    for payment in payments:
        payment_id = str(uuid.UUID(payment["id"]))
        booking_id = str(uuid.UUID(payment["booking_id"]))
        amount = f'{payment["amount"]:,}'.replace(",", ".")
        status = "Chờ thanh toán" if payment["payable"] else {
            "confirmed": "Đã xác nhận", "completed": "Đã hoàn tất", "cancelled": "Đã hủy",
        }.get(payment["booking_status"], "Đã hết hạn hoặc đã xử lý")
        button = (f'<form method="post" action="/confirm"><input type="hidden" name="csrf" value="{csrf}">'
                  f'<input type="hidden" name="payment_id" value="{payment_id}">'
                  '<button type="submit">Gửi giao dịch SePay sandbox</button></form>') if payment["payable"] else ""
        cards.append(f'<article><h2>{amount} ₫</h2><p>{status}</p><p>Mã đơn<br><code>{booking_id}</code></p>'
                     f'<p>Nội dung chuyển khoản<br><code>{payment_code(payment_id)}</code></p>{button}</article>')
    return ("""<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Thanh toán thử StayFinder</title><style>
body{font:16px/1.6 system-ui,sans-serif;background:#f4f7f5;color:#183b32;margin:0;padding:24px}
main{max-width:640px;margin:auto}h1{font-size:26px;line-height:1.3}h2{font-size:22px;margin:0}
article{background:white;border:1px solid #d8e3dc;border-radius:16px;padding:20px;margin:16px 0}
button,a{font:inherit}button{background:#17634e;color:white;border:0;border-radius:10px;padding:12px 18px;cursor:pointer}
a{color:#17634e}code{overflow-wrap:anywhere}aside{background:#e1eee7;padding:12px;border-radius:10px}
</style><main><h1>Thanh toán SePay sandbox</h1>
<p>Tạo đơn và bấm “Tạo mã thanh toán SePay” trong app. Tải lại trang này, chọn mã đơn rồi gửi giao dịch thử tới SePay sandbox.
App sẽ nhận trạng thái do backend xác nhận.</p><p>SePay gửi webhook có chữ ký qua CLI tới backend trên máy này. Giao dịch sử dụng Test mode.</p>
<p><a href="http://127.0.0.1:49519/" target="_blank" rel="noopener">Mở StayFinder</a> · <a href="/">Tải lại danh sách</a></p>"""
            + ("<aside role=\"status\">" + html.escape(notice) + "</aside>" if notice else "")
            + "".join(cards) + ("<article>Chưa có mã thanh toán. Hãy tạo mã trong app rồi tải lại trang.</article>" if not cards else "")
            + "</main></html>").encode()


def handler(store, api, port, secret, account, env=None):
    csrf = secrets.token_urlsafe(32)
    allowed_host = "127.0.0.1:" + str(port)
    origin = "http://" + allowed_host
    mutation = threading.Lock()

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

        def allowed(self):
            return self.headers.get("Host") == allowed_host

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
            if self.path != "/":
                self.reply(404, b"Not found")
                return
            try:
                self.reply(200, page(store.payments(), csrf))
            except (RuntimeError, ValueError, subprocess.SubprocessError):
                self.reply(503, page([], csrf, "Chưa đọc được dữ liệu. Kiểm tra terminal đang chạy dev.sh."))

        def do_POST(self):
            if not self.allowed() or self.headers.get("Origin") != origin:
                self.reply(403, b"Forbidden")
                return
            if self.path != "/confirm" or self.headers.get("Content-Type") != "application/x-www-form-urlencoded":
                self.reply(400, b"Invalid request")
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 1024:
                    raise ValueError()
                fields = parse_qs(self.rfile.read(size).decode(), max_num_fields=4, strict_parsing=True)
                if not hmac.compare_digest(fields.get("csrf", [""])[0].encode(), csrf.encode()):
                    self.reply(403, b"Forbidden")
                    return
                payment_id = str(uuid.UUID(fields.get("payment_id", [""])[0]))
                payments = store.payments(payment_id)
                if not payments or not payments[0]["payable"]:
                    self.reply(409, page(store.payments(), csrf, "Đơn đã xử lý hoặc hết hạn. Tải lại app để xem trạng thái."))
                    return
                with mutation:
                    payments = store.payments(payment_id)
                    if not payments or not payments[0]["payable"]:
                        self.reply(409, page(store.payments(), csrf, "Đơn đã được xử lý. Tải lại app để xem trạng thái."))
                        return
                    options = {"replay": True} if fields.get("replay", [""])[0] == "1" else {}
                    SEPAY.simulate(payment_id, payments[0]["amount"], payment_code(payment_id), env or os.environ,
                                   **options)
                deadline = time.monotonic() + 15
                while time.monotonic() < deadline:
                    current = store.payments(payment_id)
                    if current and current[0]["status"] == "success":
                        break
                    time.sleep(0.5)
                current = store.payments(payment_id)
                confirmed = current and current[0]["status"] == "success" and current[0]["booking_status"] in ("confirmed", "completed")
                notice = "Backend đã xác nhận thanh toán. Quay lại app để xem biên nhận." if confirmed else "SePay đã nhận giao dịch thử. Tải lại app để kiểm tra trạng thái đơn."
                self.reply(200, page(store.payments(), csrf, notice))
            except (ValueError, UnicodeError):
                self.reply(400, b"Invalid request")
            except (OSError, TimeoutError, RuntimeError, subprocess.SubprocessError):
                self.reply(503, page([], csrf, "Chưa nhận được xác nhận từ backend. Tải lại danh sách để xem kết quả trước khi thử lại."))

    return Handler


def main():
    env = dict(os.environ)
    api, port = configuration(env)
    server = ThreadingHTTPServer(("127.0.0.1", port), handler(PaymentStore(env), api, port,
                                env["SEPAY_WEBHOOK_SECRET"], env["SEPAY_BANK_ACCOUNT_NUMBER"], env))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
