"""Build a mock-pointed *copy* of the official demo bundle.

The official product is read-only (app/src/main/assets/demo/**).  This script:

  1. copies that tree verbatim to build/preview-mock/
  2. rewrites exactly one string constant in main.<hash>.js:
         "https://api.deepseek.com"  ->  "http://127.0.0.1:18081"

Nothing else is touched, so the copy differs from the shipped bundle by that one
literal.  It exists only so a local browser can reach the mock API without a
TLS-terminating proxy, and it demonstrates the fact that the backend host is a
hardcoded constant, not a user setting.
"""

import hashlib
import os
import shutil
import sys

SRC = r"C:/Users/26357/Desktop/bridage/deepseek-mobile/app/src/main/assets/demo"
DST = r"C:/Users/26357/Desktop/bridage/deepseek-mobile/build/preview-mock"
OLD = '"https://api.deepseek.com"'
NEW = '"http://127.0.0.1:18081"'


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    if os.path.isdir(DST):
        shutil.rmtree(DST)
    shutil.copytree(SRC, DST)

    target = None
    for fn in sorted(os.listdir(os.path.join(DST, "static", "js"))):
        if fn.startswith("main.") and fn.endswith(".js"):
            target = os.path.join(DST, "static", "js", fn)
    if not target:
        sys.exit("main.*.js not found in copy")

    before = sha(target)
    raw = open(target, "rb").read()
    hits = raw.count(OLD.encode())
    if hits != 1:
        sys.exit("expected exactly 1 occurrence of %s, found %d" % (OLD, hits))
    raw = raw.replace(OLD.encode(), NEW.encode())
    open(target, "wb").write(raw)
    after = sha(target)

    print("copy      :", DST)
    print("patched   :", os.path.basename(target))
    print("sha256    :", before, "->", after)
    print("replaced  :", OLD, "->", NEW, "(1 occurrence)")


if __name__ == "__main__":
    main()
