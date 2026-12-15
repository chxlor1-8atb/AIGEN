# tela studio

A simple Windows app for making images and videos with [tela](https://github.com/sfumato-ai/tela) (MiniMax H3) without typing commands.

[**⬇ Download the latest release**](https://github.com/AofAcoustic/tela-studio/releases/latest)

![tela studio](docs/screenshot.png)

**ภาษาไทยอยู่ด้านล่าง**

## Features

- **Six tabs:** Image, Text → Video, Image → Video, Swap (character swap), Ref → Video, and Long Video.
- **Long Video:** a storyboard of shots. Shots marked *Continue* are rendered together with overlapping context windows, so joins stay smooth. Scene cuts are joined automatically with ffmpeg.
- **Reference pictures:** cards for characters, settings and objects. You can drag and drop pictures onto them and see a preview.
- **AI assistant:** writes the prompt from your idea or from your pictures. It supports Grok, OpenRouter, Claude, Gemini, Ollama and other OpenAI-compatible APIs. Each person uses their own API key, which is stored encrypted on their PC.
- **Speed options:**
  - Speed LoRAs: Pika Flex (6 steps) and AnyFlow2 (4 steps).
  - Speed patches: Spark attention, step cache, FP8 attention and reference cache.
- **Advanced menu:**
  - Choose the checkpoint and LoRA from your `models` folder.
  - INT8 checkpoints are used automatically when they are installed.
- **Look:** dark or light theme, 8 accent colours, and thumbnail size and style options.

## Requirements

- **Windows 10 or 11.** PowerShell 5.1 and WPF are built in, so you don't need to install them.
- **[tela](https://github.com/sfumato-ai/tela)**, installed and working. Run `tela doctor` to check it.
- **An NVIDIA GPU.** A 16 GB card is comfortable. With less memory, set *VRAM limit* under **Advanced**.
- **The MiniMax H3 models** for the modes you want to use, in tela's `models` folder (see below).
- **Optional: [ffmpeg](https://ffmpeg.org/) on your PATH.** It is needed to join Long Video scene cuts and to show video previews.

## Install

1. Download `tela-studio.bat` from the [latest release](https://github.com/AofAcoustic/tela-studio/releases/latest).
2. Put it anywhere, for example next to your tela install.
3. Double-click it.

The app finds tela in this order:

1. The `TELA_INSTALL_DIR`, `TELA_MODELS` and `TELA_OUTPUT_DIR` environment variables set by tela's installer.
2. An `app\bin\tela.exe` next to the `.bat` file.
3. `tela.exe` on your PATH.

Your settings are saved to `tela-ui-settings.json` next to the `.bat` file. **Don't share that file.** It holds your prompts, picture paths and encrypted API keys.

## Models

| Mode | Checkpoint (`models\diffusion_models`) | LoRA (`models\loras`) |
|---|---|---|
| Image | `minimax-h3-image-int4.safetensors` | none |
| Text / Image → Video, Long Video | `minimax-h3-fl2va-int4.safetensors`, or INT8 [`minimax_h3_fl2va_pruned_int8_convrot.safetensors`](https://huggingface.co/Comfy-Org/MiniMax-H3) | optional speed LoRA |
| Swap, Ref → Video, Long Video with pictures | `minimax-h3-ref2va-int4.safetensors`, or INT8 [`minimax_h3_ref2va_pruned_int8_convrot.safetensors`](https://huggingface.co/Comfy-Org/MiniMax-H3) | `pika_h3_flex_ref2va_v1_bf16.safetensors` (default) |

Optional speed LoRAs: [AnyFlow2](https://huggingface.co/sfumato-ai/AnyFlow2-H3-safetensors) — `anyflow2_h3_t2va_33b_4step_bf16.safetensors` and `anyflow2_h3_ref2va_33b_4step_bf16.safetensors`.

The INT4 models and the Pika LoRA come from tela's own setup; see the tela README. Every model is under its own license. Please read it before you use or share outputs.

## Notes

- **One render at a time.** The GPU can only run one job.
- **Long Video timing.** Continuous shots take about 1.5× longer than single shots, because the overlapping windows are rendered twice.
- **Changing the look.** Changing the theme reopens the window.

---

## ภาษาไทย

โปรแกรมหน้าต่างบน Windows สำหรับสร้างภาพและวิดีโอด้วย tela (MiniMax H3) โดยไม่ต้องพิมพ์คำสั่ง

**วิธีติดตั้ง**

1. ติดตั้ง [tela](https://github.com/sfumato-ai/tela) และโมเดลที่ต้องใช้ให้เรียบร้อย ดูตารางโมเดลด้านบน
2. ดาวน์โหลด `tela-studio.bat` จาก [Releases](https://github.com/AofAcoustic/tela-studio/releases/latest) แล้ววางไว้ที่ไหนก็ได้
3. ดับเบิลคลิกเพื่อเปิด โปรแกรมจะหา tela ในเครื่องเอง

**ข้อควรรู้**

- **ผู้ช่วย AI:** ต้องใส่ API key ของตัวเอง ที่ปุ่มฟันเฟืองในการ์ด AI assistant
- **ไฟล์ส่วนตัว:** ไฟล์ `tela-ui-settings.json` เป็นค่าตั้งส่วนตัว **อย่าแชร์ให้คนอื่น**
- **ffmpeg:** ถ้าไม่มีในเครื่อง ส่วนอื่นยังใช้ได้ แต่จะต่อคลิป Long Video ที่ตัดฉากไม่ได้ และไม่เห็นภาพตัวอย่างของวิดีโอ
- **การตั้งค่า:** ⚙ Settings ใช้เปลี่ยนธีมสว่าง/มืด สีแท็บ และขนาดกับแบบของภาพตัวอย่าง

## License

MIT — see [LICENSE](LICENSE). Models and LoRAs are not included and keep their own licenses.
