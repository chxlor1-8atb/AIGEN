# โครงสร้าง AIGEN Studio

เริ่มจาก [start.mjs](../start.mjs) หรือ [server.mjs](../server.mjs) ที่รากโครงการ คำสั่งเดิมยังใช้ได้ ดู [คู่มือนักพัฒนา](../docs/DEVELOPMENT.md)

| ส่วนงาน | จุดเริ่มอ่าน |
| --- | --- |
| หน้าจอและข้อมูลโปรเจกต์ | [public](../public/) · [series.js](../public/series.js) · [storage.js](../public/storage.js) |
| รับคำสั่งและจัดคิว | [video-api.mjs](video-api.mjs) · [queue.mjs](queue.mjs) |
| สร้างบท ภาพ เสียง และวิดีโอ | [writer.mjs](writer.mjs) · [pipeline.mjs](pipeline.mjs) · [render.mjs](render.mjs) · [stage.py](../tools/stage.py) |
| เชื่อมเอนจิน | [tela-engine.mjs](tela-engine.mjs) · [comfy.mjs](comfy.mjs) |
| คลังและรุ่นโมเดล | [models.mjs](models.mjs) · [model-location.mjs](model-location.mjs) · [model-identity.mjs](model-identity.mjs) |
| หน่วยความจำและคุณภาพ | [memory.mjs](memory.mjs) · [resources.mjs](resources.mjs) · [quality.mjs](quality.mjs) |
| Windows และการอัปเดต | [addons.mjs](addons.mjs) · [desktop.mjs](desktop.mjs) · [update.mjs](update.mjs) · [packaging](../packaging/windows/) |

เก็บ runtime, models และ pipeline.local.json ที่รากโครงการตามเดิม แพ็กเกจ Preview 45 ใช้โครงสร้างก่อนย้ายโค้ดเข้า src
