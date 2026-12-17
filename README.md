![AIGEN Studio — Local AI video production](docs/banner.svg)

# AIGEN Studio

สร้างซีรีส์วิดีโอ AI บน Windows ตั้งแต่นำเข้านิยาย วางสตอรีบอร์ด กำกับตัวละคร ไปจนถึงจัดคิวเรนเดอร์หลายตอนและส่งออก MP4 ที่ 60 fps

**[ดาวน์โหลดสำหรับ Windows x64 · Setup](https://github.com/chxlor1-8atb/AIGEN/raw/refs/tags/v0.1.0-preview.46/downloads/AIGEN-Setup.exe)**　·　[รุ่นพกพา ZIP](https://github.com/chxlor1-8atb/AIGEN/raw/refs/tags/v0.1.0-preview.46/downloads/AIGEN-Windows-x64.zip)　·　[รายละเอียด Preview 46](https://github.com/chxlor1-8atb/AIGEN/releases/tag/v0.1.0-preview.46)　·　[SHA-256](https://github.com/chxlor1-8atb/AIGEN/blob/v0.1.0-preview.46/downloads/SHA256SUMS.txt)

> **รุ่นทดลองสำหรับ Windows 10/11 แบบ 64 บิต** ตัวติดตั้งยังไม่ได้ลงนามดิจิทัลและยังไม่ได้ทดสอบบน Windows จริง จึงอาจเห็นคำเตือน SmartScreen ตรวจแหล่งที่มาและค่า SHA-256 ก่อนใช้งาน

## เริ่มสร้างตอนแรก

1. เปิด **AIGEN-Setup.exe** ติดตั้งเฉพาะตัวแอป แล้วเปิด **AIGEN Studio** จากเมนู Start
2. ไปที่ **ซีรีส์ → สร้างซีรีส์** หรือดาวน์โหลด [ตัวอย่าง 120 ตอน](examples/AIGEN-120-episodes.json) แล้วกด **นำเข้า** เพื่อดูโครงเรื่องและไทม์ไลน์
3. เปิด **ส่วนเสริม** เลือกเครื่องมือที่จะใช้ เช่น Tela และ FFmpeg ติดตั้งเสร็จแล้วเปิดแอปใหม่และโหลดโมเดลใน **โมเดล** จากนั้นเปิด **เลือกชุดวิดีโอตามเครื่อง** ตรวจไฟล์ในเครื่อง เลือกเอนจิน แล้วลองสร้างตอนสั้นก่อนส่งหลายตอนเข้าคิว

เริ่มเขียนบทและวางแผนได้โดยไม่ต้องมี GPU ส่วนการสร้างวิดีโอในเครื่องต้องเตรียมเอนจิน โมเดล และฮาร์ดแวร์ที่รองรับแยกต่างหาก ขนาดตัวติดตั้งไม่รวมโมเดล AI

## เลือกคู่มือตามงาน

| ต้องการทำอะไร | เริ่มที่นี่ |
| --- | --- |
| ติดตั้ง อัปเดต เก็บงาน หรือล้างโปรแกรม | [คู่มือ Windows](docs/INSTALL.md) |
| เลือก Tela, MiniMax H3 หรือ Wan และตั้งค่าเสียง | [คลังโมเดล](docs/MODELS.md) · [เครื่อง VRAM จำกัด](docs/LOW-VRAM.md) |
| จัดการตัวละครและความต่อเนื่องข้ามตอน | [สตอรีบอร์ดและคิวซีรีส์](docs/SERIES.md) |
| เปิดจากซอร์สหรือสร้างตัวติดตั้ง | [สำหรับนักพัฒนา](docs/DEVELOPMENT.md) · [Windows build](packaging/windows/README.md) |

**มีโปรแกรมอยู่แล้ว?** รุ่น Setup ตั้งแต่ Preview 44 ใช้ปุ่ม **อัปเดต** ในหน้าต่าง WebView2 ได้ บันทึกผลลัพธ์ชั่วคราวและพักคิวก่อนรีสตาร์ท รุ่นเก่ากว่านั้นให้สำรองโปรเจกต์เป็น JSON แล้วติดตั้งทับ

[สารบัญเอกสาร](docs/README.md)　·　[แผนพัฒนา 100 ข้อ](docs/ROADMAP-TH.md)　·　[ประวัติรุ่น](docs/HISTORY.md)　·　[สิทธิ์และเครดิต](docs/THIRD_PARTY.md)

Tela อยู่ภายใต้ [BUSL-1.1](LICENSES/Tela-BUSL-1.1.txt) และ Tela Studio ใช้ [MIT](LICENSES/Tela-Studio-MIT.txt) โปรดตรวจเงื่อนไขของเอนจินและโมเดลก่อนใช้งานเชิงพาณิชย์
