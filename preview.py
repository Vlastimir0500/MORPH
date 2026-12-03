"""Open the local static release using a loopback-only server."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import sys
import webbrowser

ROOT = Path(__file__).resolve().parent / "website" / "dist"


class AtlasHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            self.send_response(302)
            self.send_header("Location", "/MORPH/")
            self.end_headers()
            return
        if not path.startswith("/MORPH/"):
            self.send_error(404)
            return
        self.path = self.path[len("/MORPH"):]
        super().do_GET()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def log_message(self, fmt, *args):
        if args and str(args[1]) in ("404","500"):
            super().log_message(fmt, *args)


if __name__ == "__main__":
    if not (ROOT / "index.html").is_file():
        sys.exit("Build website/dist with npm run build from website/ first.")
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(AtlasHandler, directory=str(ROOT))) as server:
        url = f"http://127.0.0.1:{server.server_port}/MORPH/"
        print(f"MORPH Engineering Atlas\n{url}\nPress Ctrl+C to close the preview.", flush=True)
        webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
