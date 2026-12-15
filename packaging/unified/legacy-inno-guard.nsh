; RC012 transitional duplicate-install guard (NSIS / electron-builder v26).
; This pilot MUST NOT silently install a second Commander beside legacy Inno.
; The production cutover will replace this fail-closed guard only after signed
; artifacts, owner authorization, profile backup, rollback and health receipts.
!macro customInit
  ReadRegStr $R8 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RemoteCommander" "UninstallString"
  StrCmp $R8 "" +2
    Abort "RC012_LEGACY_INNO_PRESENT: This preview cannot replace your existing Remote Commander. No changes made."
  ReadRegStr $R8 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\RemoteCommander" "UninstallString"
  StrCmp $R8 "" +2
    Abort "RC012_LEGACY_INNO_PRESENT: This preview cannot replace the machine-level Remote Commander. No changes made."
  ReadRegStr $R8 HKLM "Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\RemoteCommander" "UninstallString"
  StrCmp $R8 "" +2
    Abort "RC012_LEGACY_INNO_PRESENT: This preview cannot replace 32-bit legacy Remote Commander. No changes made."
; Source-pinned NativeOwner configuration cannot be upgraded by standalone NSIS:
  ; replacing only executable files invalidates the manifest-bound owner source
  ; head and leaves the owner's protected ingress stopped. No file or registry
  ; changes are authorized in this installer guard.
  ; A pre-existing native app or owner profile must have a live one-use,
  ; hash-bound transaction witness; standalone NSIS always refuses the upgrade.
  ; The transaction coordinator retains a separate qualification/recovery gate.
  StrCpy $R9 "0"
  IfFileExists "$LOCALAPPDATA\Programs\remote-commander-unified\Remote Commander.exe" 0 +2
    StrCpy $R9 "1"
  IfFileExists "$APPDATA\ChatGPTRemoteCommander\unified-profiles\*.*" 0 +2
    StrCpy $R9 "1"
  StrCmp $R9 "0" rc012_native_init_complete
  ReadEnvStr $R8 "RC012_NATIVE_NSIS_PIPE"
  StrCmp $R8 "" rc012_native_blocked
  ReadEnvStr $R8 "RC012_NATIVE_NSIS_NONCE"
  StrCmp $R8 "" rc012_native_blocked
  InitPluginsDir
  ClearErrors
  File /oname=$PLUGINSDIR\rc012-one-shot.ps1 "${__FILEDIR__}\windows-nsis-handoff-client.ps1"
  IfErrors rc012_native_blocked
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "$PLUGINSDIR\rc012-one-shot.ps1"'
  Pop $R8
  Pop $R7
  StrCmp $R8 "0" rc012_native_init_complete
rc012_native_blocked:
  Abort "RC012_OWNER_NATIVE_UPGRADE_TRANSACTION_REQUIRED: Native install or owner profiles require a verified one-shot owner transaction. No changes made."
rc012_native_init_complete:
  Nop
!macroend
