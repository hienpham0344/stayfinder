#!/usr/bin/env python3
"""Run StayFinder locally with persistent data and official SePay sandbox payments."""

import argparse
import base64
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser


ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "Backend"
FRONTEND = ROOT / "Frontend"
RUNTIME = ROOT / ".local" / "stayfinder"
CACHE = BACKEND / "target" / "verification-runtime"
PORTS = {"database": 49516, "backend": 49517, "payment": 49518, "web": 49519}


def fail(message):
    raise RuntimeError(message)


def find_executable(name, candidates=()):
    found = shutil.which(name)
    if found:
        return Path(found)
    for candidate in candidates:
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return candidate
    fail(f"Thiếu {name}. Cài công cụ theo DEMO.md rồi chạy lại.")


def toolchain():
    home = Path.home()
    java_homes = ([Path(os.environ["JAVA_HOME"])] if os.environ.get("JAVA_HOME") else [])
    java_homes += sorted(home.glob(".jdks/*21*"), reverse=True)
    java_homes += sorted(Path("/usr/lib/jvm").glob("*21*"), reverse=True)
    java = next((item / "bin/java" for item in java_homes if (item / "bin/java").is_file()), None)
    java = java or find_executable("java")
    version = subprocess.run([java, "-version"], capture_output=True, text=True, check=True).stderr
    if 'version "21.' not in version:
        fail("Backend cần Java 21. Đặt JAVA_HOME trỏ tới JDK 21 rồi chạy lại.")
    pg_candidates = sorted(Path("/usr/lib/postgresql").glob("*/bin/postgres"), reverse=True)
    pg_candidates += [CACHE / "pg-tools/usr/lib/postgresql/16/bin/postgres"]
    postgres = find_executable("postgres", pg_candidates)
    for name in ("initdb", "psql"):
        if not (postgres.parent / name).is_file():
            fail(f"Thiếu {name} trong {postgres.parent}.")
    node_candidates = sorted(home.glob(".nvm/versions/node/v22*/bin/node"), reverse=True)
    node = find_executable("node", node_candidates)
    node_version = subprocess.run([node, "--version"], capture_output=True, text=True, check=True).stdout.strip()
    if tuple(map(int, node_version.lstrip("v").split(".")[:2])) < (22, 13):
        fail("App cần Node.js 22.13 trở lên. Chọn phiên bản Node phù hợp rồi chạy lại.")
    if not (FRONTEND / "node_modules/.bin/expo").exists():
        fail("Chạy `cd Frontend && npm ci` một lần để cài thư viện của app.")
    maven_candidates = sorted(home.glob(".m2/wrapper/dists/apache-maven-*/*/bin/mvn"), reverse=True)
    maven = find_executable("mvn", maven_candidates)
    return java, postgres, node, maven


def local_environment(java, postgres, node):
    # Keep desktop/tool lookup variables while discarding inherited API and database config.
    allowed = ("HOME", "USER", "LOGNAME", "PATH", "LANG", "LC_ALL", "TERM", "DISPLAY",
               "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR")
    env = {name: os.environ[name] for name in allowed if name in os.environ}
    env["PATH"] = os.pathsep.join([str(node.parent), str(postgres.parent), str(java.parent), env.get("PATH", "")])
    env["JAVA_HOME"] = str(java.parent.parent)
    if "pg-tools" in postgres.parts:
        env["LD_LIBRARY_PATH"] = str(CACHE / "pg-tools/usr/lib/x86_64-linux-gnu")
    env.update({"PYTHONUNBUFFERED": "1", "PGHOST": "127.0.0.1", "PGPORT": str(PORTS["database"]),
                "PGUSER": "stayfinder_local", "PGDATABASE": "stayfinder_demo", "PGCONNECT_TIMEOUT": "3"})
    return env


def credentials():
    path = RUNTIME / "credentials.json"
    if not path.exists():
        generated = {"database": secrets.token_urlsafe(32), "webhook": secrets.token_urlsafe(32),
                     "jwt": base64.b64encode(secrets.token_bytes(32)).decode("ascii")}
        with path.open("x") as handle:
            json.dump(generated, handle)
    return json.loads(path.read_text())


def ensure_free_ports():
    for service, port in PORTS.items():
        with socket.socket() as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                fail(f"Cổng {port} ({service}) đang được dùng. Dừng phiên dev trước rồi chạy lại.")


class Services:
    def __init__(self, env):
        self.env = env
        self.processes = []
        self.logs = []

    def run(self, name, command, cwd=ROOT, env=None):
        path = RUNTIME / f"{name}.log"
        process = self.start(name, command, cwd, env)
        result = process.wait()
        self.processes.remove((name, process))
        if result:
            fail(f"{name} thất bại. Xem {path}.")

    def start(self, name, command, cwd=ROOT, env=None):
        log = (RUNTIME / f"{name}.log").open("w")
        self.logs.append(log)
        process = subprocess.Popen(command, cwd=cwd, env=env or self.env, stdout=log,
                                   stderr=subprocess.STDOUT, start_new_session=True)
        self.processes.append((name, process))
        return process

    def check(self):
        for name, process in self.processes:
            if process.poll() is not None:
                fail(f"{name} đã dừng. Xem {RUNTIME / (name + '.log')}.")

    def stop(self):
        for name, process in reversed(self.processes):
            if process.poll() is not None:
                continue
            try:
                os.killpg(process.pid, signal.SIGINT if name == "database" else signal.SIGTERM)
            except ProcessLookupError:
                process.wait()
                continue
            try:
                process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                process.wait()
        for log in self.logs:
            log.close()


def wait_http(url, services, seconds=180):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        services.check()
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                if response.status == 200:
                    return
        except (urllib.error.URLError, TimeoutError):
            pass
        time.sleep(0.5)
    fail(f"Chưa sẵn sàng sau {seconds} giây: {url}. Xem log trong {RUNTIME}.")


def wait_relay(services):
    deadline = time.monotonic() + 60
    path = RUNTIME / "sepay-relay.log"
    while time.monotonic() < deadline:
        services.check()
        if "Listening for sandbox events" in path.read_text(errors="replace"):
            return
        time.sleep(0.5)
    fail(f"SePay chưa kết nối luồng giao dịch sandbox. Xem {path} rồi chạy lại.")


def start_database(postgres, services):
    env = services.env
    data = RUNTIME / "postgres"
    if not (data / "PG_VERSION").exists():
        if data.exists() and any(data.iterdir()):
            fail(f"Khởi tạo PostgreSQL trước đó chưa hoàn tất. Kiểm tra {data} và database-init.log.")
        password_file = RUNTIME / "init-password"
        password_file.write_text(env["PGPASSWORD"] + "\n")
        try:
            services.run("database-init", [postgres.parent / "initdb", "-D", data, "-U", env["PGUSER"],
                                          "--pwfile", password_file, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C.UTF-8"])
        finally:
            password_file.unlink(missing_ok=True)
    services.start("database", [postgres, "-D", data, "-h", "127.0.0.1", "-p", env["PGPORT"],
                                "-k", str(RUNTIME), "-c", "logging_collector=off"])
    psql = [str(postgres.parent / "psql"), "-X", "-w", "-v", "ON_ERROR_STOP=1"]
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        services.check()
        ready = subprocess.run(psql + ["-d", "postgres", "-Atqc", "SELECT 1"], env=env, capture_output=True)
        if ready.returncode == 0:
            break
        time.sleep(0.25)
    else:
        fail("PostgreSQL chưa sẵn sàng. Xem database.log.")
    existing = subprocess.run(psql + ["-d", "postgres", "-Atqc", "SELECT 1 FROM pg_database WHERE datname='stayfinder_demo'"],
                              env=env, capture_output=True, text=True, check=True)
    if existing.stdout.strip() != "1":
        services.run("database-create", psql + ["-d", "postgres", "-c", "CREATE DATABASE stayfinder_demo"])
    services.run("migrations", [sys.executable, BACKEND / "scripts/migrate-database.py"])
    services.run("seed", psql + ["-f", str(ROOT / "scripts/dev-seed.sql")])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Kiểm tra công cụ, chưa khởi động dịch vụ")
    parser.add_argument("--no-open", action="store_true", help="In URL và giữ terminal, chưa mở trình duyệt")
    args = parser.parse_args()
    os.umask(0o077)
    java, postgres, node, maven = toolchain()
    find_executable("sepay", [CACHE / "sepay-cli/sepay"])
    if args.check:
        print("Sẵn sàng: Java 21, PostgreSQL, Node, Maven, Expo và SePay CLI.")
        return
    RUNTIME.mkdir(parents=True, exist_ok=True)
    with (RUNTIME / "launcher.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            fail("Một phiên dev đang chạy trong checkout này. Dùng terminal đó để dừng bằng Ctrl+C.")
        ensure_free_ports()
        env = local_environment(java, postgres, node)
        keys = credentials()
        env.update({"PGPASSWORD": keys["database"], "SPRING_DATASOURCE_PASSWORD": keys["database"],
                    "SPRING_DATASOURCE_URL": f"jdbc:postgresql://127.0.0.1:{PORTS['database']}/stayfinder_demo",
                    "SPRING_DATASOURCE_USERNAME": env["PGUSER"], "JWT_SECRET_BASE64": keys["jwt"],
                    "SEPAY_WEBHOOK_SECRET": keys["webhook"], "DEV_PAYMENT_MODE": "official",
                    "CORS_ALLOWED_ORIGINS": f"http://127.0.0.1:{PORTS['web']},http://localhost:{PORTS['web']}",
                    "PAYMENT_RECONCILIATION_ENABLED": "false", "SPRING_CONFIG_IMPORT": "",
                    "EXPO_NO_DOTENV": "1", "EXPO_PUBLIC_API_BASE_URL": f"http://127.0.0.1:{PORTS['backend']}",
                    "EXPO_PUBLIC_PRICE_API_BASE_URL": "mock", "EXPO_OFFLINE": "1", "CI": "1", "BROWSER": "none",
                    "STAYFINDER_DEV_API_PORT": str(PORTS["backend"]), "STAYFINDER_DEV_PAYMENT_PORT": str(PORTS["payment"]),
                    "MAVEN_OPTS": "-Xmx384m"})
        module_spec = importlib.util.spec_from_file_location("dev_sepay", ROOT / "scripts/dev-sepay.py")
        sepay = importlib.util.module_from_spec(module_spec)
        module_spec.loader.exec_module(sepay)
        print("Đang chuẩn bị SePay sandbox…", flush=True)
        sandbox = sepay.prepare(env, keys["webhook"], allow_login=True)
        env["SEPAY_BANK_ACCOUNT_NUMBER"] = sandbox["bank_account"]
        services = Services(env)
        def terminate(_signal, _frame):
            raise KeyboardInterrupt()
        signal.signal(signal.SIGTERM, terminate)
        try:
            print("Đang chuẩn bị database và phòng mẫu…", flush=True)
            start_database(postgres, services)
            print("Đang biên dịch backend…", flush=True)
            settings = RUNTIME / "maven-settings.xml"
            settings.write_text("<settings/>\n")
            command = [str(maven), "-o", "--no-transfer-progress", "-s", str(settings), "-DskipTests", "package"]
            if (CACHE / "m2").is_dir():
                command.insert(1, "-Dmaven.repo.local=" + str(CACHE / "m2"))
            services.run("build", command, BACKEND)
            jar = BACKEND / "target/stayfinder-0.0.1-SNAPSHOT.jar"
            services.start("backend", [java, "-Xms64m", "-Xmx384m", "-jar", jar, "--spring.config.import=", "--server.address=127.0.0.1",
                                       f"--server.port={PORTS['backend']}"], BACKEND)
            wait_http(f"http://127.0.0.1:{PORTS['backend']}/actuator/health", services)
            services.start("sepay-relay", sepay.listen_command(sandbox, env["EXPO_PUBLIC_API_BASE_URL"]),
                           env={**sepay.cli_environment(env), "SEPAY_LANG": "en"})
            wait_relay(services)
            services.start("payment", [sys.executable, ROOT / "scripts/dev-payment.py"])
            wait_http(f"http://127.0.0.1:{PORTS['payment']}/health", services, 15)
            services.start("web", [node, FRONTEND / "node_modules/expo/bin/cli", "start", "--web", "--host", "localhost",
                                   "--port", str(PORTS["web"]), "--max-workers", "1"], FRONTEND)
            app_url = f"http://127.0.0.1:{PORTS['web']}"
            wait_http(app_url + "/status", services)
            print(f"\nApp: {app_url}\nThanh toán SePay sandbox: http://127.0.0.1:{PORTS['payment']}\n"
                  f"Dữ liệu và log: {RUNTIME}\nGiữ terminal mở. Ctrl+C dừng dịch vụ và giữ dữ liệu.\n", flush=True)
            if not args.no_open:
                webbrowser.open(app_url)
            while True:
                services.check()
                time.sleep(1)
        finally:
            signal.signal(signal.SIGINT, signal.SIG_IGN)
            signal.signal(signal.SIGTERM, signal.SIG_IGN)
            services.stop()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nĐã dừng StayFinder. Dữ liệu được giữ cho lần chạy tiếp theo.")
    except (RuntimeError, OSError, subprocess.SubprocessError) as failure:
        print(str(failure), file=sys.stderr)
        sys.exit(1)
