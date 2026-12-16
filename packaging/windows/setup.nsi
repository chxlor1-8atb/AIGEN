Unicode true
RequestExecutionLevel user
Name "AIGEN Studio"
OutFile "AIGEN-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\AIGEN Studio"
SetCompressor /SOLID lzma
SetCompressorDictSize 32
!include "MUI2.nsh"
!include "x64.nsh"
!define MUI_ICON "setup-files\AIGEN.ico"
!define MUI_UNICON "setup-files\AIGEN.ico"
!define MUI_WELCOMEPAGE_TITLE "ติดตั้ง AIGEN Studio"
!define MUI_WELCOMEPAGE_TEXT "สร้างซีรีส์ วางสตอรีบอร์ด และจัดคิวเรนเดอร์บนเครื่องของคุณ$\r$\n$\r$\nตัวติดตั้งจะลงโปรแกรมพร้อม Node.js และสร้างทางลัดบนเดสก์ท็อปและเมนูเริ่มสำหรับบัญชีนี้$\r$\n$\r$\nติดตั้ง Tela จาก GitHub (BUSL-1.1) ผ่านอินเทอร์เน็ตได้ในขั้นตอนถัดไป เตรียมไดรเวอร์ NVIDIA, FFmpeg และโมเดลแยก$\r$\n$\r$\nหากเปิด AIGEN อยู่ ให้ปิดก่อนติดตั้ง"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION Launch
!define MUI_FINISHPAGE_RUN_TEXT "เปิด AIGEN Studio"
!define MUI_FINISHPAGE_TEXT "เปิด AIGEN Studio จากทางลัดบนเดสก์ท็อปหรือเมนู Start ได้เลย ใช้ Microsoft Edge หรือ Google Chrome เพื่อแสดงหน้าต่างแอป"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Thai"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AIGENStudioPreview"
VIProductVersion "0.1.0.13"
VIAddVersionKey "ProductName" "AIGEN Studio"
VIAddVersionKey "FileDescription" "AIGEN Studio Windows Setup"
VIAddVersionKey "FileVersion" "0.1.0.13"
VIAddVersionKey "LegalCopyright" "AIGEN Studio - see bundled license notices"
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "ต้องใช้ Windows 64 บิต"
    Abort
  ${EndIf}
FunctionEnd
Function Launch
  SetOutPath "$INSTDIR"
  ExecShell "open" "$INSTDIR\AIGEN.exe"
FunctionEnd
Section "AIGEN Studio"
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "setup-files\*.*"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\AIGEN Studio.lnk" "$INSTDIR\AIGEN.exe" "" "$INSTDIR\AIGEN.ico"
  CreateShortcut "$SMPROGRAMS\AIGEN Studio.lnk" "$INSTDIR\AIGEN.exe" "" "$INSTDIR\AIGEN.ico"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "AIGEN Studio (Preview)"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "0.1.0.13"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\AIGEN.ico"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd
Section "Tela 0.5.22 (BUSL-1.1) - ดาวน์โหลด 480–605 MB"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังดาวน์โหลด ตรวจ SHA-256 และติดตั้ง Tela กรุณารอ..."
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-tela.mjs"'
  Pop $0
  StrCmp $0 "0" installed
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง Tela ไม่สำเร็จ ตรวจอินเทอร์เน็ตและพื้นที่ว่างแล้วลองใหม่ หรือกดยกเลิกเพื่อใช้ AIGEN โดยข้าม Tela และเปิดตัวติดตั้งอีกครั้งภายหลัง" /SD IDCANCEL IDRETRY retry
  Goto done
installed:
  DetailPrint "ติดตั้ง Tela เรียบร้อย"
done:
SectionEnd
Section "FFmpeg + ffprobe (120 MB)"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง ffmpeg"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" ffmpeg'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง ffmpeg ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "ComfyUI NVIDIA + RIFE (2.1 GB + Python packages)"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง comfy"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" comfy'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง comfy ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "SDXL Base FP16 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง image"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" image'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง image ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "CosyVoice 3 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง voice"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" voice'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง voice ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "SDXL Base FP16 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง image"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" image'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง image ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "LatentSync 1.6 + Python (C++ Build Tools)"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง sync"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" sync'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง sync ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "SDXL Base FP16 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง image"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" image'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง image ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "CosyVoice 3 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง voice"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" voice'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง voice ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "SDXL Base FP16 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง image"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" image'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง image ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "SPAN runtime + Python (bring ONNX)"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง scale"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" scale'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง scale ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "SDXL Base FP16 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง image"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" image'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง image ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "CosyVoice 3 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง voice"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" voice'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง voice ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "SDXL Base FP16 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง image"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" image'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง image ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "LatentSync 1.6 + Python (C++ Build Tools)"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง sync"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" sync'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง sync ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "SDXL Base FP16 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง image"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" image'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง image ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "CosyVoice 3 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง voice"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" voice'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง voice ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "SDXL Base FP16 + Python"
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง image"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" image'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง image ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section "Uninstall"
  RMDir /r "$INSTDIR\runtime\ffmpeg"
  RMDir /r "$INSTDIR\runtime\tela-0.5.22"
  Delete "$DESKTOP\AIGEN Studio.lnk"
  Delete "$SMPROGRAMS\AIGEN Studio.lnk"
  DeleteRegKey HKCU "${REGKEY}"
  !include "remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
