[AIGEN Studio](../README.md)　/　[สารบัญคู่มือ](README.md)

# ผลตรวจ AIGEN Engine บน Windows

ตรวจเมื่อ 15 ธันวาคม 2026 จากสาขา `engine-local` ที่คอมมิต `4f6d8e8` และพัฒนาบน `feat/local-engine`

| รายการ | ผลตรวจ |
| --- | --- |
| ระบบ | Windows 11 Pro 64-bit build 26300 |
| CPU | AMD Ryzen 5 7500F · 6 คอร์ / 12 เธรด |
| RAM / ดิสก์ | RAM 32 GB · ไดรฟ์ C: ว่างประมาณ 120 GiB |
| GPU | NVIDIA GeForce RTX 5070 · compute capability 12.0 · VRAM 12,227 MiB · ไดรเวอร์ 621.47 |
| เครื่องมือที่พบ | Node.js 24.18.0, FFmpeg และ ffprobe 8.1.1, VS 2022 Build Tools พร้อม MSVC 14.44.35207 และ Windows SDK 10.0.26100.0 |
| เครื่องมือที่ยังขาดก่อนจัดชุดเครื่องมือในโปรเจกต์ | CUDA Toolkit ที่มี nvcc, CMake/CTest และ Ninja |

## ผลทดสอบ

- ก่อนแก้ เปิด `TEST_FFMPEG=1` ผ่าน 31 จาก 32 รายการ ความต่าง LF/CRLF ของตัวอย่าง SRT ทำให้การเทียบข้อความบน Windows ล้มเหลว
- หลังแก้ ผ่าน 34 จาก 34 รายการ ครอบคลุมไฟล์ 60 fps, เสียง, คิว, ความต่อเนื่องหลังหยุดและทำต่อ, การซ่อมช็อต และการเลือกเอนจิน การตรวจ HTTP ยืนยันการรายงานพาธผิดโดยปิดบังพาธจริง และการเปิดหน้าเครดิตกับไฟล์ใบอนุญาต
- ระหว่างชุด Node/FFmpeg รอบที่เก็บ 24 ตัวอย่างใน 6.29 วินาที CPU ทั้งเครื่องสูงสุด 100% RAM ระบบเหลืออย่างน้อย 18,943 MiB ผลรวม RSS ของโปรเซสทดสอบและโปรเซสลูกสูงสุดที่สุ่มได้ 630 MiB รวมหน้าหน่วยความจำที่อาจใช้ร่วมกัน ตัวเลข GPU ทั้งระบบสูงสุด 12% และ VRAM ที่ใช้สูงสุด 979 MiB ชุดนี้ใช้ FFmpeg กับงานทดสอบ CPU จึงยังไม่มีตัวเลขเรนเดอร์ H3
- คอมไพล์และติดตั้ง Tela 0.5.20 (ABI v5) สำเร็จที่ `.runtime/tela/bin/tela.exe` และ CTest กลุ่ม CPU ผ่าน 69 จาก 69 รายการ
- CTest บน RTX 5070 ผ่าน 3 จาก 3 รายการ ได้แก่ `gpu_read`, `kernels_attn_fp4` และ `kernels_linear_int8` รอบที่วัดใช้ 8.14 วินาที เก็บ 27 ตัวอย่าง CPU ทั้งเครื่องสูงสุด 49% RAM เหลืออย่างน้อย 20,126 MiB ผลรวม RSS ของโปรเซสทดสอบสูงสุด 609 MiB GPU ทั้งเครื่องสูงสุด 10% และ VRAM ที่ใช้สูงสุด 1,428 MiB
- `doctor` จากไฟล์ที่ติดตั้งตรวจพบ CUDA บน RTX 5070 (SM120), FFmpeg และ ffprobe และรายงาน VRAM ว่าง 11,036 จาก 12,199 MiB เมื่อวัด ตรวจ `/api/status` แล้ว AIGEN เลือกแหล่ง `local` รุ่น 0.5.20 และเปิดส่งออก 60 fps ทั้ง Light และ Motion
- `doctor` รายงานสถานะเตือนเพราะไม่พบ checkpoint ในการตรวจครั้งนี้ จึงยังไม่มีผลเรนเดอร์วิดีโอ H3 หรือเปรียบเทียบเวลาโหลดโมเดลครั้งแรกกับรอบอุ่น

## ชุดเครื่องมือเฉพาะโปรเจกต์บนเครื่องนี้

ติดตั้ง CMake/CTest 3.31.10, Ninja 1.13.0 และ CUDA 12.9 Update 2 ใน `.build/toolchain` โดยตรวจ SHA-256 ของไฟล์ CUDA จาก [manifest ของ NVIDIA](https://developer.download.nvidia.com/compute/cuda/redist/redistrib_12.9.2.json) สคริปต์เปิดสภาพแวดล้อม MSVC x64 และกำหนด PATH เฉพาะโปรเซส คงการตั้งค่าและไดรเวอร์ของระบบเดิม

เมื่อคอมไพล์บน Windows สำหรับ SM120 พบคำสั่ง PTX ใน header `clusterlaunchcontrol.h` ของ CCCL ใช้ชนิดขนาด 32 บิตกับอาร์กิวเมนต์ 64 บิต จึงปรับ cast จาก `long2` เป็น `longlong2` เฉพาะสำเนา CUDA ใน `.build/toolchain/cuda` และเก็บ header เดิมกับไฟล์ดาวน์โหลดที่ตรวจ SHA-256 แล้วไว้ การแก้นี้อยู่นอกซอร์ส Tela และ Git [วิธีแก้ที่ใช้ใน ONNX Runtime](https://github.com/microsoft/onnxruntime/pull/32114)

เมื่อต้องสร้างชุดเครื่องมือใหม่ ให้ใช้รายการ Windows x86-64 ของ `cuda_nvcc`, `cuda_cudart`, `cuda_cccl` และ `libcublas` จาก manifest ข้างต้น แตกโฟลเดอร์ bin, include, lib และ nvvm ของแต่ละชุดให้รวมอยู่ใน `.build/toolchain/cuda` ตั้ง `CUDA_PATH` เป็นพาธนั้น และเพิ่มโฟลเดอร์ bin ของ CUDA, CMake และ Ninja ลง PATH ของ MSVC x64 Developer Prompt ก่อนรัน `node tools/build-tela.mjs --jobs 4` สำหรับ CUDA 12.9.2 ชุดนี้ การแก้ header จำกัดไว้ที่ 10 ตำแหน่งของ `reinterpret_cast<long2*>(&__try_cancel_response)` ใน `include/cuda/__ptx/instructions/generated/clusterlaunchcontrol.h` โดยคัดลอกไฟล์ต้นฉบับเก็บไว้ก่อน

คำสั่งจากรากโปรเจกต์บนเครื่องนี้

```powershell
.\.build\toolchain\build-local.cmd --check
.\.build\toolchain\build-local.cmd --jobs 4
node server.mjs
```

เมื่อเซิร์ฟเวอร์เริ่มแล้ว เปิด `http://127.0.0.1:3000/series.html` บนเครื่องนี้เพิ่ม hard link ของ `cudart64_12.dll` และ `cublasLt64_12.dll` ไว้ข้าง `tela.exe` แล้ว จึงรัน `node server.mjs` ได้โดยตรง ถ้าสร้าง runtime ใหม่และไม่มีลิงก์ DLL ให้ใช้ `./.build/toolchain/serve-local.cmd` เพื่อเพิ่มพาธ CUDA เฉพาะโปรเซส

## การเทียบ CLI กับเอนจินที่คงโมเดลไว้

CLI ใช้เอนจินเดิมภายใน `--shots` ของแต่ละชุดอยู่แล้ว คิว AIGEN เปิด CLI ใหม่เมื่อเริ่มชุดถัดไป ซอร์ส `tela serve` เปิดเอนจินระยะยาว เรียก `tela_render` ต่อคำขอ และยกเลิกผ่าน `tela_cancel` ได้ ซอร์สยังส่งข้อมูลภาพและเสียงอ้างอิงและเขียนเสียงออกได้ ต้องทดสอบจริงว่า FL2VA, Ref2VA, เสียง, seed, เฟรมเปิดและเฟรมปลาย, การส่งเฟรมข้ามช็อต และการยกเลิกให้ผลเทียบเท่ากับ CLI ก่อนเปลี่ยนเส้นทางคิว

เมื่อเครื่องมือและโมเดลพร้อม ให้เทียบไฟล์เอนจินรุ่นเดียวกันด้วยโมเดล ภาพอ้างอิง seed ความละเอียด ขั้นการสุ่ม และงบหน่วยความจำชุดเดียวกัน แยกเวลาเริ่มและโหลดครั้งแรก เวลาเรนเดอร์รอบถัดไป และเวลาส่งออก 60 fps สำหรับทั้งสองแบบ เก็บ RAM/VRAM สูงสุดและตรวจภาพรอยต่อ จำนวนเฟรม เวลา เสียง รวมถึงการพักและทำต่อ รอบนี้ยังไม่มีหลักฐานสำหรับสรุปความเร็วของเอนจินแบบคงโมเดล
