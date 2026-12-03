def task_registered_inventory(sockets):
    rows = []
    for socket in sockets:
        rows.extend(task_inventory(None, execution_only=True, _settle_exit=False, _strict=True, _socket=socket))
    for row in rows:
        if row["dead"]:
            continue
        phase = row.get("phase")
        if phase not in ("binding", "bound", "queued", "rejected", "admitted", "starting", "running", "failed"):
            raise ValueError("TASK_GPU_PHASE_UNKNOWN")
        if phase in ("admitted", "starting", "running", "failed") and not row.get("gpuId"):
            raise ValueError("TASK_GPU_IDENTITY_UNKNOWN")
        if phase in ("admitted", "starting", "running", "failed") and not row.get("physicalGpuId"):
            raise ValueError("TASK_PHYSICAL_GPU_IDENTITY_UNKNOWN")
    return rows


def task_stop(root, command, worker_id):
    target = str(command.get("targetCommandId") or "")
    project = str(command.get("projectId") or "")
    if not target or not project:
        raise ValueError("TASK_STOP_IDENTITY_REQUIRED")
    if command.get("workerId") and command["workerId"] != worker_id:
        raise ValueError("TASK_OWNER_MISMATCH")
    selected_socket = task_explicit_socket([command])
    if selected_socket:
        sockets, current_socket = task_related_sockets(root, worker_id, selected_socket), selected_socket
        registry_sockets = set(sockets)
        current_sockets = lambda: set(task_related_sockets(root, worker_id, selected_socket))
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
    if current_sockets() != registry_sockets:
        raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED: retain the stop intent and recheck")
    if command.get("queuedRecallOnly") is True:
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
    remaining = [row for row in task_observation_inventory(root, execution_only=True, strict="observe", extra_socket=selected_socket, only_socket=selected_socket) if row["commandId"] == target and row["projectId"] == project]
    remaining_legacy = [row for row in task_legacy_inventory(root, selected_socket, only_socket=selected_socket) if row["command"] == target and row["project"] == project]
    if current_sockets() != registry_sockets:
        raise RuntimeError("TASK_SOCKET_REGISTRY_CHANGED: retain the stop intent and recheck")
    if controllers and set(task_controller_sockets(root, worker_id, sockets)) != set(controllers):
        raise RuntimeError("SCHEDULER_INVENTORY_CHANGED: retain the stop intent and recheck")
    if remaining or remaining_legacy:
        raise RuntimeError("TASK_STOP_NOT_CONFIRMED")
    return {"status": "completed", "stoppedTasks": [{"commandId": target, "projectId": project, "workerId": worker_id,
        "workflowId": command.get("workflowId"), "stopBoundary": "local_command", "paneClosed": True, "cacheRetired": True,
        "closedWindows": ([{"socketPath": row["socketPath"], "windowId": row["tmuxWindowId"]} for row in rows]
            + [{"socketPath": tab["socketPath"], "windowId": tab["window"]} for tab in legacy_tabs
               if not any(row.get("socketPath") == tab["socketPath"] and row["tmuxWindowId"] == tab["window"] for row in rows)]),
        "closedWindowIds": sorted({row["tmuxWindowId"] for row in rows} | {row["window"] for row in legacy_tabs})}], "stoppedPids": []}
