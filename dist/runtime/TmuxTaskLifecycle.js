"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TMUX_TASK_LIFECYCLE_PYTHON = void 0;
const GpuMemoryBudget_1 = require("./GpuMemoryBudget");
/** Embedded in the existing Agent runtime: no extra deployed module or state database. */
exports.TMUX_TASK_LIFECYCLE_PYTHON = GpuMemoryBudget_1.GPU_MEMORY_BUDGET_PYTHON + String.raw `
from contextlib import contextmanager

TASK_LIFECYCLE_PROTOCOL = 2
NATIVE_TASK_RUNNER_CONTEXT = None
TASK_SCHEDULER_UPDATE_ERROR = ""

def task_configure_isolation(root, state_dir):
    """Only an explicitly launched service can select this project. Never use job input."""
    import pwd
    uid = os.getuid()
    home = pwd.getpwuid(uid).pw_dir
    if (not os.path.isabs(root) or root in ("/", home) or os.path.realpath(root) != root
            or root != os.environ["SIMPLE_EXPERIMENT_ISOLATED_PROJECT"]):
        raise ValueError("TASK_ISOLATED_PROJECT_INVALID")
    state = os.path.join(root, ".simple-agent-state")
    project_state = os.path.join(state, "projects", project_state_namespace(root))
    install = os.environ.get("SIMPLE_EXPERIMENT_AGENT_INSTALL_DIR", "")
    expected = {"HOME": os.path.join(state, "home"), "TMPDIR": os.path.join(state, "tmp"),
                "SIMPLE_EXPERIMENT_WORKER_STATE_DIR": os.path.join(root, ".simple-worker-state"),
                "SIMPLE_EXPERIMENT_AGENT_STATE_DIR": project_state}
    if (any(os.environ.get(key) != path for key, path in expected.items())
            or state_dir and state_dir != project_state or not install.startswith(root + "/")
            or os.path.realpath(__file__) != os.path.join(install, "simple_cluster", "runtime", "cluster_agent.py")
            or os.path.realpath(__file__) != os.path.abspath(__file__)):
        raise ValueError("TASK_ISOLATED_PATH_INVALID")
    with open("/proc/self/mountinfo", encoding="utf-8") as mounts:
        for line in mounts:
            mount = re.sub(r"\\([0-7]{3})", lambda m: chr(int(m[1], 8)), line.split()[4])
            if mount == root or mount.startswith(root + "/"):
                raise ValueError("TASK_ISOLATED_MOUNT_INVALID")
    for directory in (root, install, state, *expected.values()):
        if os.path.realpath(directory) != directory:
            raise ValueError("TASK_ISOLATED_PATH_INVALID")
        if directory == project_state and not os.path.lexists(directory):
            continue  # The service guard creates the empty namespace on the first launch.
        info = os.lstat(directory)
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != uid or stat.S_IMODE(info.st_mode) != 0o700:
            raise ValueError("TASK_ISOLATED_DIRECTORY_INVALID: " + directory)
    # Keep the existing account-wide registry and transfer slots visible to
    # both products. An isolated service must never initialize a second lock.
    registry = os.path.join(home, ".simple-cluster", "worker-state", "gpu-admission.lock")
    info = os.lstat(registry)
    if (not os.path.isabs(home) or os.path.realpath(registry) != registry
            or not stat.S_ISREG(info.st_mode) or info.st_uid != uid or info.st_nlink != 1):
        raise ValueError("TASK_ISOLATED_ADMISSION_INVALID")
    socket = os.environ.get("TMUX", "").rsplit(",", 2)[0]
    if (not socket or not os.environ.get("TMUX_PANE") or os.path.basename(socket) != "default"
            or task_tmux(["display-message", "-p", "#{socket_path}"]) != socket):
        raise ValueError("TASK_ISOLATED_TMUX_INVALID")
    global TASK_ISOLATED_ADMISSION_HOME, TASK_ISOLATED_ADMISSION_LOCK
    TASK_ISOLATED_ADMISSION_HOME = home
    TASK_ISOLATED_ADMISSION_LOCK = info
    os.umask(0o077)
    for key in ("BASH_ENV", "ENV", "PYTHONHOME", "PYTHONPATH", "CONDA_EXE", "CONDA_PREFIX", "XDG_RUNTIME_DIR", "XDG_CACHE_HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME"):
        os.environ.pop(key, None)
    os.environ.update(SHELL="/bin/bash", TMP=expected["TMPDIR"], TEMP=expected["TMPDIR"],
                      PYTHONDONTWRITEBYTECODE="1", PYTHONNOUSERSITE="1")

def task_isolated_child_env():
    return {key: os.environ[key] for key in ("TMPDIR", "TEMP", "TMP", "PYTHONDONTWRITEBYTECODE", "PYTHONNOUSERSITE",
                                             "SIMPLE_EXPERIMENT_ISOLATED_PROJECT", "SIMPLE_EXPERIMENT_WORKER_STATE_DIR")}

def task_isolated_pane(root, argv):
    # The existing tmux server injects the actual pane identity. Retain that
    # pair only, and run the project command with a fresh service environment.
    if root != os.environ["SIMPLE_EXPERIMENT_ISOLATED_PROJECT"]:
        raise ValueError("TASK_ISOLATED_PROJECT_INVALID")
    keys = ("HOME", "TMPDIR", "TEMP", "TMP", "PATH", "LANG", "LC_ALL", "TERM", "SHELL", "USER", "LOGNAME",
            "PYTHONDONTWRITEBYTECODE", "PYTHONNOUSERSITE", "CUDA_VISIBLE_DEVICES", "NVIDIA_VISIBLE_DEVICES",
            "SIMPLE_EXPERIMENT_ISOLATED_PROJECT", "SIMPLE_EXPERIMENT_AGENT_INSTALL_DIR", "SIMPLE_EXPERIMENT_AGENT_STATE_DIR",
            "SIMPLE_EXPERIMENT_WORKER_STATE_DIR", "SIMPLE_EXPERIMENT_REMOTE_TMUX_SESSION_PREFIX")
    carry = [key + "=" + os.environ[key] for key in keys if key in os.environ]
    return ["/usr/bin/env", "-u", "BASH_ENV", "-u", "ENV", "/bin/sh", "-c",
            'exec /usr/bin/env -i TMUX="$TMUX" TMUX_PANE="$TMUX_PANE" ' + shlex.join([*carry, *argv])]

def task_tmux(args, timeout=5, socket=None):
    proc = subprocess.run(["tmux", *(["-S", socket] if socket else []), *args], capture_output=True, text=True, timeout=timeout)
    if proc.returncode:
        low = (proc.stderr or "").lower()
        absent = "no server running" in low or "no sessions" in low or "error connecting" in low and any(text in low for text in ("no such file or directory", "connection refused"))
        if args[0] in ("list-panes", "list-windows") and absent and socket is None:
            return ""
        raise RuntimeError("TMUX_QUERY_FAILED: " + (proc.stderr or "")[-1000:])
    return proc.stdout.rstrip("\r\n")

def task_option(target, key, value=None, socket=None):
    if value is None:
        args = ["display-message", "-p", "-t", target, "#{@se_" + key + "}"]
        return task_tmux(args) if socket is None else task_tmux(args, socket=socket)
    command = ["set-option", "-w", "-t", target, "@se_" + key, str(value)]
    if socket is None: task_tmux(command)
    else: task_tmux(command, socket=socket)

def task_write_job(target, job):
    prefix, parts, wrapper = task_encode_job(job)
    for index, value in enumerate(parts):
        task_option(target, prefix + str(index), value)
    # Publish only after every bounded native option exists. Older tmux needs
    # neither source-file stdin nor a filesystem spool.
    task_option(target, "job", wrapper)

def task_encode_job(job):
    encoded = base64.urlsafe_b64encode(json.dumps(job, ensure_ascii=False).encode("utf-8")).decode("ascii")
    if len(encoded) <= 2048:
        return "", [], encoded
    parts = [encoded[index:index + 2048] for index in range(0, len(encoded), 2048)]
    if len(parts) > 1024:
        raise ValueError("TASK_WINDOW_PAYLOAD_LIMIT")
    digest = hashlib.sha256(encoded.encode("ascii")).hexdigest()
    # Launch proofs stay in the verified multipart payload; observations need
    # the task identity, source fingerprint and declared outputs only.
    header = {key: value for key, value in job.items() if key not in ("codeManifest", "codePaths", "executionSource", "options", "distributedResults", "checkpointSource", "gpuMemoryReservation", "codeSyncProofId", "codeScopeFingerprint", "codeScopeProofId", "codeScopeManifestDigest", "manifestDigest")}
    header["_se_payload"] = {"version": 1, "parts": len(parts), "bytes": len(encoded), "sha256": digest}
    wrapper = base64.urlsafe_b64encode(json.dumps(header, ensure_ascii=False).encode("utf-8")).decode("ascii")
    if len(wrapper) > 3072:
        # Large commands and declared paths are already authenticated by the
        # multipart digest. Resolve them before using the header for any query.
        for key in ("command", "outputDir", "outputs", "collectionResultCsv"):
            header.pop(key, None)
        header["_se_expand"] = True
        wrapper = base64.urlsafe_b64encode(json.dumps(header, ensure_ascii=False).encode("utf-8")).decode("ascii")
    if len(wrapper) > 3072:
        raise ValueError("TASK_WINDOW_IDENTITY_LIMIT: encoded task identity is " + str(len(wrapper)) + " bytes (limit 3072); shorten the command or declared paths")
    return "job_" + digest[:16] + "_", parts, wrapper

def task_read_job(target, encoded=None, socket=None):
    header_text = encoded or (task_option(target, "job") if socket is None else task_tmux(["display-message", "-p", "-t", target, "#{@se_job}"], socket=socket))
    header = json.loads(base64.urlsafe_b64decode(header_text).decode("utf-8"))
    binding = header.get("_se_payload")
    if "_se_expand" in header and (header["_se_expand"] is not True or binding is None):
        raise RuntimeError("TASK_WINDOW_PAYLOAD_INVALID")
    if binding is None:
        return header
    if not isinstance(binding, dict) or binding.get("version") != 1 or type(binding.get("parts")) is not int or not 1 <= binding["parts"] <= 1024 or not re.fullmatch(r"[a-f0-9]{64}", str(binding.get("sha256") or "")):
        raise RuntimeError("TASK_WINDOW_PAYLOAD_INVALID")
    prefix = "job_" + binding["sha256"][:16] + "_"
    pieces = []
    for start in range(0, binding["parts"], 32):
        fmt = "".join("#{@se_" + prefix + str(index) + "}" for index in range(start, min(start + 32, binding["parts"])))
        args = ["display-message", "-p", "-t", target, fmt]
        pieces.append(task_tmux(args) if socket is None else task_tmux(args, socket=socket))
    payload = "".join(pieces)
    if len(payload) != binding.get("bytes") or len(payload) > 2097152 or hashlib.sha256(payload.encode("ascii")).hexdigest() != binding["sha256"]:
        raise RuntimeError("TASK_WINDOW_PAYLOAD_INCOMPLETE")
    job = json.loads(base64.urlsafe_b64decode(payload).decode("utf-8"))
    if any(job.get(key) != value for key, value in header.items() if key not in ("_se_payload", "_se_expand")):
        raise RuntimeError("TASK_WINDOW_PAYLOAD_IDENTITY_MISMATCH")
    return job

def task_safe_path(root, relative):
    value = str(relative or "").replace("\\", "/")
    if not value or value.startswith("/") or any(x in value for x in (":", "*", "?", "\0")) or any(x in ("", ".", "..", ".git", "clean_dir") for x in value.split("/")):
        raise ValueError("UNSAFE_TASK_PATH")
    root = os.path.realpath(root)
    full = os.path.join(root, *value.split("/"))
    parent = root
    for leaf in value.split("/"):
        parent = os.path.join(parent, leaf)
        if os.path.islink(parent):
            raise ValueError("TASK_PATH_LINK")
    if os.path.commonpath([root, os.path.realpath(full)]) != root or os.path.realpath(full) == root:
        raise ValueError("UNSAFE_TASK_PATH")
    return full

def task_declared_output_snapshot(root, job):
    """Observe exactly the declared output trees without following links."""
    import stat as statmod
    roots = [job["outputDir"], *job["outputs"], *([job["collectionResultCsv"]] if job.get("collectionResultCsv") else [])]
    manifest = job["outputDir"] + "/artifact_manifest.json"
    entries = {}
    def visit(relative):
        if relative == manifest:
            return
        full = task_safe_path(root, relative)
        info = os.lstat(full)
        if statmod.S_ISREG(info.st_mode):
            entries[relative] = {"type": "file", "size": info.st_size, "mtimeNs": info.st_mtime_ns}
        elif statmod.S_ISDIR(info.st_mode):
            entries[relative] = {"type": "directory"}
            with os.scandir(full) as listing:
                children = sorted(item.name for item in listing)
            for child in children:
                visit(relative + "/" + child)
            after = os.lstat(full)
            if (info.st_dev, info.st_ino, info.st_mtime_ns) != (after.st_dev, after.st_ino, after.st_mtime_ns):
                raise RuntimeError("TASK_OUTPUT_CHANGED_DURING_OBSERVATION")
        else:
            raise ValueError("TASK_OUTPUT_TYPE_UNSUPPORTED: " + relative)
    if not os.path.isdir(task_safe_path(root, job["outputDir"])):
        raise ValueError("TASK_OUTPUT_DIRECTORY_MISSING")
    for relative in roots:
        if relative == manifest:
            raise ValueError("TASK_MANIFEST_RESERVED_OUTPUT")
        if relative not in entries:
            visit(relative)
    return entries

def task_write_declared_manifest(root, job):
    target = task_safe_path(root, job["outputDir"] + "/artifact_manifest.json")
    if os.path.lexists(target):
        raise FileExistsError("TASK_MANIFEST_ALREADY_EXISTS")
    entries = task_declared_output_snapshot(root, job)
    identity = {key: job.get(key) for key in ("commandId", "projectId", "workerId", "workflowId", "experimentIndex", "outputDir", "outputs", "collectionResultCsv")}
    with open(target, "x", encoding="utf-8") as handle:
        json.dump({"simpleExperiment": {"schemaVersion": 3, "identity": identity, "files": entries}}, handle, ensure_ascii=False, sort_keys=True)

def task_inventory(root, execution_only=False, _settle_exit=True, _strict=False, _foreign=None, _managed_panes=None, _socket=None):
    fmt = "#{pane_id}\t#{window_id}\t#{session_name}\t#{pane_dead}\t#{pane_dead_status}\t#{@se_job}\t#{@se_phase}\t#{@se_gpu}\t#{@se_log}\t#{@se_gpu_budget}\t#{@se_admission_error}\t#{@se_gpu_uuid}\t#{pane_dead_time}\t#{@se_gpus}\t#{@se_gpu_uuids}"
    rows = []
    args = ["list-panes", "-a", "-F", fmt]
    output = task_tmux(args) if _socket is None else task_tmux(args, socket=_socket)
    for line in output.splitlines():
        fields = line.split("\t")
        if len(fields) not in (9, 10, 11, 12, 13, 15):
            if _strict:
                raise ValueError("TASK_WINDOW_INVENTORY_INVALID")
            continue
        if _strict and (not re.fullmatch(r"%[0-9]+", fields[0]) or not re.fullmatch(r"@[0-9]+", fields[1])):
            raise ValueError("TASK_WINDOW_INVENTORY_INVALID")
        if _strict and fields[3] not in ("0", "1"):
            raise ValueError("TASK_WINDOW_INVENTORY_INVALID")
        if not fields[5]:
            if _strict and fields[3] == "0" and fields[6] not in ("", "binding"):
                # The HTTP Agent can retain a phase option from an older launch.
                # Exclude only its own live pane, proven on this exact tmux socket;
                # other identity-less windows remain an unsafe unknown.
                service_pane = globals().get("TASK_HTTP_SERVICE_PANE")
                service_socket = globals().get("TASK_HTTP_SERVICE_SOCKET")
                if (_strict == "observe" and service_pane == fields[0] and service_socket
                        and (_socket is None or _socket == service_socket)):
                    args = ["display-message", "-p", "-t", fields[0], "#{pane_pid}"]
                    pane_pid = task_tmux(args) if _socket is None else task_tmux(args, socket=_socket)
                    if pane_pid == str(os.getpid()):
                        continue
                raise ValueError("TASK_WINDOW_IDENTITY_INVALID")
            continue
        try:
            # The published header already carries the execution identity. A
            # window-only query must not read its full source/config payload.
            job = json.loads(base64.urlsafe_b64decode(fields[5]).decode("utf-8")) if execution_only else (task_read_job(fields[0], fields[5]) if _socket is None else task_read_job(fields[0], fields[5], socket=_socket))
            if execution_only and isinstance(job, dict) and "_se_expand" in job:
                if job["_se_expand"] is not True: raise ValueError("TASK_WINDOW_IDENTITY_INVALID")
                job = task_read_job(fields[0], fields[5]) if _socket is None else task_read_job(fields[0], fields[5], socket=_socket)
        except (ValueError, UnicodeError):
            if _strict:
                raise ValueError("TASK_WINDOW_IDENTITY_INVALID")
            continue
        if _strict and not isinstance(job, dict):
            raise ValueError("TASK_WINDOW_IDENTITY_INVALID")
        if _strict and (not isinstance(job.get("root"), str) or not os.path.isabs(job["root"])):
            raise ValueError("TASK_WINDOW_IDENTITY_INVALID")
        if _strict and job.get("pane") != fields[0]:
            raise ValueError("TASK_WINDOW_PANE_MISMATCH")
        if _managed_panes is not None and job.get("lifecycleProtocol") == 2:
            _managed_panes.add(fields[0])
        job_root = os.path.realpath(job["root"]) if _strict else job.get("root")
        if root is not None and job_root != os.path.realpath(root):
            if _strict and _foreign is not None and fields[3] != "1":
                current_root = os.path.realpath(root)
                common = os.path.commonpath((job_root, current_root))
                if common in (job_root, current_root):
                    if type(job.get("lifecycleProtocol")) is not int:
                        raise ValueError("TASK_WINDOW_IDENTITY_INVALID")
                    outputs = job.get("outputs")
                    if not isinstance(job.get("outputDir"), str) or not isinstance(outputs, list) or any(not isinstance(item, str) for item in outputs):
                        raise ValueError("TASK_PROJECT_OUTPUT_UNKNOWN")
                    paths = [job["outputDir"], *outputs]
                    if job.get("collectionResultCsv") is not None and not isinstance(job["collectionResultCsv"], str):
                        raise ValueError("TASK_PROJECT_OUTPUT_UNKNOWN")
                    if job.get("collectionResultCsv"):
                        paths.append(job["collectionResultCsv"])
                    if _foreign is not None:
                        _foreign.extend(task_safe_path(job_root, item) for item in paths)
            continue
        if _strict and type(job.get("lifecycleProtocol")) is not int:
            raise ValueError("TASK_WINDOW_IDENTITY_INVALID")
        if job.get("lifecycleProtocol") != 2:
            if _strict and not (_strict == "observe" and job.get("lifecycleProtocol") == 1):
                raise ValueError("TASK_WINDOW_PROTOCOL_UNKNOWN")
            continue
        if job.get("pane") and job["pane"] != fields[0]:
            if _strict:
                raise ValueError("TASK_WINDOW_PANE_MISMATCH")
            continue
        row = {**job, "tmuxPane": fields[0], "tmuxWindowId": fields[1], "tmuxSession": fields[2],
               "dead": fields[3] == "1", "phase": fields[6], "gpuId": fields[7] or job.get("gpuId", ""), "logPath": fields[8]}
        row.pop("physicalGpuId", None)
        if _socket is not None: row["socketPath"] = _socket
        row["exitCode"] = int(fields[4]) if re.fullmatch(r"-?\d+", fields[4]) else None
        try:
            row["_gpuBudget"] = json.loads(fields[9] or "{}") if len(fields) >= 10 else {}
        except (ValueError, TypeError):
            row["_gpuBudget"] = {}
        if len(fields) >= 11 and fields[10]:
            row["admissionError"] = fields[10]
        if len(fields) >= 12 and fields[11]:
            row["physicalGpuId"] = fields[11]
        if len(fields) >= 15 and fields[13]:
            row["gpuIds"] = json.loads(fields[13])
            row["physicalGpuIds"] = json.loads(fields[14] or "[]")
        if row["dead"] and len(fields) >= 13 and re.fullmatch(r"[0-9]+", fields[12]) and int(fields[12]) > 0:
            row["deadTime"] = int(fields[12])
        rows.append(row)
    unsettled = next((row for row in rows if row["dead"] and row["exitCode"] is None), None)
    if _settle_exit and unsettled:
        # Older utempter-enabled tmux can lose SIGCHLD while closing the PTY
        # (tmux#4559). A native no-op lets tmux reap its children; its own exit
        # never substitutes for the task's status. Read the original bindings anew.
        args = ["run-shell", "-t", unsettled["tmuxPane"], "true"]
        if _socket is None: task_tmux(args)
        else: task_tmux(args, socket=_socket)
        if _foreign is not None: _foreign.clear()
        if _managed_panes is not None: _managed_panes.clear()
        return task_inventory(root, execution_only, _settle_exit=False, _strict=_strict, _foreign=_foreign, _managed_panes=_managed_panes, _socket=_socket)
    return rows

def task_read_socket_entries(fd):
    os.lseek(fd, 0, os.SEEK_SET)
    chunks = []
    while True:
        chunk = os.read(fd, 65536)
        if not chunk: break
        chunks.append(chunk)
    raw = b"".join(chunks)
    if raw and not raw.endswith(b"\n"):
        raise ValueError("TASK_SOCKET_REGISTRY_INCOMPLETE")
    entries = []
    for line in raw.splitlines():
        value = json.loads(line.decode("utf-8"))
        endpoint = value.get("socket") if isinstance(value, dict) and value.get("version") == 1 else None
        if not isinstance(endpoint, str) or not os.path.isabs(endpoint) or os.path.normpath(endpoint) != endpoint or "\n" in endpoint:
            raise ValueError("TASK_SOCKET_REGISTRY_INVALID")
        if any(key in value for key in ("root", "workerId", "controller", "epoch")):
            if not isinstance(value.get("root"), str) or not os.path.isabs(value["root"]) or os.path.normpath(value["root"]) != value["root"] or not all(isinstance(value.get(key), str) and value[key] for key in ("workerId", "controller", "epoch")):
                raise ValueError("TASK_SOCKET_REGISTRY_INVALID")
        entries.append(value)
    return entries

def task_read_socket_registry(fd):
    return list(dict.fromkeys(entry["socket"] for entry in task_read_socket_entries(fd)))

def task_related_sockets(root, worker_id, selected_socket, recall_preflight=False):
    import errno, fcntl
    registry = os.path.join(globals().get("TASK_ISOLATED_ADMISSION_HOME") or os.path.expanduser("~"), ".simple-cluster", "worker-state", "gpu-admission.lock")
    # Only retry acquiring this read lock before dispatching an exact queued recall.
    delays = (0.025, 0.050, None) if recall_preflight else (None,)
    for attempt, delay in enumerate(delays):
        try:
            fd = os.open(registry, os.O_RDONLY | os.O_NOFOLLOW)
        except FileNotFoundError:
            if attempt:
                raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED: queued recall not sent")
            return [selected_socket]
        try:
            try:
                fcntl.flock(fd, fcntl.LOCK_SH | fcntl.LOCK_NB)
            except BlockingIOError as exc:
                if not recall_preflight or exc.errno not in (errno.EAGAIN, errno.EWOULDBLOCK):
                    raise
                if delay is None:
                    raise RuntimeError("TASK_RECALL_REGISTRY_BUSY: queued recall not sent") from exc
            else:
                entries = task_read_socket_entries(fd)
                break
        finally:
            os.close(fd)
        time.sleep(delay)
    related = [entry["socket"] for entry in entries if entry.get("root") == os.path.realpath(root) and entry.get("workerId") == worker_id]
    return list(dict.fromkeys([selected_socket, *related]))

def task_explicit_socket(queries):
    values = [query.get("socketPath") for query in queries if isinstance(query, dict) and query.get("socketPath") is not None]
    if any(not isinstance(value, str) or not os.path.isabs(value) or os.path.normpath(value) != value or "\n" in value for value in values):
        raise ValueError("TASK_SOCKET_IDENTITY_INVALID")
    sockets = set(values)
    if len(sockets) > 1 or sockets and any(not isinstance(query, dict) or query.get("socketPath") is None for query in queries):
        raise ValueError("TASK_SOCKET_SELECTION_MIXED")
    return next(iter(sockets)) if sockets else None

def task_observation_inventory(root, execution_only=False, strict=False, foreign=None, managed_panes=None, extra_socket=None, only_socket=None, *, declaration_preflight=False):
    if only_socket:
        panes = set() if managed_panes is not None else None
        rows = task_inventory(root, execution_only=execution_only, _strict=strict, _foreign=foreign, _managed_panes=panes, _socket=only_socket)
        if managed_panes is not None: managed_panes.update((only_socket, pane) for pane in panes)
        owners = [(row["projectId"], row["commandId"]) for row in rows]
        if len(owners) != len(set(owners)): raise ValueError("TASK_SOCKET_OWNER_AMBIGUOUS")
        return rows
    def observe_sockets():
        return task_observation_sockets(declaration_preflight=True) if declaration_preflight else task_observation_sockets()
    registered, _ = observe_sockets()
    sockets = list(registered)
    if extra_socket and extra_socket not in sockets: sockets.append(extra_socket)
    if not sockets: raise ValueError("TASK_SOCKET_IDENTITY_UNKNOWN")
    rows = []
    for socket in sockets:
        panes = set() if managed_panes is not None else None
        socket_foreign = [] if foreign is not None else None
        rows.extend(task_inventory(root, execution_only=execution_only, _strict=strict,
                                   _foreign=socket_foreign, _managed_panes=panes, _socket=socket))
        if managed_panes is not None: managed_panes.update((socket, pane) for pane in panes)
        if foreign is not None: foreign.extend(socket_foreign)
    owners = set()
    for row in rows:
        key = (row["projectId"], row["commandId"])
        if key in owners: raise ValueError("TASK_SOCKET_OWNER_AMBIGUOUS")
        owners.add(key)
    if set(observe_sockets()[0]) != set(registered):
        raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED")
    return rows

def task_observation_sockets(*, declaration_preflight=False):
    # Read under the same inode lock used by Scheduler and transfers. A missing
    # old registry is empty; inaccessible or malformed state is unknown.
    # Only launch's read-only declaration observation opts into bounded lock waits.
    import errno, fcntl
    registry = os.path.join(globals().get("TASK_ISOLATED_ADMISSION_HOME") or os.path.expanduser("~"), ".simple-cluster", "worker-state", "gpu-admission.lock")
    delays = (0.025, 0.050, None) if declaration_preflight else (None,)
    for attempt, delay in enumerate(delays):
        try:
            fd = os.open(registry, os.O_RDONLY | os.O_NOFOLLOW)
        except FileNotFoundError:
            if attempt:
                raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED: declaration inventory unknown")
            sockets = []
            break
        try:
            try:
                fcntl.flock(fd, fcntl.LOCK_SH | fcntl.LOCK_NB)
            except BlockingIOError as exc:
                if not declaration_preflight or exc.errno not in (errno.EAGAIN, errno.EWOULDBLOCK):
                    raise
                if delay is None:
                    raise RuntimeError("TASK_DECLARATION_REGISTRY_BUSY: declaration inventory unknown") from exc
            else:
                sockets = task_read_socket_registry(fd)
                break
        finally:
            os.close(fd)
        time.sleep(delay)
    proc = subprocess.run(["tmux", "display-message", "-p", "#{socket_path}"], capture_output=True, text=True, timeout=5)
    current = None
    if proc.returncode:
        low = (proc.stderr or "").lower()
        absent = "no server running" in low or "no sessions" in low or "error connecting" in low and any(text in low for text in ("no such file or directory", "connection refused"))
        if not absent: raise RuntimeError("TMUX_QUERY_FAILED: " + (proc.stderr or "")[-1000:])
    else:
        current = proc.stdout.rstrip("\r\n")
        if not current or not os.path.isabs(current) or os.path.normpath(current) != current or "\n" in current:
            raise ValueError("TASK_SOCKET_IDENTITY_INVALID")
        if current not in sockets: sockets.append(current)
    return sockets, current

def task_report_socket(selected_socket=None, *, declaration_preflight=False):
    if selected_socket: return selected_socket
    sockets, current = task_observation_sockets(declaration_preflight=True) if declaration_preflight else task_observation_sockets()
    return current or (sockets[0] if sockets else None)

def task_legacy_inventory(root, extra_socket=None, only_socket=None):
    if "local_stop_tmux_inventory" not in globals(): return []
    if only_socket:
        return [{**row, "socketPath": only_socket} for row in local_stop_tmux_inventory(root, socket=only_socket)]
    registered, _ = task_observation_sockets()
    sockets = list(registered)
    if extra_socket and extra_socket not in sockets: sockets.append(extra_socket)
    rows = [{**row, "socketPath": socket} for socket in sockets for row in local_stop_tmux_inventory(root, socket=socket)]
    if set(task_observation_sockets()[0]) != set(registered):
        raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED")
    return rows

@contextmanager
def task_gpu_admission_lock(row=None, controller=None):
    # The same inode provides short mutual exclusion and the registered socket endpoints.
    import fcntl
    isolated_home = globals().get("TASK_ISOLATED_ADMISSION_HOME")
    base = os.path.join(isolated_home or os.path.expanduser("~"), ".simple-cluster", "worker-state")
    fd = None
    try:
        if not isolated_home:
            os.makedirs(base, mode=0o700, exist_ok=True)
        fd = os.open(os.path.join(base, "gpu-admission.lock"), (0 if isolated_home else os.O_CREAT) | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        if isolated_home:
            current = os.fstat(fd)
            if not os.path.samestat(current, TASK_ISOLATED_ADMISSION_LOCK) or current.st_nlink != 1:
                raise OSError("TASK_ISOLATED_ADMISSION_CHANGED")
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        if fd is not None: os.close(fd)
        raise
    except OSError as exc:
        if fd is not None: os.close(fd)
        if row is not None and any(item["tmuxWindowId"] == row["tmuxWindowId"] and item["commandId"] == row["commandId"]
                                   and item.get("projectId") == row.get("projectId") and not item["dead"] and item["phase"] == "queued"
                                   for item in task_inventory(None, execution_only=True, _settle_exit=False)):
            task_option(row["tmuxWindowId"], "admission_error", "GPU_ADMISSION_LOCK_FAILED: " + " ".join(str(exc).split())[:300])
        raise
    try:
        socket = task_tmux(["display-message", "-p", "#{socket_path}"])
        if not socket or not os.path.isabs(socket) or os.path.normpath(socket) != socket or "\n" in socket:
            raise ValueError("TASK_SOCKET_IDENTITY_INVALID")
        sockets = task_read_socket_registry(fd)
        if socket not in sockets:
            entry = (json.dumps({"version": 1, "socket": socket}, ensure_ascii=False) + "\n").encode("utf-8")
            os.lseek(fd, 0, os.SEEK_END)
            while entry:
                count = os.write(fd, entry)
                if count <= 0: raise OSError("TASK_SOCKET_REGISTRY_WRITE_FAILED")
                entry = entry[count:]
            os.fsync(fd)
            sockets.append(socket)
        if controller is not None:
            entry = {"version": 1, "socket": socket, **controller}
            if entry not in task_read_socket_entries(fd):
                payload = (json.dumps(entry, ensure_ascii=False) + "\n").encode("utf-8")
                os.lseek(fd, 0, os.SEEK_END)
                while payload:
                    count = os.write(fd, payload)
                    if count <= 0: raise OSError("TASK_SOCKET_REGISTRY_WRITE_FAILED")
                    payload = payload[count:]
                os.fsync(fd)
        yield socket, sockets
    finally:
        os.close(fd)

def task_registered_inventory(sockets):
    rows = []
    for socket in sockets:
        rows.extend(task_inventory(None, execution_only=True, _settle_exit=False, _strict=True, _socket=socket))
    for row in rows:
        if row["dead"]:
            continue
        phase = row.get("phase")
        if phase not in ("binding", "bound", "queued", "rejected", "admitted", "starting", "running", "failed", "group-v1-admitted", "group-v1-starting", "group-v1-running", "group-v1-failed"):
            raise ValueError("TASK_GPU_PHASE_UNKNOWN")
        if phase in ("admitted", "starting", "running", "failed", "group-v1-admitted", "group-v1-starting", "group-v1-running", "group-v1-failed") and not row.get("gpuId"):
            raise ValueError("TASK_GPU_IDENTITY_UNKNOWN")
        if phase in ("admitted", "starting", "running", "failed", "group-v1-admitted", "group-v1-starting", "group-v1-running", "group-v1-failed") and not row.get("physicalGpuId"):
            raise ValueError("TASK_PHYSICAL_GPU_IDENTITY_UNKNOWN")
        if phase in ("group-v1-admitted", "group-v1-starting", "group-v1-running", "group-v1-failed"):
            ids, physical = row.get("gpuIds"), row.get("physicalGpuIds")
            if not isinstance(ids, list) or not isinstance(physical, list) or len(ids) < 2 or len(ids) != len(physical) or ids[0] != row["gpuId"] or physical[0] != row["physicalGpuId"] or len(set(ids)) != len(ids) or len(set(physical)) != len(physical) or any(not value for value in physical):
                raise ValueError("TASK_PHYSICAL_GPU_GROUP_UNKNOWN")
    return rows

def task_live_transfer_ranges():
    """Read ranges whose remote transfer process still holds its slot lock.

    Call under task_gpu_admission_lock: a transfer publishes its range while
    holding the same lock and holds the slot descriptor until its writer exits.
    An unlocked slot is reusable; local client state and timestamps are not
    evidence that a remote writer has ended.
    """
    import fcntl
    import stat as statmod
    base = os.path.join(globals().get("TASK_ISOLATED_ADMISSION_HOME") or os.path.expanduser("~"), ".simple-cluster", "worker-state", "transfer-admission")
    try:
        directory_stat = os.lstat(base)
    except FileNotFoundError:
        return []
    parent = os.path.dirname(base)
    if not statmod.S_ISDIR(directory_stat.st_mode) or os.path.realpath(base) != os.path.join(os.path.realpath(parent), "transfer-admission"):
        raise ValueError("TRANSFER_ADMISSION_DIRECTORY_INVALID")
    names = sorted(os.listdir(base))
    result = []
    for name in names:
        if not re.fullmatch(r"[a-f0-9]{32}\.json", name):
            continue
        slot_path = os.path.join(base, name)
        before = os.lstat(slot_path)
        if not statmod.S_ISREG(before.st_mode) or before.st_nlink != 1:
            raise ValueError("TRANSFER_ADMISSION_RECORD_INVALID")
        fd = os.open(slot_path, os.O_RDWR | os.O_NOFOLLOW)
        try:
            stat = os.fstat(fd)
            if (stat.st_dev, stat.st_ino) != (before.st_dev, before.st_ino):
                raise ValueError("TRANSFER_ADMISSION_RECORD_CHANGED")
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                if not statmod.S_ISREG(stat.st_mode) or stat.st_nlink != 1:
                    raise ValueError("TRANSFER_ADMISSION_RECORD_INVALID")
                chunks, remaining = [], stat.st_size
                while remaining:
                    chunk = os.read(fd, remaining)
                    if not chunk: raise ValueError("TRANSFER_ADMISSION_RECORD_INCOMPLETE")
                    chunks.append(chunk)
                    remaining -= len(chunk)
                data = json.loads(b"".join(chunks).decode("utf-8"))
                if (not isinstance(data, dict) or data.get("schemaVersion") != 1
                    or not isinstance(data.get("operationId"), str) or not data["operationId"]
                    or not isinstance(data.get("instanceId"), str) or not data["instanceId"]
                    or not isinstance(data.get("root"), str) or not os.path.isabs(data["root"])
                    or not isinstance(data.get("paths"), list) or not data["paths"]
                    or any(not isinstance(item, str) or not os.path.isabs(item) or os.path.normpath(item) != item
                           or os.path.commonpath([data["root"], item]) != data["root"] for item in data["paths"])):
                    raise ValueError("TRANSFER_ADMISSION_RECORD_INVALID")
                result.append(data)
        finally:
            os.close(fd)
    return result

def task_transfer_conflict(root, job):
    paths = [task_safe_path(root, item) for item in
             [job["outputDir"], *(job.get("outputs") or []), job.get("collectionResultCsv"), *(job.get("codePaths") or [])] if item]
    for transfer in task_live_transfer_ranges():
        for source in transfer["paths"]:
            for target in paths:
                if source == target or source.startswith(target + "/") or target.startswith(source + "/"):
                    return transfer["operationId"], source
    return None

def task_execution_inventory(root, queries=(), fence_query_id="", *, declaration_preflight=False):
    """Current tmux bindings only; makes no assertion about results or clean logs."""
    if not isinstance(queries, (list, tuple)) or len(queries) > 500:
        raise ValueError("TASK_QUERY_LIMIT")
    for query in queries:
        if not isinstance(query, dict) or not all(isinstance(query.get(key), str) and query[key].strip() for key in ("commandId", "projectId", "workerId")):
            raise ValueError("TASK_QUERY_IDENTITY_REQUIRED")
        if query.get("outputDir"):
            task_safe_path(root, query["outputDir"])
        elif query.get("executionControlOnly") is not True:
            raise ValueError("TASK_QUERY_IDENTITY_REQUIRED")
    if fence_query_id and not re.fullmatch(r"[0-9a-f-]{36}", fence_query_id):
        raise ValueError("TASK_FENCE_ID_INVALID")
    selected_socket = task_explicit_socket(queries)
    foreign_paths = []
    managed_panes = set()
    observation_options = {"declaration_preflight": True} if declaration_preflight else {}
    rows = task_observation_inventory(root, execution_only=True, strict="observe", foreign=foreign_paths if fence_query_id else None, managed_panes=managed_panes, extra_socket=selected_socket, only_socket=selected_socket if not fence_query_id else None, **observation_options)
    if selected_socket and any(row.get("socketPath") != selected_socket and any(row["projectId"] == query["projectId"] and row["commandId"] == query["commandId"] for query in queries) for row in rows):
        raise ValueError("TASK_SOCKET_OWNER_MISMATCH")
    rows = [{**row, "observedManagedWindow": True} for row in rows]
    legacy_unscoped = []
    if fence_query_id:
        if "local_stop_tmux_inventory" not in globals():
            raise ValueError("TASK_LEGACY_INVENTORY_UNAVAILABLE")
        for tab in task_legacy_inventory(root, selected_socket):
            if not tab["command"] or (tab["socketPath"], tab["pane"]) in managed_panes:
                continue
            if tab["dead"] not in ("0", "1"):
                raise ValueError("TASK_LEGACY_WINDOW_STATE_UNKNOWN")
            if tab["dead"] == "0":
                project = tab["project"]
                relation = "unknown"
                if os.path.isabs(project):
                    legacy_root, current_root = os.path.realpath(project), os.path.realpath(root)
                    common = os.path.commonpath((legacy_root, current_root))
                    relation = "same" if common in (legacy_root, current_root) else "different"
                legacy_unscoped.append({"projectId": project, "windowId": tab["window"], "rootRelation": relation,
                                        **({"projectRoot": legacy_root} if relation != "unknown" else {})})
    if queries:
        legacy = task_legacy_inventory(root, selected_socket, only_socket=selected_socket if not fence_query_id else None)
        for query in queries:
            if any(row["commandId"] == query["commandId"] and (row["projectId"] != query["projectId"] or row["workerId"] != query["workerId"]) for row in rows):
                raise ValueError("TASK_OWNER_MISMATCH")
            if any(tab["command"] == query["commandId"] and tab["project"] != query["projectId"] for tab in legacy):
                raise ValueError("TASK_OWNER_MISMATCH")
            for tab in legacy:
                if tab["command"] == query["commandId"] and tab["project"] == query["projectId"] and (tab["socketPath"], tab["pane"]) not in managed_panes:
                    if selected_socket and tab["socketPath"] != selected_socket: raise ValueError("TASK_SOCKET_OWNER_MISMATCH")
                    if any(row["commandId"] == query["commandId"] and row["projectId"] == query["projectId"] for row in rows):
                        raise ValueError("TASK_SOCKET_OWNER_AMBIGUOUS")
                    rows.append({**query, "observedManagedWindow": False, "socketPath": tab["socketPath"], "tmuxPane": tab["pane"], "tmuxWindowId": tab["window"], "tmuxSession": tab["session"],
                        "dead": tab["dead"] == "1", "exitCode": int(tab["exitCode"]) if re.fullmatch(r"-?\d+", tab["exitCode"]) else None,
                        "phase": "running", "gpuId": query.get("gpuId", "")})
        wanted = {(query["projectId"], query["commandId"]) for query in queries}
        rows = [row for row in rows if (row["projectId"], row["commandId"]) in wanted]
        rows += [{**query, "observedManagedWindow": False, "tmuxPane": None} for query in queries if not any(row["projectId"] == query["projectId"] and row["commandId"] == query["commandId"] for row in rows)]
    tasks = []
    cancelled_by_worker = {}
    recalls_by_worker = {}
    missing_controller_endpoints = None
    for row in rows:
        public = {key: row[key] for key in ("commandId", "projectId", "workerId", "workflowId", "globalJobId", "planFile", "planRevision", "codeFingerprint",
                  "experimentIndex", "outputDir", "command", "workingDirectory", "outputs", "collectionResultCsv", "resultPathPolicy", "planJobCount", "fullPlanJobCount", "enqueuedAt",
                  "executionMode", "mode", "checkpointTestOnly", "runKey", "case", "seed", "condaEnv", "configPath", "tmuxPane", "tmuxWindowId", "tmuxSession", "socketPath", "gpuId", "gpuIds") if key in row}
        observed = {
            "lifecycleProtocol": 2, "commandId": row["commandId"], "projectId": row["projectId"], "workerId": row["workerId"],
            "observedAt": now_iso(), "tmux": None}
        if row.get("observedManagedWindow"):
            observed["observedManagedWindow"] = True
        if isinstance(row.get("command"), str) and row["command"].strip():
            observed["executionContract"] = "declared-command-v1"
        if row.get("tmuxPane"):
            observed["tmux"] = {"windowId": row["tmuxWindowId"], "paneId": row["tmuxPane"],
                                "dead": row["dead"], "exitCode": row["exitCode"], "phase": row["phase"],
                                **({"deadTime": row["deadTime"]} if row.get("deadTime") else {}),
                                **({"socketPath": row["socketPath"]} if row.get("socketPath") else {}),
                                **({"admissionError": row["admissionError"]} if row.get("admissionError") else {})}
        if queries:
            worker = row["workerId"]
            socket = row.get("socketPath")
            controller_known = bool(row.get("tmuxPane") or socket)
            if not controller_known:
                if missing_controller_endpoints is None:
                    missing_controller_endpoints, _ = task_observation_sockets()
                if len(missing_controller_endpoints) == 1:
                    socket, controller_known = missing_controller_endpoints[0], True
            controller_key = (worker, socket)
            if controller_known and controller_key not in cancelled_by_worker:
                try:
                    session = task_queue_session(root, worker) if socket is None else task_queue_session(root, worker, socket=socket)
                    cancelled = json.loads((task_option(session + ":queue", "cancelled") if socket is None else task_option(session + ":queue", "cancelled", socket=socket)) or "[]")
                    if not isinstance(cancelled, list) or any(not isinstance(value, str) for value in cancelled):
                        raise ValueError("TASK_CANCEL_FENCE_INVALID")
                    cancelled_by_worker[controller_key] = set(cancelled)
                except RuntimeError as exc:
                    cancelled_by_worker[controller_key] = None
                    observed["cancelQueryError"] = str(exc)
            if cancelled_by_worker.get(controller_key) is not None:
                observed["cancelled"] = row["commandId"] in cancelled_by_worker[controller_key]
            query = next((item for item in queries if item.get("commandId") == row["commandId"] and item.get("projectId") == row["projectId"] and item.get("workerId") == worker), {})
            operation_id = query.get("recallOperationId")
            if operation_id and controller_known:
                if controller_key not in recalls_by_worker:
                    session = task_queue_session(root, worker) if socket is None else task_queue_session(root, worker, socket=socket)
                    recalls = json.loads((task_option(session + ":queue", "queuedRecalls") if socket is None else task_option(session + ":queue", "queuedRecalls", socket=socket)) or "{}")
                    if not isinstance(recalls, dict):
                        raise ValueError("TASK_RECALL_PROOF_INVALID")
                    recalls_by_worker[controller_key] = recalls
                observed["queuedRecall"] = recalls_by_worker[controller_key].get(operation_id)
        execution = "missing" if not row.get("tmuxPane") else (
            "failed" if row["dead"] and row["exitCode"] is not None and row["exitCode"] != 0 else "exited" if row["dead"] else
            "queued" if row["phase"] in ("queued", "bound") else "starting" if row["phase"] in ("admitted", "starting", "group-v1-admitted", "group-v1-starting") else
            "running" if row["phase"] in ("running", "group-v1-running") else "unknown")
        tasks.append({**public, "gpuMemoryProfile": task_budget_public(row) if row.get("_gpuBudget") else None,
                      "lifecycleProtocol": 2, "observation": observed, "executionState": execution,
                      "status": "queued" if execution in ("queued", "starting") else execution if execution in ("running", "failed") else "unknown"})
    # The fast inventory may only CARRY an already-collected sample: it tries the
    # shared cache without ever waiting on a sampler that holds the lock during
    # nvidia-smi. Missing or lock-busy stays honestly absent (never a partial
    # frame, never synchronous sampling, never a re-timestamp) and the state is
    # reported as-is so the Host cannot mistake absence for a fresh frame.
    gpu_sample = None
    gpu_sample_state = "missing"
    # A fresh shared collector frame is a plain validated file read: it carries
    # without touching the sampler lock or nvidia-smi, so inventory stays fast
    # even between Agent sampler ticks and across an Agent restart.
    collector_registered = False
    if "read_gpu_collector_frame" in globals():
        try:
            shared_worker = str(os.environ.get("SIMPLE_EXPERIMENT_WORKER_ID") or "worker").strip() or "worker"
            shared = read_gpu_collector_frame(shared_worker, root)
            shared_mode = str(shared.get("mode") or "absent")
            # The SHARED reader already fused registration + frame capability:
            # "absent" is only returned when BOTH files are ENOENT-proven.
            collector_registered = True
            shared_frame = shared.get("frame")
            if shared_mode == "fresh" and shared_frame:
                gpu_sample = {"schemaVersion": 1, "generatedAt": str(shared_frame.get("collectedAt") or now_iso()),
                              "source": "worker_telemetry", "frameSource": GPU_COLLECTOR_SOURCE, "collectorMode": "fresh",
                              "collectorAgeMs": round(float(shared.get("ageMs") or 0.0), 1),
                              "gpu": shared_frame["gpus"], "gpus": shared_frame["gpus"],
                              "status": str(shared_frame.get("status") or "ok"), "error": str(shared_frame.get("error") or ""),
                              "completeness": str(shared_frame.get("completeness") or "full"),
                              "seq": int(shared_frame["seq"]), "epoch": str(shared_frame["epoch"])}
                gpu_sample_state = "ready"
            elif collector_registered:
                # A registered collector in a failed state is reported honestly
                # (stale/partial/foreign/unreadable/stalled): the inventory must
                # not dress an old sampler cache as "ready" while the shared
                # source is broken.
                gpu_sample = None
                gpu_sample_state = shared_mode if shared_mode != "absent" else "stalled"
        except Exception:
            # Unknown is not absent and certainly not ready.
            collector_registered = True
            gpu_sample = None
            gpu_sample_state = "unreadable"
    if gpu_sample is None and not collector_registered \
            and "WORKER_GPU_SAMPLE_CACHE" in globals() and "WORKER_GPU_SAMPLE_LOCK" in globals():
        if WORKER_GPU_SAMPLE_LOCK.acquire(False):
            try:
                cached_gpu = WORKER_GPU_SAMPLE_CACHE.get("sample")
                if cached_gpu:
                    gpu_sample = copy.deepcopy(cached_gpu[1])
                    gpu_sample_state = "ready"
            finally:
                WORKER_GPU_SAMPLE_LOCK.release()
        else:
            gpu_sample_state = "sampling"
    return {"schemaVersion": 1, "queryComplete": True, "queryScope": "socket" if selected_socket and not fence_query_id else "all-sockets", "executionOnly": True, "socketPath": task_report_socket(selected_socket, **observation_options), **({"fenceQueryId": fence_query_id, "legacyUnscoped": legacy_unscoped,
            "foreignActivePaths": foreign_paths, "inventoryRoot": os.path.realpath(root)} if fence_query_id else {}), "generatedAt": now_iso(), "gpuSample": gpu_sample, "gpuSampleState": gpu_sample_state,
            # Agent protocol support is static; do not query Scheduler windows
            # for every progress refresh. Admission still checks live capacity.
            "capabilities": {"schemaVersion": 1, "durablePlanQueue": True, "declaredJobPaths": True,
                "idleGpuAdmission": True, "queuedJobRecall": True, "queuedRecallExact": 1, "taskLifecycle": 2, "manualDispatch": 1, "multiGpuGroup": 1, "runtimeDiagnostics": 0,
                "gpuQuotaScheduling": 1, "gpuCardQuotaScheduling": 1,
                "gpuCardLimitScheduling": 1, "gpuMemoryBudgetScheduling": 1, "declaredResultQuery": 1, "resultCollection": 0,
                # This runtime carries the shared independent-collector frames; the
                # carried sample's frameSource says honestly whether the current
                # frame is collector-shared or a marked direct sample.
                "gpuCollector": 1}, "tasks": tasks}

def task_manifest_observation(root, job):
    import stat as statmod
    output = str(job.get("outputDir") or "")
    manifest = task_safe_path(root, output + "/artifact_manifest.json")
    try:
        manifest_stat = os.stat(manifest)
    except FileNotFoundError:
        return None
    if not statmod.S_ISREG(manifest_stat.st_mode):
        raise ValueError("TASK_MANIFEST_NOT_REGULAR")
    if os.path.getsize(manifest) > 1024 * 1024:
        raise ValueError("TASK_MANIFEST_TOO_LARGE")
    with open(manifest, encoding="utf-8") as handle:
        document = json.load(handle)
    report = document.get("simpleExperiment") or {}
    if not report:
        return None  # Historical project evidence remains available to manual result inspection.
    weights = report.get("weights") or []
    if not isinstance(weights, list) or any(not isinstance(file, str) or not file.startswith(output + "/") for file in weights):
        raise ValueError("TASK_MANIFEST_WEIGHT_PATH_INVALID")
    files = list(weights)
    artifacts = report.get("declaredArtifacts", []) if report.get("schemaVersion") == 2 else []
    if not isinstance(artifacts, list) or any(not isinstance(item, dict) or set(item) != {"path", "type"}
            or not isinstance(item["path"], str) or item["type"] not in ("file", "directory") for item in artifacts):
        raise ValueError("TASK_MANIFEST_ARTIFACT_INVALID")
    artifact_types = {item["path"]: item["type"] for item in artifacts}
    if len(artifact_types) != len(artifacts): raise ValueError("TASK_MANIFEST_ARTIFACT_DUPLICATE")
    files.extend(artifact_types)
    mode = report.get("mode")
    result_csv = report.get("resultCsv")
    if mode in ("test", "train_test") and result_csv:
        files.append(result_csv)
    # Resolve each exact path once in this query. Repeated component checks
    # multiply NFS metadata calls; never cache path evidence across queries.
    paths = {file: task_safe_path(root, file) for file in files}
    infos = {}
    for file, full in paths.items():
        try:
            infos[file] = os.stat(full)
        except FileNotFoundError:
            infos[file] = None
    present = mode in ("train", "test", "train_test") and bool(files) and all(
        infos[file] and (statmod.S_ISDIR(infos[file].st_mode) if artifact_types.get(file) == "directory" else
        statmod.S_ISREG(infos[file].st_mode) and (infos[file].st_size > 0 or file in artifact_types and file not in weights and file != result_csv)) for file in files)
    for file in files:
        expected = (report.get("fileStats") or {}).get(file)
        if expected and infos[file]:
            info = infos[file]
            # inode/device/ctime belong to the writer filesystem, not a copied
            # artifact. Verify portable content evidence on every current query.
            if expected.get("size") is not None and info.st_size != expected["size"]:
                present = False
    metric_hash = (report.get("sha256") or {}).get(result_csv)
    if present and result_csv and metric_hash:
        full = paths[result_csv]
        if infos[result_csv].st_size > 4 * 1024 * 1024:
            raise ValueError("TASK_METRIC_TOO_LARGE")
        before = os.stat(full)
        with open(full, "rb") as handle:
            content = handle.read(4 * 1024 * 1024 + 1)
        after = os.stat(full)
        if (before.st_size, before.st_mtime_ns, before.st_ctime_ns, before.st_ino, before.st_dev) != (after.st_size, after.st_mtime_ns, after.st_ctime_ns, after.st_ino, after.st_dev):
            raise ValueError("TASK_METRIC_CHANGED_DURING_QUERY")
        if len(content) != after.st_size or hashlib.sha256(content).hexdigest() != metric_hash:
            present = False
    if mode in ("train", "train_test") and not report.get("weights") and not artifacts:
        present = False
    if mode in ("test", "train_test") and (not result_csv or result_csv != job.get("collectionResultCsv")):
        present = False
    expected_mode = "test" if job.get("checkpointTestOnly") and job.get("executionMode") == "train_test" else job.get("mode") or job.get("executionMode")
    expected_job = {key: job[field] for key, field in (("index", "experimentIndex"), ("case", "case"), ("seed", "seed")) if field in job}
    identity_matches = isinstance(report.get("runId"), str) and bool(report["runId"].strip()) and report.get("status") in ("completed", "failed") and report.get("outputDir") == output and (not expected_mode or mode == expected_mode)
    if expected_job:
        identity_matches = identity_matches and isinstance(report.get("job"), dict) and all(report["job"].get(key) == value for key, value in expected_job.items())
    return {"runId": report.get("runId"), "status": report.get("status"), "present": present, "job": report.get("job"), "runtimeDiagnostics": report.get("runtimeDiagnostics"), "exitCode": report.get("exitCode"),
            "identityMatches": bool(identity_matches), "verified": bool(present and identity_matches), "artifactsComplete": bool(present and identity_matches)}

def task_public_observation(root, job, row=None):
    if isinstance(job.get("command"), str) and job["command"].strip():
        execution = "missing"
        if row:
            execution = ("unknown" if row["exitCode"] is None else "exited" if row["exitCode"] == 0 else "failed") if row["dead"] else (
                "queued" if row["phase"] in ("queued", "bound") else "starting" if row["phase"] in ("admitted", "starting", "group-v1-admitted", "group-v1-starting") else "running" if row["phase"] in ("running", "group-v1-running") else "unknown")
        status = "queued" if execution in ("queued", "starting") else "running" if execution == "running" else "completed" if execution == "exited" else "failed" if execution == "failed" else "unknown"
        observed = {"lifecycleProtocol": 2, "executionContract": "declared-command-v1", "commandId": job["commandId"],
                    "projectId": job["projectId"], "workerId": job["workerId"], "observedAt": now_iso(), "tmux": None}
        if row and row.get("observedManagedWindow"):
            observed["observedManagedWindow"] = True
        if row:
            observed["tmux"] = {"windowId": row["tmuxWindowId"], "paneId": row["tmuxPane"], "dead": row["dead"],
                                "exitCode": row["exitCode"], "phase": row["phase"],
                                **({"deadTime": row["deadTime"]} if row.get("deadTime") else {}),
                                **({"socketPath": row["socketPath"]} if row.get("socketPath") else {})}
        public = {key: job[key] for key in ("commandId", "projectId", "workerId", "workflowId", "globalJobId", "planFile", "planRevision",
            "codeFingerprint", "experimentIndex", "case", "outputDir", "command", "workingDirectory", "outputs", "resultPathPolicy", "planJobCount", "fullPlanJobCount",
            "enqueuedAt", "lifecycleProtocol", "runKey", "dispatchPolicy", "condaEnv") if key in job}
        return {**public, **({k: row[k] for k in ("tmuxWindowId", "tmuxPane", "tmuxSession", "gpuId", "gpuIds", "exitCode", "socketPath") if k in row} if row else {}),
                "status": status, "executionState": execution, "resultState": "unverified", "completionState": "unverified",
                "successful": False, "logPath": row.get("logPath") if row else "", "observation": observed,
                "lifecycleProtocol": 2, "durableAccepted": True}
    result_error = ""
    try:
        result = task_manifest_observation(root, job)
    except Exception as exc:
        result, result_error = None, str(exc)
    observed = {"lifecycleProtocol": 2, "commandId": job["commandId"], "projectId": job["projectId"],
                "workerId": job["workerId"], "observedAt": now_iso(), "tmux": None, "result": result}
    if result_error:
        observed["resultQueryError"] = result_error
    if row:
        observed["tmux"] = {"windowId": row["tmuxWindowId"], "paneId": row["tmuxPane"], "dead": row["dead"],
                            "exitCode": row["exitCode"], "phase": row["phase"],
                            **({"deadTime": row["deadTime"]} if row.get("deadTime") else {}),
                            **({"socketPath": row["socketPath"]} if row.get("socketPath") else {})}
    execution = "missing"
    if row:
        execution = ("failed" if row["exitCode"] is not None and row["exitCode"] != 0 else "exited") if row["dead"] else (
            "queued" if row["phase"] in ("queued", "bound") else "starting" if row["phase"] in ("admitted", "starting", "group-v1-admitted", "group-v1-starting") else "running" if row["phase"] in ("running", "group-v1-running") else "unknown")
    result_state = "unverified" if result_error else "incomplete" if result is None else (
        "conflict" if result["runId"] != job["commandId"] or result.get("identityMatches") is False else
        "complete" if result.get("artifactsComplete") and result["present"] and result["verified"] else "incomplete")
    known_exit = row.get("exitCode") if row else None
    if known_exit is None and result and result.get("runId") == job["commandId"] and result.get("identityMatches"):
        known_exit = result.get("exitCode")
    if (not row or row["dead"]) and isinstance(known_exit, int):
        execution = "failed" if known_exit != 0 else "exited"
    completion = "verified" if row and row["dead"] and row.get("exitCode") == 0 and result_state == "complete" and result.get("status") == "completed" else "unverified"
    status = "queued" if execution in ("queued", "starting") else "running" if execution == "running" else (
        "failed" if execution == "failed" else "completed" if row and row["dead"] and row.get("exitCode") == 0 else "unknown")
    public = {key: job[key] for key in ("commandId", "projectId", "workerId", "workflowId", "globalJobId", "planFile", "planRevision", "codeFingerprint",
        "experimentIndex", "case", "seed", "outputDir", "collectionResultCsv", "resultPathPolicy", "planJobCount", "fullPlanJobCount", "enqueuedAt",
        "executionMode", "mode", "checkpointSource", "lifecycleProtocol", "runKey", "dispatchPolicy") if key in job}
    actual_mode = "test" if job.get("checkpointTestOnly") and job.get("executionMode") == "train_test" else job.get("mode") or job.get("executionMode")
    return {**public, "gpuMemoryProfile": task_budget_public(row) if row and row.get("_gpuBudget") else None, "actualExecutionMode": actual_mode, **({k: row[k] for k in ("tmuxWindowId", "tmuxPane", "tmuxSession", "gpuId", "exitCode")} if row else {}),
            "status": status, "executionState": execution, "resultState": result_state, "completionState": completion,
            "exitCode": known_exit,
            "successful": status == "completed" and completion == "verified",
            "logPath": row.get("logPath") if row else "", "observation": observed, "lifecycleProtocol": 2, "durableAccepted": True}


def task_collection_result(root, declaration):
    """Bounded live metadata for memory-only collection; never use an owner, queue or hash database."""
    output = declaration["output_dir"]
    manifest_path = output + "/artifact_manifest.json"
    manifest = task_safe_path(root, manifest_path)
    result = {"index": declaration["index"], "outputDir": output, "completed": False, "resultState": "missing"}
    if not os.path.isfile(manifest):
        return result
    result["resultState"] = "incomplete"
    def fingerprint(relative):
        full = task_safe_path(root, relative)
        before = os.stat(full)
        if not os.path.isfile(full) or before.st_size <= 0 or before.st_size > 4 * 1024 * 1024:
            raise ValueError("RESULT_FILE_SIZE_INVALID: " + relative)
        with open(full, "rb") as handle:
            text = handle.read(4 * 1024 * 1024 + 1)
        after = os.stat(full)
        if (before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns) or len(text) != before.st_size:
            raise ValueError("RESULT_FILE_CHANGED: " + relative)
        return text, {"remotePath": relative, "bytes": len(text), "sha256": hashlib.sha256(text).hexdigest()}
    text, proof = fingerprint(manifest_path)
    report = json.loads(text.decode("utf-8")).get("simpleExperiment") or {}
    mode = declaration["mode"]
    if report.get("status") not in ("completed", "failed") or report.get("outputDir") != output or report.get("mode") != mode or not report.get("runId"):
        return result
    if report.get("job") != {key: declaration[key] for key in ("index", "case", "seed")}:
        raise ValueError("RESULT_MANIFEST_JOB_MISMATCH")
    if report.get("planFile") and declaration.get("planFile") and report["planFile"] != declaration["planFile"]:
        raise ValueError("RESULT_MANIFEST_PLAN_MISMATCH")
    weights = report.get("weights") or []
    if not isinstance(weights, list) or mode != "test" and not weights:
        return result
    for relative in weights:
        if not isinstance(relative, str) or not relative.startswith(output + "/"):
            raise ValueError("RESULT_WEIGHT_PATH_INVALID")
        full = task_safe_path(root, relative)
        expected = (report.get("fileStats") or {}).get(relative) or {}
        if not os.path.isfile(full) or os.path.getsize(full) <= 0 or expected.get("size") is not None and os.path.getsize(full) != expected["size"]:
            return result
    files = [proof]
    if mode != "train":
        relative = declaration["result_csv"]
        if report.get("resultCsv") != relative:
            raise ValueError("RESULT_METRIC_PATH_MISMATCH")
        _, metric = fingerprint(relative)
        if (report.get("sha256") or {}).get(relative) and report["sha256"][relative] != metric["sha256"]:
            raise ValueError("RESULT_METRIC_HASH_CHANGED")
        files.append(metric)
    # Result aggregation verifies artifacts only. Task diagnostics use their own endpoint.
    return {**result, "completed": True, "resultState": "complete", "runId": report["runId"], "files": files, "exitCode": report.get("exitCode"), "executionStatus": report.get("status")}

def task_collection_query(root, declarations):
    if not isinstance(declarations, list) or len(declarations) > 500:
        raise ValueError("DECLARED_RESULT_QUERY_LIMIT")
    outputs = {item.get("output_dir") for item in declarations if isinstance(item, dict)}
    tasks = []
    for row in task_observation_inventory(root, execution_only=True, strict="observe"):
        if row.get("outputDir") in outputs:
            tasks.append({"commandId": row.get("commandId"), "outputDir": row.get("outputDir"),
                          "observation": {"tmux": {"dead": row["dead"], "exitCode": row["exitCode"], "windowId": row["tmuxWindowId"], "socketPath": row["socketPath"]}}})
    return {"queryComplete": True, "generatedAt": now_iso(), "capabilities": {"resultCollection": 1, "runtimeDiagnostics": 0}, "tasks": tasks,
            "declaredResults": task_declared_results(root, declarations, tasks)}

def task_declared_results(root, declarations, tasks=()):
    if not isinstance(declarations, list) or len(declarations) > 500:
        raise ValueError("DECLARED_RESULT_QUERY_LIMIT")
    results = []
    for declaration in declarations:
        try:
            if isinstance(declaration.get("command"), str) and declaration["command"].strip():
                output = declaration["output_dir"]
                results.append({"index": declaration["index"], "outputDir": output,
                                "exists": os.path.lexists(task_safe_path(root, output)), "completed": False})
                continue
            if declaration.get("collect") is True:
                results.append(task_collection_result(root, declaration))
                continue
            job = {"outputDir": declaration["output_dir"], "collectionResultCsv": declaration.get("result_csv"), "mode": declaration["mode"]}
            result = task_manifest_observation(root, job)
            expected = {"index": declaration["index"], "case": declaration["case"], "seed": declaration["seed"]}
            execution_blocks = False
            for task in tasks:
                if task.get("outputDir") != job["outputDir"]:
                    continue
                observed = task.get("observation") or {}
                pane = observed.get("tmux")
                if observed.get("queryError") or pane and not pane.get("dead"):
                    execution_blocks = True
                if result and task.get("commandId") == result.get("runId") and pane and pane.get("dead") and pane.get("exitCode") is not None and pane["exitCode"] != 0:
                    execution_blocks = True
            results.append({"index": declaration["index"], **job, "completed": bool(result and result["status"] == "completed"
                and isinstance(result.get("runId"), str) and result["runId"].strip() and result["verified"] and result.get("job") == expected
                and not execution_blocks), "runId": result.get("runId") if result else None})
        except Exception as exc:
            results.append({"index": declaration.get("index") if isinstance(declaration, dict) else None,
                            "outputDir": declaration.get("output_dir") if isinstance(declaration, dict) else None, "completed": False, "error": str(exc)})
    return results

def task_result_query(root, queries, diagnostics_only=False, compact=False):
    """Filesystem/log evidence only. Execution is queried separately, once per round."""
    import stat as statmod
    if diagnostics_only:
        raise ValueError("RUNTIME_LOG_ANALYSIS_RETIRED: inspect the original task log")
    if not isinstance(queries, list) or not queries or len(queries) > 500:
        raise ValueError("TASK_QUERY_SELECTION_INVALID")
    tasks = []
    for job in queries:
        if not isinstance(job, dict) or not all(isinstance(job.get(key), str) and job[key].strip() for key in ("commandId", "projectId", "workerId", "outputDir")):
            raise ValueError("TASK_QUERY_IDENTITY_REQUIRED")
        task_safe_path(root, job["outputDir"])
        public = {key: job[key] for key in ("commandId", "projectId", "workerId", "workflowId", "globalJobId", "planFile", "planRevision", "codeFingerprint",
            "experimentIndex", "case", "seed", "outputDir", "collectionResultCsv", "resultPathPolicy", "planJobCount", "fullPlanJobCount", "enqueuedAt",
            "executionMode", "mode", "runKey", "gpuId") if key in job}
        observed = {"lifecycleProtocol": 2, "commandId": job["commandId"], "projectId": job["projectId"], "workerId": job["workerId"], "observedAt": now_iso()}
        try:
            if job.get("command") and not diagnostics_only:
                if not isinstance(job.get("workflowId"), str) or not job["workflowId"] or not isinstance(job.get("experimentIndex"), int) or isinstance(job["experimentIndex"], bool):
                    raise ValueError("TASK_OUTPUT_IDENTITY_UNVERIFIED")
                # The manifest below binds the declared output identity. Execution
                # is observed separately; a vanished window must not hide a new
                # artifact defect or be mistaken for an execution receipt.
                output_dir = task_safe_path(root, job["outputDir"])
                declared = job.get("outputs")
                if not isinstance(declared, list) or any(not isinstance(item, str) or not item for item in declared):
                    raise ValueError("TASK_OUTPUT_DECLARATION_INVALID")
                def declared_path_present(full, directory=False):
                    try:
                        mode = os.stat(full, follow_symlinks=False).st_mode
                    except FileNotFoundError:
                        return False
                    return statmod.S_ISDIR(mode) if directory else statmod.S_ISDIR(mode) or statmod.S_ISREG(mode)
                declared_paths = declared + ([job["collectionResultCsv"]] if job.get("collectionResultCsv") else [])
                present = declared_path_present(output_dir, True) and all(declared_path_present(task_safe_path(root, item)) for item in declared_paths)
                observed["executionContract"] = "declared-command-v1"
                if present:
                    manifest_path = task_safe_path(root, job["outputDir"] + "/artifact_manifest.json")
                    try:
                        with open(manifest_path, encoding="utf-8") as handle:
                            report = json.load(handle).get("simpleExperiment")
                    except FileNotFoundError:
                        report = None
                        observed["artifactIssue"] = "declared_manifest_missing"
                    except (json.JSONDecodeError, UnicodeDecodeError, AttributeError):
                        report = None
                        observed["artifactIssue"] = "declared_manifest_invalid"
                    identity = {key: job.get(key) for key in ("commandId", "projectId", "workerId", "workflowId", "experimentIndex", "outputDir", "outputs", "collectionResultCsv")}
                    if not isinstance(report, dict) or report.get("schemaVersion") != 3:
                        if "artifactIssue" not in observed:
                            observed["resultQueryError"] = "DECLARED_OUTPUT_MANIFEST_UNVERIFIED"
                    elif report.get("identity") != identity:
                        observed["artifactIssue"] = "declared_output_identity_conflict"
                    else:
                        expected_files = report.get("files")
                        current_files = task_declared_output_snapshot(root, job)
                        if not isinstance(expected_files, dict) or any(not isinstance(value, dict) for value in expected_files.values()):
                            observed["artifactIssue"] = "declared_manifest_invalid"
                        elif expected_files != current_files:
                            structure = lambda files: {path: (value.get("type"), value.get("size")) for path, value in files.items()}
                            if structure(expected_files) != structure(current_files):
                                observed["artifactIssue"] = "declared_output_changed"
                            else:
                                observed["resultQueryError"] = "DECLARED_OUTPUT_METADATA_CHANGED"
                        else:
                            observed["result"] = {"runId": job["commandId"], "status": "completed", "present": True,
                                "verified": True, "identityMatches": True, "artifactsComplete": True}
                else:
                    observed["artifactIssue"] = "declared_output_missing"
                tasks.append({**public, "lifecycleProtocol": 2, "observation": observed})
                continue
            result = task_manifest_observation(root, job)
            observed["result"] = result
            if not diagnostics_only:
                if result is None:
                    observed["artifactIssue"] = "missing_or_invalid_manifest"
                elif not result.get("present") or not result.get("verified") or result.get("runId") != job["commandId"]:
                    observed["artifactIssue"] = "artifact_verification_failed"
            terminal = bool(result and result.get("runId") == job["commandId"] and result.get("identityMatches") and result.get("status") in ("completed", "failed"))
            if diagnostics_only and "task_log_diagnostics" in globals():
                observed["runtimeDiagnostics"] = task_log_diagnostics(root, job, terminal=terminal,
                    binding=result.get("runtimeDiagnostics") if terminal else None)
        except Exception as exc:
            observed["runtimeQueryError" if diagnostics_only else "resultQueryError"] = str(exc)
        if compact:
            # UI polling needs identity, verdicts and scan progress. Explicit
            # anomaly inspection retains the full exception report elsewhere.
            public = {key: job[key] for key in ("commandId", "projectId", "workerId")}
            if diagnostics_only:
                observed.pop("result", None)
                diagnostics = observed.get("runtimeDiagnostics")
                if diagnostics:
                    observed["runtimeDiagnostics"] = {key: diagnostics[key] for key in ("schemaVersion", "commandId", "runId",
                        "state", "count", "scanComplete", "bytesRead", "totalBytes", "types", "phases", "reason", "logPath") if key in diagnostics}
            elif observed.get("result"):
                observed["result"] = {key: observed["result"][key] for key in ("runId", "status", "present", "verified",
                    "identityMatches", "artifactsComplete", "exitCode") if key in observed["result"]}
        tasks.append({**public, "lifecycleProtocol": 2, "observation": observed})
    return {"schemaVersion": 1, "generatedAt": now_iso(), "queryComplete": True, "resultsOnly": True,
            "diagnosticsOnly" if diagnostics_only else "metadataOnly": True,
            "capabilities": {"taskLifecycle": 2, "runtimeDiagnostics": 0, "declaredOutputObservation": 1}, "tasks": tasks}


def task_cleanup_observations(root, extra_socket=None, only_socket=None, *, declaration_preflight=False):
    def observe_sockets():
        return task_observation_sockets(declaration_preflight=True) if declaration_preflight else task_observation_sockets()
    registered = [] if only_socket else observe_sockets()[0]
    sockets = [only_socket] if only_socket else list(registered)
    if extra_socket and extra_socket not in sockets: sockets.append(extra_socket)
    cleanup = []
    for socket in sockets:
        for line in task_tmux(["list-panes", "-a", "-F", "#{pane_dead}\t#{pane_id}\t#{window_id}\t#{@sftp_cleanup_target}"], socket=socket).splitlines():
            fields = line.split("\t")
            if len(fields) != 4 or fields[0] not in ("0", "1"):
                raise ValueError("TASK_CLEANUP_INVENTORY_INVALID")
            if fields[0] == "1" or not fields[3]: continue
            binding = json.loads(base64.urlsafe_b64decode(fields[3]).decode("utf-8"))
            if binding.get("root") == os.path.realpath(root):
                cleanup.append({"socketPath": socket, "paneId": fields[1], "windowId": fields[2],
                                "relativePath": binding["relativePath"], "destination": binding["destination"]})
    if not only_socket and set(observe_sockets()[0]) != set(registered):
        raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED")
    return cleanup

def task_declaration_query(root, declarations):
    """Launch checks need current panes/cleanup and this PLAN's manifests, never history logs."""
    if not isinstance(declarations, list) or len(declarations) > 500:
        raise ValueError("DECLARED_RESULT_QUERY_LIMIT")
    value = task_execution_inventory(root, declaration_preflight=True)
    value.pop("executionOnly", None)
    cleanup = task_cleanup_observations(root, declaration_preflight=True)
    value.update(declarationOnly=True, cleanupExecutors=cleanup,
                 declaredResults=task_declared_results(root, declarations, value["tasks"]))
    value["capabilities"]["declaredResultQuery"] = 1
    return value


def task_query(root, queries=(), selected_only=False, observation_only=False):
    if not isinstance(queries, (list, tuple)) or len(queries) > 500:
        raise ValueError("TASK_QUERY_LIMIT")
    # Observations need the published identity and current pane, not every
    # job's multi-part launch source. Launch/admission still verify that payload.
    selected_socket = task_explicit_socket(queries)
    rows = task_observation_inventory(root, execution_only=True, strict="observe", extra_socket=selected_socket, only_socket=selected_socket)
    if selected_socket and any(row.get("socketPath") != selected_socket and any(row["projectId"] == query.get("projectId") and row["commandId"] == query.get("commandId") for query in queries if isinstance(query, dict)) for row in rows):
        raise ValueError("TASK_SOCKET_OWNER_MISMATCH")
    rows = [{**row, "observedManagedWindow": True} for row in rows]
    valid_queries, query_errors = [], []
    for index, query in enumerate(queries):
        try:
            if not isinstance(query, dict) or not all(isinstance(query.get(key), str) and query[key].strip() for key in ("commandId", "projectId", "workerId", "outputDir")):
                raise ValueError("TASK_QUERY_IDENTITY_REQUIRED")
            task_safe_path(root, query["outputDir"])
            valid_queries.append(query)
        except Exception as exc:
            query_errors.append({"index": index, "commandId": query.get("commandId") if isinstance(query, dict) else None, "error": str(exc)})
    queries = valid_queries
    if selected_only:
        if not queries or query_errors:
            raise ValueError("TASK_QUERY_SELECTION_INVALID")
        for query in queries:
            if any(row["commandId"] == query["commandId"] and (row["projectId"] != query["projectId"] or row["workerId"] != query["workerId"]) for row in rows):
                raise ValueError("TASK_OWNER_MISMATCH")
        wanted = {(query["projectId"], query["commandId"]) for query in queries}
        rows = [row for row in rows if (row["projectId"], row["commandId"]) in wanted]
        for index, row in enumerate(rows if not observation_only else []):
            payload = task_read_job(row["tmuxPane"], socket=row["socketPath"])
            if any(payload.get(key) != row.get(key) for key in ("root", "projectId", "workerId", "commandId", "outputDir", "pane")):
                raise ValueError("TASK_WINDOW_PAYLOAD_IDENTITY_MISMATCH")
            rows[index] = {**payload, **row}
    # Old managed tabs can be controlled by their real tmux markers, without a task snapshot.
    if queries and "local_stop_tmux_inventory" in globals():
        legacy = task_legacy_inventory(root, selected_socket, only_socket=selected_socket)
        for query in queries:
            if not isinstance(query, dict):
                continue
            for tab in legacy:
                if tab["command"] == query.get("commandId") and tab["project"] == query.get("projectId") and not any(row["tmuxPane"] == tab["pane"] and row.get("socketPath") == tab["socketPath"] for row in rows):
                    if selected_socket and tab["socketPath"] != selected_socket: raise ValueError("TASK_SOCKET_OWNER_MISMATCH")
                    if any(row["commandId"] == query.get("commandId") and row["projectId"] == query.get("projectId") for row in rows):
                        raise ValueError("TASK_SOCKET_OWNER_AMBIGUOUS")
                    rows.append({**query, "observedManagedWindow": False, "socketPath": tab["socketPath"], "tmuxPane": tab["pane"], "tmuxWindowId": tab["window"], "tmuxSession": tab["session"],
                        "dead": tab["dead"] == "1", "exitCode": int(tab["exitCode"]) if re.fullmatch(r"-?\d+", tab["exitCode"]) else None,
                        "phase": "running", "gpuId": query.get("gpuId", ""), "logPath": ""})
    # Selectors bound artifact reads for absent windows; they cannot hide a real
    # exited pane just because another job was selected for a result query.
    jobs = {(row["projectId"], row["commandId"]): row for row in rows}
    for query in queries:
        if not isinstance(query, dict) or not query.get("commandId") or not query.get("projectId") or not query.get("workerId"):
            raise ValueError("TASK_QUERY_IDENTITY_REQUIRED")
        task_safe_path(root, query.get("outputDir"))
        key = (query["projectId"], query["commandId"])
        if key not in jobs:
            jobs[key] = query
    tasks = []
    cancelled_by_worker = {}
    missing_controller_endpoints = None
    for key, job in jobs.items():
        row = next((item for item in rows if (item["projectId"], item["commandId"]) == key), None)
        try:
            public = task_public_observation(root, job, row)
            try:
                socket = row.get("socketPath") if row else job.get("socketPath")
                if not row and not socket:
                    if missing_controller_endpoints is None:
                        missing_controller_endpoints, _ = task_observation_sockets()
                    if len(missing_controller_endpoints) != 1: raise ValueError("TASK_SOCKET_OWNER_UNCONFIRMED")
                    socket = missing_controller_endpoints[0]
                controller_key = (job["workerId"], socket)
                if controller_key not in cancelled_by_worker:
                    # A missing/slow controller is one failed read, not N serial
                    # tmux timeouts for N historical jobs. None proves no cancellation.
                    cancelled_by_worker[controller_key] = None
                    session = task_queue_session(root, job["workerId"]) if socket is None else task_queue_session(root, job["workerId"], socket=socket)
                    cancelled_by_worker[controller_key] = json.loads((task_option(session + ":queue", "cancelled") if socket is None else task_option(session + ":queue", "cancelled", socket=socket)) or "[]")
                cancelled = cancelled_by_worker[controller_key]
                if cancelled is not None:
                    public["observation"]["cancelled"] = job["commandId"] in cancelled
                    if not row and job["commandId"] in cancelled and public["status"] != "completed":
                        public["status"] = "cancelled"
            except Exception:
                pass
            if public["status"] == "failed" and row:
                try:
                    public["error"] = task_tmux(["capture-pane", "-p", "-t", row["tmuxPane"], "-S", "-80"], socket=row.get("socketPath"))[-8000:]
                except RuntimeError as exc:
                    # A user may close an exited tab between inventory and log capture.
                    # A fresh inventory distinguishes disappearance from a broken tmux query.
                    if any(item["tmuxPane"] == row["tmuxPane"] for item in task_inventory(root, execution_only=True, _socket=row.get("socketPath"))):
                        raise
                    public["logQueryError"] = str(exc)
            tasks.append(public)
        except Exception as exc:
            tasks.append({**job, "status": "unknown", "lifecycleProtocol": 2, "observation": {
                "lifecycleProtocol": 2, "commandId": job["commandId"], "projectId": job["projectId"], "workerId": job["workerId"],
                "observedAt": now_iso(), "queryError": str(exc)}})
    cleanup_executors = task_cleanup_observations(root, selected_socket, only_socket=selected_socket)
    return {"schemaVersion": 1, "generatedAt": now_iso(), "socketPath": task_report_socket(selected_socket), "tasks": tasks, "queryComplete": True, "queryScope": "socket" if selected_socket else "all-sockets", "queryErrors": query_errors, "cleanupExecutors": cleanup_executors,
            "activeOperations": active_cleanup_operations(root) if "active_cleanup_operations" in globals() else [],
            "capabilities": {"schemaVersion": 1, "durablePlanQueue": True, "declaredJobPaths": True,
                             "idleGpuAdmission": True, "queuedJobRecall": True, "queuedRecallExact": 1, "taskLifecycle": 2, "manualDispatch": 1, "multiGpuGroup": 1, "runtimeDiagnostics": 0,
                             "gpuMemoryRatioScheduling": task_memory_scheduler_capability(root), "gpuQuotaScheduling": 1, "gpuCardQuotaScheduling": 1, "gpuCardLimitScheduling": 1, "gpuMemoryBudgetScheduling": 1, "declaredResultQuery": 1, "resultCollection": 0, "gpuCollector": 1}}

def task_session_prefix():
    return remote_resource_prefix()

def task_isolated_gpu_session(root, session):
    # tmux 3.0a accepts =name for has-session, but option commands need
    # the session separator to parse the same exact target.
    target = "=" + session + ":"
    if subprocess.run(["tmux", "has-session", "-t", target], capture_output=True, timeout=3).returncode:
        launch = task_isolated_pane(root, ["/bin/bash", "--noprofile", "--norc"])
        task_tmux(["new-session", "-d", "-s", session, "-c", root, *launch])
        task_tmux(["set-option", "-t", target, "@se_isolated_root", root])
    if task_tmux(["show-options", "-v", "-t", target, "@se_isolated_root"]) != root:
        raise ValueError("TASK_ISOLATED_GPU_SESSION_INVALID")

def task_queue_session(root, worker_id, refresh=False, socket=None):
    key = hashlib.sha256((os.path.realpath(root) + "\0" + worker_id).encode("utf-8")).hexdigest()[:16]
    prefix = task_session_prefix()
    # Volatile address hints only. Every RPC/report still verifies the live
    # endpoint binding; no cached hint proves acceptance or execution.
    locators = globals().setdefault("_TASK_QUEUE_LOCATORS", {})
    scope = (os.path.realpath(root), worker_id, prefix, socket)
    if not refresh and scope in locators:
        return locators[scope]
    desired = prefix + "-sch-" + key
    # The existing project/Worker key narrows the current native inventory;
    # only the live endpoint binding proves ownership. No prior prefix is guessed.
    matches = {}
    command = ["list-windows", "-a", "-F", "#{session_name}\t#{window_name}\t#{window_id}\t#{pane_dead}\t#{@se_endpoint}"]
    inventory = task_tmux(command, timeout=3) if socket is None else task_tmux(command, timeout=3, socket=socket)
    for line in inventory.splitlines():
        session, name, window_id, dead, encoded = line.split("\t", 4)
        if name != "queue" or not session.endswith("-sch-" + key):
            continue
        if not encoded:
            if dead != "1":
                raise RuntimeError("SCHEDULER_QUERY_FAILED: controller identity is not ready")
            continue
        endpoint = json.loads(encoded)
        if endpoint.get("root") != os.path.realpath(root) or endpoint.get("workerId") != worker_id:
            raise ValueError("SCHEDULER_OWNER_MISMATCH")
        matches[window_id] = (session, dead)
    active = [session for session, dead in matches.values() if dead != "1"]
    if len(active) > 1:
        raise ValueError("SCHEDULER_OWNER_AMBIGUOUS: multiple active controllers for this project and Worker")
    if active:
        desired = active[0]
    elif matches:
        sessions = [session for session, _ in matches.values()]
        if desired not in sessions:
            if len(sessions) != 1:
                raise ValueError("SCHEDULER_OWNER_AMBIGUOUS: select the exact controller before recovery")
            desired = sessions[0]
    if len(locators) >= 128:
        locators.pop(next(iter(locators)))
    locators[scope] = desired
    return locators[scope]

def task_describe_plan(root, discovery):
    plan = str(discovery.get("planFile") or "")
    task_safe_path(root, plan)
    env = os.environ.copy()
    env["SIMPLE_EXPERIMENT_CONDA_ENV"] = str(discovery.get("condaEnv") or "")
    args = [simple_runtime_python(env), "-B", "-X", "utf8", cluster_scheduler_path(root), "--describe-jobs", "--plan", plan]
    proc = subprocess.run(args, cwd=root, env=env, capture_output=True, text=True, timeout=8)
    if proc.returncode or len(proc.stdout) > 2 * 1024 * 1024:
        raise RuntimeError("PLAN_DECLARATIONS_QUERY_FAILED: " + (proc.stderr or "")[-1000:])
    document = json.loads(proc.stdout)
    return [{**job, "planHash": document.get("planHash")} for job in document["jobs"]]

def task_queue_endpoint(root, worker_id, socket=None):
    session = task_queue_session(root, worker_id) if socket is None else task_queue_session(root, worker_id, socket=socket)
    try:
        args = ["display-message", "-p", "-t", session + ":queue", "#{@se_endpoint}"]
        text = task_tmux(args) if socket is None else task_tmux(args, socket=socket)
    except RuntimeError:
        session = task_queue_session(root, worker_id, refresh=True) if socket is None else task_queue_session(root, worker_id, refresh=True, socket=socket)
        args = ["display-message", "-p", "-t", session + ":queue", "#{@se_endpoint}"]
        text = task_tmux(args) if socket is None else task_tmux(args, socket=socket)
    endpoint = json.loads(text)
    if endpoint.get("root") != os.path.realpath(root) or endpoint.get("workerId") != worker_id:
        raise ValueError("SCHEDULER_OWNER_MISMATCH")
    if endpoint.get("isolatedProject") != os.environ.get("SIMPLE_EXPERIMENT_ISOLATED_PROJECT"):
        raise ValueError("SCHEDULER_ISOLATION_MISMATCH")
    return endpoint

def task_controller_sockets(root, worker_id, sockets):
    key = hashlib.sha256((os.path.realpath(root) + "\0" + worker_id).encode("utf-8")).hexdigest()[:16]
    active, dead_sockets = [], []
    for socket in sockets:
        output = task_tmux(["list-windows", "-a", "-F", "#{session_name}\t#{window_name}\t#{window_id}\t#{pane_dead}\t#{@se_endpoint}"], socket=socket)
        active_windows = set()
        for line in output.splitlines():
            fields = line.split("\t", 4)
            if len(fields) != 5: raise ValueError("SCHEDULER_INVENTORY_INVALID")
            session, name, _window, dead, encoded = fields
            if name != "queue" or not session.endswith("-sch-" + key): continue
            if dead not in ("0", "1"): raise ValueError("SCHEDULER_INVENTORY_INVALID")
            if not encoded:
                if dead != "1": raise RuntimeError("SCHEDULER_QUERY_FAILED: controller identity is not ready")
                continue
            endpoint = json.loads(encoded)
            if endpoint.get("root") != os.path.realpath(root) or endpoint.get("workerId") != worker_id:
                raise ValueError("SCHEDULER_OWNER_MISMATCH")
            if dead == "0": active_windows.add(_window)
            (active if dead == "0" else dead_sockets).append(socket)
        if len(active_windows) > 1:
            raise ValueError("SCHEDULER_OWNER_AMBIGUOUS: multiple active controllers on one socket")
    return list(dict.fromkeys(active + dead_sockets))

def task_assert_group_peers_compatible(sockets):
    found = False
    for socket in sockets:
        output = task_tmux(["list-windows", "-a", "-F", "#{session_name}\t#{window_name}\t#{pane_dead}\t#{@se_endpoint}"], socket=socket)
        for line in output.splitlines():
            fields = line.split("\t", 3)
            if len(fields) != 4:
                raise ValueError("SCHEDULER_INVENTORY_INVALID")
            session, name, dead, encoded = fields
            if name != "queue" or not re.search(r"-sch-[a-f0-9]{16}$", session) or dead == "1":
                continue
            if dead != "0" or not encoded:
                raise ValueError("MULTI_GPU_DOMAIN_UNKNOWN")
            found = True
            endpoint = json.loads(encoded)
            if endpoint.get("protocol") != 2 or endpoint.get("multiGpuGroup") != 1:
                raise ValueError("MULTI_GPU_DOMAIN_LEGACY_SCHEDULER")
    if not found:
        raise ValueError("MULTI_GPU_DOMAIN_UNKNOWN")


def task_runtime_files(root):
    identity = globals().get("AGENT_LIFECYCLE_IDENTITY") or {}
    if identity.get("runtimeFiles"):
        return dict(identity["runtimeFiles"])
    paths = {"cluster_agent.py": os.path.abspath(__file__)}
    if "cluster_scheduler_path" in globals():
        paths["cluster_scheduler.py"] = cluster_scheduler_path(root)
    return {name: hashlib.sha256(pathlib.Path(filename).read_bytes()).hexdigest() for name, filename in paths.items()}

def task_runtime_files_match_disk(root):
    paths = {"cluster_agent.py": os.path.abspath(__file__), "cluster_scheduler.py": cluster_scheduler_path(root)}
    loaded = task_runtime_files(root)
    return all(loaded.get(name) == hashlib.sha256(pathlib.Path(filename).read_bytes()).hexdigest() for name, filename in paths.items())


def task_scheduler_runtime_report(root, worker_id):
    """Read the running controller's native binding; never expose its channel secret."""
    try:
        session = task_queue_session(root, worker_id)
        found = subprocess.run(["tmux", "has-session", "-t", "=" + session], capture_output=True, text=True, timeout=3)
        if found.returncode:
            error = (found.stderr or "").lower()
            if any(text in error for text in ("can't find session", "no server running", "no sessions")) or "error connecting" in error and "no such file or directory" in error:
                return {"protocol": 1, "status": "absent", "workerId": worker_id}
            raise RuntimeError("SCHEDULER_QUERY_FAILED: " + error[-500:])
        fields = task_tmux(["display-message", "-p", "-t", session + ":queue",
            "#{window_id}\t#{pane_id}\t#{pane_dead}\t#{window_panes}\t#{@se_job}"]).split("\t")
        if len(fields) != 5 or not re.fullmatch(r"@\d+", fields[0]) or not re.fullmatch(r"%\d+", fields[1]) or fields[3] != "1" or fields[4]:
            raise ValueError("SCHEDULER_CONTROL_WINDOW_UNVERIFIED")
        endpoint = task_queue_endpoint(root, worker_id)
        version = globals().get("RUNTIME_VERSION", "fixture")
        current = fields[2] != "1" and endpoint.get("runningVersion") == version and endpoint.get("runtimeFiles") == task_runtime_files(root)
        return {"protocol": 1, "status": "current" if current else "update_required", "workerId": worker_id,
            "windowId": fields[0], "paneId": fields[1], "dead": fields[2] == "1", "epoch": endpoint["epoch"],
            "runningVersion": endpoint.get("runningVersion"), "runtimeFiles": endpoint.get("runtimeFiles") or {},
            "taskManualShell": endpoint.get("taskManualShell", 0), "gpuMemoryRatioScheduling": endpoint.get("gpuMemoryRatioScheduling", 0), "gpuQuotaScheduling": endpoint.get("gpuQuotaScheduling", 0), "gpuCardQuotaScheduling": endpoint.get("gpuCardQuotaScheduling", 0), "gpuCardLimitScheduling": endpoint.get("gpuCardLimitScheduling", 0)}
    except Exception as exc:
        return {"protocol": 1, "status": "unknown", "workerId": worker_id, "error": str(exc)}


def task_queue_command(root, worker_id):
    argv = [sys.executable, "-B", os.path.abspath(__file__), "task-queue", "--project-dir", os.path.realpath(root), "--worker-id", worker_id]
    if "agent_dir" in globals():
        argv.extend(["--state-dir", agent_dir(root)])
    if "SIMPLE_EXPERIMENT_ISOLATED_PROJECT" in os.environ:
        return task_isolated_pane(root, [sys.executable, "-I", *argv[1:]])
    # tmux children inherit the server's initial environment, not the Agent's.
    # Carry the configured prefix explicitly for both startup and replacement.
    carry = ["SIMPLE_EXPERIMENT_REMOTE_TMUX_SESSION_PREFIX=" + task_session_prefix()]
    if "gpu_collector_state_root" in globals():
        carry.append("SIMPLE_EXPERIMENT_WORKER_STATE_DIR=" + gpu_collector_state_root(root))
    return "exec env " + shlex.join([*carry, *argv])


def task_update_scheduler_runtime(root, worker_id):
    """Agent deployment replaces only the verified queue controller, retaining all task windows."""
    before = task_scheduler_runtime_report(root, worker_id)
    if before["status"] in ("absent", "current"):
        return before
    if before["status"] != "update_required":
        raise RuntimeError("SCHEDULER_RUNTIME_UNVERIFIED: " + before.get("error", "unknown controller"))
    pane = before["paneId"]
    # Recheck the exact pane, window and epoch immediately before replacement.
    if task_scheduler_runtime_report(root, worker_id) != before:
        raise RuntimeError("SCHEDULER_CONTROL_CHANGED")
    task_tmux(["set-option", "-w", "-t", before["windowId"], "remain-on-exit", "on"])
    # -k replaces this controller process tree only. Queued/running tasks have independent windows.
    command = task_queue_command(root, worker_id)
    task_tmux(["respawn-pane", "-k", "-t", pane, "-c", os.path.realpath(root), *([command] if isinstance(command, str) else command)])
    deadline = time.monotonic() + 4
    while True:
        report = task_scheduler_runtime_report(root, worker_id)
        if report["status"] == "current" and report.get("epoch") != before["epoch"]:
            return report
        if time.monotonic() >= deadline:
            raise RuntimeError("SCHEDULER_RESTART_UNCONFIRMED: " + json.dumps(report))
        time.sleep(0.05)


def task_memory_scheduler_capability(root):
    worker_id = os.environ.get("SIMPLE_EXPERIMENT_WORKER_ID") or "worker"
    session = task_queue_session(root, worker_id)
    exists = subprocess.run(["tmux", "has-session", "-t", "=" + session], capture_output=True, timeout=3).returncode == 0
    if not exists:
        return 1  # The next accept starts the new controller.
    try:
        if task_tmux(["display-message", "-p", "-t", session + ":queue", "#{pane_dead}"]) == "1":
            return 1  # A dead controller is already recovered by the existing bounded startup path.
        return int(task_queue_endpoint(root, worker_id).get("gpuMemoryRatioScheduling") == 1)
    except Exception:
        return 0

def task_queue_rpc(root, worker_id, action, payload, ensure=False, socket=None):
    tmux_command = ["tmux", *(["-S", socket] if socket else [])]
    if socket is not None and ensure:
        probe = subprocess.run([*tmux_command, "display-message", "-p", "#{socket_path}"], capture_output=True, text=True, timeout=3)
        if probe.returncode or probe.stdout.rstrip("\r\n") != socket:
            raise RuntimeError("SCHEDULER_SOCKET_UNAVAILABLE: original tmux server was not verified")
    def session_for(refresh=False):
        if socket is None: return task_queue_session(root, worker_id, refresh=True) if refresh else task_queue_session(root, worker_id)
        return task_queue_session(root, worker_id, refresh=refresh, socket=socket)
    def endpoint_for():
        return task_queue_endpoint(root, worker_id) if socket is None else task_queue_endpoint(root, worker_id, socket=socket)
    def socket_tmux(args):
        return task_tmux(args) if socket is None else task_tmux(args, socket=socket)
    if ensure:
        session = session_for()
        previous_epoch = None
        exists = subprocess.run([*tmux_command, "has-session", "-t", "=" + session], capture_output=True, timeout=3).returncode == 0
        if not exists:
            # If an old controller disappeared, create with today's prefix.
            session = session_for(refresh=True)
            exists = subprocess.run([*tmux_command, "has-session", "-t", "=" + session], capture_output=True, timeout=3).returncode == 0
        shell = task_queue_command(root, worker_id)
        launch = [shell] if isinstance(shell, str) else shell
        if not exists:
            made = subprocess.run([*tmux_command, "new-session", "-d", "-s", session, "-n", "queue", "-c", root,
                                   *launch], capture_output=True, text=True, timeout=5)
            if made.returncode and "duplicate session" not in (made.stderr or "").lower():
                raise RuntimeError("SCHEDULER_START_FAILED: " + str(made.stderr))
            socket_tmux(["set-option", "-w", "-t", session + ":queue", "remain-on-exit", "on"])
        elif socket_tmux(["display-message", "-p", "-t", session + ":queue", "#{pane_dead}"]) == "1":
            try:
                previous_epoch = endpoint_for().get("epoch")
            except Exception:
                if "SIMPLE_EXPERIMENT_ISOLATED_PROJECT" in os.environ:
                    raise
                pass
            # Never kill a healthy controller. Concurrent recovery may already have respawned this dead pane.
            subprocess.run([*tmux_command, "respawn-pane", "-t", session + ":queue", *launch], capture_output=True, timeout=5)
        # Bounded startup observation. This is not an acceptance/termination wait.
        deadline = time.monotonic() + 4
        while True:
            try:
                endpoint = endpoint_for()
                if previous_epoch and endpoint.get("epoch") == previous_epoch:
                    raise RuntimeError("SCHEDULER_RESTARTING")
                break
            except Exception:
                if time.monotonic() >= deadline:
                    raise RuntimeError("SCHEDULER_QUERY_FAILED: control window is not ready")
                time.sleep(0.05)
    else:
        endpoint = endpoint_for()
    if action == "recall_queued" and endpoint.get("queuedRecallExact") != 1:
        raise RuntimeError("QUEUED_RECALL_UNSUPPORTED: current Scheduler cannot safely recall a queued task")
    if action == "accept" and endpoint.get("transferAdmission") != 1:
        raise RuntimeError("SCHEDULER_UPDATE_REQUIRED: transfer admission is not supported by this Scheduler")
    if action == "accept" and (endpoint.get("taskManualShell") != 1 or endpoint.get("runtimeFiles") != task_runtime_files(root) or not task_runtime_files_match_disk(root)):
        raise RuntimeError("SCHEDULER_UPDATE_REQUIRED: prepare the matching Agent and Scheduler before submitting new tasks; existing tasks are preserved")
    if action == "accept" and payload.get("gpuIds") and endpoint.get("multiGpuGroup") != 1:
        raise RuntimeError("MULTI_GPU_PROTOCOL_REQUIRED: update this project's Scheduler before multi-GPU submission")
    policy = (payload.get("options") or {}) if action == "accept" else payload
    if action in ("accept", "configure") and policy.get("gpuMaxConcurrentCards") is not None and endpoint.get("gpuCardLimitScheduling") != 1:
        raise RuntimeError("SCHEDULER_UPDATE_REQUIRED: update this project's Scheduler for server card limits; task windows are preserved")
    if action in ("accept", "configure") and policy.get("gpuCardOverrides") and endpoint.get("gpuCardQuotaScheduling") != 1:
        raise RuntimeError("SCHEDULER_UPDATE_REQUIRED: update this project's Scheduler for per-GPU quotas; task windows are preserved")
    if action == "accept" and (payload.get("options") or {}).get("gpuQuotaScheduling") == 1 and endpoint.get("gpuQuotaScheduling") != 1:
        raise RuntimeError("SCHEDULER_UPDATE_REQUIRED: update this project's Scheduler for GPU quotas; task windows are preserved")
    if action == "accept" and (payload.get("options") or {}).get("gpuMemoryBudgetScheduling") == 1 and endpoint.get("gpuMemoryBudgetScheduling") != 1:
        raise RuntimeError("SCHEDULER_UPDATE_REQUIRED: update Scheduler for memory reservations; task windows are preserved")
    if action == "accept" and payload.get("dispatchPolicy") != "manual" and (payload.get("options") or {}).get("gpuMemoryRatioEnabled") is True and endpoint.get("gpuMemoryRatioScheduling") != 1:
        raise RuntimeError("SCHEDULER_UPDATE_REQUIRED: restart this project's Scheduler control window to enable memory-ratio scheduling; task windows are preserved")
    request_body = {"action": action, "payload": payload, "epoch": endpoint["epoch"]}
    if action in ("accept", "configure"):
        if endpoint.get("globalResourcePrefix") != 1:
            raise RuntimeError("SCHEDULER_UPDATE_REQUIRED: update this project's Scheduler for global resource naming; task windows are preserved")
        request_body["globalResourcePrefix"] = task_session_prefix()
    body = json.dumps(request_body, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request("http://" + endpoint["host"] + ":" + str(endpoint["port"]) + "/control", data=body,
                                    headers={"Content-Type": "application/json", "Authorization": "Bearer " + endpoint["secret"]})
    # Accept verifies the synchronized source before acknowledging. Match the
    # caller's 30-second request budget; the other control calls remain short.
    with urllib.request.urlopen(request, timeout=30 if action == "accept" else 8) as response:
        result = json.loads(response.read(1024 * 1024))
    if not result.get("ok"):
        raise RuntimeError(result.get("error") or "SCHEDULER_ACTION_FAILED")
    return result.get("value")

def task_assert_output_available(root, job):
    output = task_safe_path(root, job["outputDir"])
    if os.path.lexists(output):
        if not os.path.isdir(output):
            raise ValueError("TASK_OUTPUT_EXISTS: " + job["outputDir"] + "; review the existing path before starting")
        with os.scandir(output) as entries:
            if next(entries, None) is not None:
                raise ValueError("TASK_OUTPUT_EXISTS: " + job["outputDir"] + "; review the existing path before starting")

def task_assert_external_outputs_absent(root, job):
    output_dir = job["outputDir"].rstrip("/")
    for output in job.get("outputs") or []:
        if output == output_dir or output.startswith(output_dir + "/"):
            continue
        if os.path.lexists(task_safe_path(root, output)):
            raise ValueError("TASK_EXTERNAL_OUTPUT_EXISTS: " + output + "; review the existing path before submitting")

def task_queue_job(root, worker_id, command):
    allowed = {"action", "commandId", "operationId", "runKey", "projectId", "workflowId", "planFile", "planRevision", "codeFingerprint",
               "globalJobId", "experimentIndex", "case", "seed", "outputDir", "collectionResultCsv", "resultPathPolicy", "planJobCount",
               "fullPlanJobCount", "enqueuedAt", "workerId", "gpuId", "gpuIds", "gpuUuids", "minGpuMemoryMb", "requireIdleGpu", "command", "workingDirectory", "outputs",
               "checkpointTestOnly", "condaEnv", "distributedResults", "codeSyncProofId", "codeManifest", "codePaths", "codeScopeFingerprint", "codeScopeProofId", "codeScopeManifestDigest", "manifestDigest", "executionSource", "tmuxSessionPrefix", "maxConcurrentGpus",
               "gpuIdleUtilThreshold", "gpuIdleMemThresholdMb", "schedulerPath", "defaultResultCsvDir", "lifecycleProtocol", "dispatchPolicy",
               "gpuMemoryRatioEnabled", "gpuMemoryPerJobGb", "gpuMemoryMaxJobsPerGpu", "gpuMemoryReserveGb", "gpuMemoryTolerancePercent",
                             "gpuQuotaScheduling", "gpuJobsPerCard", "gpuMinFreeMemoryGb", "gpuCardOverrides", "gpuMaxConcurrentCards", "gpuMemoryBudgetScheduling", "gpuMemoryReservation"}
    job = {key: command[key] for key in allowed if key in command}
    options = command.get("options") if isinstance(command.get("options"), dict) else {}
    job["options"] = {key: value for key, value in options.items() if key in allowed or key == "distributedResults"}
    for key in allowed:
        if key not in job and key in job["options"]:
            job[key] = job["options"][key]
    if job.get("workerId") != worker_id or job.get("resultPathPolicy") != "declared":
        raise ValueError("TASK_OWNER_REQUIRED")
    if job.get("dispatchPolicy", "automatic") not in ("manual", "automatic"):
        raise ValueError("TASK_DISPATCH_POLICY_INVALID")
    if job.get("dispatchPolicy") == "manual" and not str(job.get("gpuId") or "").strip():
        raise ValueError("MANUAL_GPU_REQUIRED")
    if "gpuIds" in job:
        ids, uuids = job["gpuIds"], job.get("gpuUuids")
        if job.get("dispatchPolicy") != "manual" or not isinstance(ids, list) or len(ids) < 2 or any(not isinstance(value, str) or not value.isascii() or not value.isdecimal() or str(int(value)) != value for value in ids) or len(set(ids)) != len(ids) or ids[0] != str(job.get("gpuId")) or not isinstance(uuids, list) or len(uuids) != len(ids) or any(not isinstance(value, str) for value in uuids) or isinstance(job.get("minGpuMemoryMb"), bool) or not isinstance(job.get("minGpuMemoryMb"), (int, float)) or not math.isfinite(job["minGpuMemoryMb"]) or job["minGpuMemoryMb"] < 0:
            raise ValueError("MULTI_GPU_GROUP_INVALID")
    if not re.fullmatch(r"[a-zA-Z0-9._:-]{1,128}", str(job.get("commandId") or "")):
        raise ValueError("TASK_COMMAND_ID_REQUIRED")
    for key in ("projectId", "workflowId", "planFile", "outputDir", "planRevision", "codeFingerprint", "globalJobId", "command"):
        if not job.get(key):
            raise ValueError("TASK_IDENTITY_REQUIRED: " + key)
    if not isinstance(job["command"], str) or not job["command"].strip():
        raise ValueError("TASK_COMMAND_REQUIRED")
    if not isinstance(job.get("outputs"), list) or any(not isinstance(item, str) for item in job["outputs"]):
        raise ValueError("TASK_OUTPUTS_INVALID")
    scope_fingerprint = str(job.get("codeScopeFingerprint") or job["codeFingerprint"])
    if job.get("codeScopeManifestDigest") and job["codeScopeManifestDigest"] != scope_fingerprint:
        raise ValueError("TASK_CODE_PATHS_MISMATCH")
    manifest = job.get("codeManifest")
    if isinstance(manifest, dict) and scope_fingerprint == job["codeFingerprint"]:
        if durable_code_manifest_digest(manifest) != job["codeFingerprint"]:
            raise ValueError("TASK_CODE_PATHS_MISMATCH")
        proven_paths = set(manifest)
    else:
        proofs = code_sync_proof_document(root).get("proofs", {})
        scope_proof_id = str(job.get("codeScopeProofId") or job.get("codeSyncProofId") or "")
        proof = proofs.get(scope_proof_id)
        if scope_proof_id and not isinstance(proof, dict):
            raise ValueError("TASK_CODE_PATHS_PROOF_REQUIRED")
        if not scope_proof_id:
            proof = next((item for item in proofs.values() if isinstance(item, dict)
                and item.get("projectId") == job["projectId"] and item.get("codeFingerprint") == scope_fingerprint
                and item.get("runtimeGeneration") == code_sync_proof_runtime_generation()), None)
        if not isinstance(proof, dict):
            raise ValueError("TASK_CODE_PATHS_PROOF_REQUIRED")
        verify_code_sync_proof_record(root, proof, {**job, "codeFingerprint": scope_fingerprint, "codeSyncProofId": proof.get("proofId"),
            "manifestDigest": proof.get("manifestDigest")})
        proven_paths = {str(item.get("path") or "") for item in proof["files"]}
    code_paths = job.get("codePaths")
    if code_paths is None:
        code_paths = sorted(proven_paths)
    if (not isinstance(code_paths, list) or any(not isinstance(item, str) for item in code_paths)
        or len(set(code_paths)) != len(code_paths) or set(code_paths) != proven_paths):
        raise ValueError("TASK_CODE_PATHS_MISMATCH")
    for item in code_paths:
        task_safe_path(root, item)
    job["codePaths"] = code_paths
    for key in ("planFile", "outputDir"):
        task_safe_path(root, job[key])
    for output in job["outputs"]:
        task_safe_path(root, output)
    task_assert_external_outputs_absent(root, job)
    working = str(job.get("workingDirectory") or ".")
    if working != ".":
        task_safe_path(root, working)
    job["workingDirectory"] = working
    index = job.get("experimentIndex")
    if not isinstance(index, int) or isinstance(index, bool) or index < 0 or job["globalJobId"] != job["workflowId"] + ":" + str(index):
        raise ValueError("TASK_GLOBAL_JOB_ID_MISMATCH")
    if "attempts" in job["outputDir"].split("/"):
        raise ValueError("HISTORICAL_ATTEMPT_READ_ONLY")
    if job.get("executionSource"):
        verify_plan_execution_source(root, job, job["executionSource"])
    job.update(root=os.path.realpath(root), lifecycleProtocol=2, runKey=job["commandId"], action="start-worker-task")
    overlap = lambda a, b: a == b or a.startswith(b + "/") or b.startswith(a + "/")
    if any(not row["dead"] and row["commandId"] != job["commandId"] and
           any(overlap(str(old), new) for old in (row.get("outputDir"), row.get("collectionResultCsv"), *(row.get("outputs") or [])) if old
               for new in (job["outputDir"], *job["outputs"]))
           for row in task_inventory(root)):
        raise ValueError("TASK_OUTPUT_BUSY: another managed tmux job uses this declared output/result")
    return job

def task_queue_accept(root, worker_id, command, window, prepared=None):
    job = prepared if prepared is not None else task_queue_job(root, worker_id, command)
    title = pathlib.Path(job["planFile"]).stem + "·" + str(job.get("case") or job.get("experimentIndex")) + "·" + job["commandId"][-8:]
    title = title.replace(":", "_").replace("\n", "_")[:160]
    runner = [sys.executable, "-B", os.path.abspath(__file__), "task-runner", "--project-dir", root, "--worker-id", worker_id]
    if "agent_dir" in globals():
        runner.extend(["--state-dir", agent_dir(root)])
    session = task_tmux(["display-message", "-p", "-t", window, "#{session_id}"])
    if not re.fullmatch(r"\$\d+", session):
        raise RuntimeError("SCHEDULER_SESSION_UNVERIFIED")
    launch = (task_isolated_pane(root, [sys.executable, "-I", *runner[1:]]) if "SIMPLE_EXPERIMENT_ISOLATED_PROJECT" in os.environ
              else ["sh", "-c", "exec " + shlex.join(runner)])
    pane = task_tmux(["new-window", "-d", "-t", session + ":", "-n", title, "-c", root,
                      "-P", "-F", "#{pane_id}", "--", *launch])
    job["pane"] = pane
    task_tmux(["set-option", "-w", "-t", pane, "remain-on-exit", "on"])
    task_option(pane, "root", os.path.realpath(root))
    core = {key: value for key, value in job.items() if key not in ("codeManifest", "codePaths", "executionSource", "options", "distributedResults", "gpuMemoryReservation")}
    task_option(pane, "phase", "binding")
    task_option(pane, "job", base64.urlsafe_b64encode(json.dumps(core, ensure_ascii=False).encode("utf-8")).decode("ascii"))
    try:
        task_write_job(pane, job)
    except Exception as exc:
        task_option(pane, "error", "TASK_WINDOW_BINDING_FAILED: " + str(exc)[:1000])
        task_option(pane, "phase", "rejected")
        raise
    task_option(pane, "phase", "queued")
    for key, value in (("@simple_experiment_command", job["commandId"]), ("@simple_experiment_project", job["projectId"])):
        task_tmux(["set-option", "-w", "-t", pane, key, value])
    return job

def task_memory_info(gpu, options):
    if options.get("gpuMemoryRatioEnabled") is not True:
        return None
    def number(value, default=None):
        try:
            parsed = float(value)
            return parsed if parsed == parsed and abs(parsed) != float("inf") else default
        except (ValueError, TypeError):
            return default
    total = number(next((gpu[key] for key in ("memoryTotalMb", "memory_total_mb", "memoryTotal", "memory_total") if gpu.get(key) is not None), None))
    used = number(next((gpu[key] for key in ("memoryUsedMb", "memory_used_mb", "memoryUsed", "memory_used") if gpu.get(key) is not None), None))
    if total is None or used is None or total <= 0 or used < 0 or used > total:
        return None
    base = max(1, min(1024, number(options.get("gpuMemoryPerJobGb"), 24))) * 1024
    tolerance = max(0, min(5, number(options.get("gpuMemoryTolerancePercent"), 3))) / 100
    ratio = total / base
    upper = int(ratio) + int(ratio != int(ratio))
    limit = max(1, upper if ratio >= upper * (1 - tolerance) else int(ratio))
    ceiling = max(0, min(1024, int(number(options.get("gpuMemoryMaxJobsPerGpu"), 0))))
    if ceiling:
        limit = min(limit, ceiling)
    reserve = max(0, min(1024, number(options.get("gpuMemoryReserveGb"), 0))) * 1024
    return {"limit": limit, "unit": min(total, base) * (1 - tolerance), "budget": total - reserve,
            "free": total - used - reserve - gpu.get("_se_reserved_mb", 0)}


def task_gpu_quota_policy(options, gpus):
    quota = options.get("gpuJobsPerCard")
    if quota is None:
        legacy = next((task_memory_info(gpu, options) for gpu in gpus if task_memory_info(gpu, options)), None)
        quota = legacy["limit"] if legacy else 1
    quota, minimum = float(quota), float(options.get("gpuMinFreeMemoryGb", 22))
    if not (1 <= quota <= 1024 and quota.is_integer() and 0 <= minimum <= 1024):
        raise ValueError("GPU_QUOTA_SETTINGS_INVALID")
    policy = {"gpuQuotaScheduling": 1, "gpuJobsPerCard": int(quota), "gpuMinFreeMemoryGb": minimum}
    cap = options.get("gpuMaxConcurrentCards")
    if cap is not None and cap != "":
        cap = float(cap)
        if not 0 <= cap <= 256 or not cap.is_integer():
            raise ValueError("GPU_CARD_LIMIT_INVALID")
        policy["gpuMaxConcurrentCards"] = int(cap)
    cards = options.get("gpuCardOverrides") or {}
    if not isinstance(cards, dict) or len(cards) > 256:
        raise ValueError("GPU_CARD_SETTINGS_INVALID")
    normalized = {}
    for gpu_id, fields in cards.items():
        if not isinstance(gpu_id, str) or not gpu_id.isascii() or not gpu_id.isdecimal() or str(int(gpu_id)) != gpu_id or not isinstance(fields, dict):
            raise ValueError("GPU_CARD_SETTINGS_INVALID")
        entry = {}
        for key in ("gpuJobsPerCard", "gpuMinFreeMemoryGb"):
            value = fields.get(key)
            if value is None or value == "":
                continue
            value = float(value)
            if not 0 <= value <= 1024 or key == "gpuJobsPerCard" and not value.is_integer():
                raise ValueError("GPU_CARD_SETTINGS_INVALID: " + gpu_id + "." + key)
            entry[key] = int(value) if key == "gpuJobsPerCard" else value
        if entry:
            normalized[gpu_id] = entry
    if normalized:
        policy["gpuCardOverrides"] = normalized
    return policy


def task_admission_gpu(row, gpus, occupied):
    options = row.get("options") or {}
    pinned = str(row.get("gpuId") or "")
    exclusive = set(row.get("_exclusiveGpuIds") or [])
    if row.get("dispatchPolicy") == "manual" and pinned in exclusive:
        return None
    if options.get("gpuQuotaScheduling") == 1:
        if row.get("dispatchPolicy") == "manual" and not any(gpu_row_id(gpu) == pinned for gpu in gpus):
            raise ValueError("MANUAL_GPU_NOT_VISIBLE: " + pinned)
        policy = task_gpu_quota_policy(options, gpus)
        active = {gpu_id for gpu_id, count in occupied.items() if count > 0}
        cap = policy.get("gpuMaxConcurrentCards", len(active) + len(gpus))
        if len(active) > cap:
            return None
        for gpu in sorted(gpus, key=lambda item: gpu_row_id(item) != pinned):
            gpu_id = gpu_row_id(gpu)
            if gpu_id in exclusive:
                continue
            if gpu_id not in active and len(active) >= cap:
                continue
            card_policy = {**policy, **policy.get("gpuCardOverrides", {}).get(gpu_id, {})}
            if row.get("dispatchPolicy") == "manual" and gpu_id != pinned:
                continue
            if options.get("gpuMemoryBudgetScheduling") == 1 and pinned and gpu_id != pinned:
                continue
            total = gpu.get("memoryTotalMb", gpu.get("memory_total_mb", gpu.get("memoryTotal", gpu.get("memory_total"))))
            used = gpu.get("memoryUsedMb", gpu.get("memory_used_mb", gpu.get("memoryUsed", gpu.get("memory_used"))))
            try:
                total, used = float(total), float(used)
                valid = 0 < total and 0 <= used <= total and total != float("inf")
            except (ValueError, TypeError):
                valid = False
            if valid and total - used >= card_policy["gpuMinFreeMemoryGb"] * 1024 and occupied.get(gpu_id, 0) < card_policy["gpuJobsPerCard"]:
                if options.get("gpuMemoryBudgetScheduling") == 1 and not task_budget_admit(row, gpu, row.get("_budgetLive", []), row.get("_budgetEvidence", [])):
                    continue
                return gpu_id
        return None
    if row.get("dispatchPolicy") == "manual":
        if not any(gpu_row_id(gpu) == pinned for gpu in gpus):
            raise ValueError("MANUAL_GPU_NOT_VISIBLE: " + pinned)
        return pinned
    cap = max(1, int(row.get("maxConcurrentGpus") or options.get("maxConcurrentGpus") or len(gpus) or 1))
    pinned = pinned if row.get("requireIdleGpu") else ""
    # Automatic placement is a preference. A queued job must follow currently
    # available capacity when its original card filled before admission.
    for gpu in sorted(gpus, key=lambda item: gpu_row_id(item) != pinned):
        gpu_id = gpu_row_id(gpu)
        if gpu_id in exclusive:
            continue
        count = occupied.get(gpu_id, 0) if isinstance(occupied, dict) else int(gpu_id in occupied)
        active_ids = [gpu_row_id(item) for item in gpus if gpu_row_id(item) in occupied]
        if count and gpu_id not in active_ids[:cap]:
            continue
        memory = task_memory_info(gpu, options)
        if count >= (memory["limit"] if memory else 1):
            continue
        if not count and len(occupied) >= min(cap, len(gpus)):
            continue
        if memory and (memory["free"] < memory["unit"] or memory["budget"] < (count + 1) * memory["unit"]):
            continue
        if (not count or not memory) and gpu_row_busy(gpu,
                row.get("gpuIdleUtilThreshold", options.get("gpuIdleUtilThreshold")),
                row.get("gpuIdleMemThresholdMb", options.get("gpuIdleMemThresholdMb"))):
            continue
        return gpu_id
    return None

def task_admission_gpu_group(row, gpus, occupied):
    ids = row.get("gpuIds")
    if not ids:
        chosen = task_admission_gpu(row, gpus, occupied)
        return [chosen] if chosen is not None else None
    by_id = {gpu_row_id(gpu): gpu for gpu in gpus}
    if len(by_id) != len(gpus) or any(gpu_id not in by_id for gpu_id in ids):
        raise ValueError("MANUAL_GPU_GROUP_NOT_VISIBLE")
    trial = dict(occupied)
    for index, gpu_id in enumerate(ids):
        gpu = by_id[gpu_id]
        expected = row["gpuUuids"][index]
        if expected and expected != str(gpu.get("uuid") or ""):
            raise ValueError("MANUAL_GPU_GROUP_CHANGED")
        if trial.get(gpu_id, 0) or gpu_row_busy(gpu, row.get("gpuIdleUtilThreshold"), row.get("gpuIdleMemThresholdMb")):
            return None
        total = gpu.get("memoryTotalMb", gpu.get("memory_total_mb"))
        used = gpu.get("memoryUsedMb", gpu.get("memory_used_mb"))
        if not isinstance(total, (int, float)) or not isinstance(used, (int, float)) or total - used < row["minGpuMemoryMb"]:
            return None
        options = {**(row.get("options") or {}), "gpuMemoryBudgetScheduling": 0}
        if task_admission_gpu({**row, "gpuId": gpu_id, "options": options}, gpus, trial) != gpu_id:
            return None
        trial[gpu_id] = trial.get(gpu_id, 0) + 1
    return ids

def task_recall_queued(root, worker_id, payload, remembered, controller):
    command_id = payload.get("targetCommandId")
    operation_id = payload.get("recallOperationId")
    required = ("projectId", "workflowId", "experimentIndex")
    if not command_id or not isinstance(operation_id, str) or not re.fullmatch(r"[a-zA-Z0-9-]{8,80}", operation_id) or any(payload.get(key) is None or payload.get(key) == "" for key in required):
        raise ValueError("TASK_RECALL_IDENTITY_REQUIRED")
    matches = [row for row in task_inventory(root, execution_only=True) if row.get("commandId") == command_id]
    if len(matches) != 1:
        raise ValueError("TASK_RECALL_NOT_QUEUED")
    row = matches[0]
    if row.get("workerId") != worker_id or any(row.get(key) != payload.get(key) for key in required):
        raise ValueError("TASK_OWNER_MISMATCH")
    if row.get("dead") or row.get("phase") != "queued":
        raise ValueError("TASK_RECALL_NOT_QUEUED")
    current = [item for item in task_inventory(root, execution_only=True) if item.get("tmuxWindowId") == row.get("tmuxWindowId")]
    if len(current) != 1 or current[0].get("commandId") != command_id or current[0].get("workerId") != worker_id \
            or any(current[0].get(key) != payload.get(key) for key in required) or current[0].get("dead") or current[0].get("phase") != "queued":
        raise ValueError("TASK_RECALL_NOT_QUEUED")
    if command_id in remembered:
        raise ValueError("TASK_RECALL_ALREADY_CANCELLED")
    if len(remembered) >= 10000:
        raise ValueError("CANCELLATION_CAPACITY")
    proofs = json.loads(task_option(controller, "queuedRecalls") or "{}")
    if not isinstance(proofs, dict) or operation_id in proofs:
        raise ValueError("TASK_RECALL_PROOF_INVALID")
    proof = {"operationId": operation_id, "commandId": command_id, "workerId": worker_id,
             **{key: payload[key] for key in required}, "phase": "pending"}
    proofs[operation_id] = proof
    task_option(controller, "queuedRecalls", json.dumps(proofs))
    remembered.add(command_id)
    task_option(controller, "cancelled", json.dumps(sorted(remembered)))
    task_tmux(["kill-window", "-t", row["tmuxWindowId"]])
    proofs[operation_id] = {**proof, "phase": "completed"}
    task_option(controller, "queuedRecalls", json.dumps(proofs))
    return {"cancelled": True, "queuedRecallExact": 1, "targetCommandId": command_id}

def task_queue_serve(root, worker_id):
    root = os.path.realpath(root)
    controller = os.environ["TMUX_PANE"]
    secret, epoch = uuid.uuid4().hex, uuid.uuid4().hex
    mutex = threading.RLock()
    wake = threading.Event()
    remembered = set(json.loads(task_option(controller, "cancelled") or "[]"))
    accepted = set(json.loads(task_option(controller, "accepted") or "[]")) | {row["commandId"] for row in task_inventory(root, execution_only=True)}
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass
        def do_POST(self):
            try:
                if self.headers.get("Authorization") != "Bearer " + secret:
                    raise ValueError("SCHEDULER_AUTH_REQUIRED")
                size = int(self.headers.get("Content-Length") or 0)
                if size < 1 or size > 256 * 1024:
                    raise ValueError("SCHEDULER_REQUEST_LIMIT")
                request = json.loads(self.rfile.read(size))
                if request.get("epoch") != epoch:
                    raise ValueError("SCHEDULER_INSTANCE_CHANGED")
                payload = request.get("payload") or {}
                with mutex:
                    if request["action"] in ("accept", "configure"):
                        prefix = request.get("globalResourcePrefix")
                        if not isinstance(prefix, str) or prefix != remote_resource_prefix(prefix):
                            raise ValueError("GLOBAL_RESOURCE_PREFIX_REQUIRED")
                        # Current Agent configuration, separate from immutable job snapshots.
                        os.environ["SIMPLE_EXPERIMENT_REMOTE_TMUX_SESSION_PREFIX"] = prefix
                    if request["action"] == "accept":
                        command_id = payload.get("commandId")
                        if (payload.get("options") or {}).get("gpuQuotaScheduling") == 1:
                            policy = task_gpu_quota_policy(payload["options"], [])
                        if command_id in remembered:
                            raise ValueError("TASK_CANCELLED")
                        found = next((row for row in task_inventory(root, execution_only=True) if row["commandId"] == command_id), None)
                        if found:
                            # Match admission's top-level-over-options precedence without rerunning
                            # launch/source probes for an already accepted command.
                            identity = {**(payload.get("options") if isinstance(payload.get("options"), dict) else {}), **payload}
                            if any(found.get(key) != identity.get(key) for key in ("projectId", "workerId", "workflowId", "experimentIndex", "globalJobId", "case", "seed", "outputDir", "collectionResultCsv", "command", "workingDirectory", "outputs", "gpuIds", "gpuUuids", "minGpuMemoryMb")):
                                raise ValueError("TASK_COMMAND_ID_CONFLICT")
                            value = task_public_observation(root, found, found)
                        elif command_id in accepted:
                            raise ValueError("TASK_ALREADY_ACCEPTED_WINDOW_CLOSED: query result without redispatch")
                        else:
                            prepared = task_queue_job(root, worker_id, payload)
                            # Check identities that cannot fit even the shortest valid pane ID
                            # before reserving the command or creating a task window.
                            # The writer still checks the real pane ID after creation.
                            task_encode_job({**prepared, "pane": "%0"})
                            if len(accepted) >= 10000:
                                raise ValueError("SCHEDULER_ACCEPTANCE_CAPACITY")
                            # Reserve the command in native window metadata before creating its tab.
                            # A controller restart cannot replay a job whose tab was manually closed.
                            accepted.add(command_id)
                            task_option(controller, "accepted", json.dumps(sorted(accepted)))
                            job = task_queue_accept(root, worker_id, payload, controller, prepared)
                            wake.set()
                            value = {**job, "status": "queued", "durableAccepted": True}
                        if (payload.get("options") or {}).get("gpuQuotaScheduling") == 1:
                            # Explicit current configuration outranks launch
                            # snapshots, including a delayed duplicate accept.
                            if task_option(controller, "gpu_policy_explicit") != "1":
                                task_option(controller, "gpu_policy", json.dumps(policy))
                            wake.set()
                    elif request["action"] == "configure":
                        policy = task_gpu_quota_policy(payload, [])
                        task_option(controller, "gpu_policy", json.dumps(policy))
                        task_option(controller, "gpu_policy_explicit", "1")
                        value = policy
                        wake.set()
                    elif request["action"] == "recall_queued":
                        value = task_recall_queued(root, worker_id, payload, remembered, controller)
                        wake.set()
                    elif request["action"] == "cancel":
                        command_id = payload["targetCommandId"]
                        if any(row["projectId"] != payload["projectId"] for row in task_inventory(root, execution_only=True) if row["commandId"] == command_id):
                            raise ValueError("TASK_OWNER_MISMATCH")
                        if len(remembered) >= 10000 and command_id not in remembered:
                            raise ValueError("CANCELLATION_CAPACITY")
                        remembered.add(command_id)
                        task_option(controller, "cancelled", json.dumps(sorted(remembered)))
                        if payload.get("fenceOnly") is not True:
                            for row in task_inventory(root, execution_only=True):
                                if row["commandId"] == command_id:
                                    if row["projectId"] != payload["projectId"] or row["workerId"] != worker_id:
                                        raise ValueError("TASK_OWNER_MISMATCH")
                                    current = [item for item in task_inventory(root, execution_only=True) if item["tmuxWindowId"] == row["tmuxWindowId"]]
                                    if any(item["commandId"] != command_id or item["projectId"] != payload["projectId"] or item["workerId"] != worker_id for item in current):
                                        raise ValueError("TASK_OWNER_MISMATCH")
                                    if current:
                                        task_tmux(["kill-window", "-t", row["tmuxWindowId"]])
                        value = {"cancelled": True}
                        wake.set()
                    else:
                        raise ValueError("UNKNOWN_SCHEDULER_ACTION")
                result = {"ok": True, "value": value}
            except Exception as exc:
                result = {"ok": False, "error": str(exc)}
            body = json.dumps(result, ensure_ascii=False).encode("utf-8")
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(body))); self.end_headers()
            self.wfile.write(body)
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    task_option(controller, "root", root)
    task_option(controller, "endpoint", json.dumps({"host": server.server_address[0], "port": server.server_address[1],
        "secret": secret, "epoch": epoch, "root": root, "workerId": worker_id, "protocol": 2,
        **({"isolatedProject": root} if "SIMPLE_EXPERIMENT_ISOLATED_PROJECT" in os.environ else {}),
        "runningVersion": globals().get("RUNTIME_VERSION", "fixture"), "runtimeFiles": task_runtime_files(root), "taskManualShell": 1, "queuedRecallExact": 1, "cancelFenceOnly": 1, "gpuMemoryRatioScheduling": 1, "gpuQuotaScheduling": 1, "gpuCardQuotaScheduling": 1, "gpuCardLimitScheduling": 1, "gpuMemoryBudgetScheduling": 1, "globalResourcePrefix": 1, "transferAdmission": 1, "multiGpuGroup": 1}))
    with task_gpu_admission_lock(controller={"root": root, "workerId": worker_id, "controller": controller, "epoch": epoch}):
        pass
    threading.Thread(target=server.serve_forever, daemon=True).start()
    while True:
        queued = []
        try:
            with mutex:
                rows = task_inventory(root, execution_only=True)
                queued = sorted([row for row in rows if not row["dead"] and row["phase"] == "queued" and row["commandId"] not in remembered], key=lambda row: row.get("dispatchPolicy") != "manual")
                if queued or any(row.get("_gpuBudget") and not row["_gpuBudget"].get("finished") for row in rows):
                    gpus, error = gpu_admission_probe(root, worker_id) if "gpu_admission_probe" in globals() else collect_local_gpu()
                    if gpus or not error:
                        for budget_row in rows:
                            prior_budget = task_budget_read(budget_row)
                            if not prior_budget or prior_budget.get("finished"):
                                continue
                            with task_gpu_admission_lock() as (own_socket, sockets):
                                observed = task_registered_inventory(sockets)
                                current = next((item for item in observed if item.get("socketPath") == own_socket
                                    and item.get("tmuxWindowId") == budget_row.get("tmuxWindowId")
                                    and item.get("commandId") == budget_row.get("commandId")
                                    and item.get("projectId") == budget_row.get("projectId")), None)
                                if current:
                                    task_budget_update(root, [current], gpus if not error else [], active_rows=observed)
                                    budget_row["_gpuBudget"] = current.get("_gpuBudget", {})
                        budget_evidence = [(item, task_budget_read(item)) for item in rows]
                        for row in task_budget_order(queued, budget_evidence):
                            with task_gpu_admission_lock(row) as (own_socket, sockets):
                                # Re-read all reservations after acquiring the machine lock.
                                all_rows = task_registered_inventory(sockets)
                                row = next((item for item in all_rows if item["tmuxWindowId"] == row["tmuxWindowId"]
                                    and item["commandId"] == row["commandId"] and item.get("projectId") == row.get("projectId")
                                    and item.get("socketPath") == own_socket and item.get("root") == os.path.realpath(root)
                                    and not item["dead"] and item["phase"] == "queued"), None)
                                if row is None or row["commandId"] in remembered:
                                    continue
                                if row.get("admissionError"):
                                    task_option(row["tmuxWindowId"], "admission_error", "")
                                physical_by_id = {gpu_row_id(gpu): str(gpu.get("uuid") or "") for gpu in gpus}
                                if len(physical_by_id) != len(gpus) or any(not value for value in physical_by_id.values()) or len(set(physical_by_id.values())) != len(physical_by_id):
                                    raise ValueError("GPU_PHYSICAL_IDENTITY_UNKNOWN")
                                occupied = {}
                                exclusive = set()
                                for live in all_rows:
                                    if not live["dead"] and live["phase"] in ("admitted", "starting", "running", "failed", "group-v1-admitted", "group-v1-starting", "group-v1-running", "group-v1-failed") and live["gpuId"]:
                                        for local_id, physical_id in physical_by_id.items():
                                            if physical_id in (live.get("physicalGpuIds") or [live.get("physicalGpuId")]):
                                                occupied[local_id] = occupied.get(local_id, 0) + 1
                                                if live["phase"].startswith("group-v1-"):
                                                    exclusive.add(local_id)
                                live_budget_rows = [item for item in all_rows if not item["dead"] and item["phase"] in ("admitted", "starting", "running", "failed", "group-v1-admitted", "group-v1-starting", "group-v1-running", "group-v1-failed")]
                                budget_evidence = [(item, task_budget_read(item)) for item in all_rows]
                                # Occupancy and cancellation need only live headers;
                                # load the full, hash-checked launch input for queued jobs.
                                job = task_read_job(row["tmuxPane"])
                                if any(job.get(key) != row.get(key) for key in ("commandId", "projectId", "workerId", "workflowId", "outputDir")):
                                    raise ValueError("TASK_WINDOW_PAYLOAD_IDENTITY_MISMATCH")
                                conflict = task_transfer_conflict(root, job)
                                if conflict:
                                    task_option(row["tmuxWindowId"], "admission_error", "TRANSFER_PATH_BUSY: " + conflict[0] + " " + conflict[1])
                                    continue
                                row = {**job, **row}
                                options = row.get("options") or {}
                                policy_text = task_option(controller, "gpu_policy")
                                if not policy_text:
                                    policy_text = json.dumps(task_gpu_quota_policy(options, gpus))
                                    task_option(controller, "gpu_policy", policy_text)
                                current_policy = json.loads(policy_text)
                                options = {**options, **current_policy, "gpuCardOverrides": current_policy.get("gpuCardOverrides") or {},
                                           "gpuMaxConcurrentCards": current_policy.get("gpuMaxConcurrentCards")}
                                row = {**row, "options": options, "_budgetLive": live_budget_rows, "_budgetEvidence": budget_evidence, "_exclusiveGpuIds": list(exclusive)}
                                if error and (row.get("dispatchPolicy") != "manual" or row.get("gpuIds")):
                                    continue
                                if row.get("gpuIds"):
                                    try:
                                        task_assert_group_peers_compatible(sockets)
                                    except (ValueError, RuntimeError) as exc:
                                        task_option(row["tmuxWindowId"], "admission_error", str(exc))
                                        continue
                                try:
                                    chosen_group = task_admission_gpu_group(row, gpus, occupied)
                                except ValueError as exc:
                                    task_option(row["tmuxWindowId"], "error", str(exc))
                                    task_option(row["tmuxWindowId"], "phase", "rejected")
                                    continue
                                if chosen_group is None:
                                    continue
                                chosen = chosen_group[0]
                                gpu = next(gpu for gpu in gpus if gpu_row_id(gpu) == chosen)
                                if len(chosen_group) == 1:
                                    task_budget_reserve(row, gpu)
                                session = fixed_gpu_window_name(task_session_prefix(), chosen)
                                if "SIMPLE_EXPERIMENT_ISOLATED_PROJECT" in os.environ:
                                    task_isolated_gpu_session(root, session)
                                elif subprocess.run(["tmux", "has-session", "-t", "=" + session], capture_output=True, timeout=3).returncode:
                                    task_tmux(["new-session", "-d", "-s", session])
                                target = task_tmux(["display-message", "-p", "-t", session + ":", "#{session_id}"])
                                task_tmux(["move-window", "-s", row["tmuxWindowId"], "-t", target + ":"])
                                task_option(row["tmuxWindowId"], "gpu", chosen)
                                task_option(row["tmuxWindowId"], "gpu_uuid", physical_by_id[chosen])
                                if len(chosen_group) > 1:
                                    task_option(row["tmuxWindowId"], "gpus", json.dumps(chosen_group))
                                    task_option(row["tmuxWindowId"], "gpu_uuids", json.dumps([physical_by_id[item] for item in chosen_group]))
                                phase = "group-v1-admitted" if len(chosen_group) > 1 else "admitted"
                                task_option(row["tmuxWindowId"], "phase", phase)
                                row = {**row, "gpuId": chosen, **({"gpuIds": chosen_group, "physicalGpuIds": [physical_by_id[item] for item in chosen_group]} if len(chosen_group) > 1 else {}), "phase": phase}
                                live_budget_rows.append(row)
                                budget_evidence.append((row, task_budget_read(row)))
                                if options.get("gpuQuotaScheduling") == 1 or row.get("dispatchPolicy") != "manual":
                                    for occupied_id in chosen_group:
                                        occupied[occupied_id] = occupied.get(occupied_id, 0) + 1
                                    gpu = next(gpu for gpu in gpus if gpu_row_id(gpu) == chosen)
                                    memory = None if options.get("gpuQuotaScheduling") == 1 else task_memory_info(gpu, options)
                                    if memory:
                                        gpu["_se_reserved_mb"] = gpu.get("_se_reserved_mb", 0) + memory["unit"]
        except Exception as exc:
            print("[queue] " + str(exc), file=sys.stderr, flush=True)
        wake.wait(timeout=1 if queued else 5)
        wake.clear()

def task_runner(root, worker_id):
    global NATIVE_TASK_RUNNER_CONTEXT
    pane = os.environ["TMUX_PANE"]
    deadline = time.monotonic() + 8
    while not task_option(pane, "job"):
        if time.monotonic() > deadline:
            raise RuntimeError("TASK_WINDOW_BINDING_MISSING")
        time.sleep(0.05)
    while task_option(pane, "phase") in ("", "binding"):
        if time.monotonic() > deadline:
            raise RuntimeError("TASK_WINDOW_BINDING_INCOMPLETE")
        time.sleep(0.05)
    job = task_read_job(pane)
    if job.get("root") != os.path.realpath(root) or job.get("workerId") != worker_id or job.get("pane") != pane:
        raise ValueError("TASK_WINDOW_OWNER_MISMATCH")
    while task_option(pane, "phase") not in ("admitted", "group-v1-admitted"):
        if task_option(pane, "phase") == "rejected":
            raise ValueError(task_option(pane, "error"))
        time.sleep(0.2)
    job["gpuId"] = task_option(pane, "gpu")
    if job.get("gpuIds"):
        if json.loads(task_option(pane, "gpus") or "[]") != job["gpuIds"]:
            raise ValueError("TASK_GPU_GROUP_CHANGED")
    job["_lifecycleRunner"] = True
    if "cluster_scheduler_path" in globals():
        job["schedulerPath"] = cluster_scheduler_path(root)
    job["durablePlanQueue"] = False
    job["options"] = {**(job.get("options") or {}), "durablePlanQueue": False}
    task_option(pane, "phase", "group-v1-starting" if job.get("gpuIds") else "starting")
    NATIVE_TASK_RUNNER_CONTEXT = (job["commandId"], pane, os.path.realpath(root))
    try:
        result = execute_worker_command(root, job, worker_id)
    except Exception as exc:
        # Only the bound task pane above can receive this startup failure.
        try:
            current = task_read_job(pane)
            if all(current.get(key) == job.get(key) for key in ("root", "workerId", "pane", "commandId")):
                task_option(pane, "error", str(exc)[-4000:])
                task_option(pane, "phase", "group-v1-failed" if job.get("gpuIds") else "failed")
        except Exception:
            pass  # Preserve the original startup exception if the exact pane has gone.
        raise
    return 0 if result.get("status") == "completed" else int(result.get("exitCode") or 1)

def task_stop(root, command, worker_id):
    target = str(command.get("targetCommandId") or "")
    project = str(command.get("projectId") or "")
    if not target or not project:
        raise ValueError("TASK_STOP_IDENTITY_REQUIRED")
    if command.get("workerId") and command["workerId"] != worker_id:
        raise ValueError("TASK_OWNER_MISMATCH")
    selected_socket = task_explicit_socket([command])
    recall_only = command.get("queuedRecallOnly") is True
    if selected_socket:
        def related_sockets(preflight=False):
            if preflight: return task_related_sockets(root, worker_id, selected_socket, recall_preflight=True)
            return task_related_sockets(root, worker_id, selected_socket)
        sockets, current_socket = related_sockets(recall_only), selected_socket
        registry_sockets = set(sockets)
        current_sockets = lambda: set(related_sockets())
    else:
        sockets, current_socket = task_observation_sockets()
        registry_sockets = set(sockets)
        current_sockets = lambda: set(task_observation_sockets()[0])
    rows = [row for row in task_observation_inventory(root, execution_only=True, strict="observe", extra_socket=selected_socket, only_socket=selected_socket) if row["commandId"] == target]
    if selected_socket and any(row.get("socketPath") != selected_socket for row in rows):
        raise ValueError("TASK_SOCKET_OWNER_MISMATCH")
    if any(row["projectId"] != project or row["workerId"] != worker_id for row in rows):
        raise ValueError("TASK_OWNER_MISMATCH")
    legacy_tabs = [row for row in task_legacy_inventory(root, selected_socket, only_socket=selected_socket) if row["command"] == target]
    if any(row["project"] != project for row in legacy_tabs):
        raise ValueError("TASK_OWNER_MISMATCH")
    if len(legacy_tabs) > 1:
        raise ValueError("TASK_SOCKET_OWNER_AMBIGUOUS")
    if not selected_socket and not rows and not legacy_tabs:
        raise ValueError("TASK_SOCKET_IDENTITY_UNKNOWN")
    if selected_socket and any(tab["socketPath"] != selected_socket for tab in legacy_tabs):
        raise ValueError("TASK_SOCKET_OWNER_MISMATCH")
    if rows and any(not any(row.get("socketPath") == tab["socketPath"] and row["tmuxWindowId"] == tab["window"] for row in rows) for tab in legacy_tabs):
        raise ValueError("TASK_SOCKET_OWNER_AMBIGUOUS")
    controller_error = None
    try:
        controllers = task_controller_sockets(root, worker_id, sockets)
    except Exception as exc:
        if not rows and not legacy_tabs: raise
        controllers, controller_error = [], exc
    socket = selected_socket or (controllers[0] if controllers else rows[0].get("socketPath") if rows else legacy_tabs[0]["socketPath"] if legacy_tabs else current_socket)
    verified_sockets = set(related_sockets(preflight=True)) if selected_socket and recall_only else current_sockets()
    if verified_sockets != registry_sockets:
        raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED: retain the stop intent and recheck")
    if recall_only:
        if not selected_socket: raise ValueError("TASK_SOCKET_IDENTITY_UNKNOWN")
        if controller_error: raise controller_error
        if controllers and selected_socket not in controllers: raise ValueError("TASK_SOCKET_OWNER_MISMATCH")
        if len(controllers) > 1:
            raise RuntimeError("TASK_SOCKET_OWNER_UNCONFIRMED: queued recall requires exact controller ownership")
        result = task_queue_rpc(root, worker_id, "recall_queued", {
            "targetCommandId": target, "projectId": project, "workflowId": command.get("workflowId"),
            "experimentIndex": command.get("experimentIndex"), "recallOperationId": command.get("operationId")}, ensure=False, socket=socket)
        if not isinstance(result, dict) or result.get("queuedRecallExact") != 1 or result.get("targetCommandId") != target or result.get("cancelled") is not True:
            raise RuntimeError("TASK_RECALL_UNCONFIRMED")
        if current_sockets() != registry_sockets:
            raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED: retain the recall intent and recheck")
        return {"status": "completed", "queuedRecallExact": 1, "targetCommandId": target}
    if len(controllers) > 1:
        for controller_socket in controllers:
            session = task_queue_session(root, worker_id, socket=controller_socket)
            endpoint = json.loads(task_option(session + ":queue", "endpoint", socket=controller_socket) or "{}")
            if endpoint.get("cancelFenceOnly") != 1:
                raise RuntimeError("TASK_CANCEL_FENCE_UNSUPPORTED: retain original stop intent")
    cancel_confirmed = controller_error is None
    for controller_socket in controllers or [socket]:
        try:
            if controller_error and not controllers: raise controller_error
            receipt = task_queue_rpc(root, worker_id, "cancel", {"targetCommandId": target, "projectId": project, "fenceOnly": True},
                ensure=not controllers, socket=controller_socket)
            if not isinstance(receipt, dict) or receipt.get("cancelled") is not True:
                raise RuntimeError("TASK_CANCEL_RECEIPT_INVALID")
        except Exception as exc:
            # Fence the remaining controllers, but do not close until all confirm.
            cancel_confirmed = False
            controller_error = exc
    if not cancel_confirmed:
        raise RuntimeError("TASK_CANCEL_UNCONFIRMED: retain original stop intent" + (": " + str(controller_error) if controller_error else ""))
    if current_sockets() != registry_sockets:
        raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED: retain the stop intent and recheck")
    if controllers and set(task_controller_sockets(root, worker_id, sockets)) != set(controllers):
        raise RuntimeError("SCHEDULER_INVENTORY_CHANGED: retain the stop intent and recheck")
    for row in rows:
        current = [item for item in task_inventory(root, execution_only=True, _strict="observe", _socket=row["socketPath"]) if item["tmuxWindowId"] == row["tmuxWindowId"]]
        if any(item["commandId"] != target or item["projectId"] != project or item["workerId"] != worker_id for item in current):
            raise ValueError("TASK_OWNER_MISMATCH")
        if current:
            task_tmux(["kill-window", "-t", row["tmuxWindowId"]], socket=row["socketPath"])
    for tab in legacy_tabs:
        # Reused/renamed windows are rechecked through stable markers immediately before closure.
        current = [row for row in local_stop_tmux_inventory(root, socket=tab["socketPath"]) if row["window"] == tab["window"]]
        if any(row["command"] != target or row["project"] != project for row in current):
            raise ValueError("TASK_OWNER_MISMATCH")
        if current:
            task_tmux(["kill-window", "-t", tab["window"]], socket=tab["socketPath"])
    try:
        remaining = [row for row in task_observation_inventory(root, execution_only=True, strict="observe", extra_socket=selected_socket, only_socket=selected_socket) if row["commandId"] == target and row["projectId"] == project]
        remaining_legacy = [row for row in task_legacy_inventory(root, selected_socket, only_socket=selected_socket) if row["command"] == target and row["project"] == project]
        if current_sockets() != registry_sockets:
            raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED: retain the stop intent and recheck")
        if controllers and set(task_controller_sockets(root, worker_id, sockets)) != set(controllers):
            raise RuntimeError("SCHEDULER_INVENTORY_CHANGED: retain the stop intent and recheck")
    except OSError as exc:
        if exc.errno != 11 or not (rows or legacy_tabs) or not controllers:
            raise
        try:
            return task_stop_observe_after_error(root, command, worker_id, exc, registry_sockets, controllers, rows, legacy_tabs)
        except Exception:
            raise exc
    if remaining or remaining_legacy:
        raise RuntimeError("TASK_STOP_NOT_CONFIRMED")
    return {"status": "completed", "stoppedTasks": [{"commandId": target, "projectId": project, "workerId": worker_id,
        "workflowId": command.get("workflowId"), "stopBoundary": "local_command", "paneClosed": True, "cacheRetired": True,
        "closedWindows": ([{"socketPath": row["socketPath"], "windowId": row["tmuxWindowId"]} for row in rows]
            + [{"socketPath": tab["socketPath"], "windowId": tab["window"]} for tab in legacy_tabs
               if not any(row.get("socketPath") == tab["socketPath"] and row["tmuxWindowId"] == tab["window"] for row in rows)]),
        "closedWindowIds": sorted({row["tmuxWindowId"] for row in rows} | {row["window"] for row in legacy_tabs})}], "stoppedPids": []}

def task_stop_observe_after_error(root, command, worker_id, error, registry_sockets, expected_controllers, original_rows, original_legacy):
    """Read back the fence and exact window state; never resend a stop."""
    target = str(command.get("targetCommandId") or "")
    project = str(command.get("projectId") or "")
    if not target or not project or command.get("workerId") not in (None, "", worker_id):
        raise ValueError("TASK_STOP_IDENTITY_REQUIRED")
    selected = task_explicit_socket([command])
    sockets = task_related_sockets(root, worker_id, selected) if selected else task_observation_sockets()[0]
    if set(sockets) != registry_sockets:
        raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED")
    controllers = task_controller_sockets(root, worker_id, sockets)
    if not controllers or set(controllers) != set(expected_controllers) or selected and selected not in controllers:
        raise RuntimeError("TASK_CANCEL_UNCONFIRMED")
    rows = task_observation_inventory(root, execution_only=True, strict="observe", extra_socket=selected, only_socket=selected)
    legacy = task_legacy_inventory(root, selected, only_socket=selected)
    if any(row["commandId"] == target for row in rows) or any(row["command"] == target for row in legacy):
        raise RuntimeError("TASK_STOP_NOT_CONFIRMED")
    for socket in controllers:
        session = task_queue_session(root, worker_id, socket=socket)
        cancelled = json.loads(task_option(session + ":queue", "cancelled", socket=socket) or "[]")
        if not isinstance(cancelled, list) or target not in cancelled:
            raise RuntimeError("TASK_CANCEL_UNCONFIRMED")
    current_sockets = task_related_sockets(root, worker_id, selected) if selected else task_observation_sockets()[0]
    if set(current_sockets) != registry_sockets or set(task_controller_sockets(root, worker_id, current_sockets)) != set(expected_controllers):
        raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED")
    return {"status": "completed", "message": "停止请求出现错误，已主动核实取消围栏和精确任务窗口消失。",
            "recoveredStopError": str(error), "stoppedTasks": [{"commandId": target, "projectId": project,
            "workerId": worker_id, "workflowId": command.get("workflowId"), "stopBoundary": "local_command",
            "paneClosed": True, "cacheRetired": True,
            "closedWindows": ([{"socketPath": row["socketPath"], "windowId": row["tmuxWindowId"]} for row in original_rows]
                + [{"socketPath": tab["socketPath"], "windowId": tab["window"]} for tab in original_legacy
                   if not any(row.get("socketPath") == tab["socketPath"] and row["tmuxWindowId"] == tab["window"] for row in original_rows)]),
            "closedWindowIds": sorted({row["tmuxWindowId"] for row in original_rows} | {row["window"] for row in original_legacy})}], "stoppedPids": []}
`;
