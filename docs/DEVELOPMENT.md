[AIGEN Studio](../README.md)　/　[สารบัญคู่มือ](README.md)

# พัฒนาจากซอร์ส

## สำหรับนักพัฒนา

[ซอร์สตรงกับรุ่น Windows](https://github.com/chxlor1-8atb/AIGEN/tree/v0.1.0-preview.45) · [ซอร์สล่าสุดบน main](https://github.com/chxlor1-8atb/AIGEN/tree/main) · [ขอบเขตที่ยังไม่ได้ทดสอบ](https://github.com/chxlor1-8atb/AIGEN/blob/v0.1.0-preview.45/TEST_PENDING.md)

Tela ใช้ [Business Source License 1.1](https://github.com/chxlor1-8atb/AIGEN/blob/v0.1.0-preview.45/LICENSES/Tela-BUSL-1.1.txt) และ Tela Studio ใช้ [MIT](https://github.com/chxlor1-8atb/AIGEN/blob/v0.1.0-preview.45/LICENSES/Tela-Studio-MIT.txt) โปรดอ่าน [ข้อกำหนดส่วนประกอบ](https://github.com/chxlor1-8atb/AIGEN/blob/v0.1.0-preview.45/THIRD_PARTY.md) และสิทธิ์ของแต่ละโมเดลก่อนเผยแพร่ผลงาน

## คู่มือซอร์สล่าสุดบน main

[เช็กลิสต์โมเดลและวิธีเปิดโหมดประหยัด VRAM 5 ขั้น](LOW-VRAM.md)

**[ดาวน์โหลดซอร์ส ZIP](https://github.com/chxlor1-8atb/AIGEN/archive/refs/heads/main.zip)** · [เปิดโปรแกรมและตั้งค่าโมเดล](START-HERE.md) · [รายการที่ยังไม่ได้ทดสอบ](TEST_PENDING.md) · [ส่งต่องานให้ Codex Local](PROMPT-TH.txt)

> สาขา main รวม [Tela ภายใต้ BUSL-1.1](../LICENSES/Tela-BUSL-1.1.txt) และ [Tela Studio ภายใต้ MIT](../LICENSES/Tela-Studio-MIT.txt) อ่าน [แหล่งที่มาและข้อกำหนด](THIRD_PARTY.md) ก่อนนำไปใช้หรือแจกจ่าย

ติดตั้ง Node.js 22.7 ขึ้นไป แตก ZIP แล้วเปิด **AIGEN.cmd** บน Windows หรือรัน `npm start` เพื่อเปิดหน้าซีรีส์ในเบราว์เซอร์ ไม่ต้องลงแพ็กเกจ npm หากต้องการเปิดเองให้รัน `node server.mjs` แล้วเข้า `http://127.0.0.1:3000/`

- กด **+ สร้างซีรีส์** แล้วกำหนดตัวเอก จำนวนตอน ความยาว และเหตุการณ์แรก หรือใช้สตอรีบอร์ดตัวอย่าง 120 ตอน เขียนบทได้โดยไม่มี GPU
- สร้าง Tela จากซอร์สในโครงการด้วย **Build-Engine.cmd** หรือ `npm run build:engine` แล้วเปิด AIGEN ใหม่ ระบบเลือกไฟล์ใน `.runtime/tela/bin` ก่อนการติดตั้งภายนอก ยกเว้นเมื่อกำหนด `TELA_BIN` เอง การเรนเดอร์ AI ต้องมี NVIDIA CUDA, FFmpeg และชุดโมเดล H3 แยกต่างหาก
- ใช้ **คิวซีรีส์** เพื่อส่งหลายตอนพร้อมกัน เลือกส่งภาพท้ายตอนข้ามไปยังตอนถัดไปได้ เครื่องประมวลผลทีละงานและส่งออก MP4 60 fps แยกตอน
- เปิด `/index.html` สำหรับสตูดิโอภาพและคลิปสั้น หรือ `/h3.html` สำหรับงาน MiniMax H3 เพิ่มเติม

## การทดสอบเมื่อพร้อมในภายหลัง

รัน `node --test` เพื่อตรวจแผนซีรีส์ ระยะเวลา ไฟล์โมเดล การแบ่งช่วง การสร้างคำสั่ง Tela และการยกเลิก หากติดตั้ง FFmpeg และ ffprobe แล้ว รัน `TEST_FFMPEG=1 node --test` ใน Bash เพื่อสร้าง MP4 ทดสอบและตรวจจำนวนเฟรม เวลา รอยต่อ เฟรมกลางทั้งสองโหมด และการตัดฉากที่ 60 fps การทดสอบส่วนนี้ไม่ใช้ GPU และไม่ได้วัดคุณภาพ AI

ทดสอบการย้ายข้อมูลและวัดหน่วยความจำหน้าแก้ไขด้วย Python และ Playwright ได้โดยเปิด `node server.mjs` ค้างไว้ แล้วรันคำสั่งในอีกเทอร์มินัลด้วยโปรไฟล์ทดสอบชั่วคราว

```sh
python -m pip install playwright
python -m playwright install chromium
python tools/check-series.py
```

หากติดตั้ง Chromium ไว้แล้ว ให้กำหนด `CHROMIUM_BIN` ไปที่ไฟล์โปรแกรมแทนการติดตั้งเบราว์เซอร์เพิ่ม สคริปต์ตรวจ JSON ก่อนและหลังย้ายข้อมูล 120 ตอน จากนั้นนำเข้าชุดจำลองขนาด 9,000 และ 75,000 ช็อต เปิดตอนสุดท้ายอีกครั้ง วัด JavaScript heap หลังเก็บขยะและเวลาจัดการเหตุการณ์พิมพ์ 100 ครั้ง ตัวเลขไม่รวมการรอเขียน IndexedDB การวาดหน้าเว็บ หน่วยความจำรวมของเบราว์เซอร์ หรือการใช้ GPU
