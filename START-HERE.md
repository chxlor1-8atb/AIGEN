# AIGEN • รวมซอร์สสำหรับพัฒนาบนเครื่อง

**Tela ใช้ [BUSL-1.1](LICENSES/Tela-BUSL-1.1.txt) และ Tela Studio ใช้ [MIT](LICENSES/Tela-Studio-MIT.txt)** อ่าน [ที่มาและเงื่อนไข](THIRD_PARTY.md) และ [ประกาศสิทธิ์ของส่วนประกอบ](LICENSES/THIRD_PARTY_NOTICES.txt) ก่อนใช้งานหรือแจกจ่าย

## วิธีเปิดใน Codex Local

เลือก [ดาวน์โหลด ZIP จากสาขา engine-local](https://github.com/chxlor1-8atb/AIGEN/archive/refs/heads/engine-local.zip) แล้วแตกไฟล์ในโฟลเดอร์ใหม่ ใช้พาธสั้นบน Windows เช่น `C:\Dev` หรือโคลนด้วย Git เพื่อเก็บประวัติและทำงานบนสาขาแยก

```sh
git clone --branch engine-local --single-branch https://github.com/chxlor1-8atb/AIGEN.git AIGEN-engine-local
cd AIGEN-engine-local
git switch -c feat/local-engine
```

เปิดโฟลเดอร์ที่มีไฟล์นี้ใน Codex Local แล้วส่งข้อความต่อไปนี้

> อ่าน START-HERE.md และ PROMPT-TH.txt แล้วลงมือทำตาม PROMPT-TH.txt เริ่มจากตรวจเครื่องและทดสอบระบบเดิม เก็บผลการแก้ในเครื่องก่อน

## สิ่งที่อยู่ในสาขานี้

สาขานี้รวมคิวถาวรจาก `73884e0` และซอร์ส Tela กับ Tela Studio จาก `03b75a8` ตรวจรุ่นต้นทางและใบอนุญาตใน [THIRD_PARTY.md](THIRD_PARTY.md) AIGEN เลือกเอนจินครั้งเดียวตอนเปิดเซิร์ฟเวอร์ โดยให้ TELA_BIN มาก่อน ตามด้วยเอนจินที่สร้างจากซอร์สในโปรเจกต์ แล้วจึงค้น tela ใน PATH

- โค้ด AIGEN เดิมอยู่ที่ราก repo รวมหน้าเว็บ คิวถาวร การซ่อมช็อตและระบบจัดการทรัพยากร
- `vendor/tela/native` มีโค้ดเอนจิน C++/CUDA, CMake และการทดสอบ
- `vendor/tela-studio` เป็นแอป Windows ที่ผู้ใช้ส่งมา รวมสคริปต์และคู่มือ ศึกษาได้โดยไม่ต้องเปิดไฟล์ .bat
- มี tokenizer และไฟล์ calibration ขนาดเล็กตามซอร์สต้นทาง ไม่มี checkpoint โมเดล H3 ขนาดใหญ่ ไม่มีตัวรันที่คอมไพล์แล้ว ไม่มีคิวหรือภาพส่วนตัวของผู้ใช้

## ทดสอบ AIGEN ก่อนปรับเอนจิน

รัน `node --test` ด้วย Node.js 22.7 ขึ้นไป เปิด `TEST_FFMPEG=1` เมื่อมี FFmpeg และ ffprobe เพื่อรวมการทดสอบสื่อ ดูรายละเอียดใน [README](README.md) ผลทดสอบ Node และ FFmpeg ใช้ยืนยันการทำงานของแอป การคอมไพล์ CUDA และการทดสอบโมเดลจริงต้องตรวจแยกบนเครื่องปลายทาง

## แนวทางประกอบเอนจิน

รุ่นต้นทางนี้แนะนำ CUDA Toolkit 12.8 ขึ้นไป, CMake 3.28 ขึ้นไป และ Ninja ใช้ MSVC 2022 บน Windows ผ่าน x64 Native Tools Command Prompt หรือใช้คอมไพเลอร์ที่ CUDA รองรับบน Linux สคริปต์ของ AIGEN ใช้ได้ทั้ง Windows และ Linux และเรียก CMake, Ninja และ CTest โดยส่งพาธเป็นอาร์กิวเมนต์แยก

```sh
node tools/build-tela.mjs --check
node tools/build-tela.mjs --jobs 2
```

สคริปต์สร้างไฟล์ใน `.build/tela` และติดตั้งใน `.runtime/tela` หลัง CTest กลุ่ม CPU ผ่าน ค่าเริ่มต้นคือ 2 งานขนาน บน Windows ให้เปิด x64 Native Tools Command Prompt ก่อน และให้ CUDA DLL อยู่ใน PATH ของเซิร์ฟเวอร์ บน Linux ให้ใช้คอมไพเลอร์ที่ Toolkit รองรับ

เมื่อสร้างสำเร็จ ใช้คำสั่งต่อไปนี้เพื่อตรวจไฟล์ที่เพิ่งสร้างและเปิดแอป หากไม่ได้ตั้ง TELA_BIN แอปจะเลือก local build ให้อัตโนมัติ ถ้าตั้ง TELA_BIN เป็นพาธผิด หน้าแอปจะแจ้งให้แก้พาธ

**Windows PowerShell**

```powershell
$env:TELA_BIN = (Resolve-Path .\.runtime\tela\bin\tela.exe).Path
& $env:TELA_BIN doctor --json
node server.mjs
```

**Linux Bash**

```sh
export TELA_BIN="$PWD/.runtime/tela/bin/tela"
"$TELA_BIN" doctor --json
node server.mjs
```

เปิด `http://127.0.0.1:3000/series.html` ตรวจแหล่งเอนจิน รุ่น และผล doctor ในหน้าเว็บหรือที่ `/api/status` ดู [ผลตรวจเครื่องและแผนเทียบประสิทธิภาพ](ENGINE-BASELINE-TH.md) หากยังไม่มีโมเดล ใช้ส่วนสตอรีบอร์ดและการทดสอบฝั่ง CPU ได้ก่อน การรันชุดทดสอบ CTest ที่ติดป้าย cpu ยังต้องผ่านการคอมไพล์โปรเจกต์ CUDA ก่อน

## สิทธิ์ของซอร์สแต่ละส่วน

Tela รุ่นที่แนบอนุญาตให้คัดลอก ดัดแปลง สร้างงานต่อยอด แจกจ่าย และใช้เพื่อพัฒนา ภายใต้ BUSL-1.1 ต้องคงและแสดงใบอนุญาตอย่างเด่นชัด งานดัดแปลงของ Tela ยังคงอยู่ภายใต้ข้อกำหนดนี้ การใช้จริงให้ตรวจ Additional Use Grant รวมถึงเกณฑ์ Total Finances ต่ำกว่า 1 ล้านดอลลาร์สหรัฐสำหรับกรณีธุรกิจตามข้อ 1(c) และข้อยกเว้นงานโฮสต์หรือ API เกณฑ์นี้พิจารณารายรับ เงินทุน และงบดำเนินงานรวมกิจการที่เกี่ยวข้อง รุ่นนี้ระบุวันเปลี่ยนเป็น Apache-2.0 วันที่ 7 ธันวาคม 2030 ให้ยึดข้อความสัญญาฉบับเต็ม

Tela Studio ใช้ MIT ให้คงประกาศลิขสิทธิ์และข้อความอนุญาตของ AofAcoustic ไว้ สิทธิ์ของโมเดลและเครื่องหมายการค้าแยกต่างหาก การตั้งชื่อผลิตภัณฑ์ว่า AIGEN ไม่โอนลิขสิทธิ์ซอร์สเดิม
