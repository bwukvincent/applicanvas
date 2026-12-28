"""Shows the board in a window of its own instead of a browser tab. Closing the window stops the app.

Usage: python -m applicanvas.window [data folder]    default: sample_data
"""
import socket
import sys
from threading import Thread

import uvicorn
import webview

from applicanvas.server import HOST, PORT, app, open_data_folder


def main():
    try:
        # From here on requests wait in line, so the window can open before the server is ready
        connection = socket.create_server((HOST, PORT))
    except OSError:
        sys.exit("Applicanvas is already running. Close its window or stop it in the terminal first.")
    open_data_folder()
    server = uvicorn.Server(uvicorn.Config(app))
    thread = Thread(target=server.run, kwargs={"sockets": [connection]}, daemon=True)    # the window needs the main thread
    thread.start()

    webview.create_window(
        "Applicanvas", f"http://{HOST}:{PORT}/?window", width=1360, height=860, min_size=(640, 480), text_select=True,
    )
    webview.start(private_mode=False)    # otherwise the window forgets whether you chose light or dark

    server.should_exit = True    # finishes the running requests first
    thread.join(timeout=5)


if __name__ == "__main__":
    main()
