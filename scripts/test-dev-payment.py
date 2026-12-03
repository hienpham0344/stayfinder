#!/usr/bin/env python3
import importlib.util
import io
import json
from pathlib import Path
import re
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlencode

spec = importlib.util.spec_from_file_location("dev_payment", Path(__file__).with_name("dev-payment.py"))
payment = importlib.util.module_from_spec(spec)
spec.loader.exec_module(payment)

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
                self.assertNotIn("test-only-secret", (root / "state.json").read_text())

    def test_configuration_rejects_external_or_unrelated_targets(self):
        env = {"PGHOST": "127.0.0.1", "PGDATABASE": "stayfinder_demo", "SEPAY_WEBHOOK_SECRET": "test-only", "SEPAY_BANK_ACCOUNT_NUMBER": "00000000"}
        self.assertEqual(payment.configuration(env), ("http://127.0.0.1:49517", 49518))
        for changes in ({"PGDATABASE": "postgres"}, {"PGHOST": "db.example"},
                        {"DEV_API_URL": "http://example.com:8080"}, {"DEV_API_URL": "http://127.0.0.1:8080/?secret=1"},
                        {"DEV_API_URL": "http://user@127.0.0.1:8080"}):
            with self.assertRaises(ValueError):
                payment.configuration({**env, **changes})

    def test_payment_code_retains_full_uuid_and_official_command_is_repeatable(self):
        code = payment.payment_code(PENDING["id"])
        self.assertEqual(len(code), 28)
        self.assertEqual(int(code[2:], 32), payment.uuid.UUID(PENDING["id"]).int)
        with patch.object(payment.SEPAY, "STATE") as state, patch.object(payment.SEPAY, "run") as run:
            state.read_text.return_value = '{"bank_xid":"sandbox-bank"}'
            for _ in range(2):
                payment.SEPAY.simulate(PENDING["id"], 2000000, code, {})
            self.assertEqual(run.call_args_list[0], run.call_args_list[1])
            args = run.call_args.args[0]
            self.assertIn("content=" + code, args)
            self.assertNotIn("--code", args)
            self.assertIn("stayfinder-payment-" + PENDING["id"], args)
            self.assertIn("sandbox", args)

    def test_cli_target_is_sandbox_and_local_listener_avoids_payload_logs(self):
        args = payment.SEPAY.command(["bank-account", "list"])
        self.assertEqual(args[args.index("--env") + 1], "sandbox")
        self.assertEqual(args[args.index("--profile") + 1], "stayfinder-dev")
        env = payment.SEPAY.cli_environment({"SEPAY_SANDBOX_API_URL": "https://example.com", "SEPAY_WEBHOOK_SECRET": "private"})
        self.assertNotIn("SEPAY_SANDBOX_API_URL", env)
        self.assertNotIn("SEPAY_WEBHOOK_SECRET", env)
        listen = payment.SEPAY.listen_command({"webhook_xid": "sandbox-hook"}, "http://127.0.0.1:49517")
        self.assertNotIn("--json", listen)
        self.assertNotIn("--print", listen)
        self.assertNotIn("--headers", listen)
        with self.assertRaises(ValueError):
            payment.SEPAY.listen_command({"webhook_xid": "sandbox-hook"}, "https://example.com")

    def make_handler(self, store):
        cls = payment.handler(store, "http://127.0.0.1:49517", 49518, "test-only", "00000000")
        instance = cls.__new__(cls)
        instance.reply = Mock()
        instance.headers = {"Host": "127.0.0.1:49518"}
        instance.path = "/"
        instance.do_GET()
        self.assertEqual(instance.reply.call_args.args[0], 200)
        token = re.search(rb'name="csrf" value="([^"]+)"', instance.reply.call_args.args[1])[1].decode()
        instance.reply.reset_mock()
        return instance, token

    def post(self, instance, token, **extra):
        body = urlencode({"csrf": token, "payment_id": PENDING["id"], **extra}).encode()
        instance.path = "/confirm"
        instance.headers.update({"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(body))})
        instance.rfile = io.BytesIO(body)
        instance.do_POST()
        return instance.reply.call_args.args[0]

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
        store.payments.assert_not_called()

    def test_confirm_uses_stored_amount_and_handles_double_click(self):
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
            self.assertEqual(self.post(instance, token, amount="1"), 200)
            self.assertIn("Backend đã xác nhận".encode(), instance.reply.call_args.args[1])
            self.assertEqual(self.post(instance, token), 409)
            simulate.assert_called_once()

    def test_invalid_uuid_never_enters_sql(self):
        store = payment.PaymentStore({})
        with patch.object(payment.subprocess, "run") as run:
            with self.assertRaises(ValueError):
                store.payments("' OR 1=1 --")
            run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
