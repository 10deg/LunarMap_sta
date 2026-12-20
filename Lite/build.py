"""Rebuild the Lite directory viewer with the shared Static catalogue."""
import base64
from pathlib import Path

root = Path(__file__).resolve().parent
web = root / "src/web"


def text(path):
    return path.read_text(encoding="utf-8")


def encoded(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")


def build():
    html = text(web / "index.html")
    notices = text(root.parent / "LICENSE") + "\n" + text(root / "src/ACKNOWLEDGEMENTS.md")
    html = html.replace("<!doctype html>", "<!doctype html>\n<!--\n" + notices + "\n-->")
    html = html.replace("/static/lite.png", "data:image/png;base64," + encoded(web / "lite.png"))
    html = html.replace("16384 × 8192", "—").replace("666.3 m/px", "—")
    for css in ("map.css", "moon-ui.css"):
        html = html.replace(f'<link rel="stylesheet" href="/static/{css}">',
                            "<style>" + text(web / css) + "</style>")
    html = html.replace("</head>", "<style>" + text(web / "wide.css") + "</style></head>")
    catalogue = encoded(root.parent / "data/catalog.json.gz")
    labels = encoded(root.parent / "data/crater_labels_v5_1.bin")
    scripts = [
        f'<script id="crater_labels_v5_1.bin" type="application/octet-stream">{labels}</script>',
        f'<script id="catalog.gz" type="application/octet-stream">{catalogue}</script>',
        '<script id="wac" type="application/json">' + text(web / "wac.json") + '</script>',
    ]
    scripts.append("<script>" + text(root.parent / "web/touch.js") + "</script>")
    for js in ("wide.js", "lite.js", "folder.js", "map.js"):
        scripts.append("<script>" + text(web / js) + "</script>")
    html = html.replace('<script src="/static/map.js"></script>', "\n".join(scripts))
    if "/static/" in html or "/api/map/" in html:
        raise ValueError("Unexpected external dependency")
    target = root / "LunarMapLite.html"
    target.write_bytes(html.encode("utf-8"))
    print(target, target.stat().st_size)


if __name__ == "__main__":
    build()
