# สร้างชุด Windows จาก main

ใช้ Python 3, Git และ NSIS 3 พร้อมภาษาไทย และ [Node.js 22.24.0 สำหรับ Windows x64](https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip) เก็บ ZIP ของ Node.js ไว้นอกโครงการ เปิดเทอร์มินัลที่รากซอร์สแล้วรัน

```sh
python3 packaging/windows/build.py /path/to/node-v22.24.0-win-x64.zip
```

สคริปต์ตรวจ SHA-256 ของ Node.js ก่อนนำ runtime และใบอนุญาตไปใส่ในชุดเดียวกับแอป แล้วสร้าง EXE, ZIP และ SHA256SUMS.txt ใน downloads ใช้ไฟล์ที่ Git ติดตามในโฟลเดอร์แอป ไม่รวมคิว โมเดล หรือ pipeline.local.json ก่อนสร้างรุ่นใหม่ เปลี่ยนเลขรุ่นใน launcher.nsi, setup.nsi, START-HERE.txt และลิงก์ของ README ให้ตรงกัน

รุ่น Preview 17 ยังไม่ได้ลงนามดิจิทัลหรือรันทดสอบบน Windows และ GPU จริง

Preview 17 รวม install-extras.mjs เพื่อโหลดส่วนเสริมที่เลือกจากหน้าติดตั้ง การสร้างแพ็กเกจไม่ได้ดาวน์โหลดโมเดลหรือยืนยันว่า Python และ CUDA ใช้ได้บนเครื่องปลายทาง
