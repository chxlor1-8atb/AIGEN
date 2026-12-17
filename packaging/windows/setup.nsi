Unicode true
RequestExecutionLevel user
Name "AIGEN Studio"
!ifdef AIGEN_SIGN
!uninstfinalize 'powershell.exe -NoProfile -NonInteractive -File "Sign.ps1" "%1"' = 0
!endif
OutFile "AIGEN-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\AIGEN Studio"
SetCompressor /SOLID lzma
SetCompressorDictSize 32
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
Var Updating
!define MUI_ICON "setup-files\AIGEN.ico"
!define MUI_UNICON "setup-files\AIGEN.ico"
!define MUI_WELCOMEPAGE_TITLE "ติดตั้ง AIGEN Studio"
!define MUI_WELCOMEPAGE_TEXT "สร้างซีรีส์ วางสตอรีบอร์ด และจัดคิวเรนเดอร์บนเครื่องของคุณ$\r$\n$\r$\nตัวติดตั้งจะลงโปรแกรมพร้อม Node.js และสร้างทางลัดบนเดสก์ท็อปและเมนูเริ่มสำหรับบัญชีนี้$\r$\n$\r$\nติดตั้ง Tela จาก GitHub (BUSL-1.1) ผ่านอินเทอร์เน็ตได้ในขั้นตอนถัดไป เลือก FFmpeg และส่วนเสริมที่ต้องการ เตรียมไดรเวอร์ NVIDIA และพื้นที่สำหรับโมเดล$\r$\n$\r$\nหากเปิด AIGEN อยู่ ให้ปิดก่อนติดตั้ง"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION Launch
!define MUI_FINISHPAGE_RUN_TEXT "เปิด AIGEN Studio"
!define MUI_FINISHPAGE_TEXT "เปิด AIGEN Studio จากทางลัดบนเดสก์ท็อปหรือเมนู Start ได้เลย ใช้ WebView2 โปรเจกต์เดิมให้เปิด AIGEN Studio - Browser เพื่อสำรอง JSON ก่อนนำเข้า"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipDuringUpdate
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipDuringUpdate
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipDuringUpdate
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Thai"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AIGENStudioPreview"
VIProductVersion "0.1.0.44"
VIAddVersionKey "ProductName" "AIGEN Studio"
VIAddVersionKey "FileDescription" "AIGEN Studio Windows Setup"
VIAddVersionKey "FileVersion" "0.1.0.44"
VIAddVersionKey "LegalCopyright" "AIGEN Studio - see bundled license notices"
!macro CheckClosed
  StrCmp "$INSTDIR" "$LOCALAPPDATA\Programs\AIGEN Studio" +2
  Abort
  IfFileExists "$INSTDIR\runtime\node.exe" 0 ready
  check:
  System::Call 'kernel32::CreateFileW(w "$INSTDIR\runtime\node.exe",i 0xC0000000,i 0,p 0,i 3,i 0,p 0)p.r0'
  StrCmp $0 -1 busy
  System::Call 'kernel32::CloseHandle(p r0)'
  Goto ready
  busy:
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ปิด AIGEN และรอให้งานเบื้องหลังจบ แล้วลองอีกครั้ง" /SD IDCANCEL IDRETRY check
  Abort
  ready:
!macroend
Function SkipDuringUpdate
  StrCmp $Updating "yes" 0 +2
  Abort
FunctionEnd
Function .onInit
  ${GetParameters} $0
  StrCmp $0 "/AIGENUPDATE" 0 standard
  IfFileExists "$INSTDIR\.aigen-setup" +2
  Abort
  StrCpy $Updating "yes"
  SetAutoClose true
  standard:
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
  StrCmp $Updating "yes" 0 normal
  DetailPrint "รอ AIGEN ปิดก่อนอัปเดต…"
  StrCpy $2 60
  waitExit:
  Sleep 500
  System::Call 'kernel32::CreateFileW(w "$INSTDIR\runtime\node.exe",i 0xC0000000,i 0,p 0,i 3,i 0,p 0)p.r0'
  StrCmp $0 -1 locked
  System::Call 'kernel32::CloseHandle(p r0)'
  Goto normal
  locked:
  IntOp $2 $2 - 1
  IntCmp $2 0 normal normal waitExit
  normal:
  StrCmp $Updating "yes" 0 +2
  Sleep 1200
  !insertmacro CheckClosed
  IfFileExists "$INSTDIR\.aigen-setup" owned
  IfFileExists "$INSTDIR\Uninstall.exe" 0 fresh
  IfFileExists "$INSTDIR\server.mjs" owned
  fresh:
  IfFileExists "$INSTDIR\*.*" 0 owned
  MessageBox MB_OK|MB_ICONSTOP "พบโฟลเดอร์เดิมที่ไม่ทราบเจ้าของ โปรดสำรองและย้ายออกก่อนติดตั้ง" /SD IDOK
  Abort
  owned:
  SetOutPath "$INSTDIR"
  FileOpen $1 "$INSTDIR\.aigen-setup" w
  FileWrite $1 "AIGEN-Setup-v1"
  FileClose $1
  File /r "setup-files\*.*"
  SetOutPath "$INSTDIR"
  CreateShortcut "$SMPROGRAMS\AIGEN Studio - Browser.lnk" "$INSTDIR\AIGEN-Browser.exe" "" "$INSTDIR\AIGEN.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\AIGEN Studio.lnk" "$INSTDIR\AIGEN.exe" "" "$INSTDIR\AIGEN.ico"
  CreateShortcut "$SMPROGRAMS\AIGEN Studio.lnk" "$INSTDIR\AIGEN.exe" "" "$INSTDIR\AIGEN.ico"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "AIGEN Studio (Preview)"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "0.1.0.44"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\AIGEN.ico"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd
Section "Tela 0.5.22 (BUSL-1.1) - ดาวน์โหลด 480–605 MB"
  StrCmp $Updating "yes" done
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
  StrCmp $Updating "yes" done
  SetOutPath "$INSTDIR"
retry:
  DetailPrint "กำลังติดตั้ง ffmpeg"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" ffmpeg'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง ffmpeg ไม่สำเร็จ ตรวจพื้นที่และเครือข่าย กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
done:
SectionEnd
Section /o "Ollama 0.40.22 (2.05 GB) - ติดตั้งเป็นโปรแกรมแยกสำหรับเขียนบท"
  SetOutPath "$INSTDIR"
retry:
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\install-extras.mjs" ollama'
  Pop $0
  StrCmp $0 "0" done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ติดตั้ง Ollama ไม่สำเร็จ กดยกเลิกเพื่อข้ามส่วนนี้" /SD IDCANCEL IDRETRY retry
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
Section -Restart
  StrCmp $Updating "yes" 0 +2
  Call Launch
SectionEnd
Section "Uninstall"
  SetOutPath "$TEMP"
  !insertmacro CheckClosed
  IfSilent keep
  MessageBox MB_YESNOCANCEL|MB_ICONQUESTION|MB_DEFBUTTON2 "ล้างข้อมูล AIGEN ทั้งหมดด้วยหรือไม่?$\r$\n$\r$\nใช่ = ลบทุกไฟล์ใน $INSTDIR รวมงาน คิว เสียง โมเดล ส่วนเสริม และโปรเจกต์ในโปรไฟล์ WebView2$\r$\nไม่ = ถอนเฉพาะโปรแกรม เก็บข้อมูลสำหรับติดตั้งใหม่$\r$\nยกเลิก = หยุดการถอน" IDYES confirm IDNO keep
  Abort
  confirm:
  MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "สำรองงานออกนอกโฟลเดอร์ก่อน การลบย้อนกลับไม่ได้$\r$\n$INSTDIR$\r$\n$LOCALAPPDATA\AIGEN Studio\WebView2$\r$\nยืนยันลบทั้งสองตำแหน่งหรือไม่?" IDYES purge
  Abort
  purge:
  InitPluginsDir
  File /oname=$PLUGINSDIR\Cleanup.exe "Cleanup.exe"
  again:
  Delete "$PLUGINSDIR\blocked.txt"
  nsExec::ExecToLog '"$PLUGINSDIR\Cleanup.exe" "$INSTDIR"'
  Pop $0
  StrCmp $0 0 finish
  StrCpy $2 "ตรวจโฟลเดอร์และไฟล์ยืนยันการติดตั้ง"
  IfFileExists "$PLUGINSDIR\blocked.txt" 0 prompt
  FileOpen $1 "$PLUGINSDIR\blocked.txt" r
  FileReadUTF16LE $1 $2
  FileClose $1
  prompt:
  MessageBox MB_RETRYCANCEL|MB_ICONSTOP "$2$\r$\nล้างข้อมูลไม่ครบ ตรวจไฟล์ที่ล็อก สิทธิ์ และตำแหน่งติดตั้ง แล้วลองอีกครั้ง ตัวถอนยังอยู่" /SD IDCANCEL IDRETRY again
  Abort
  keep:
  StrCpy $3 "keep"
  !include "remove.nsh"
  Goto shortcuts
  finish:
  StrCpy $3 "purge"
  shortcuts:
  ClearErrors
  Delete "$DESKTOP\AIGEN Studio.lnk"
  Delete "$SMPROGRAMS\AIGEN Studio - Browser.lnk"
  Delete "$SMPROGRAMS\AIGEN Studio.lnk"
  IfErrors shortcutError
  Delete "$INSTDIR\Uninstall.exe"
  IfErrors shortcutError
  StrCmp $3 "keep" unregister
  removeRoot:
  ClearErrors
  Delete "$INSTDIR\.aigen-setup"
  RMDir "$INSTDIR"
  IfErrors 0 unregister
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "ยังลบโฟลเดอร์ $INSTDIR ไม่ได้ ปิดหน้าต่างที่ใช้โฟลเดอร์นี้แล้วลองใหม่ หากยกเลิกให้ตรวจไฟล์ที่เหลือก่อนติดตั้งใหม่" /SD IDCANCEL IDRETRY removeRoot
  SetErrorLevel 1
  Goto unregister
  shortcutError:
  MessageBox MB_RETRYCANCEL|MB_ICONSTOP "ลบทางลัดหรือตัวถอนไม่ครบ ตรวจสิทธิ์และไฟล์ที่เปิดอยู่แล้วลองใหม่" /SD IDCANCEL IDRETRY shortcuts
  Abort
  unregister:
  DeleteRegKey HKCU "${REGKEY}"
SectionEnd
