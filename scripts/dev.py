#!/usr/bin/env python3
"""Run StayFinder locally with persistent data and SePay sandbox / local simulator."""

import argparse
import base64
import fcntl
import importlib.util
import ipaddress
import json
import os
from pathlib import Path
import re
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
MOCK_SERVERS = ROOT / "MockServers"
RUNTIME = ROOT / ".local" / "stayfinder"
CACHE = BACKEND / "target" / "verification-runtime"
PORTS = {"database": 49516, "backend": 49517, "payment": 49518, "web": 49519,
         "booking_mock": 8091, "agoda_mock": 8092}
AUXILIARY_SERVICES = frozenset({"booking-mock-server", "agoda-mock-server", "sepay-relay"})
LOCAL_BANK_ACCOUNT = "STAYFINDER001"
LOCAL_BANK_CODE = "MB"


def fail(message):
    raise RuntimeError(message)


def find_executable(name, candidates=(), required=True):
    found = shutil.which(name)
    if found:
        return Path(found)
    for candidate in candidates:
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return candidate
    if required:
        fail(f"Thiếu {name}. Cài công cụ theo DEMO.md rồi chạy lại.")
    return None


def path_candidates(name):
    return [Path(directory) / name for directory in os.environ.get("PATH", "").split(os.pathsep) if directory]


def executable(path):
    return path.is_file() and os.access(path, os.X_OK)


def executable_candidates(paths):
    for path in dict.fromkeys(Path(os.path.abspath(path)) for path in paths):
        if executable(path):
            yield path


def version_numbers(name):
    return tuple(int(part) for part in re.findall(r"\d+", name))


def java_version_order(path):
    name = path.parent.parent.name
    return "21" in name, version_numbers(name), name


def probe_version(candidate, flag, env=None):
    try:
        result = subprocess.run([candidate, flag], capture_output=True, text=True, errors="replace",
                                env=env, timeout=10, check=True)
    except (OSError, subprocess.SubprocessError):
        return None
    return result.stderr + "\n" + result.stdout


def ensure_frontend_dependencies(node):
    expo_bin = FRONTEND / "node_modules/.bin/expo"
    if expo_bin.exists():
        return
    npm_candidates = [node.parent / "npm", *path_candidates("npm")]
    npm = next(executable_candidates(npm_candidates), None)
    if npm is None:
        fail("Thiếu `npm` đi kèm Node.js để tự động cài thư viện Frontend.")
    npm_env = {**os.environ, "PATH": os.pathsep.join([str(node.parent), os.environ.get("PATH", "")])}
    print("Chưa có `Frontend/node_modules/.bin/expo` — đang tự động chạy `npm ci` cho Frontend…", flush=True)
    ci_cmd = [str(npm), "ci", "--no-audit", "--no-fund"]
    ci_ok = (FRONTEND / "package-lock.json").is_file() and subprocess.run(
        ci_cmd, cwd=FRONTEND, env=npm_env
    ).returncode == 0
    if not ci_ok or not expo_bin.exists():
        print("CẢNH BÁO: `npm ci` chưa hoàn tất — tự động chuyển sang `npm install`…", file=sys.stderr, flush=True)
        install_res = subprocess.run([str(npm), "install", "--no-audit", "--no-fund"], cwd=FRONTEND, env=npm_env)
        if install_res.returncode != 0 or not expo_bin.exists():
            fail("Cài đặt thư viện Frontend thất bại. Kiểm tra kết nối mạng và chạy `cd Frontend && npm install`.")


def toolchain():
    home = Path.home()
    java_candidates = [Path(os.environ["JAVA_HOME"]) / "bin/java"] if os.environ.get("JAVA_HOME") else []
    java_candidates += sorted(home.glob(".local/opt/*jdk*/bin/java"), key=java_version_order, reverse=True)
    java_candidates += sorted(home.glob(".jdks/*/bin/java"), key=java_version_order, reverse=True)
    java_candidates += sorted(Path("/usr/lib/jvm").glob("*/bin/java"), key=java_version_order, reverse=True)
    java_candidates += path_candidates("java")
    for java in executable_candidates(java_candidates):
        version = probe_version(java, "-version")
        if version and re.search(r'\b(?:version\s+"|(?:openjdk|java)\s+"?)21(?=[.\s"+-]|$)', version):
            java = java.resolve()
            break
    else:
        fail("Backend cần Java 21. Đặt JAVA_HOME trỏ tới JDK 21 rồi chạy lại.")

    pg_candidates = path_candidates("postgres") + sorted(Path("/usr/lib/postgresql").glob("*/bin/postgres"),
                                                           key=lambda path: version_numbers(path.parent.parent.name),
                                                           reverse=True)
    pg_candidates.append(CACHE / "pg-tools/usr/lib/postgresql/16/bin/postgres")
    for postgres in executable_candidates(pg_candidates):
        if all(executable(postgres.parent / name) for name in ("initdb", "psql")):
            break
    else:
        fail("Cần bộ công cụ PostgreSQL có postgres, initdb và psql cùng thư mục.")

    node_candidates = path_candidates("node") + sorted(home.glob(".nvm/versions/node/v*/bin/node"),
                                                       key=lambda path: version_numbers(path.parent.parent.name),
                                                       reverse=True)
    for node in executable_candidates(node_candidates):
        version = probe_version(node, "--version")
        match = re.search(r"^v?(\d+)\.(\d+)(?:\.\d+)?(?:[-+]\S+)?$", version or "", re.MULTILINE)
        if match and tuple(map(int, match.groups())) >= (22, 13):
            break
    else:
        fail("App cần Node.js 22.13 trở lên. Chọn phiên bản Node phù hợp rồi chạy lại.")
    ensure_frontend_dependencies(node)

    maven_candidates = path_candidates("mvn") + sorted(home.glob(".m2/wrapper/dists/apache-maven-*/*/bin/mvn"),
                                                      key=lambda path: version_numbers(path.parents[2].name),
                                                      reverse=True)
    maven_env = {**os.environ, "JAVA_HOME": str(java.parent.parent)}
    for maven in executable_candidates(maven_candidates):
        if probe_version(maven, "--version", maven_env) is not None:
            break
    else:
        fail("Thiếu Maven hoạt động với Java 21. Cài công cụ theo DEMO.md rồi chạy lại.")
    return java, postgres, node, maven


def detect_lan_ip():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("8.8.8.8", 80))
            candidate = probe.getsockname()[0]
            if candidate and not candidate.startswith("127."):
                return candidate
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            candidate = info[4][0]
            if candidate and not candidate.startswith("127."):
                return candidate
    except OSError:
        pass
    return "127.0.0.1"


def resolve_network_hosts(lan_enabled=False, environ=None):
    source = os.environ if environ is None else environ
    raw_bind = (source.get("STAYFINDER_BIND_HOST") or "").strip()
    if not raw_bind and not lan_enabled:
        return "127.0.0.1", "127.0.0.1", "127.0.0.1"
    bind_host = raw_bind or "0.0.0.0"
    if bind_host not in ("0.0.0.0", "127.0.0.1", "localhost"):
        try:
            addr = ipaddress.ip_address(bind_host)
            if not (addr.is_loopback or addr.is_private) or addr.version != 4:
                fail(f"STAYFINDER_BIND_HOST='{bind_host}' phải là IPv4 nội bộ/LAN hoặc 0.0.0.0.")
        except ValueError:
            fail(f"STAYFINDER_BIND_HOST='{bind_host}' không phải địa chỉ IPv4 hợp lệ.")
    if bind_host == "0.0.0.0":
        advertise_host = (source.get("STAYFINDER_ADVERTISE_HOST") or "").strip() or detect_lan_ip()
        probe_host = "127.0.0.1"
    elif bind_host in ("127.0.0.1", "localhost"):
        advertise_host = "127.0.0.1"
        probe_host = "127.0.0.1"
    else:
        advertise_host = bind_host
        probe_host = bind_host
    return bind_host, advertise_host, probe_host


def local_environment(java, postgres, node, environ=None):
    source = os.environ if environ is None else environ
    # Keep desktop/tool lookup variables while preserving explicit demo policy overrides.
    allowed = ("HOME", "USER", "LOGNAME", "PATH", "LANG", "LC_ALL", "TERM", "DISPLAY",
               "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR", "MAVEN_USER_HOME",
               "STAYFINDER_BOOKING_HOLD_MINUTES", "STAYFINDER_ALLOW_LOOPBACK_HTTP_IMAGES",
               "STAYFINDER_BIND_HOST", "STAYFINDER_ADVERTISE_HOST")
    env = {name: source[name] for name in allowed if name in source and source[name] != ""}
    env.setdefault("HOME", str(Path.home()))
    env["MAVEN_USER_HOME"] = env.get("MAVEN_USER_HOME") or str(Path(env["HOME"]) / ".m2")
    env["PATH"] = os.pathsep.join([str(node.parent), str(postgres.parent), str(java.parent), env.get("PATH", "")])
    env["JAVA_HOME"] = str(java.parent.parent)
    if "pg-tools" in postgres.parts:
        env["LD_LIBRARY_PATH"] = str(CACHE / "pg-tools/usr/lib/x86_64-linux-gnu")
    env.setdefault("STAYFINDER_ALLOW_LOOPBACK_HTTP_IMAGES", "true")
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


def ensure_free_ports(bind_host="127.0.0.1"):
    public_services = {"backend", "payment", "web"}
    for service, port in PORTS.items():
        target_host = bind_host if service in public_services else "127.0.0.1"
        with socket.socket() as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                probe.bind((target_host, port))
            except OSError:
                fail(f"Cổng {port} ({service}) đang được dùng trên {target_host}. Dừng phiên dev trước rồi chạy lại.")


class Services:
    def __init__(self, env):
        self.env = env
        self.processes = []
        self.logs = []
        self.auxiliary = set()
        self.warned_auxiliary = set()

    def run(self, name, command, cwd=ROOT, env=None):
        path = RUNTIME / f"{name}.log"
        process = self.start(name, command, cwd, env, auxiliary=False)
        result = process.wait()
        self.processes.remove((name, process))
        if result:
            fail(f"{name} thất bại. Xem {path}.")

    def start(self, name, command, cwd=ROOT, env=None, auxiliary=None):
        log = (RUNTIME / f"{name}.log").open("w")
        self.logs.append(log)
        process = subprocess.Popen(command, cwd=cwd, env=env or self.env, stdout=log,
                                   stderr=subprocess.STDOUT, start_new_session=True)
        self.processes.append((name, process))
        is_aux = (name in AUXILIARY_SERVICES) if auxiliary is None else bool(auxiliary)
        if is_aux:
            self.auxiliary.add(name)
        return process

    def check(self):
        for name, process in self.processes:
            code = process.poll()
            if code is not None:
                if name in self.auxiliary:
                    if name not in self.warned_auxiliary:
                        self.warned_auxiliary.add(name)
                        print(
                            f"CẢNH BÁO: Dịch vụ phụ trợ '{name}' đã dừng (mã thoát {code}). "
                            f"StayFinder tiếp tục chạy ở chế độ suy giảm an toàn. Xem {RUNTIME / (name + '.log')}.",
                            file=sys.stderr,
                            flush=True,
                        )
                    continue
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


def wait_http(url, services, seconds=180, optional_service=None):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        services.check()
        if optional_service and optional_service in services.warned_auxiliary:
            return False
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                if response.status == 200:
                    return True
        except (urllib.error.URLError, TimeoutError):
            pass
        time.sleep(0.5)
    if optional_service:
        print(
            f"CẢNH BÁO: Dịch vụ phụ trợ '{optional_service}' chưa phản hồi sau {seconds} giây ({url}). "
            f"Tiếp tục khởi động ở chế độ suy giảm.",
            file=sys.stderr,
            flush=True,
        )
        return False
    fail(f"Chưa sẵn sàng sau {seconds} giây: {url}. Xem log trong {RUNTIME}.")


def wait_relay(services, seconds=45):
    deadline = time.monotonic() + seconds
    path = RUNTIME / "sepay-relay.log"
    while time.monotonic() < deadline:
        services.check()
        if "sepay-relay" in services.warned_auxiliary:
            return False
        if path.exists() and "Listening for sandbox events" in path.read_text(errors="replace"):
            return True
        time.sleep(0.5)
    return False


def maven_repo_flag(env, offline=False):
    explicit = os.environ.get("MAVEN_REPO_LOCAL")
    if explicit:
        return ["-Dmaven.repo.local=" + explicit]
    home_repo = Path(env["MAVEN_USER_HOME"]) / "repository"
    if not home_repo.exists() and (CACHE / "m2").is_dir():
        return ["-Dmaven.repo.local=" + str(CACHE / "m2")]
    if offline and (CACHE / "m2").is_dir() and not home_repo.exists():
        return ["-Dmaven.repo.local=" + str(CACHE / "m2")]
    return []


def build_maven_command(executable_cmd, pom_args, env, offline=False):
    cmd = [*executable_cmd, *pom_args, "--no-transfer-progress"]
    if offline:
        settings = RUNTIME / "maven-settings.xml"
        settings.write_text("<settings/>\n")
        cmd.extend(["-o", "-s", str(settings)])
    cmd.extend(maven_repo_flag(env, offline=offline))
    cmd.extend(["-DskipTests", "package"])
    return cmd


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
                                "-k", str(RUNTIME), "-c", "logging_collector=off"], auxiliary=False)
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


def start_mock_servers(java, services, offline=False):
    command = build_maven_command(
        ["bash", str(MOCK_SERVERS / "mvnw")],
        ["-f", str(MOCK_SERVERS / "pom.xml")],
        services.env,
        offline=offline,
    )
    services.run("mock-servers-build", command, MOCK_SERVERS)
    for provider in ("booking", "agoda"):
        name = f"{provider}-mock-server"
        jar = MOCK_SERVERS / provider / "target" / f"{name}-0.0.1-SNAPSHOT.jar"
        if not jar.is_file():
            fail(f"Thiếu {jar}. Xem {RUNTIME / 'mock-servers-build.log'}.")
        services.start(name, [java, "-Xms64m", "-Xmx192m", "-jar", jar, "--server.address=127.0.0.1",
                              f"--server.port={PORTS[provider + '_mock']}"], MOCK_SERVERS / provider, auxiliary=True)
    for provider in ("booking", "agoda"):
        name = f"{provider}-mock-server"
        wait_http(services.env[f"{provider.upper()}_MOCK_BASE_URL"] + "/actuator/health", services,
                  seconds=60, optional_service=name)


def prepare_sepay_or_fallback(sepay_module, env, webhook_secret, offline_sepay=False):
    fallback_account = os.environ.get("SEPAY_BANK_ACCOUNT_NUMBER") or LOCAL_BANK_ACCOUNT
    fallback_bank_code = os.environ.get("SEPAY_BANK_CODE") or LOCAL_BANK_CODE
    if offline_sepay:
        print(
            f"CẢNH BÁO: Đã bật `--offline-sepay` — bỏ qua SePay Cloud CLI và dùng trình mô phỏng thanh toán cục bộ "
            f"(tài khoản nhận: {fallback_account}, ngân hàng: {fallback_bank_code}).",
            file=sys.stderr,
            flush=True,
        )
        return "local", None, fallback_account, fallback_bank_code

    sepay_bin = find_executable("sepay", [CACHE / "sepay-cli/sepay"], required=False)
    if sepay_bin is None:
        print(
            f"CẢNH BÁO: Không tìm thấy công cụ `sepay` trên máy — tự động chuyển sang trình mô phỏng thanh toán cục bộ "
            f"(tài khoản nhận: {fallback_account}, ngân hàng: {fallback_bank_code}).",
            file=sys.stderr,
            flush=True,
        )
        return "local", None, fallback_account, fallback_bank_code

    try:
        print("Đang chuẩn bị SePay sandbox…", flush=True)
        sandbox = sepay_module.prepare(env, webhook_secret, allow_login=sys.stdin.isatty())
        return "official", sandbox, sandbox["bank_account"], os.environ.get("SEPAY_BANK_CODE") or "ACB"
    except (RuntimeError, OSError, ValueError, subprocess.SubprocessError) as exc:
        print(
            f"CẢNH BÁO: Không thể khởi tạo SePay Cloud CLI ({exc}). "
            f"Tự động chuyển sang trình mô phỏng thanh toán SePay cục bộ (tài khoản nhận: {fallback_account}).",
            file=sys.stderr,
            flush=True,
        )
        return "local", None, fallback_account, fallback_bank_code


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Kiểm tra công cụ, chưa khởi động dịch vụ")
    parser.add_argument("--no-open", action="store_true", help="In URL và giữ terminal, chưa mở trình duyệt")
    parser.add_argument("--offline", action="store_true", help="Biên dịch Maven ở chế độ ngoại tuyến (-o)")
    parser.add_argument("--offline-sepay", action="store_true",
                        help="Dùng trình mô phỏng SePay cục bộ thay cho SePay Cloud CLI")
    parser.add_argument("--lan", action="store_true",
                        help="Mở kết nối LAN (0.0.0.0) để điện thoại cùng mạng Wi-Fi truy cập Backend và Simulator")
    args = parser.parse_args()
    os.umask(0o077)
    java, postgres, node, maven = toolchain()
    sepay_bin = None if args.offline_sepay else find_executable("sepay", [CACHE / "sepay-cli/sepay"], required=False)
    if args.check:
        sepay_status = "SePay CLI" if sepay_bin else "Trình mô phỏng SePay cục bộ (offline fallback)"
        print(f"Sẵn sàng: Java 21, PostgreSQL, Node, Maven, Expo và {sepay_status}.")
        return

    bind_host, advertise_host, probe_host = resolve_network_hosts(lan_enabled=args.lan)
    RUNTIME.mkdir(parents=True, exist_ok=True)
    with (RUNTIME / "launcher.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            fail("Một phiên dev đang chạy trong checkout này. Dùng terminal đó để dừng bằng Ctrl+C.")
        ensure_free_ports(bind_host)
        env = local_environment(java, postgres, node)
        api_url = f"http://{advertise_host}:{PORTS['backend']}"
        local_probe_api_url = f"http://{probe_host}:{PORTS['backend']}"
        payment_url = f"http://{advertise_host}:{PORTS['payment']}"
        app_url = f"http://{advertise_host}:{PORTS['web']}"
        for provider in ("booking", "agoda"):
            mock_url = f"http://127.0.0.1:{PORTS[provider + '_mock']}"
            env[f"{provider.upper()}_MOCK_BASE_URL"] = mock_url
            env[f"{provider.upper()}_API_BASE_URL"] = mock_url
        keys = credentials()
        cors_origins = [
            f"http://127.0.0.1:{PORTS['web']}",
            f"http://localhost:{PORTS['web']}",
            "http://127.0.0.1:8081",
            "http://localhost:8081",
        ]
        if advertise_host not in ("127.0.0.1", "localhost"):
            cors_origins.extend([f"http://{advertise_host}:{PORTS['web']}", f"http://{advertise_host}:8081"])

        env.update({"PGPASSWORD": keys["database"], "SPRING_DATASOURCE_PASSWORD": keys["database"],
                    "SPRING_DATASOURCE_URL": f"jdbc:postgresql://127.0.0.1:{PORTS['database']}/stayfinder_demo",
                    "SPRING_DATASOURCE_USERNAME": env["PGUSER"], "JWT_SECRET_BASE64": keys["jwt"],
                    "SEPAY_WEBHOOK_SECRET": keys["webhook"],
                    "CORS_ALLOWED_ORIGINS": ",".join(dict.fromkeys(cors_origins)),
                    "PAYMENT_RECONCILIATION_ENABLED": "false", "SPRING_CONFIG_IMPORT": "",
                    "EXPO_NO_DOTENV": "1", "EXPO_PUBLIC_API_BASE_URL": api_url,
                    "EXPO_PUBLIC_PRICE_API_BASE_URL": api_url,
                    "EXPO_PUBLIC_SEPAY_SIMULATOR_URL": payment_url,
                    "EXPO_OFFLINE": "1", "CI": "1", "BROWSER": "none",
                    "DEV_API_URL": local_probe_api_url,
                    "STAYFINDER_BIND_HOST": bind_host,
                    "STAYFINDER_ADVERTISE_HOST": advertise_host,
                    "STAYFINDER_DEV_API_PORT": str(PORTS["backend"]),
                    "STAYFINDER_DEV_PAYMENT_PORT": str(PORTS["payment"]),
                    "STAYFINDER_DEV_WEB_PORT": str(PORTS["web"]),
                    "MAVEN_OPTS": "-Xmx384m"})

        module_spec = importlib.util.spec_from_file_location("dev_sepay", ROOT / "scripts/dev-sepay.py")
        sepay = importlib.util.module_from_spec(module_spec)
        module_spec.loader.exec_module(sepay)
        payment_mode, sandbox, bank_account, bank_code = prepare_sepay_or_fallback(
            sepay, env, keys["webhook"], offline_sepay=args.offline_sepay
        )
        env["DEV_PAYMENT_MODE"] = payment_mode
        env["SEPAY_BANK_ACCOUNT_NUMBER"] = bank_account
        env["SEPAY_BANK_CODE"] = bank_code

        services = Services(env)
        def terminate(_signal, _frame):
            raise KeyboardInterrupt()
        signal.signal(signal.SIGTERM, terminate)
        try:
            print("Đang chuẩn bị database và phòng mẫu…", flush=True)
            start_database(postgres, services)
            print("Đang khởi động mock server Booking và Agoda…", flush=True)
            start_mock_servers(java, services, offline=args.offline)
            print("Đang biên dịch backend…", flush=True)
            command = build_maven_command([str(maven)], [], env, offline=args.offline)
            services.run("build", command, BACKEND)
            jar = BACKEND / "target/stayfinder-0.0.1-SNAPSHOT.jar"
            services.start("backend", [java, "-Xms64m", "-Xmx384m", "-jar", jar, "--spring.config.import=",
                                       f"--server.address={bind_host}", f"--server.port={PORTS['backend']}"],
                           BACKEND, auxiliary=False)
            wait_http(f"{local_probe_api_url}/actuator/health", services)

            if payment_mode == "official" and sandbox is not None:
                services.start("sepay-relay", sepay.listen_command(sandbox, local_probe_api_url),
                               env={**sepay.cli_environment(env), "SEPAY_LANG": "en"}, auxiliary=True)
                if not wait_relay(services):
                    print(
                        "CẢNH BÁO: Luồng `sepay-relay` không kết nối kịp thời — tự động chuyển sang gửi webhook trực tiếp nội bộ!",
                        file=sys.stderr,
                        flush=True,
                    )
                    env["DEV_PAYMENT_MODE"] = "local"

            runtime_meta = {
                "paymentMode": env["DEV_PAYMENT_MODE"],
                "apiUrl": api_url,
                "localApiUrl": local_probe_api_url,
                "paymentUrl": payment_url,
                "webUrl": app_url,
                "bankAccount": env["SEPAY_BANK_ACCOUNT_NUMBER"],
                "bankCode": env["SEPAY_BANK_CODE"],
            }
            (RUNTIME / "runtime-mode.json").write_text(json.dumps(runtime_meta, indent=2) + "\n")

            services.start("payment", [sys.executable, ROOT / "scripts/dev-payment.py", "--host", bind_host],
                           env=dict(env), auxiliary=False)
            wait_http(f"http://{probe_host}:{PORTS['payment']}/health", services, 15)

            expo_host_mode = "lan" if (args.lan or bind_host != "127.0.0.1") else "localhost"
            services.start("web", [node, FRONTEND / "node_modules/expo/bin/cli", "start", "--web",
                                   "--host", expo_host_mode, "--port", str(PORTS["web"]), "--max-workers", "1"],
                           FRONTEND, auxiliary=False)
            wait_http(f"http://{probe_host}:{PORTS['web']}/status", services)
            mode_label = "SePay Cloud Sandbox" if env["DEV_PAYMENT_MODE"] == "official" else f"SePay Local Simulator ({env['SEPAY_BANK_ACCOUNT_NUMBER']})"
            print(f"\nApp: {app_url}\nBackend API: {api_url}\nThanh toán ({mode_label}): {payment_url}\n"
                  f"Dữ liệu và log: {RUNTIME}\nGiữ terminal mở. Ctrl+C dừng dịch vụ và giữ dữ liệu.\n", flush=True)
            if not args.no_open:
                webbrowser.open(f"http://{probe_host}:{PORTS['web']}")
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
