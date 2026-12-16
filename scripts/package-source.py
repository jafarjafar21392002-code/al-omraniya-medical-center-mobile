"""Export exactly the reviewed commit. Never walk untracked or local build folders."""
import hashlib
from pathlib import Path, PurePosixPath
import subprocess
import zipfile

root = Path(__file__).resolve().parents[1]
def git(*args):
    return subprocess.check_output(["git", *args], cwd=root)

def permitted(name):
    p=PurePosixPath(name)
    return (
        not any(part in {"node_modules",".git",".expo","android","ios","dist","build","backups","pgdata","secrets"} for part in p.parts)
        and not (p.name.startswith(".env") and p.name != ".env.example")
        and p.name not in {"credentials.json","local.properties","store-password"}
        and p.suffix.lower() not in {".p12",".jks",".keystore",".key",".pem",".pfx",".amr",".dump",".backup",".apk",".zip",".aab",".log"}
    )

if git("status","--porcelain"):
    raise SystemExit("Commit reviewed changes before packaging")
commit=git("rev-parse","HEAD").decode().strip()
files=[item.decode() for item in git("ls-tree","-r","--name-only","-z",commit).split(b"\0") if item]
bad=[name for name in files if not permitted(name)]
if bad:
    raise SystemExit(f"Review excluded tracked paths {bad}")
directory=root/"release"
directory.mkdir(exist_ok=True)
target=directory/"al-amroniya-final.zip"
subprocess.run(["git","archive","--format=zip","-o",str(target),commit],cwd=root,check=True)
with zipfile.ZipFile(target,"a",zipfile.ZIP_DEFLATED) as z:
    digests={n:hashlib.sha256(z.read(n)).hexdigest() for n in files}
    z.writestr("FILE-MANIFEST.sha256","".join(f"{digest}  {n}\n" for n,digest in digests.items()))
with zipfile.ZipFile(target) as z:
    if z.testzip() is not None: raise SystemExit("CRC error")
    for line in z.read("FILE-MANIFEST.sha256").decode().splitlines():
        digest,name=line.split("  ",1)
        if digest!=hashlib.sha256(z.read(name)).hexdigest():raise SystemExit(name)
    if set(digests)!={i.filename for i in z.infolist() if not i.is_dir()}-{"FILE-MANIFEST.sha256"}: raise SystemExit("Incomplete manifest")
print(f"{commit} · {len(files)} verified source files · {hashlib.sha256(target.read_bytes()).hexdigest()}  {target.name}")
