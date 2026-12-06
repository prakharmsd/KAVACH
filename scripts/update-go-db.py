"""Download OSV's public Go archive and atomically replace the offline index."""
import json
import os
import tempfile
import zipfile
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.request import urlopen

URL = "https://storage.googleapis.com/osv-vulnerabilities/Go/all.zip"
destination = Path(__file__).resolve().parents[1] / "reports" / "go-offline.json"
destination.parent.mkdir(exist_ok=True)
modules = {}
with tempfile.TemporaryFile() as archive, urlopen(URL, timeout=60) as response:
    published = parsedate_to_datetime(response.headers["Last-Modified"]).astimezone(timezone.utc)
    while chunk := response.read(1024 * 1024):
        archive.write(chunk)
        if archive.tell() > 64 * 1024**2:
            raise ValueError("Archive exceeds 64 MiB")
    with zipfile.ZipFile(archive) as records:
        if sum(r.file_size for r in records.infolist()) > 512 * 1024**2:
            raise ValueError("Expanded archive exceeds 512 MiB")
        for entry in records.infolist():
            if entry.is_dir():
                continue
            record = json.loads(records.read(entry))
            if record.get("withdrawn"):
                continue
            for affected in record["affected"]:
                package = affected["package"]
                if package["ecosystem"] == "Go":
                    item = {k: record[k] for k in ("id", "aliases", "summary", "references") if k in record}
                    item["affected"] = [affected]
                    modules.setdefault(package["name"], []).append(item)
if not modules:
    raise ValueError("Empty Go archive")
with tempfile.NamedTemporaryFile(mode="w", encoding="utf8", dir=destination.parent, delete=False) as output:
    temp = Path(output.name)
    try:
        json.dump(dict(schema=1, published=published.isoformat(), modules=modules), output, separators=(",", ":"))
        output.flush()
        os.fsync(output.fileno())
    except BaseException:
        output.close()
        temp.unlink(missing_ok=True)
        raise
try:
    os.replace(temp, destination)
finally:
    temp.unlink(missing_ok=True)
print(f"Indexed {len(modules)} module names from OSV Go archive dated {published}")
