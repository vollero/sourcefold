"""Produce a reproducible Web Store ZIP from the browser runtime files."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1] / "dist"
extension = root / "extension"
manifest = json.loads((extension / "manifest.json").read_text())
target = root / f"sourcefold-{manifest['version']}.zip"
files = ["manifest.json", "rules.json", "content.js", "viewer.js", "Prism-LICENSE.txt", "Markdown-LICENSES.txt",
         "background.js", "formats.mjs", "source-url.mjs", "local.html", "local.js", "open.html", "hex.html", "hex.js", "hex.css", "viewer.css",
         *manifest["icons"].values()]
with ZipFile(target, "w") as archive:
    for name in sorted(files):
        entry = ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, (extension / name).read_bytes(), ZIP_DEFLATED)
print(target)
