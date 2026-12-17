# สร้างชุด Windows จาก main

ใช้ Python 3, Git, Mono mcs พร้อม System.Windows.Forms และ System.Drawing และ NSIS 3 พร้อมภาษาไทย และ [Node.js 22.24.0 สำหรับ Windows x64](https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip) เก็บ ZIP ของ Node.js ไว้นอกโครงการ เปิดเทอร์มินัลที่รากซอร์สแล้วรัน

```sh
curl -fL -o /tmp/webview2.nupkg https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg
python3 packaging/windows/build.py /path/to/node-v22.24.0-win-x64.zip /tmp/webview2.nupkg
```

สคริปต์ตรวจ SHA-256 ของ WebView2 SDK และ Node.js ก่อนนำ runtime และใบอนุญาตไปใส่ในชุดเดียวกับแอป แล้วสร้าง EXE, ZIP และ SHA256SUMS.txt ใน downloads ใช้ไฟล์ที่ Git ติดตามในโฟลเดอร์แอป ไม่รวมคิว โมเดล หรือ pipeline.local.json ก่อนสร้างรุ่นใหม่ เปลี่ยนเลขรุ่นใน launcher.nsi, setup.nsi, START-HERE.txt และลิงก์ของ README ให้ตรงกัน

รุ่น Preview 46 ยังไม่ได้ลงนามดิจิทัลหรือรันทดสอบบน Windows และ GPU จริง

Preview 46 รวม install-extras.mjs เพื่อโหลดส่วนเสริมที่เลือกในแอปหลังติดตั้งแล้ว การสร้างแพ็กเกจไม่ได้ดาวน์โหลดโมเดลหรือยืนยันว่า Python และ CUDA ใช้ได้บนเครื่องปลายทาง

## Windows Authenticode

โหมดลงนามสำหรับเจ้าของโครงการต้องใช้ Windows x64, Git, Python 3, .NET Framework 4.8, NSIS 3 ที่รองรับ !uninstfinalize และ Windows SDK ที่มี signtool.exe ใน PATH ใช้ใบรับรอง Code Signing ที่ผู้ให้บริการออกให้และ Windows เชื่อถือ โดยติดตั้งใน CurrentUser\My พร้อมสิทธิ์ลงนามผ่านโทเคนหรือผู้ให้บริการกุญแจของเจ้าของ

เปิด PowerShell ที่รากโครงการ เลือก Thumbprint ของใบรับรองที่ต้องการจากคำสั่งแรก ใช้ไฟล์ Node และ WebView2 รุ่นที่ระบุใน build.py ไม่ต้องส่งไฟล์กุญแจหรือ PIN เข้า GitHub

```powershell
Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Select-Object Subject,Thumbprint,NotAfter
$env:AIGEN_SIGN_THUMBPRINT = Read-Host 'Certificate thumbprint'
python packaging/windows/build.py node-v22.24.0-win-x64.zip Microsoft.Web.WebView2.1.0.3537.50.nupkg --signed
if ($LASTEXITCODE -ne 0) { throw 'Build failed. Do not distribute previous files.' }
```

เผยแพร่เฉพาะผลลัพธ์จากรอบที่สำเร็จใน dist-signed พร้อม SHA256SUMS.txt ระบบลงนาม Launcher ทั้งสองตัว หน้าต่าง WebView2 ตัวช่วยล้างข้อมูล ตัวถอน และ Setup ก่อนสร้างค่าแฮช ตรวจสอบผู้ลงนาม ความน่าเชื่อถือ และ RFC 3161 timestamp ทุกครั้งที่ลงนาม ตัวเลือกนี้ไม่เปลี่ยนไฟล์ Preview เดิมใน downloads และไม่รับประกันว่า SmartScreen จะไม่แสดงคำเตือน

## ช่องทางอัปเดต Preview

เลขรุ่นมาจาก VIProductVersion ใน setup.nsi และบันทึกลง runtime/build.txt ตอนแพ็ก ให้เพิ่มเลขท้ายใน setup.nsi และ launcher.nsi พร้อมกัน ใช้แท็ก v0.1.0-preview.N ที่ตรงกับเลขท้าย และหากรองรับให้แนบ downloads/AIGEN-Setup.exe เป็น release asset ชื่อ AIGEN-Setup.exe ก่อนเปิดเผยแพร่ พร้อม SHA256SUMS.txt สำหรับการตรวจด้วยตนเอง หาก GitHub ไม่คืนค่า digest ของ asset แอปจะหยุดอัปเดต การพุชไฟล์ขึ้น main อย่างเดียวไม่ประกาศรุ่นใหม่

ตัวติดตั้งที่เริ่มด้วย /AIGENUPDATE ใช้เฉพาะการติดตั้งเดิมของบัญชีนี้ รอให้แอปปิด ข้ามส่วนเสริมและเปิดใหม่ ช่องทางนี้เชื่อถือผู้เผยแพร่บน GitHub ควรแยกช่องทางและบังคับตรวจผู้ลงนามก่อนเผยแพร่รุ่นลงนามจริง


หากไม่มีสิทธิ์แนบไฟล์ ให้พุชตัวติดตั้งใน downloads ของคอมมิตที่เผยแพร่แล้วใส่บรรทัดต่อไปนี้ใน Release โดยแทนค่าในวงเล็บด้วยข้อมูลจริง ใช้ SHA ของคอมมิตเต็ม 40 ตัว ขนาดเป็นไบต์และ SHA-256 ของไฟล์เป็นเลขฐานสิบหกตัวเล็ก 64 ตัว ระบบจำกัดเส้นทางดาวน์โหลดไว้ที่ downloads/AIGEN-Setup.exe ภายใน AIGEN เท่านั้น

```text
AIGEN-Setup-v1 <commit> <bytes> <sha256>
```

หลังสร้างแพ็กเกจและพุช main แล้ว ใช้คำสั่งด้านล่างเพื่อเผยแพร่ Preview พร้อมข้อมูลอัปเดตจากไฟล์ใน Git โดยอัตโนมัติ คำสั่งนี้สร้าง Release สาธารณะทันที

```sh
python packaging/windows/publish.py "สรุปสิ่งที่เปลี่ยนในรุ่นนี้"
```
