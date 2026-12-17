"""Structural checks supplement apksigner and zipalign. They do not simulate installation."""
import os, pathlib, sys, zipfile, subprocess

apk=pathlib.Path(sys.argv[1])
aapt=pathlib.Path(os.environ["ANDROID_HOME"],"build-tools","37.0.0","aapt"+(".exe" if os.name=="nt" else ""))
def require(condition,message):
    if not condition: raise SystemExit(message)
def dump(*args):
    return subprocess.check_output([str(aapt),"dump",*args],text=True,errors="replace")
info=dump("badging",str(apk))
require("package: name='org.amroniya.medicalcenter'" in info and "launchable-activity:" in info,"Wrong app or missing launcher")
require("application-debuggable" not in info and "android.permission.SYSTEM_ALERT_WINDOW" not in info,"Debug features in release")
manifest=dump("xmltree",str(apk),"AndroidManifest.xml")
# The academic demo (app.json extra.allowLanHttp) talks to a backend on the local
# network over plain HTTP, so cleartext is expected there and forbidden otherwise.
import json
lan=json.loads(pathlib.Path(__file__).resolve().parent.parent.joinpath("mobile","app.json").read_text(encoding="utf-8"))["expo"].get("extra",{}).get("allowLanHttp") is True
def flag(attr):
    # aapt prints e.g. "A: android:allowBackup(0x01010280)=(type 0x12)0x0"
    values=[line.strip().rsplit(")",1)[-1] for line in manifest.splitlines() if "android:"+attr+"(" in line]
    return values[0] if values else None
require(flag("allowBackup")=="0x0","Check allowBackup")
cleartext=flag("usesCleartextTraffic")
require(cleartext=="0x0" or (lan and cleartext=="0xffffffff"),"Check usesCleartextTraffic")
print("usesCleartextTraffic",cleartext,"(LAN demo build)" if lan else "")
with zipfile.ZipFile(apk) as z:
    require(z.testzip() is None,"Bad APK CRC")
    require(len(z.namelist())==len(set(z.namelist())),"Duplicate ZIP entries")
    abis={n.split('/')[1] for n in z.namelist() if n.startswith('lib/') and n.endswith('.so')}
    require("arm64-v8a" in abis,"Missing ARM64")
    for abi in abis:
        require(any("lib/"+abi+"/"+name in z.namelist() for name in ("libhermesvm.so","libhermes.so")),"Missing Hermes runtime for "+abi)
        for lib in ("libreactnative.so","libappmodules.so"):
            require("lib/"+abi+"/"+lib in z.namelist(),"Missing "+lib+" for "+abi)
    bundle=z.read("assets/index.android.bundle")
    require(bundle[:8]==bytes.fromhex("c61fbc03c103191f") and len(bundle)>100000,"Missing standalone Hermes bytecode")
    require(not any(pathlib.PurePosixPath(n).name=='.env' or n.endswith(('.jks','.p12','.keystore','.pem')) for n in z.namelist()),"Unexpected private file")
    print("CRC, launcher, manifest, native libraries and embedded Hermes OK", sorted(abis), len(bundle),"byte bundle")
