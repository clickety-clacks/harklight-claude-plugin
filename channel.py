"""Deliver Harklight Agent replies to an opted-in Claude Code session."""
import fcntl
import json
import os
from pathlib import Path
import socket
import sys
import threading
from uuid import UUID

OUTPUT_LOCK = threading.Lock()


def emit(message):
    with OUTPUT_LOCK:
        print(json.dumps({"jsonrpc": "2.0", **message}), flush=True)


def forward(listener, path, stop):
    while not stop.is_set():
        try:
            connection, _ = listener.accept()
        except OSError:
            return
        with connection, connection.makefile("rb") as stream:
            for line in stream:
                if not path.exists():
                    return
                try:
                    delivery = json.loads(line)
                    payload = {
                        "content": json.dumps(delivery["update"], ensure_ascii=False),
                        "meta": {
                            "event_id": delivery["id"],
                            "harklight_session": delivery["session"],
                        },
                    }
                    emit({"method": "notifications/claude/channel", "params": payload})
                except (ValueError, KeyError, TypeError) as error:
                    print(f"Harklight: invalid local delivery: {error}", file=sys.stderr)
                except BrokenPipeError:
                    return


def mcp(start):
    for line in sys.stdin:
        try:
            message = json.loads(line)
        except ValueError:
            continue
        method = message.get("method")
        if method == "notifications/initialized":
            start()
        if "id" not in message:
            continue
        response = {"id": message["id"]}
        if method == "initialize":
            requested = message.get("params", {}).get("protocolVersion")
            supported = ("2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25")
            response["result"] = {
                "protocolVersion": requested if requested in supported else supported[-1],
                "serverInfo": {"name": "harklight", "version": "0.1.0"},
                "capabilities": {"experimental": {"claude/channel": {}}},
                "instructions": (
                    "Harklight Channel events contain an answer or Chat for a Harklight "
                    "request sent from this conversation. The JSON is the received update. "
                    "Use it to continue the original task within the user's instructions."
                ),
            }
        elif method == "ping":
            response["result"] = {}
        else:
            response["error"] = {"code": -32601, "message": "Method not found"}
        emit(response)


def main():
    if sys.argv[1:] == ["retire"]:
        event = json.load(sys.stdin)
        session = UUID(event["session_id"])
        (Path("/tmp") / f"harklight-claude-{session}" / "channel.sock").unlink(missing_ok=True)
        return
    session_id = os.environ.get("CLAUDE_CODE_SESSION_ID")
    if not session_id:
        print("Harklight Channel: Claude Code did not provide a session ID.", file=sys.stderr)
        mcp(lambda: None)
        return
    session = UUID(session_id)
    directory = Path("/tmp") / f"harklight-claude-{session}"
    path = directory / "channel.sock"
    directory.mkdir(mode=0o700, exist_ok=True, parents=False)
    metadata = directory.stat()
    if metadata.st_uid != os.getuid() or metadata.st_mode & 0o077:
        raise PermissionError("The Harklight Channel socket directory must be private to this user.")
    lock = os.open(directory, os.O_RDONLY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        started = False
        stop = threading.Event()
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as listener:
            def start():
                nonlocal started
                if started:
                    return
                path.unlink(missing_ok=True)
                listener.bind(str(path))
                listener.listen()
                started = True
                threading.Thread(target=forward, args=(listener, path, stop), daemon=True).start()

            try:
                mcp(start)
            finally:
                stop.set()
                if started:
                    path.unlink(missing_ok=True)
    finally:
        os.close(lock)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        print(f"Harklight Channel: {error}", file=sys.stderr)
        sys.exit(1)
