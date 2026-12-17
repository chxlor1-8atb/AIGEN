"""Build both Windows packages from one allowlisted payload using Python 3 and NSIS 3."""
from pathlib import Path
import os, re, hashlib, shutil, subprocess, sys, tempfile, zipfile

here = Path(__file__).resolve().parent
root = here.parents[1]
if len(sys.argv) not in (3,4) or (len(sys.argv)==4 and sys.argv[3]!='--signed'):
    raise SystemExit('build.py NODE_ZIP WEBVIEW_NUPKG [--signed]')
signed=len(sys.argv)==4
if signed and (sys.platform!='win32' or not re.fullmatch('[0-9a-fA-F]{40}',os.getenv('AIGEN_SIGN_THUMBPRINT',''))):
    raise SystemExit('Signed builds require Windows and AIGEN_SIGN_THUMBPRINT')
compiler='mcs'
makensis=shutil.which('makensis') or 'makensis'
if sys.platform=='win32':
    compiler=str(Path(os.environ['SystemRoot'])/'Microsoft.NET'/'Framework64'/'v4.0.30319'/'csc.exe')
    if not shutil.which('makensis'):
        for base in [os.environ.get('ProgramFiles(x86)'), os.environ.get('ProgramFiles')]:
            if base and (Path(base)/'NSIS'/'makensis.exe').is_file():
                makensis=str(Path(base)/'NSIS'/'makensis.exe')
                break
def sign(path):
    if signed:
        subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-File',str(here/'Sign.ps1'),str(path)],check=True)
out = root / ('dist-signed' if signed else 'downloads')
out.mkdir(exist_ok=True)
node = Path(sys.argv[1])
digest = lambda file: hashlib.sha256(file.read_bytes()).hexdigest()
if digest(node) != "4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366":
    raise SystemExit("Expected official node-v22.24.0-win-x64.zip")
sdk=Path(sys.argv[2])
if digest(sdk) != '5ea526bbd728adda0da4d31219267e96460494a427e4894c4e09d9f320f4b9aa':
    raise SystemExit('Expected Microsoft.Web.WebView2 1.0.3537.50 nupkg')
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    app = folder / "setup-files"
    (app / "runtime").mkdir(parents=True)
    runtime=app / 'runtime'
    version=re.search(r'VIProductVersion "0\.1\.0\.(\d+)"',(here/'setup.nsi').read_text(encoding='utf8')).group(1)
    (runtime/'build.txt').write_text(version,encoding='ascii')
    refs=['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll']
    with zipfile.ZipFile(sdk) as package:
        for name in refs:
            (runtime/name).write_bytes(package.read('lib/net462/'+name))
        (runtime/'WebView2Loader.dll').write_bytes(package.read('build/native/x64/WebView2Loader.dll'))
        for name in ['LICENSE.txt','NOTICE.txt']:
            (runtime/('WebView2-'+name)).write_bytes(package.read(name))
    subprocess.run([compiler,*(['-codepage:65001'] if sys.platform=='win32' else []),'-target:winexe','-platform:x64','-optimize+','-r:System.Windows.Forms.dll',
        '-r:System.Drawing.dll',*['-r:'+str(runtime/name) for name in refs],
        '-win32icon:'+str(here/'AIGEN.ico'),'-out:'+str(runtime/'AigenWindow.exe'),str(here/'AigenWindow.cs')],check=True)
    with zipfile.ZipFile(node) as src:
        for member, name in [('node.exe','node.exe'),('LICENSE','LICENSE.txt')]:
            (app / 'runtime' / name).write_bytes(src.read('node-v22.24.0-win-x64/'+member))
    for name in ['install-extras.mjs','install-tela.mjs','AIGEN.cmd','AIGEN.ico','START-HERE.txt']:
        shutil.copy(here/name,app/name)
    # Download and bundle WebView2 Evergreen Bootstrapper outside setup-files so it is not copied into $INSTDIR or the portable ZIP
    webview2_setup_url = "https://go.microsoft.com/fwlink/p/?LinkId=2124703"
    webview2_setup = folder / "MicrosoftEdgeWebview2Setup.exe"
    print("Downloading WebView2 Runtime bootstrapper...")
    subprocess.run(['curl','-fL','-o',str(webview2_setup),webview2_setup_url],check=True)
    files = subprocess.check_output(['git','ls-files','-z','--','server.mjs','start.mjs','src/*.mjs','public','examples','LICENSES','package.json','docs/THIRD_PARTY.md','docs/LOW-VRAM.md','pipeline.example.json','tools/stage.py'],cwd=root).decode().split('\0')
    for name in files:
        if not name: continue
        if name.startswith('docs/'):
            shutil.copy(root/name,app/Path(name).name)
            continue
        if name.startswith(('vendor/','test/')): continue
        (app/name).parent.mkdir(exist_ok=True,parents=True)
        shutil.copy(root/name,app/name)
    shutil.copy(here/'launcher.nsi',folder)
    subprocess.run([makensis,'-V2','-INPUTCHARSET','UTF8','launcher.nsi'],cwd=folder,check=True)
    subprocess.run([makensis,'-V2','-INPUTCHARSET','UTF8','-DBROWSER','launcher.nsi'],cwd=folder,check=True)
    subprocess.run([compiler,'-platform:x64','-optimize+','-out:'+str(folder/'Cleanup.exe'),str(here/'Cleanup.cs')],check=True)
    for exe in [app/'AIGEN.exe',app/'AIGEN-Browser.exe',runtime/'AigenWindow.exe',folder/'Cleanup.exe']:
        sign(exe)
    if signed:
        shutil.copy(here/'Sign.ps1',folder)
    shutil.copy(here/'setup.nsi',folder)
    paths = sorted(app.rglob('*'))
    with (folder/'remove.nsh').open('w',encoding='utf-8') as manifest:
        for file in reversed(paths):
            target = str(file.relative_to(app)).replace('/','\\')
            print(('Delete' if file.is_file() else 'RMDir')+' "$INSTDIR\\'+target+'"',file=manifest)
    archive = folder/'AIGEN-Windows-x64.zip'
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as package:
        for file in paths:
            if file.is_file(): package.write(file,Path('AIGEN')/file.relative_to(app))
    subprocess.run([makensis,'-V2','-INPUTCHARSET','UTF8',*(['-DAIGEN_SIGN'] if signed else []),'setup.nsi'],cwd=folder,check=True)
    sign(folder/'AIGEN-Setup.exe')
    with (out/'SHA256SUMS.txt').open('w',encoding='ascii') as sums:
        for file in [folder/'AIGEN-Setup.exe', archive]:
            shutil.copy(file,out/file.name)
            print(digest(file),file.name,sep='  ',file=sums)
