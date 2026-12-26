"""Receive Harklight replies for one Claude Code conversation.

The Harklight Agent writes each reply to one of this conversation's sockets. Each
one is printed as a line of JSON. An Agent that writes to confirmed.sock keeps its
connection open: a reply's ID read from input is written back there, which tells
the Agent that the reply has started a turn. The helper runs until its input
closes, and nothing reads replies apart from it: if reading fails, it exits.
"""
import fcntl
import json
import os
from pathlib import Path
import selectors
import socket
import sys
from uuid import UUID


def serve(confirming, plain):
    selector = selectors.DefaultSelector()
    for source in (confirming, plain, sys.stdin.fileno()):
        selector.register(source, selectors.EVENT_READ)
    unread = {sys.stdin.fileno(): b""}  # what each source sent after its last whole line
    confirmable = set()  # connections whose Agent waits for its reply's ID
    waiting = {}  # reply ID -> the connection that waits for it

    def close(connection):
        selector.unregister(connection)
        del unread[connection]
        confirmable.discard(connection)
        for reply in [reply for reply, waits in waiting.items() if waits is connection]:
            del waiting[reply]
        connection.close()

    while True:
        for key, _ in selector.select():
            source = key.fileobj
            if source in (confirming, plain):
                connection, _ = source.accept()
                selector.register(connection, selectors.EVENT_READ)
                unread[connection] = b""
                if source is confirming:
                    confirmable.add(connection)
                continue
            if source not in unread:  # closed while handling this round's input
                continue
            try:
                data = os.read(source, 65536) if source == sys.stdin.fileno() else source.recv(65536)
            except ConnectionError:  # the Agent went away
                data = b""
            if not data:
                if source == sys.stdin.fileno():
                    return
                close(source)
                continue
            *lines, unread[source] = (unread[source] + data).split(b"\n")
            for line in lines:
                if source == sys.stdin.fileno():
                    connection = waiting.get(line.decode())
                    if connection:
                        try:
                            connection.sendall(line + b"\n")
                        except ConnectionError:  # it offers the reply again and is told then
                            pass
                        close(connection)
                    continue
                if source in confirmable:
                    waiting[json.loads(line)["id"]] = source
                sys.stdout.buffer.write(line + b"\n")
                sys.stdout.buffer.flush()


def main():
    directory = Path("/tmp") / f"harklight-claude-{UUID(sys.argv[1])}"
    directory.mkdir(mode=0o700, exist_ok=True)
    metadata = directory.stat()
    if metadata.st_uid != os.getuid() or metadata.st_mode & 0o077:
        sys.exit(f"{directory} must be private to you")
    lock = os.open(directory, os.O_RDONLY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit("this conversation is open in another Claude Code window, which receives its replies")
    # An Agent that finds channel.sock looks for confirmed.sock first, so confirmed.sock
    # is there for as long as channel.sock is.
    paths = [directory / "confirmed.sock", directory / "channel.sock"]
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as confirming, \
            socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as plain:
        try:
            for listener, path in zip((confirming, plain), paths):
                path.unlink(missing_ok=True)
                listener.bind(str(path))
                listener.listen()
            print("ready", flush=True)
            serve(confirming, plain)
        finally:
            for path in reversed(paths):
                path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
