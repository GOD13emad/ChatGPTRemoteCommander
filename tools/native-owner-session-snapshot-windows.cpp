#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <wtsapi32.h>
#include <sddl.h>
#include <cstdio>
#include <cwchar>
#include <vector>
int wmain(int argc,wchar_t** argv){
 if(argc!=2||wcscmp(argv[1],L"--snapshot")!=0)return 32;
 DWORD session=0;
 if(!ProcessIdToSessionId(GetCurrentProcessId(),&session)||session==0)return 10;
 LPWSTR mem=nullptr;DWORD length=0;
 if(!WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE,session,WTSConnectState,
   &mem,&length))return 11;
 const bool active=(length>=sizeof(WTS_CONNECTSTATE_CLASS)
    && *reinterpret_cast<WTS_CONNECTSTATE_CLASS*>(mem)==WTSActive);
 WTSFreeMemory(mem);
 if(!active)return 12;
 HANDLE token=nullptr;
 if(!OpenProcessToken(GetCurrentProcess(),TOKEN_QUERY,&token))return 13;
 DWORD used=0;
 GetTokenInformation(token,TokenUser,nullptr,0,&used);
 if(used<sizeof(TOKEN_USER)||used>65536){CloseHandle(token);return 14;}
 std::vector<unsigned char> buffer(used);
 if(!GetTokenInformation(token,TokenUser,buffer.data(),used,&used)){CloseHandle(token);return 15;}
 const auto* user=reinterpret_cast<const TOKEN_USER*>(buffer.data());
 if(!IsValidSid(user->User.Sid)){CloseHandle(token);return 16;}
 BYTE authority[6]={0,0,0,0,0,5};
 SID_IDENTIFIER_AUTHORITY nt={authority[0],authority[1],authority[2],authority[3],authority[4],authority[5]};
 PSID administrators=nullptr;
 if(!AllocateAndInitializeSid(&nt,2,SECURITY_BUILTIN_DOMAIN_RID,
   DOMAIN_ALIAS_RID_ADMINS,0,0,0,0,0,0,&administrators)){CloseHandle(token);return 17;}
 BOOL member=FALSE;
 const BOOL membershipOk=CheckTokenMembership(nullptr,administrators,&member);
 FreeSid(administrators);
 if(!membershipOk||member){CloseHandle(token);return 18;}
 LPWSTR sid=nullptr;
 if(!ConvertSidToStringSidW(user->User.Sid,&sid)){CloseHandle(token);return 19;}
 CloseHandle(token);
 if(wcsncmp(sid,L"S-1-5-21-",9)!=0){LocalFree(sid);return 20;}
 for(const wchar_t* c=sid;*c;c++){
   if(!((*c>=L'0'&&*c<=L'9')||*c==L'-'||*c==L'S')){LocalFree(sid);return 21;}
 }
 std::printf("{\"schema\":1,\"ownerSid\":\"%ls\",\"sessionId\":%lu,\"active\":true,\"interactive\":true}\n",sid,(unsigned long)session);
 LocalFree(sid);
 return 0;
}
