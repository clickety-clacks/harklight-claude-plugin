"""Receive Harklight replies for one Claude Code conversation.

The Harklight Agent writes each reply to this conversation's socket. Each one is
printed as a line of JSON. The helper runs until its input closes.
"""
import fcntl
import os
from pathlib import Path
import socket
import sys
import threading
from uuid import UUID


def receive(listener):
    while True:
        try:
            connection, _ = listener.accept()
        except OSError:
            return
        with connection, connection.makefile("r", encoding="utf-8") as stream:
            for line in stream:
                print(line, end="", flush=True)


def main():
    directory = Path("/tmp") / f"harklight-claude-{UUID(sys.argv[1])}"
    path = directory / "channel.sock"
    directory.mkdir(mode=0o700, exist_ok=True)
    metadata = directory.stat()
    if metadata.st_uid != os.getuid() or metadata.st_mode & 0o077:
        sys.exit(f"{directory} must be private to you")
    lock = os.open(directory, os.O_RDONLY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit("this conversation is open in another Claude Code window, which receives its replies")
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as listener:
        path.unlink(missing_ok=True)
        listener.bind(str(path))
        listener.listen()
        try:
            print("ready", flush=True)
            threading.Thread(target=receive, args=(listener,), daemon=True).start()
            sys.stdin.read()
        finally:
            path.unlink(missing_ok=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
