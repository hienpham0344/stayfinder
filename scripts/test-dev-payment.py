#!/usr/bin/env python3
import contextlib
import hashlib
import hmac
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlencode


def load_script(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    return script


payment = load_script("dev_payment", "dev-payment.py")
dev = load_script("dev", "dev.py")

PENDING = {"id": "7bc99018-65e4-4b22-aad6-ca067f209749", "booking_id": "10000000-0000-4000-8000-000000000001",
           "amount": 2000000, "status": "pending", "booking_status": "pending", "payable": True}


class PaymentTests(unittest.TestCase):
    def test_prepare_handles_real_cli_ids_and_repeated_start_reuses_resources(self):
        bank = {"id": "bank-test-id", "account_number": "00000001", "label": "generated"}
        webhook = {"id": "webhook-test-id", "name": "generated"}
        paycodes = {"PayCode": "1", "PayCodeStructures": [{"prefix": "SF", "suffix_from": 26, "suffix_to": 26, "character_type": "NumberAndLetter"}]}
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)

            def run(args, env, secret=None):
                if "create" in args and "bank-account" in args:
                    return bank
                if "create" in args and "webhook" in args:
                    self.assertEqual(secret, "test-only-secret\n")
                    self.assertEqual(args[args.index("--secret") + 1], "-")
                    return webhook
                if args[:2] == ["bank-account", "get"]:
                    return bank
                if args[:2] == ["webhook", "get"]:
                    return {"data": {**webhook, "listen_only": True, "auth_type": "hmac", "event_type": "in",
                                     "content_type": "json", "bank_mode": "single", "bank_account": bank["id"],
                                     "active": True, "secret": "********"}}
                if args[:2] == ["paycode", "list"]:
                    return paycodes
                return []

            with patch.object(payment.SEPAY, "RUNTIME", root), patch.object(payment.SEPAY, "STATE", root / "state.json"), patch.object(payment.SEPAY, "run", side_effect=run) as calls:
                first = payment.SEPAY.prepare({}, "test-only-secret", allow_login=False)
                second = payment.SEPAY.prepare({}, "test-only-secret", allow_login=False)
                self.assertEqual(first, second)
                self.assertEqual(first["bank_xid"], bank["id"])
                self.assertEqual(first["webhook_xid"], webhook["id"])
                creates = [call.args[0] for call in calls.call_args_list if "create" in call.args[0]]
                self.assertEqual(sum("bank-account" in args for args in creates), 1)
                self.assertEqual(sum("webhook" in args for args in creates), 1)
                calls.assert_any_call(["webhook", "get", webhook["id"]], {})
                self.assertFalse(any(call.args[0][:2] == ["webhook", "update"] for call in calls.call_args_list))
                self.assertEqual(second["webhook_secret_sha256"], hashlib.sha256(b"test-only-secret").hexdigest())
                self.assertNotIn("test-only-secret", (root / "state.json").read_text())

    def test_configuration_rejects_external_or_unrelated_targets_and_supports_lan_bind(self):
        env = {"PGHOST": "127.0.0.1", "PGDATABASE": "stayfinder_demo", "SEPAY_WEBHOOK_SECRET": "test-only", "SEPAY_BANK_ACCOUNT_NUMBER": "00000000"}
        self.assertEqual(payment.configuration(env), ("http://127.0.0.1:49517", 49518))
        for changes in ({"PGDATABASE": "postgres"}, {"PGHOST": "db.example"},
                        {"DEV_API_URL": "http://example.com:8080"}, {"DEV_API_URL": "http://127.0.0.1:8080/?secret=1"},
                        {"DEV_API_URL": "http://user@127.0.0.1:8080"}):
            with self.assertRaises(ValueError):
                payment.configuration({**env, **changes})
        lan_env = {**env, "STAYFINDER_BIND_HOST": "0.0.0.0", "DEV_API_URL": "http://192.168.1.25:49517"}
        self.assertEqual(payment.configuration(lan_env), ("http://192.168.1.25:49517", 49518))

    def test_payment_code_retains_full_uuid_and_simulation_supports_fresh_attempts_and_replays(self):
        code = payment.payment_code(PENDING["id"])
        self.assertEqual(len(code), 28)
        self.assertEqual(int(code[2:], 32), payment.uuid.UUID(PENDING["id"]).int)
        with (patch.object(payment.SEPAY, "STATE") as state,
              patch.object(payment.SEPAY, "run") as run,
              patch.dict(payment.SEPAY._LAST_SIMULATION_KEYS, clear=True),
              patch.object(payment.SEPAY.time, "time_ns", return_value=2026)):
            state.read_text.return_value = '{"bank_xid":"sandbox-bank"}'
            payment.SEPAY.simulate(PENDING["id"], 2000000, code, {}, replay=True)
            for _ in range(2):
                payment.SEPAY.simulate(PENDING["id"], 2000000, code, {})
            payment.SEPAY.simulate(PENDING["id"], 2000000, code, {}, replay=True)
            for replay in (False, True):
                payment.SEPAY.simulate(PENDING["id"], 2000000, code, {}, idempotency_key="explicit-key", replay=replay)
            fallback, first, second, replayed, explicit, explicit_replay = [
                call.args[0][1] for call in run.call_args_list
            ]
            prefix = "stayfinder-payment-" + PENDING["id"]
            self.assertEqual(fallback, prefix)
            self.assertTrue(first.startswith(prefix + "-2026-"))
            self.assertTrue(second.startswith(prefix + "-2026-"))
            self.assertNotEqual(first, second)
            self.assertEqual(second, replayed)
            self.assertEqual(explicit, explicit_replay)
            self.assertEqual(explicit, "explicit-key")
            args = run.call_args.args[0]
            self.assertIn("content=" + code, args)
            self.assertNotIn("--code", args)
            self.assertIn("sandbox", args)

    def test_local_offline_webhook_simulation_signs_hmac_and_supports_memo_only_payload(self):
        captured = {}

        class DummyResp:
            status = 200
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, _n): return b'{"success":true}'

        class DummyOpener:
            def open(self, req, timeout=15):
                captured["url"] = req.full_url
                captured["headers"] = dict(req.header_items())
                captured["body"] = req.data
                return DummyResp()

        env = {
            "DEV_PAYMENT_MODE": "local",
            "DEV_API_URL": "http://127.0.0.1:49517",
            "SEPAY_WEBHOOK_SECRET": "local-secret-xyz",
            "SEPAY_BANK_ACCOUNT_NUMBER": "STAYFINDER001",
            "SEPAY_BANK_CODE": "MB",
        }
        code = payment.payment_code(PENDING["id"])
        with patch.object(payment.SEPAY.urllib.request, "build_opener", return_value=DummyOpener()):
            res1 = payment.SEPAY.simulate(
                PENDING["id"], 1950000, None, env,
                content=f"Chuyen khoan dat phong {code}",
                idempotency_key="memo-key-1",
            )
            res2 = payment.SEPAY.simulate(
                PENDING["id"], 1950000, None, env,
                content=f"Chuyen khoan dat phong {code}",
                idempotency_key="memo-key-1",
            )
        self.assertEqual(res1["txId"], res2["txId"])
        self.assertEqual(captured["url"], "http://127.0.0.1:49517/api/payments/webhook/sepay")
        headers_lower = {k.lower(): v for k, v in captured["headers"].items()}
        ts = headers_lower["x-sepay-timestamp"]
        sig = headers_lower["x-sepay-signature"]
        expected_sig = "sha256=" + hmac.new(
            b"local-secret-xyz", (ts + ".").encode() + captured["body"], hashlib.sha256
        ).hexdigest()
        self.assertEqual(sig, expected_sig)
        body_json = json.loads(captured["body"].decode("utf-8"))
        self.assertIsNone(body_json["code"])
        self.assertEqual(body_json["transferAmount"], 1950000)
        self.assertEqual(body_json["accountNumber"], "STAYFINDER001")
        self.assertIn(code, body_json["content"])

    def test_cli_target_is_sandbox_and_local_listener_avoids_payload_logs(self):
        with patch.object(payment.SEPAY, "binary", return_value="sepay"):
            args = payment.SEPAY.command(["bank-account", "list"])
            listen = payment.SEPAY.listen_command({"webhook_xid": "sandbox-hook"}, "http://127.0.0.1:49517")
        self.assertEqual(args[args.index("--env") + 1], "sandbox")
        self.assertEqual(args[args.index("--profile") + 1], "stayfinder-dev")
        env = payment.SEPAY.cli_environment({"SEPAY_SANDBOX_API_URL": "https://example.com", "SEPAY_WEBHOOK_SECRET": "private"})
        self.assertNotIn("SEPAY_SANDBOX_API_URL", env)
        self.assertNotIn("SEPAY_WEBHOOK_SECRET", env)
        self.assertNotIn("--json", listen)
        self.assertNotIn("--print", listen)
        self.assertNotIn("--headers", listen)
        with self.assertRaises(ValueError):
            payment.SEPAY.listen_command({"webhook_xid": "sandbox-hook"}, "https://example.com")

    def make_handler(self, store, bind_host="127.0.0.1"):
        cls = payment.handler(store, "http://127.0.0.1:49517", 49518, "test-only", "STAYFINDER001", bind_host=bind_host)
        instance = cls.__new__(cls)
        instance.reply = Mock()
        instance.headers = {"Host": "127.0.0.1:49518"}
        instance.path = "/"
        instance.do_GET()
        self.assertEqual(instance.reply.call_args.args[0], 200)
        html_bytes = instance.reply.call_args.args[1]
        self.assertIn(b'name="amount"', html_bytes)
        self.assertIn(b'name="code"', html_bytes)
        self.assertIn(b'name="content"', html_bytes)
        self.assertIn(b'value="underpaid"', html_bytes)
        self.assertIn(b'value="overpaid"', html_bytes)
        self.assertIn(b'value="memo_only"', html_bytes)
        self.assertIn(b'value="unmatched"', html_bytes)
        token = re.search(rb'name="csrf" value="([^"]+)"', html_bytes)[1].decode()
        instance.reply.reset_mock()
        return instance, token

    def post(self, instance, token, include_payment_id=True, **extra):
        payload = {"csrf": token, **extra}
        if include_payment_id:
            payload["payment_id"] = PENDING["id"]
        body = urlencode(payload).encode()
        instance.path = "/confirm"
        instance.headers.update({"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(body))})
        instance.rfile = io.BytesIO(body)
        instance.do_POST()
        return instance.reply.call_args.args[0]

    def post_json(self, instance, payload, origin="http://127.0.0.1:49518"):
        body = json.dumps(payload).encode("utf-8")
        instance.path = "/api/simulate"
        headers = {"Host": instance.headers["Host"], "Content-Type": "application/json", "Content-Length": str(len(body))}
        if origin is not None:
            headers["Origin"] = origin
        instance.headers = headers
        instance.rfile = io.BytesIO(body)
        instance.do_POST()
        status = instance.reply.call_args.args[0]
        parsed = json.loads(instance.reply.call_args.args[1].decode("utf-8"))
        return status, parsed

    def test_cross_origin_and_invalid_csrf_never_touch_the_database(self):
        store = Mock()
        store.payments.return_value = [PENDING]
        instance, token = self.make_handler(store)
        store.reset_mock()
        instance.headers["Origin"] = "https://example.com"
        self.assertEqual(self.post(instance, token), 403)
        instance.headers["Origin"] = "http://127.0.0.1:49518"
        self.assertEqual(self.post(instance, "wrong-token"), 403)
        self.assertEqual(self.post(instance, "sai-mã"), 403)
        status, err = self.post_json(instance, {"payment_id": PENDING["id"]}, origin="https://evil.example")
        self.assertEqual(status, 403)
        self.assertEqual(err["error"], "FORBIDDEN_ORIGIN")
        store.payments.assert_not_called()

    def test_confirm_exact_pay_uses_stored_amount_by_default_and_handles_double_click(self):
        store = Mock()
        store.payments.return_value = [dict(PENDING)]
        with patch.object(payment.SEPAY, "simulate") as simulate:
            def accept(payment_id, amount, code, env):
                self.assertEqual(amount, 2000000)
                self.assertEqual(payment_id, PENDING["id"])
                self.assertEqual(code, payment.payment_code(payment_id))
                store.payments.return_value = [{**PENDING, "status": "success", "booking_status": "confirmed", "payable": False}]
            simulate.side_effect = accept
            instance, token = self.make_handler(store)
            instance.headers["Origin"] = "http://127.0.0.1:49518"
            self.assertEqual(self.post(instance, token), 200)
            self.assertIn("Backend đã xác nhận".encode(), instance.reply.call_args.args[1])
            self.assertEqual(self.post(instance, token), 409)
            simulate.assert_called_once()

    def test_confirm_and_http_api_support_underpaid_overpaid_memo_only_and_unmatched_modes(self):
        store = Mock()
        store.payments.return_value = [dict(PENDING)]
        instance, token = self.make_handler(store)
        instance.headers["Origin"] = "http://127.0.0.1:49518"
        expected_code = payment.payment_code(PENDING["id"])

        with patch.object(payment.SEPAY, "simulate") as simulate:
            # 1. Custom UNDERPAID amount via HTML form
            self.assertEqual(self.post(instance, token, amount="1500000"), 200)
            self.assertEqual(simulate.call_args.args[:3], (PENDING["id"], 1500000, expected_code))

            # 2. Custom OVERPAID amount via HTTP JSON API
            status, body = self.post_json(instance, {"payment_id": PENDING["id"], "amount": 2250000}, origin=None)
            self.assertEqual(status, 200)
            self.assertEqual(body["amount"], 2250000)
            self.assertEqual(simulate.call_args.args[:3], (PENDING["id"], 2250000, expected_code))

            # 3. Memo-only content transfer (code omitted/null, payment code embedded in content)
            instance.headers = {"Host": "127.0.0.1:49518", "Origin": "http://127.0.0.1:49518"}
            self.assertEqual(
                self.post(instance, token, omit_code="1", content=f"TT don hang {expected_code}"),
                200,
            )
            self.assertEqual(simulate.call_args.args[:3], (PENDING["id"], 2000000, None))
            self.assertEqual(simulate.call_args.kwargs.get("content"), f"TT don hang {expected_code}")

            # 4. UNMATCHED standalone transfer via JSON API (no payment_id, non-matching code/content)
            status, body = self.post_json(
                instance,
                {"amount": 500000, "code": "SFWRONG00000000000000000000", "content": "Chuyen nham ma"},
                origin=None,
            )
            self.assertEqual(status, 200)
            self.assertIsNone(body["paymentId"])
            self.assertEqual(simulate.call_args.args[:3], (None, 500000, "SFWRONG00000000000000000000"))
            self.assertEqual(simulate.call_args.kwargs.get("content"), "Chuyen nham ma")

    def test_confirm_forwards_opt_in_replay(self):
        store = Mock()
        store.payments.return_value = [PENDING]
        instance, token = self.make_handler(store)
        instance.headers["Origin"] = "http://127.0.0.1:49518"

        def settle(*args, replay):
            self.assertIs(replay, True)
            store.payments.return_value = [{**PENDING, "status": "success", "booking_status": "confirmed", "payable": False}]

        with patch.object(payment.SEPAY, "simulate", side_effect=settle) as simulate:
            self.assertEqual(self.post(instance, token, replay="1"), 200)
            self.assertEqual(simulate.call_args.args[:3], (PENDING["id"], PENDING["amount"], payment.payment_code(PENDING["id"])))
            self.assertEqual(simulate.call_args.kwargs, {"replay": True})

    def test_invalid_uuid_never_enters_sql(self):
        store = payment.PaymentStore({})
        with patch.object(payment.subprocess, "run") as run:
            with self.assertRaises(ValueError):
                store.payments("' OR 1=1 --")
            run.assert_not_called()


class WebhookTests(unittest.TestCase):
    def setUp(self):
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        self.state = root / "state.json"
        self.sepay = payment.SEPAY
        self.real_run = self.sepay.run
        stack.enter_context(patch.object(self.sepay, "RUNTIME", root))
        stack.enter_context(patch.object(self.sepay, "STATE", self.state))
        self.secret = "test-only-secret"
        self.bank = {"id": "bank-fixture", "account_number": "00000001"}
        self.webhook = {"id": "webhook-fixture", "name": "StayFinder local fixture-"}
        self.get_result = {"data": self.webhook}
        self.list_result = []
        self.cached = {"installation": "fixture-installation", "bank_xid": self.bank["id"],
                       "webhook_xid": self.webhook["id"], "webhook_secret_sha256": self.digest(self.secret)}
        self.save_fixture()
        self.mock_run = stack.enter_context(patch.object(self.sepay, "run", side_effect=self.fake_run))

    @staticmethod
    def digest(value):
        return hashlib.sha256(value.encode()).hexdigest()

    def save_fixture(self):
        self.state.write_text(json.dumps(self.cached))

    def fake_run(self, args, env, secret=None):
        if args[:2] == ["webhook", "get"]:
            self.assertEqual(args[2], self.webhook["id"])
            if isinstance(self.get_result, Exception):
                raise self.get_result
            return self.get_result
        if args == ["webhook", "list"]:
            if isinstance(self.list_result, Exception):
                raise self.list_result
            return self.list_result
        if args[2:4] == ["webhook", "create"]:
            return {"data": {**self.webhook, "id": "replacement"}}
        if args[:2] == ["bank-account", "get"]:
            return self.bank
        if args == ["paycode", "list"]:
            return [{"prefix": "SF"}]
        return {}

    def webhook_mutations(self):
        return [(call.args[0], call.args[2]) for call in self.mock_run.call_args_list
                if call.args[0][:2] == ["webhook", "update"] or call.args[0][2:4] == ["webhook", "create"]]

    def assert_updated(self, secret):
        [(args, stdin)] = self.webhook_mutations()
        self.assertEqual(args, ["webhook", "update", self.webhook["id"], "--name", self.webhook["name"],
                               "--listen-only", "--bank-mode", "single", "--bank-account", self.bank["id"],
                               "--bank-config", self.bank["id"] + "=on:none", "--event-type", "in",
                               "--content-type", "json", "--auth-type", "hmac", "--secret", "-"])
        self.assertEqual(stdin, secret + "\n")
        self.assertNotIn(secret, self.state.read_text())
        self.assertEqual(json.loads(self.state.read_text())["webhook_secret_sha256"], self.digest(secret))

    def test_rotated_or_legacy_secret_updates_cached_webhook(self):
        self.sepay.prepare({}, "new-test-secret", allow_login=False)
        self.assert_updated("new-test-secret")
        self.mock_run.reset_mock()
        self.cached.pop("webhook_secret_sha256")
        self.save_fixture()
        self.sepay.prepare({}, self.secret, allow_login=False)
        self.assert_updated(self.secret)

    def test_each_remote_setting_drift_updates_cached_webhook(self):
        for key, value in (("listen_only", False), ("auth_type", "none"), ("event_type", "out"),
                           ("content_type", "form"), ("bank_mode", "multi"), ("bank_account", {"id": "other"}),
                           ("bank_account_id", "other"), ("bank_xid", "other"), ("active", False),
                           ("enabled", False), ("secret", "old-test-secret")):
            with self.subTest(key=key):
                self.mock_run.reset_mock()
                self.get_result = {"data": {**self.webhook, key: value}}
                self.sepay.prepare({}, self.secret, allow_login=False)
                self.assert_updated(self.secret)

    def test_webhook_adopted_from_list_is_updated(self):
        self.cached.pop("webhook_xid")
        self.save_fixture()
        self.list_result = {"data": [self.webhook]}
        config = self.sepay.prepare({}, self.secret, allow_login=False)
        self.assertEqual(config["webhook_xid"], self.webhook["id"])
        self.assert_updated(self.secret)

    def test_confirmed_missing_webhook_gets_fresh_creation_key(self):
        for code in ("not_found", "404", None):
            with self.subTest(code=code):
                self.save_fixture()
                self.mock_run.reset_mock()
                self.get_result = self.sepay.SepayError("webhook get", 1, code)
                config = self.sepay.prepare({}, self.secret, allow_login=False)
                self.assertEqual(config["webhook_xid"], "replacement")
                self.assertEqual(config["webhook_secret_sha256"], self.digest(self.secret))
                self.assertEqual(config["webhook_revision"], 1)
                [(args, stdin)] = self.webhook_mutations()
                self.assertEqual(args[:4], ["--idempotency-key", "stayfinder-webhook-fixture-installation-1",
                                            "webhook", "create"])
                self.assertEqual(stdin, self.secret + "\n")

    def test_other_get_failures_preserve_cached_webhook(self):
        for exit_code, code in [(item, None) for item in (2, 3, 4, 5, 8, 130)] + [
                (1, item) for item in ("network_error", "server_error", "rate_limited", "quota_exceeded", "multiple_companies")]:
            with self.subTest(exit_code=exit_code, code=code):
                self.mock_run.reset_mock()
                self.get_result = self.sepay.SepayError("webhook get", exit_code, code)
                with self.assertRaises(self.sepay.SepayError) as raised:
                    self.sepay.prepare({}, self.secret, allow_login=False)
                self.assertIs(raised.exception, self.get_result)
                self.assertFalse(self.webhook_mutations())
                self.assertNotIn(["webhook", "list"], [call.args[0] for call in self.mock_run.call_args_list])
                self.assertEqual(json.loads(self.state.read_text())["webhook_xid"], self.webhook["id"])

    def test_ambiguous_get_preserves_cached_hook_when_present_or_list_fails(self):
        self.get_result = self.sepay.SepayError("webhook get", 1)
        list_failure = self.sepay.SepayError("webhook list", 1, "server_error")
        for result, expected in (([self.webhook], self.get_result), (list_failure, list_failure)):
            with self.subTest(result=result):
                self.list_result = result
                with self.assertRaises(self.sepay.SepayError) as raised:
                    self.sepay.prepare({}, self.secret, allow_login=False)
                self.assertIs(raised.exception, expected)
                self.assertFalse(self.webhook_mutations())
                self.assertEqual(json.loads(self.state.read_text())["webhook_xid"], self.webhook["id"])

    def test_cli_json_stderr_provides_error_code_without_exposing_details(self):
        result = subprocess.CompletedProcess([], 1, "", '{"error_code":"not_found","message":"private detail"}')
        with patch.object(self.sepay, "command", return_value=["sepay"]), patch.object(self.sepay.subprocess, "run", return_value=result):
            with self.assertRaises(self.sepay.SepayError) as raised:
                self.real_run(["webhook", "get", self.webhook["id"]], {})
        self.assertEqual((raised.exception.code, raised.exception.error_code), (1, "not_found"))
        self.assertNotIn("private detail", str(raised.exception))


class ToolchainAndLauncherResilienceTests(unittest.TestCase):
    @staticmethod
    def program(path, body):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("#!/bin/sh\n" + body + "\n")
        path.chmod(0o755)
        return path

    def test_skips_old_and_broken_tools_and_orders_cached_versions_numerically(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            older, broken, working = (home / name for name in ("older", "broken", "jdk-21/bin"))
            self.program(older / "java", """printf '%s\n' 'openjdk version "17.0.12"' >&2""")
            self.program(broken / "java", "exit 1")
            java = self.program(working / "java", """printf '%s\n' 'openjdk 21 2026-01-01' >&2""")
            self.program(home / "bad-jdk/bin/java", """printf '%s\n' 'java version "11.0.9"' >&2""")
            self.program(older / "node", "printf '%s\n' v22.12.9")
            self.program(broken / "node", "exit 1")
            node = home / ".nvm/versions/node/v24.10.0/bin/node"
            for version in ("9.15.0", "22.13.9", "24.9.0", "24.10.0"):
                self.program(home / f".nvm/versions/node/v{version}/bin/node", f"printf '%s\\n' v{version}")
            self.program(older / "postgres", "exit 0")
            self.program(older / "initdb", "exit 0").chmod(0o644)
            for name in ("postgres", "initdb", "psql"):
                self.program(working / name, "exit 0")
            self.program(older / "mvn", "exit 1")
            maven = {
                version: self.program(home / f".m2/wrapper/dists/apache-maven-{version}/hash/bin/mvn",
                                      'test -x "$JAVA_HOME/bin/java" && test "$1" = "--version"')
                for version in ("3.9.9", "3.9.16", "3.10.2")
            }
            frontend = home / "Frontend"
            self.program(frontend / "node_modules/.bin/expo", "exit 0")
            glob = Path.glob

            def local_glob(path, pattern):
                return iter(()) if path in (Path("/usr/lib/jvm"), Path("/usr/lib/postgresql")) else glob(path, pattern)

            env = {"JAVA_HOME": str(home / "bad-jdk"), "PATH": os.pathsep.join(map(str, (older, broken, working, older)))}
            with (patch.dict(os.environ, env, clear=True), patch.object(Path, "home", return_value=home),
                  patch.object(Path, "glob", autospec=True, side_effect=local_glob), patch.object(dev, "FRONTEND", frontend)):
                for version in ("3.10.2", "3.9.16", "3.9.9"):
                    self.assertEqual(dev.toolchain(), (java, working / "postgres", node, maven[version]))
                    self.program(maven[version], "exit 1")

    def test_auto_installs_frontend_with_npm_ci_and_falls_back_to_npm_install(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            node_dir = root / "node/bin"
            node = self.program(node_dir / "node", "printf 'v22.14.0\\n'")
            frontend = root / "Frontend"
            frontend.mkdir(parents=True)
            (frontend / "package-lock.json").write_text("{}\n")
            self.program(
                node_dir / "npm",
                'if [ "$1" = "ci" ]; then exit 1; fi; '
                'if [ "$1" = "install" ]; then mkdir -p node_modules/.bin && printf "#!/bin/sh\\nexit 0\\n" > node_modules/.bin/expo && chmod +x node_modules/.bin/expo; exit 0; fi; exit 1',
            )
            with patch.object(dev, "FRONTEND", frontend):
                dev.ensure_frontend_dependencies(node)
            self.assertTrue((frontend / "node_modules/.bin/expo").is_file())

    def test_auxiliary_services_warn_once_instead_of_killing_stack_and_env_preserves_hold_minutes(self):
        services = dev.Services({})
        aux_proc = Mock()
        aux_proc.poll.return_value = 137
        services.processes.append(("agoda-mock-server", aux_proc))
        services.auxiliary.add("agoda-mock-server")
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            services.check()
            services.check()
        self.assertEqual(len(err.getvalue().strip().splitlines()), 1)
        self.assertIn("agoda-mock-server", err.getvalue())

        core_proc = Mock()
        core_proc.poll.return_value = 1
        services.processes.append(("backend", core_proc))
        with self.assertRaises(RuntimeError):
            services.check()

        env = dev.local_environment(
            Path("/opt/jdk-21/bin/java"),
            Path("/usr/lib/postgresql/16/bin/postgres"),
            Path("/opt/node/bin/node"),
            environ={"HOME": "/tmp/h", "STAYFINDER_BOOKING_HOLD_MINUTES": "45"},
        )
        self.assertEqual(env["STAYFINDER_BOOKING_HOLD_MINUTES"], "45")
        self.assertEqual(env["STAYFINDER_ALLOW_LOOPBACK_HTTP_IMAGES"], "true")

        online_cmd = dev.build_maven_command(["mvn"], [], env, offline=False)
        self.assertNotIn("-o", online_cmd)
        self.assertNotIn("-s", online_cmd)

        mode, sandbox, account, bank_code = dev.prepare_sepay_or_fallback(Mock(), env, "sec", offline_sepay=True)
        self.assertEqual((mode, sandbox, account, bank_code), ("local", None, "STAYFINDER001", "MB"))


if __name__ == "__main__":
    unittest.main()
