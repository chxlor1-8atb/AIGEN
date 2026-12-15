# โหมดคิว 5 ขั้นสำหรับเครื่องหน่วยความจำจำกัด

เป้าหมายคือเครื่อง NVIDIA 6–8 GB ยังไม่มีผลวัด GPU จริง ชุดโมเดล GPU แต่ละรุ่น ไดรเวอร์ RAM และความยาวช็อตมีผลต่อความสำเร็จ โดยเฉพาะการสร้างวิดีโอและการขยับปาก

เปิด [คู่มือเริ่มต้น](START-HERE.md) เพื่อติดตั้ง Tela และ FFmpeg ก่อน จากนั้นเตรียมรายการต่อไปนี้แยกตามสภาพแวดล้อม Python ของแต่ละโครงการ ใช้ Python 3.10 ขึ้นไป

| ขั้น | ดาวน์โหลดและเตรียม | การคืนหน่วยความจำ |
| --- | --- | --- |
| 1 | [Ollama](https://ollama.com/library/qwen2.5) กับ Qwen 2.5 7B หรือ Qwen 3 8B แบบ Q4_K_M ที่รองรับ JSON | ขอครั้งละ 4 ช็อต สั่ง keep_alive เป็น 0 แล้วรอชื่อโมเดลหายจาก /api/ps |
| 2 | [SDXL](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0) แบบโฟลเดอร์ Diffusers FP16 และ LoRA Donghua สำหรับ SDXL แบบ safetensors ลง torch, diffusers, transformers, accelerate, peft และ safetensors | ย้ายส่วนที่ไม่ได้ใช้ไป CPU แบ่งไทล์ VAE จบโปรเซสหลังสร้างภาพเปิดหนึ่งภาพ หากรับภาพจากตอนก่อนหรือมีภาพตั้งต้น จะข้ามการเจนภาพ |
| 3 | [Tela](https://github.com/sfumato-ai/tela) กับ MiniMax H3 FL2VA เลือก INT4 เมื่อรองรับ เตรียม text encoder และ video VAE ใน START-HERE.md | เปิด CLI ทีละช็อต ใช้ช่วง 73 เฟรม ลดงบแล้วลองอีกครั้งเมื่อพบ CUDA OOM |
| 4a | [CosyVoice](https://github.com/FunAudioLLM/CosyVoice) พร้อม submodules, dependencies, Fun-CosyVoice3-0.5B, soundfile และ torchaudio ใช้ WAV เสียงที่ได้รับอนุญาตพร้อมคำถอดเสียง | ทำเสียงจีนทีละช็อต บันทึกลง WAV แล้วออกจากโปรเซส ก่อนโหลดโมเดลขยับปาก |
| 4b | [LatentSync](https://github.com/bytedance/LatentSync) พร้อม dependencies, UNet, Whisper และไฟล์ประกอบตามรุ่นที่มี scripts.inference | รันครั้งละช็อตที่ 25 fps แล้วคืนเวลาเป็น 24 fps บันทึกช็อตเสร็จแยกไว้ |
| 5 | [SPAN](https://github.com/hongyuanyu/SPAN) หรือ [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) ที่ส่งออก ONNX แบบ RGB NCHW float32 0–1 ขนาดไดนามิก x2 หรือ x4 ลง av, numpy, opencv-python-headless และ onnxruntime รุ่น CPU | อ่านทีละเฟรม ประมวลผลไทล์ 128 พร้อมขอบ 16 พิกเซลต่อด้าน ก่อนส่งออก 60 fps ด้วย FFmpeg |

## วิธีเปิด

1. คัดลอก `pipeline.example.json` เป็น `pipeline.local.json` ที่ราก AIGEN ระบุพาธเต็มตามเครื่องจริง ใช้เครื่องหมาย / บน Windows ได้ ตั้ง voiceText เป็นข้อความจริงใน voiceWav เก็บไฟล์ส่วนตัวไว้นอก Git
2. เปิด Ollama แล้วกำหนด `AIGEN_OLLAMA_MODEL` ให้ตรงกับชื่อโมเดลในเครื่อง ตัวอย่างใน PowerShell

```powershell
$env:AIGEN_OLLAMA_MODEL = "qwen2.5:7b"
node start.mjs
```

3. เปิด **คิวซีรีส์** เลือก **โหมด 5 ขั้น** และเพิ่มตอนเข้าคิว โหมดนี้ใช้เฉพาะคิว และแทนเสียง H3 ด้วยเสียงจีน เลือก HD กับโหมดผสมเฟรมเพื่อลดงาน CPU การพบพาธในหน้าเว็บยังไม่ยืนยันว่าไลบรารีหรือโมเดลตรงรุ่น
4. ดูบทจีนและคำแปลไทยใน `.aigen-queue/<รหัสงาน>/dialogue.json` เสียงอ้างอิงหนึ่งเสียงใช้ทั้งตอน หากโปรเซส Python ล้มเหลว ดู stage-error.log ในโฟลเดอร์งาน ระวังพาธส่วนตัวใน log

## ขอบเขตรุ่นทดลอง

- ในซอร์ส Tela รุ่นนี้พบ Wan VAE และ RelayVSR สำหรับอัปสเกล ยังไม่พบเส้นทางสร้างวิดีโอ Wan 2.2 GGUF จึงใช้ H3 เป็นแกนสร้างวิดีโอ
- ระบบรอให้โปรเซสจบและตรวจ VRAM ว่างขั้นต่ำ 4 GiB ก่อนเริ่มงาน GPU แต่ละกลุ่ม โปรแกรมอื่นยังสามารถใช้ VRAM ได้ การเปิดโมเดลใหม่แต่ละช็อตแลกกับเวลารันที่เพิ่มขึ้นและการเก็บไฟล์กลางบนดิสก์
- ใช้กับช็อตที่เห็นหน้าผู้พูดชัด LatentSync อาจหาใบหน้าแอนิเมชันหรือภาพไกลไม่พบ เสียงที่ยาวเกินเวลาช็อตมากกว่า 30% จะหยุดงานเพื่อป้องกันการตัดคำ กรณีต้องเปลี่ยนบทหรือโมเดล ให้สร้างงานใหม่เพื่อไม่ปะปนกับไฟล์เดิม
- การต่อภาพระหว่างตอนใช้เฟรมจาก Tela ก่อนขยับปากและอัปสเกล ตรวจรอยต่ออีกครั้งก่อนเผยแพร่ ตรวจสิทธิ์โมเดล น้ำเสียง และ LoRA แยกกัน
