#!/usr/bin/env python3
"""Exercise the running local demo using real HTTP APIs and SePay sandbox / local simulator.

Run after `bash dev.sh --no-open` (or `bash dev.sh --offline-sepay --no-open`).
Creates isolated QA accounts/data; never resets the demo database. Credentials stay
in the ignored, mode-0600 qa-roles.json.
"""
import contextlib
import datetime as dt
import importlib.util
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = Path(os.environ.get("STAYFINDER_QA_RUNTIME_DIR", str(ROOT / ".local/stayfinder")))
PG_PORT = os.environ.get("STAYFINDER_QA_PGPORT", "49516")
API = os.environ.get("STAYFINDER_QA_API_URL", "http://127.0.0.1:49517").rstrip("/")
OTA_MOCK_PORTS = tuple(
    int(part.strip()) for part in os.environ.get("STAYFINDER_QA_OTA_PORTS", "8091,8092").split(",") if part.strip()
)
PRIVATE = RUNTIME / "qa-roles.json"
REPORT = RUNTIME / "qa-three-roles-report.json"
OK_QUOTE_STATUSES = {"AVAILABLE", "OK"}


class Failure(RuntimeError):
    """Only messages constructed here may be shown in terminal/report."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / filename)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


def write_private(path, value):
    temporary = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w") as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    temporary.replace(path)


def require(condition, message):
    if not condition:
        raise Failure(message)


def uid(value):
    return str(uuid.UUID(str(value)))


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


class Check:
    def __init__(self):
        self.run_id = uuid.uuid4().hex[:12]
        self.private = {"runId": self.run_id, "api": API, "accounts": {}, "ids": {}}
        self.report = {
            "runId": self.run_id,
            "startedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
            "target": f"local stayfinder_demo :{PG_PORT} / backend {API}",
            "paymentProvider": "SePay sandbox / local signed webhook",
            "cases": [],
            "fixtures": ["QA admin bootstrap", "separate completed booking for review & earned points"],
            "notCovered": [
                "native Android/iOS",
                "webhook signatures/races and lifecycle clock: integration suite",
                "browser interaction: separate UI check",
            ],
        }
        self.http = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
        self.dev = module("stayfinder_qa_dev", "dev.py")
        self.sepay = module("stayfinder_qa_sepay", "dev-sepay.py")
        java, postgres, node, _ = self.dev.toolchain()
        self.env = self.dev.local_environment(java, postgres, node)
        self.env["PGPORT"] = PG_PORT
        require((RUNTIME / "credentials.json").is_file(), "Start dev.sh before QA; local credentials are absent")
        creds = json.loads((RUNTIME / "credentials.json").read_text())
        self.env["PGPASSWORD"] = creds["database"]
        self.env["SEPAY_WEBHOOK_SECRET"] = creds["webhook"]
        runtime_mode_file = RUNTIME / "runtime-mode.json"
        if runtime_mode_file.is_file():
            runtime_meta = json.loads(runtime_mode_file.read_text())
            self.env["DEV_PAYMENT_MODE"] = runtime_meta.get("paymentMode", "official")
            self.env["SEPAY_BANK_ACCOUNT_NUMBER"] = runtime_meta.get("bankAccount", "STAYFINDER001")
            self.env["SEPAY_BANK_CODE"] = runtime_meta.get("bankCode", "MB")
            self.env["DEV_API_URL"] = runtime_meta.get("localApiUrl", API)
            self.report["paymentProvider"] = (
                "official SePay sandbox" if self.env["DEV_PAYMENT_MODE"] == "official" else "local signed SePay simulator"
            )
        self.psql = str(postgres.parent / "psql")
        require(self.env["PGHOST"] == "127.0.0.1" and self.env["PGPORT"] == PG_PORT
                and self.env["PGDATABASE"] == "stayfinder_demo", "Refusing non-demo database target")
        require(self.sql("select current_database() || '|' || inet_server_port()") == f"stayfinder_demo|{PG_PORT}",
                "Database identity differs from the dedicated local demo")
        self.today = dt.datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
        self.save()

    def save(self):
        write_private(PRIVATE, self.private)
        write_private(REPORT, self.report)

    def sql(self, statement):
        try:
            result = subprocess.run([self.psql, "-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1"],
                                    input=statement + ";\n", env=self.env, capture_output=True, text=True, timeout=15)
        except (OSError, subprocess.TimeoutExpired):
            raise Failure("Local database command could not complete") from None
        require(result.returncode == 0, "Local database assertion or QA fixture failed; raw SQL diagnostics suppressed")
        return result.stdout.strip()

    def probe_ota_mocks_running(self):
        for port in OTA_MOCK_PORTS:
            try:
                with self.http.open(f"http://127.0.0.1:{port}/actuator/health", timeout=2) as resp:
                    if resp.status == 200:
                        return True
            except (urllib.error.URLError, TimeoutError, OSError):
                continue
        return False

    def api(self, method, path, account=None, body=None, expected=200, token=None):
        require(path.startswith("/api/") or path == "/actuator/health", "Refusing non-API path")
        headers = {"Accept": "application/json"}
        if account:
            token = self.private["accounts"][account]["token"]
        if token:
            headers["Authorization"] = "Bearer " + token
        encoded = None
        if body is not None:
            encoded = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        try:
            with self.http.open(urllib.request.Request(API + path, encoded, headers, method=method), timeout=20) as response:
                status, raw = response.status, response.read(2_000_000)
        except urllib.error.HTTPError as error:
            status, raw = error.code, error.read(2_000_000)
        except (urllib.error.URLError, TimeoutError, OSError):
            raise Failure("Local backend request could not complete: " + method + " " + path.split("?")[0]) from None
        try:
            parsed = json.loads(raw)
        except (ValueError, UnicodeError):
            raise Failure("Backend returned non-JSON response: " + str(status)) from None
        code = parsed.get("code", "UNKNOWN")
        code = code if isinstance(code, str) and re.fullmatch(r"[A-Z_]{1,64}", code) else "UNKNOWN"
        require(status == expected, f"{method} {path.split('?')[0]} expected HTTP {expected}, received {status} ({code})")
        if expected >= 400:
            return code
        if path == "/actuator/health":
            return parsed
        require(code == "SUCCESS", "Successful HTTP response lacks SUCCESS envelope")
        return parsed.get("result")

    @contextlib.contextmanager
    def case(self, name):
        print("RUN " + name, flush=True)
        row = {"name": name, "status": "RUNNING"}
        self.report["cases"].append(row)
        self.save()
        try:
            yield row
        except Exception as error:
            row.update(status="FAIL", error=str(error) if isinstance(error, Failure) else "Unexpected " + type(error).__name__ + "; details suppressed")
            self.save()
            raise
        else:
            row["status"] = "PASS"
            self.save()
            print("PASS " + name, flush=True)

    def login(self, name):
        account = self.private["accounts"][name]
        auth = self.api("POST", "/api/auth/login", body={"email": account["email"], "password": account["password"]})
        account.update(token=auth["token"], user=auth["user"])
        self.save()

    def rows(self, path, account):
        rows = []
        for page in range(100):
            data = self.api("GET", path + ("&" if "?" in path else "?") + f"page={page}&size=100", account)
            rows.extend(data["content"])
            if data["last"]:
                return rows
        raise Failure("Pagination exceeded QA bound")

    def owned_property(self, stay):
        return self.api("GET", "/api/partner/accommodations/" + stay, "partnerA")

    def moderate(self, stay, status="ACTIVE"):
        current = self.owned_property(stay)["accommodation"]
        return self.api("POST", f"/api/admin/accommodations/{stay}/moderation", "admin",
                        {"status": status, "reason": "QA " + self.run_id, "version": current["version"]})

    def create_property(self, suffix):
        options = self.api("GET", "/api/partner/accommodations/catalog-options", "partnerA")
        require(options["accommodationTypes"] and options["roomTypes"], "Demo catalog seed is missing")
        body = {"name": "QA Stay " + self.run_id + " " + suffix, "address": "Hà Nội, Việt Nam", "description": "QA three-role fixture",
                "typeId": options["accommodationTypes"][0]["id"], "basePrice": 1000000,
                "latitude": 21.03, "longitude": 105.85,
                "imageUrls": ["https://images.unsplash.com/photo-1566073771259-6a8506099945"], "featureIds": []}
        stay = self.api("POST", "/api/partner/accommodations", "partnerA", body)["accommodation"]["id"]
        room_body = {"roomTypeId": options["roomTypes"][0]["id"], "name": "QA Deluxe " + suffix,
                     "description": "QA room", "price": 1000000, "capacity": 2, "status": "AVAILABLE"}
        room = self.api("POST", f"/api/partner/accommodations/{stay}/rooms", "partnerA", room_body)
        return stay, room, body, room_body

    def booking_request(self, day_offset=30, voucher=True):
        check_in = self.today + dt.timedelta(days=day_offset)
        value = {"accommodationId": self.private["ids"]["stay"], "roomId": self.private["ids"]["room"],
                 "checkIn": check_in.isoformat(), "checkOut": (check_in + dt.timedelta(days=1)).isoformat(),
                 "quantity": 1, "guests": 2, "promotionCode": self.private["promotionCode"]}
        if voucher:
            value["voucherId"] = self.private["ids"]["voucher"]
        return value

    def promotion(self):
        return next(row for row in self.rows("/api/partner/promotions", "partnerA") if row["id"] == self.private["ids"]["promotion"])

    def check_demo_logins_and_seeded_loyalty(self):
        roles = ("customer", "partner", "admin")
        emails = {role: role + ".demo@stayfinder.local" for role in roles}
        seeded = self.sql("select count(*) from users where lower(btrim(email)) in ("
                          + ",".join(literal(email) for email in emails.values()) + ")")
        if seeded == "0":
            return
        with self.case("seeded demo accounts can log in and customer has earned loyalty ledger") as row:
            require(seeded == str(len(roles)), "Demo accounts are only partially seeded")
            tokens = {}
            for role, email in emails.items():
                auth = self.api("POST", "/api/auth/login", body={"email": email, "password": "StayFinder@2026"})
                require(auth.get("token") and auth["user"]["role"] == role.upper(),
                        f"Seeded {role} login returned the wrong role or no token")
                tokens[role] = auth["token"]
            reward_acc = self.api("GET", "/api/rewards/account", token=tokens["customer"])
            earned_seeded = self.sql(
                "select coalesce(sum(delta), 0) from reward_ledger l join users u on u.id = l.user_id "
                "where lower(btrim(u.email)) = 'customer.demo@stayfinder.local' and l.source_type = 'COMPLETED'"
            )
            require(int(earned_seeded) >= 2000, "Demo customer lacks seeded 2,000 earned COMPLETED loyalty points")
            require(isinstance(reward_acc.get("points"), int) and reward_acc["points"] >= 0,
                    "Demo customer reward account endpoint returned invalid balance")
            row["demoCustomerPoints"] = reward_acc["points"]

    def check_discovery_endpoints(self, stay, room):
        check_in = self.today + dt.timedelta(days=30)
        check_out = check_in + dt.timedelta(days=2)
        nights = (check_out - check_in).days
        dates = {"checkIn": check_in.isoformat(), "checkOut": check_out.isoformat(), "guests": 2}
        mocks_running = self.probe_ota_mocks_running()
        with self.case("price comparison verifies live OTA quotes and numerical bestValue integrity") as row:
            query = urllib.parse.urlencode({**dates, "roomId": room, "rooms": 1})
            result = self.api("GET", f"/api/accommodations/{stay}/price-comparison?{query}")
            expected = {"accommodationId": stay, "roomId": room, "rooms": 1, "guests": 2, "nights": nights}
            require(isinstance(result, dict) and all(result.get(key) == value for key, value in expected.items()),
                    "Price comparison trip differs")
            quotes = result.get("quotes")
            require(isinstance(quotes, list) and len(quotes) == 3 and all(isinstance(quote, dict) for quote in quotes)
                    and {quote.get("provider") for quote in quotes} == {"STAYFINDER", "BOOKING", "AGODA"},
                    "Price comparison providers differ")
            valid_statuses = OK_QUOTE_STATUSES | {"UNAVAILABLE", "TIMEOUT", "PROVIDER_ERROR"}
            ok_quotes = []
            ota_ok_count = 0
            for quote in quotes:
                provider, status = quote["provider"], quote.get("status")
                require(status in valid_statuses, f"Unexpected quote status for {provider}")
                if provider == "STAYFINDER":
                    require(status in OK_QUOTE_STATUSES, "StayFinder quote is unavailable")
                if status in OK_QUOTE_STATUSES:
                    ok_quotes.append(quote)
                    if provider in ("BOOKING", "AGODA"):
                        ota_ok_count += 1
                    total = quote.get("totalPrice")
                    nightly = quote.get("pricePerNight")
                    taxes = quote.get("taxesAndFees", 0)
                    require(quote.get("currency") == "VND" and type(total) in (int, float) and total > 0,
                            f"Invalid price or currency for {provider}")
                    require(all(type(val) in (int, float) and val >= 0 for val in (nightly, taxes)),
                            f"Invalid price breakdown for {provider}")
                    require(round(nightly * nights + taxes) == round(total),
                            f"Quote arithmetic mismatch for {provider}: {nightly}*{nights}+{taxes} != {total}")
                else:
                    require(quote.get("bestValue") is False, f"Non-OK quote {provider} marked bestValue=True")

            if mocks_running or os.environ.get("STAYFINDER_QA_REQUIRE_OTA", "true").lower() == "true":
                require(mocks_running and ota_ok_count >= 1,
                        "Expected at least one OTA provider (BOOKING or AGODA) to return an OK/AVAILABLE quote when mocks run")

            lowest_total = min(round(q["totalPrice"]) for q in ok_quotes)
            for quote in ok_quotes:
                expected_best = round(quote["totalPrice"]) == lowest_total
                require(quote.get("bestValue") is expected_best,
                        f"Numerical bestValue mismatch on {quote['provider']} (total={quote['totalPrice']}, min={lowest_total})")

            row["dataMode"] = result.get("dataMode")
            row["quoteStatuses"] = {quote["provider"]: quote["status"] for quote in quotes}
            row["bestValueProviders"] = [q["provider"] for q in quotes if q.get("bestValue")]

        with self.case("anonymous and authenticated recommendations return accommodations"):
            query = urllib.parse.urlencode({**dates, "limit": 5})
            for path, account in (("/api/recommendations?limit=5", None), ("/api/recommendations?" + query, "customer")):
                result = self.api("GET", path, account)
                require(isinstance(result, list) and 1 <= len(result) <= 5, "Recommendations list size is invalid")
                keys = {"id", "name", "address", "basePrice", "status"}
                require(all(isinstance(item, dict) and keys.issubset(item) for item in result),
                        "A recommendation is missing accommodation fields")

    def run(self):
        with self.case("local health and fresh QA accounts"):
            require(self.api("GET", "/actuator/health")["status"] == "UP", "Backend is not healthy")
            for name in ("customer", "customer2", "admin", "partnerA", "partnerB"):
                account = {"email": f"qa-{self.run_id}-{name.lower()}@example.test", "password": secrets.token_urlsafe(24)}
                auth = self.api("POST", "/api/auth/register", body={"fullName": "QA " + name + " " + self.run_id, **account}, expected=201)
                account.update(token=auth["token"], user=auth["user"])
                self.private["accounts"][name] = account
                self.save()
            admin = self.private["accounts"]["admin"]
            count = self.sql("with changed as (update users set role='admin',auth_version=auth_version+1,version=version+1 where id="
                             + literal(uid(admin["user"]["id"])) + " and role='customer' and email=" + literal(admin["email"])
                             + " returning id) select count(*) from changed")
            require(count == "1", "QA admin bootstrap did not update exactly the newly registered account")
            self.login("admin")
            require(self.private["accounts"]["admin"]["user"]["role"] == "ADMIN", "QA admin role was not applied")

        self.check_demo_logins_and_seeded_loyalty()

        with self.case("Partner applications rejection, approval and stale-session rejection"):
            for name in ("partnerA", "partnerB"):
                old_token = self.private["accounts"][name]["token"]
                body = {"businessName": "QA " + name + " " + self.run_id, "description": "QA partner application"}
                app = self.api("POST", "/api/partner-applications", name, body)
                if name == "partnerA":
                    rejected = self.api("POST", f"/api/admin/partner-applications/{app['id']}/decision", "admin",
                                        {"approved": False, "reason": "QA rejection before resubmission", "version": app["version"]})
                    require(rejected["status"] == "REJECTED", "Application rejection not persisted")
                    app = self.api("POST", "/api/partner-applications", name, body)
                approved = self.api("POST", f"/api/admin/partner-applications/{app['id']}/decision", "admin",
                                    {"approved": True, "reason": "QA approved", "version": app["version"]})
                require(approved["status"] == "APPROVED", "Application approval not persisted")
                self.api("GET", "/api/users/me", token=old_token, expected=401)
                self.login(name)
                require(self.private["accounts"][name]["user"]["role"] == "PARTNER", "Approved user is not PARTNER")

        with self.case("role denial and Customer profile"):
            self.api("GET", "/api/admin/users", "customer", expected=403)
            self.api("GET", "/api/partner/accommodations", "customer", expected=403)
            self.api("GET", "/api/admin/statistics", "partnerA", expected=403)
            profile = self.api("PATCH", "/api/users/me", "customer", {"fullName": "QA Khách " + self.run_id, "phone": "0900000001"})
            require(profile["fullName"] == "QA Khách " + self.run_id, "Profile update not persisted")

        with self.case("Partner property approval, discovery, wishlist and ownership"):
            stay, room, _, _ = self.create_property("Main")
            self.private["ids"].update(stay=stay, room=room["id"])
            self.api("GET", "/api/accommodations/" + stay, expected=404)
            self.moderate(stay)
            self.api("GET", "/api/accommodations/" + stay)
            self.api("GET", "/api/partner/accommodations/" + stay, "partnerB", expected=404)
            query = urllib.parse.urlencode({"q": "QA Stay " + self.run_id, "guests": 2, "checkIn": str(self.today + dt.timedelta(days=30)), "checkOut": str(self.today + dt.timedelta(days=31))})
            require(any(row["id"] == stay for row in self.api("GET", "/api/accommodations?" + query)["content"]), "Approved stay absent from matching search")
            self.api("PUT", "/api/favorites/" + stay, "customer")
            require(any(row["id"] == stay for row in self.rows("/api/favorites/accommodations", "customer")), "Wishlist item missing")
            require(not self.rows("/api/favorites/accommodations", "partnerB"), "Wishlist leaked between accounts")
            self.api("DELETE", "/api/favorites/" + stay, "customer")
            require(not self.rows("/api/favorites/accommodations", "customer"), "Wishlist removal failed")
            self.api("PUT", "/api/favorites/" + stay, "customer")

        self.check_discovery_endpoints(stay, room["id"])

        with self.case("secondary property rejection, edit, reapproval and deactivation"):
            stay, room, body, room_body = self.create_property("Secondary")
            self.private["ids"]["secondaryStay"] = stay
            self.moderate(stay, "INACTIVE")
            self.api("GET", "/api/accommodations/" + stay, expected=404)
            current = self.owned_property(stay)
            self.api("PUT", "/api/partner/accommodations/" + stay, "partnerA", {**body, "name": body["name"] + " edited", "version": current["accommodation"]["version"]})
            self.moderate(stay)
            updated = self.api("PUT", f"/api/partner/accommodations/{stay}/rooms/{room['id']}", "partnerA", {**room_body, "price": 1100000, "version": room["version"]})
            self.moderate(stay)
            self.api("POST", f"/api/partner/accommodations/{stay}/rooms/{room['id']}/deactivate", "partnerA", {"version": updated["version"]})
            current = self.owned_property(stay)["accommodation"]
            self.api("POST", f"/api/partner/accommodations/{stay}/deactivate", "partnerA", {"version": current["version"]})
            self.api("GET", "/api/accommodations/" + stay, expected=404)

        completed_booking_id = self.completed_fixture(earn_points=2000)

        with self.case("Partner promotion and earned-stay reward redemption"):
            promo = self.api("POST", "/api/partner/promotions", "partnerA", {"accommodationId": self.private["ids"]["stay"],
                    "code": "QA20" + self.run_id.upper(), "title": "QA giảm 20%", "discountPercent": 20,
                    "minSpend": 900000, "usageLimit": 2, "validUntil": str(self.today + dt.timedelta(days=90))})
            self.private["ids"]["promotion"] = promo["id"]
            self.private["promotionCode"] = promo["code"]
            self.api("POST", f"/api/partner/promotions/{promo['id']}/status", "partnerB", {"active": False, "version": promo["version"]}, expected=404)
            require(not self.rows("/api/partner/promotions", "partnerB"), "Partner promotion list leaked")
            require(self.api("GET", "/api/rewards/account", "customer")["points"] == 2000, "Earned points from completed stay missing")
            catalog = self.api("POST", "/api/admin/reward-catalog", "admin", {"name": "QA voucher " + self.run_id, "pointsCost": 1000,
                       "discountAmount": 100000, "minSpend": 900000, "validityDays": 30, "enabled": True, "version": 0})
            voucher = self.api("POST", "/api/rewards/redeem", "customer", {"catalogId": catalog["id"], "idempotencyKey": str(uuid.uuid4())})
            self.private["ids"].update(voucher=voucher["id"], rewardCatalog=catalog["id"])

        with self.case("stacked quote uses original minimum spend and has no side effects") as row:
            customer = uid(self.private["accounts"]["customer"]["user"]["id"])
            before = self.sql("select count(*) from bookings where user_id=" + literal(customer))
            for _ in range(2):
                quote = self.api("POST", "/api/bookings/quote", "customer", self.booking_request())
                require([quote[k] for k in ("subtotal", "promotionDiscountAmount", "rewardDiscountAmount", "totalPrice")] == [1000000, 200000, 100000, 700000], "Stacked quote differs from 1000000 - 20% - 100000")
            require(before == self.sql("select count(*) from bookings where user_id=" + literal(customer)), "Quote created a booking")
            require(self.promotion()["reserved"] == 0, "Quote reserved promotion quota")
            vouchers = self.rows("/api/rewards/vouchers", "customer")
            require(next(v for v in vouchers if v["id"] == self.private["ids"]["voucher"])["status"] == "AVAILABLE", "Quote reserved reward voucher")
            row["amounts"] = {"subtotal": 1000000, "partnerDiscount": 200000, "rewardDiscount": 100000, "payable": 700000}

        with self.case("SePay webhook confirms stacked booking and management revenue") as row:
            partner_baseline = self.api("GET", "/api/partner/statistics", "partnerA")["receivedRevenue"]
            require(partner_baseline == 2000000, "Partner baseline revenue from completed fixture differs")
            baseline = self.api("GET", "/api/admin/statistics", "admin")["receivedRevenue"]
            request = self.booking_request()
            booking = self.api("POST", "/api/bookings", "customer", request)
            require(booking["totalPrice"] == 700000 and booking["status"] == "PENDING", "Held price/status is incorrect")
            self.private["ids"]["paidBooking"] = booking["id"]
            self.private["trip"] = request
            payment = self.api("POST", f"/api/bookings/{booking['id']}/payments", "customer")
            self.private["ids"]["payment"] = payment["id"]
            self.save()
            require(payment["amount"] == 700000, "Payment amount differs from held total")
            require(self.promotion()["reserved"] == 1, "Hold did not reserve promotion quota")
            self.sepay.simulate(payment["id"], int(payment["amount"]), payment["paymentCode"], self.env)
            deadline = time.monotonic() + 60
            while time.monotonic() < deadline:
                booking = self.api("GET", f"/api/bookings/{booking['id']}", "customer")
                if booking["status"] == "CONFIRMED":
                    break
                time.sleep(1)
            require(booking["status"] == "CONFIRMED", "SePay webhook did not confirm booking within 60 seconds")
            require(self.promotion()["used"] == 1 and self.promotion()["reserved"] == 0, "Payment did not consume promotion once")
            require(self.api("GET", "/api/partner/statistics", "partnerA")["receivedRevenue"] - partner_baseline == 700000,
                    "Partner revenue differs from settled amount")
            require(self.api("GET", "/api/admin/statistics", "admin")["receivedRevenue"] - baseline == 700000, "Admin revenue change differs from settled amount")
            require(self.api("GET", f"/api/partner/bookings/{booking['id']}", "partnerA")["booking"]["totalPrice"] == 700000, "Partner booking price differs")
            self.api("GET", f"/api/partner/bookings/{booking['id']}", "partnerB", expected=404)
            self.api("GET", f"/api/bookings/{booking['id']}", "partnerB", expected=404)
            row.update(bookingId=booking["id"], paymentId=payment["id"], amount=700000, statusAfterWebhook="CONFIRMED")

        with self.case("per-user promotion cap and cancelled hold release on the last promotion slot"):
            self.api("POST", "/api/bookings/quote", "customer", self.booking_request(33, False), expected=409)
            self.api("POST", "/api/bookings", "customer", self.booking_request(33, False), expected=409)
            booking = self.api("POST", "/api/bookings", "customer2", self.booking_request(33, False))
            require(booking["totalPrice"] == 800000 and self.promotion()["reserved"] == 1, "Second customer hold did not reserve last slot")
            self.api("POST", "/api/bookings/quote", "customer2", self.booking_request(35, False), expected=409)
            self.api("POST", f"/api/bookings/{booking['id']}/cancel", "customer2")
            self.api("POST", f"/api/bookings/{booking['id']}/cancel", "customer2")
            require(self.promotion()["used"] == 1 and self.promotion()["reserved"] == 0, "Cancellation failed to release quota exactly once")
            require(self.api("POST", "/api/bookings/quote", "customer2", self.booking_request(35, False))["totalPrice"] == 800000, "Released quota is not reusable")
            self.private["ids"]["cancelledBooking"] = booking["id"]

        with self.case("pre-check-in CONFIRMED cancellation opens BOOKING_CANCELLED_REFUND and Admin completes refund") as row:
            revenue_before = self.api("GET", "/api/partner/statistics", "partnerA")["receivedRevenue"]
            booking2 = self.api("POST", "/api/bookings", "customer2", self.booking_request(36, False))
            require(booking2["totalPrice"] == 800000 and booking2["status"] == "PENDING", "Second customer booking price/status differs")
            payment2 = self.api("POST", f"/api/bookings/{booking2['id']}/payments", "customer2")
            require(payment2["amount"] == 800000, "Second customer payment amount differs")
            self.sepay.simulate(payment2["id"], int(payment2["amount"]), payment2["paymentCode"], self.env)
            deadline = time.monotonic() + 60
            while time.monotonic() < deadline:
                booking2 = self.api("GET", f"/api/bookings/{booking2['id']}", "customer2")
                if booking2["status"] == "CONFIRMED":
                    break
                time.sleep(1)
            require(booking2["status"] == "CONFIRMED", "SePay webhook did not confirm second customer booking within 60 seconds")
            require(self.promotion()["used"] == 2 and self.promotion()["reserved"] == 0, "Second payment did not consume second promotion slot")
            require(self.api("GET", "/api/partner/statistics", "partnerA")["receivedRevenue"] - revenue_before == 800000,
                    "Partner revenue did not increase after second confirmed payment")

            cancelled2 = self.api("POST", f"/api/bookings/{booking2['id']}/cancel", "customer2")
            require(cancelled2["status"] == "CANCELLED", "Pre-check-in CONFIRMED cancellation did not transition to CANCELLED")
            require(self.promotion()["used"] == 1 and self.promotion()["reserved"] == 0,
                    "Pre-check-in CONFIRMED cancellation did not release consumed promotion slot")

            anomalies = self.rows(
                f"/api/admin/payment-anomalies?reason=BOOKING_CANCELLED_REFUND&bookingId={booking2['id']}", "admin"
            )
            require(len(anomalies) == 1, "Expected exactly one BOOKING_CANCELLED_REFUND anomaly case")
            anomaly = anomalies[0]
            require(anomaly["caseReason"] == "BOOKING_CANCELLED_REFUND"
                    and anomaly["caseStatus"] == "OPEN"
                    and anomaly["paymentId"] == payment2["id"]
                    and anomaly["refundDueAmount"] == 800000,
                    "BOOKING_CANCELLED_REFUND anomaly fields differ")

            refund = self.api("POST", f"/api/admin/payment-anomalies/{anomaly['id']}/refunds", "admin", {
                "requestId": str(uuid.uuid4()),
                "expectedVersion": anomaly["version"],
                "note": "QA pre-check-in cancelled booking refund approval",
                "evidenceReference": "QA-CANCEL-REFUND-" + self.run_id.upper(),
            })
            require(refund["status"] == "PENDING" and refund["amount"] == 800000, "Created refund is not PENDING for 800000")

            completed_refund = self.api("POST", f"/api/admin/payment-refunds/{refund['id']}/complete", "admin", {
                "requestId": str(uuid.uuid4()),
                "expectedVersion": refund["version"],
                "refundReference": "FTQAREFUND" + self.run_id.upper(),
                "note": "QA bank transfer refund settled",
                "evidenceReference": "QA-REFUND-BANK-" + self.run_id.upper(),
            })
            require(completed_refund["status"] == "SUCCEEDED", "Completed refund status is not SUCCEEDED")

            refunded_payments = self.rows("/api/admin/payments?status=REFUNDED", "admin")
            require(any(p["id"] == payment2["id"] and p["status"] == "REFUNDED" for p in refunded_payments),
                    "Refunded payment is absent from /api/admin/payments?status=REFUNDED")
            require(self.api("GET", "/api/partner/statistics", "partnerA")["receivedRevenue"] == revenue_before,
                    "Partner receivedRevenue did not revert after full refund")
            self.private["ids"].update(refundedBooking=booking2["id"], refundedPayment=payment2["id"],
                                       refundAnomaly=anomaly["id"], refund=completed_refund["id"])
            row.update(bookingId=booking2["id"], paymentId=payment2["id"], anomalyId=anomaly["id"],
                       refundId=completed_refund["id"], refundedAmount=800000, paymentStatus="REFUNDED")

        with self.case("separate completed stay review, Partner reply and Admin moderation") as row:
            review = self.api("POST", f"/api/accommodations/{self.private['ids']['stay']}/reviews", "customer",
                              {"bookingId": completed_booking_id, "rating": 5, "comment": "QA: phòng tốt, phản hồi và kiểm duyệt chạy qua API."})
            self.private["ids"].update(review=review["id"], completedFixtureBooking=completed_booking_id)
            self.api("PUT", f"/api/partner/reviews/{review['id']}/reply", "partnerB", {"reply": "Wrong owner", "version": 0}, expected=404)
            reply = self.api("PUT", f"/api/partner/reviews/{review['id']}/reply", "partnerA", {"reply": "Cảm ơn bạn đã đánh giá!", "version": 0})
            public = self.rows(f"/api/accommodations/{self.private['ids']['stay']}/reviews/page", None)
            require(next(r for r in public if r["id"] == review["id"])["reply"] == reply["reply"], "Partner reply not visible publicly")
            hidden = self.api("POST", f"/api/admin/reviews/{review['id']}/moderation", "admin", {"hidden": True, "reason": "QA moderation", "version": reply["version"]})
            require(not self.rows(f"/api/accommodations/{self.private['ids']['stay']}/reviews/page", None), "Hidden review leaked publicly")
            self.api("PUT", f"/api/partner/reviews/{review['id']}/reply", "partnerA", {"reply": "Hidden edit", "version": hidden["version"]}, expected=409)
            self.api("POST", f"/api/admin/reviews/{review['id']}/moderation", "admin", {"hidden": False, "reason": "QA restored", "version": hidden["version"]})
            stats = self.api("GET", "/api/partner/reviews/statistics", "partnerA")
            require(stats["totalReviews"] == 1 and stats["repliedCount"] == 1 and stats["hiddenCount"] == 0, "Review statistics are incorrect")
            row.update(reviewId=review["id"], completedFixtureBookingId=completed_booking_id, fixture=True)

        with self.case("Admin locks and unlocks QA Partner with session revocation"):
            account_id = self.private["accounts"]["partnerB"]["user"]["id"]
            current = next(a for a in self.rows("/api/admin/users", "admin") if a["id"] == account_id)
            locked = self.api("PATCH", "/api/admin/users/" + account_id, "admin", {"role": "PARTNER", "enabled": False, "reason": "QA lock", "version": current["version"]})
            self.api("GET", "/api/users/me", "partnerB", expected=401)
            self.api("PATCH", "/api/admin/users/" + account_id, "admin", {"role": "PARTNER", "enabled": True, "reason": "QA unlock", "version": locked["version"]})
            self.login("partnerB")
            require(self.api("GET", "/api/users/me", "partnerB")["id"] == account_id, "Unlocked QA Partner cannot sign in")

        self.report.update(status="PASS", completedAt=dt.datetime.now(dt.timezone.utc).isoformat(), identifiers=self.private["ids"])
        self.save()

    def completed_fixture(self, earn_points=2000):
        ids = {key: str(uuid.uuid4()) for key in ("booking", "accommodationSnapshot", "roomSnapshot", "detail", "payment", "ledger")}
        stay, room = uid(self.private["ids"]["stay"]), uid(self.private["ids"]["room"])
        customer = uid(self.private["accounts"]["customer"]["user"]["id"])
        values = {key: literal(value) for key, value in ids.items()}
        total_vnd = int(earn_points) * 1000
        # Past-stay completed booking with matching payment & COMPLETED reward_ledger entry (idempotent).
        self.sql(
            "begin; "
            + "insert into bookings(id,user_id,total_price,subtotal,discount_amount,promotion_discount_amount,reward_discount_amount,status,created_at) values("
            + values["booking"] + "," + literal(customer) + f",{total_vnd},{total_vnd},0,0,0,'completed',current_timestamp);"
            + "insert into accommodation_snapshot(id,accommodation_id,name,address) select " + values["accommodationSnapshot"]
            + ",id,name,address from accommodations where id=" + literal(stay) + ";"
            + "insert into room_snapshot(id,room_id,name,price,description) select " + values["roomSnapshot"]
            + ",id,name,price,'QA completed review fixture' from room where id=" + literal(room) + ";"
            + "insert into booking_details(id,booking_id,accommodation_snapshot_id,room_snapshot_id,check_in_date,check_out_date,quantity,guests,subtotal) values("
            + ",".join(values[k] for k in ("detail", "booking", "accommodationSnapshot", "roomSnapshot"))
            + f",current_date-3,current_date-1,1,2,{total_vnd});"
            + "insert into payments(id,booking_id,amount,status,created_at) values("
            + values["payment"] + "," + values["booking"] + f",{total_vnd},'success',current_timestamp);"
            + "with credited as ("
            + "  insert into reward_ledger(id,user_id,delta,balance_after,source_type,source_id,idempotency_key,created_at) "
            + "  select " + values["ledger"] + ",u.id," + str(earn_points) + ",u.loyalty_points+" + str(earn_points)
            + "  ,'COMPLETED'," + values["booking"] + "::uuid,'COMPLETED:' || " + values["booking"] + ",current_timestamp "
            + "  from users u where u.id=" + literal(customer)
            + "  on conflict (user_id, idempotency_key) do nothing returning user_id, delta"
            + ") update users u set loyalty_points = u.loyalty_points + credited.delta from credited where u.id = credited.user_id; "
            + "commit"
        )
        return ids["booking"]


def main():
    os.umask(0o077)
    check = None
    try:
        check = Check()
        check.run()
    except Exception as error:
        message = str(error) if isinstance(error, Failure) else "Unexpected " + type(error).__name__ + "; details suppressed"
        if check:
            check.report.update(status="FAIL", error=message)
            check.save()
        print("FAIL " + message, file=sys.stderr)
        return 1
    print("PASS: three-role HTTP flow; sanitized report: " + str(REPORT))
    print("Private browser-test context saved separately; credentials were not printed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
