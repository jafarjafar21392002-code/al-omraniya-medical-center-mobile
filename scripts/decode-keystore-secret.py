"""Decode the AMRONIYA_KEYSTORE_BASE64 secret into a keystore file.

Prints only non-secret facts (lengths, which kinds of stray characters were
removed) so that a badly pasted secret can be diagnosed without exposing it.
"""
import base64, os, re, sys

raw = os.environ.get("KEYSTORE_BASE64", "")
out = sys.argv[1]
text = raw.strip().strip('"').strip("'")
if text.startswith("data:") and "," in text:
    text = text.split(",", 1)[1]
notes = []
if re.search(r"\s", text):
    notes.append("whitespace/line breaks")
text = re.sub(r"\s", "", text)
if "-" in text or "_" in text:
    notes.append("URL-safe alphabet")
    text = text.replace("-", "+").replace("_", "/")
bad = re.findall(r"[^A-Za-z0-9+/=]", text)
print(f"secret length {len(raw)}, cleaned length {len(text)}, removed: {', '.join(notes) or 'nothing'}")
print(f"starts like a PKCS12 file in base64: {text.startswith('MII')}")
if bad:
    kinds = sorted({'non-ASCII' if ord(c) > 127 else 'punctuation' for c in bad})
    sys.exit(f"::error::The secret has {len(bad)} characters that are not base64 ({', '.join(kinds)}). "
             "Paste exactly the content of AMRONIYA_KEYSTORE_BASE64.txt (5992 characters, starting MIIR).")
text += "=" * (-len(text) % 4)
try:
    data = base64.b64decode(text, validate=True)
except Exception as error:
    sys.exit(f"::error::The secret is not valid base64 ({type(error).__name__}).")
if not data.startswith(b"\x30"):
    sys.exit("::error::The decoded secret is not a PKCS12 keystore.")
with open(out, "wb") as f:
    f.write(data)
print(f"decoded keystore: {len(data)} bytes")
