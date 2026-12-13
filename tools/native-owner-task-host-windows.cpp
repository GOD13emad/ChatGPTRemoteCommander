// Remote Commander owner Task entry point: GUI subsystem, no console.
// This is a fixed application launcher, not a general shell or grant broker.
// Keep the existing PowerShell owner/manifest/credential checks and inner Job.
// The outer Job is assigned at process creation so Task stop cannot orphan
// the PowerShell launcher or its nested Core Job.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <filesystem>
#include <string>
#include <vector>
#include <cwchar>

namespace fs = std::filesystem;
namespace {
struct Handle {
  HANDLE value = nullptr;
  explicit Handle(HANDLE h = nullptr) : value(h) {}
  ~Handle() { if (value && value != INVALID_HANDLE_VALUE) CloseHandle(value); }
  Handle(const Handle&) = delete;
  Handle& operator=(const Handle&) = delete;
  bool valid() const { return value && value != INVALID_HANDLE_VALUE; }
};
struct Args {
  LPWSTR* value;
  ~Args() { if (value) LocalFree(value); }
};
struct Attributes {
  std::vector<unsigned char> storage;
  LPPROC_THREAD_ATTRIBUTE_LIST value = nullptr;
  ~Attributes() { if (value) DeleteProcThreadAttributeList(value); }
  bool init() {
    SIZE_T size = 0;
    InitializeProcThreadAttributeList(nullptr, 2, 0, &size);
    if (!size) return false;
    storage.resize(size);
    auto* list = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(storage.data());
    if (!InitializeProcThreadAttributeList(list, 2, 0, &size)) return false;
    value = list;
    return true;
  }
};
bool regular(const fs::path& file) {
  DWORD attrs = GetFileAttributesW(file.c_str());
  return attrs != INVALID_FILE_ATTRIBUTES &&
    !(attrs & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT));
}
bool same(const fs::path& a, const fs::path& b) {
  return _wcsicmp(a.c_str(), b.c_str()) == 0;
}
fs::path known(REFKNOWNFOLDERID id) {
  PWSTR value = nullptr;
  if (FAILED(SHGetKnownFolderPath(id, 0, nullptr, &value))) return {};
  fs::path result(value);
  CoTaskMemFree(value);
  return result;
}
bool profileValid(const std::wstring& s) {
  auto alnum = [](wchar_t ch) {
    return (ch >= L'a' && ch <= L'z') || (ch >= L'A' && ch <= L'Z') ||
      (ch >= L'0' && ch <= L'9');
  };
  if (s.empty() || s.size() > 64 || !alnum(s[0]) ||
      s.find(L"..") != std::wstring::npos || s.back() == L'.') return false;
  for (auto ch : s)
    if (!alnum(ch) && ch != L'-' && ch != L'_' && ch != L'.') return false;
  return true; // Existing owner launcher also checks reserved technical IDs.
}
std::wstring quoted(const fs::path& file) {
  // All operands are fixed file paths (never command text or directory tails).
  return L"\"" + file.wstring() + L"\"";
}
DWORD run(int argc, LPWSTR* argv) {
  if (argc < 2 || argc > 3) return 180;
  const std::wstring mode(argv[1]);
  if (mode != L"--canary" && mode != L"--pilot") return 180;
  if (mode == L"--pilot" && argc != 2) return 180;
  const std::wstring profile = argc == 3 ? argv[2] : L"chatgpt-remote-commander";
  if (!profileValid(profile)) return 180;

  std::vector<wchar_t> image(32768);
  DWORD count = GetModuleFileNameW(nullptr, image.data(), static_cast<DWORD>(image.size()));
  if (!count || count >= image.size()) return 181;
  const fs::path exe(std::wstring(image.data(), count));
  const fs::path tools = exe.parent_path(), core = tools.parent_path();
  if (!same(exe.filename(), L"native-owner-task-host-windows.exe") ||
      !same(tools.filename(), L"tools") || !same(core.filename(), L"core")) return 181;

  fs::path shell, launcher;
  std::wstring suffix;
  if (mode == L"--canary") {
    std::vector<wchar_t> sys(32768);
    UINT size = GetSystemDirectoryW(sys.data(), static_cast<UINT>(sys.size()));
    if (!size || size >= sys.size()) return 181;
    shell = fs::path(std::wstring(sys.data(), size)) /
      L"WindowsPowerShell" / L"v1.0" / L"powershell.exe";
    launcher = tools / L"universal-install" / L"native-owner-service-launcher-windows.ps1";
    suffix = L" -Mode Canary";
    if (profile != L"chatgpt-remote-commander") suffix += L" -TunnelProfile " + profile;
  } else {
    const auto local = known(FOLDERID_LocalAppData);
    const auto roaming = known(FOLDERID_RoamingAppData);
    const auto programs = known(FOLDERID_ProgramFiles);
    if (local.empty() || roaming.empty() || programs.empty() ||
        !same(core, local / L"Programs" / L"remote-commander-unified" / L"resources" / L"core"))
      return 181;
    shell = programs / L"PowerShell" / L"7" / L"pwsh.exe";
    launcher = roaming / L"ChatGPTRemoteCommander" / L"private-pair" /
      L"default" / L"production-launch" / L"owner-production-launch.ps1";
  }
  if (!regular(shell) || !regular(launcher)) return 182;
  std::wstring command = quoted(shell) +
    L" -NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File " +
    quoted(launcher) + suffix;

  Handle job(CreateJobObjectW(nullptr, nullptr));
  if (!job.valid()) return 183;
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{};
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!SetInformationJobObject(job.value, JobObjectExtendedLimitInformation,
        &limits, sizeof(limits))) return 183;

  // No inherited interactive console or handles; existing owner scripts
  // retain their private Core stdout/stderr logs and exact child exit codes.
  SECURITY_ATTRIBUTES inherit{sizeof(SECURITY_ATTRIBUTES), nullptr, TRUE};
  Handle nul(CreateFileW(L"NUL", GENERIC_READ | GENERIC_WRITE,
      FILE_SHARE_READ | FILE_SHARE_WRITE, &inherit, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr));
  if (!nul.valid()) return 184;
  Attributes attrs;
  if (!attrs.init()) return 185;
  HANDLE handles[] = {nul.value};
  HANDLE jobs[] = {job.value};
  if (!UpdateProcThreadAttribute(attrs.value, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST,
        handles, sizeof(handles), nullptr, nullptr) ||
      !UpdateProcThreadAttribute(attrs.value, 0, PROC_THREAD_ATTRIBUTE_JOB_LIST,
        jobs, sizeof(jobs), nullptr, nullptr)) return 185;
  STARTUPINFOEXW si{};
  si.StartupInfo.cb = sizeof(si);
  si.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
  si.StartupInfo.hStdInput = si.StartupInfo.hStdOutput = si.StartupInfo.hStdError = nul.value;
  si.lpAttributeList = attrs.value;
  PROCESS_INFORMATION process{};
  if (!CreateProcessW(shell.c_str(), command.data(), nullptr, nullptr, TRUE,
        CREATE_NO_WINDOW | CREATE_UNICODE_ENVIRONMENT | EXTENDED_STARTUPINFO_PRESENT,
        nullptr, core.c_str(), &si.StartupInfo, &process)) return 186;
  Handle child(process.hProcess), thread(process.hThread);
  if (WaitForSingleObject(child.value, INFINITE) != WAIT_OBJECT_0) return 187;
  DWORD result = 188;
  if (!GetExitCodeProcess(child.value, &result)) return 188;
  return result;
}
}
int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
  int argc = 0;
  Args args{CommandLineToArgvW(GetCommandLineW(), &argc)};
  if (!args.value) return 180;
  try { return static_cast<int>(run(argc, args.value)); }
  catch (...) { return 189; }
}
