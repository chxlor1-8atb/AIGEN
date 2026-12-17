"""Publish a pushed Windows Preview with immutable in-app update metadata."""
import hashlib
from pathlib import Path
import re
import subprocess
import sys

root = Path(__file__).resolve().parents[2]
repo = 'chxlor1-8atb/AIGEN'

def git(*args):
    return subprocess.check_output(['git', *args], cwd=root)

if len(sys.argv) != 2 or not sys.argv[1].strip():
    raise SystemExit('Usage: python packaging/windows/publish.py "Release notes"')
commit = git('rev-parse', 'HEAD').decode().strip()
if git('ls-remote', 'origin', 'refs/heads/main').decode().split()[0] != commit:
    raise SystemExit('Push this commit to main first')
version = re.search(rb'VIProductVersion "0\.1\.0\.(\d+)"',
                    git('show', 'HEAD:packaging/windows/setup.nsi'))[1].decode()
data = git('show', 'HEAD:downloads/AIGEN-Setup.exe')
digest = hashlib.sha256(data).hexdigest()
if not data.startswith(b'MZ') or digest+'  AIGEN-Setup.exe' not in git('show','HEAD:downloads/SHA256SUMS.txt').decode().splitlines():
    raise SystemExit('Inconsistent Windows package')
tag = 'v0.1.0-preview.'+version
url = f'https://github.com/{repo}/raw/{commit}/downloads/AIGEN-Setup.exe'
notes = f"""**[ดาวน์โหลดสำหรับ Windows x64]({url})** · [คู่มือ](https://github.com/{repo}/blob/main/docs/INSTALL.md) · [SHA-256](https://github.com/{repo}/blob/{commit}/downloads/SHA256SUMS.txt)

### สิ่งที่เปลี่ยนใน Preview {version}

{sys.argv[1]}

<details>
<summary>ข้อมูลสำหรับระบบอัปเดต</summary>

```text
AIGEN-Setup-v1 {commit} {len(data)} {digest}
```

</details>"""
subprocess.run(['gh','release','create',tag,'--repo',repo,'--target',commit,'--prerelease',
                '--title','AIGEN Studio • Windows Preview '+version,'--notes-file','-'],
               input=notes.encode(),check=True,cwd=root)
