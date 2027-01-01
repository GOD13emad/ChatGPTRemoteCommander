using System.Diagnostics;using System.Runtime.InteropServices;using System.Text;using System.Runtime.ExceptionServices;using CommanderOwnerConsent;
namespace CommanderOwnerLocal;
internal static class LocalProcess
{
 internal static bool CleanupUncertain{get;private set;}
    internal sealed record ChildResult(int Exit,byte[] Output,byte[] Error);
    internal sealed record ChildEvidence(int Pid,long CreationFileTime,bool HeldIdentityCaptured,bool OriginalReaped,bool ReadersCompleted,long ElapsedMilliseconds);
    internal static ChildEvidence? LastChildEvidence;
    private static async Task<byte[]> Bounded(Stream stream,int max,CancellationToken cancellation)
    {using var m=new MemoryStream();var b=new byte[4096];while(true){var n=await stream.ReadAsync(b,cancellation);if(n==0)break;ConsentCore.Need(m.Length+n<=max,"PROBE_CHILD_OUTPUT_BOUND");m.Write(b,0,n);}return m.ToArray();}
    internal static string NativeSystemDrive(){var system=Environment.SystemDirectory;ConsentCore.Need(Path.IsPathFullyQualified(system),"PROBE_SYSTEM_DIRECTORY_REQUIRED");var root=Path.GetPathRoot(system)??"";ConsentCore.Need(root.Length==3&&char.IsAsciiLetter(root[0])&&root[1]==':'&&root[2]==Path.DirectorySeparatorChar,"PROBE_SYSTEM_DRIVE_REQUIRED");return Path.TrimEndingDirectorySeparator(root).TrimEnd(Path.DirectorySeparatorChar);}
    internal static ProcessStartInfo ChildStart(string image,string[] args)
    {
        var info=new ProcessStartInfo(image){UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Environment.SystemDirectory,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true};foreach(var arg in args)info.ArgumentList.Add(arg);info.Environment.Clear();info.Environment["SystemRoot"]=Environment.GetFolderPath(Environment.SpecialFolder.Windows);info.Environment["WINDIR"]=info.Environment["SystemRoot"];info.Environment["PATH"]=Environment.SystemDirectory;info.Environment["SystemDrive"]=NativeSystemDrive();return info;
    }
    private static async Task SendInput(Process process,byte[]? input,CancellationToken cancellation)
    {
        Exception? primary=null;try{if(input!=null)await process.StandardInput.BaseStream.WriteAsync(input,cancellation);}catch(Exception e){primary=e;throw;}finally{try{process.StandardInput.BaseStream.Dispose();}catch when(primary!=null){}}
    }
    internal static async Task<ChildResult> Child(string image,string[] args,byte[]? input,int timeoutMs,CancellationToken cancellation)
    {
        var info=ChildStart(image,args);
        CleanupUncertain=true;LastChildEvidence=null;Process? process=null;ProbeChild? own=null;using var deadline=CancellationTokenSource.CreateLinkedTokenSource(cancellation);deadline.CancelAfter(timeoutMs);Exception? primary=null;ChildResult? result=null;var cleaned=false;var drained=true;Task<byte[]>? stdout=null,stderr=null;Task? exited=null,stdin=null;var watch=Stopwatch.StartNew();int pid=0;long creation=0;
        try{
            process=Process.Start(info)??throw new ConsentFault("PROBE_OWN_CHILD_START_UNCERTAIN");own=new ProbeChild(process,image);pid=process.Id;creation=process.StartTime.ToUniversalTime().ToFileTimeUtc();stdout=Bounded(process.StandardOutput.BaseStream,32770,deadline.Token);stderr=Bounded(process.StandardError.BaseStream,16384,deadline.Token);exited=process.WaitForExitAsync(deadline.Token);stdin=SendInput(process,input,deadline.Token);
            // Observe stream/input failures immediately; waiting for process exit first can mask
            // an output bound while the child is blocked writing to a no-longer-read pipe.
            var pending=new HashSet<Task>{stdout,stderr,exited,stdin};try{while(pending.Count!=0){var done=await Task.WhenAny(pending).WaitAsync(deadline.Token);await done;pending.Remove(done);}}catch(OperationCanceledException){throw new ConsentFault(cancellation.IsCancellationRequested?"PROBE_OWN_CHILD_CANCELED_OUTCOME_UNKNOWN_NO_RETRY":"PROBE_OWN_CHILD_TIMEOUT_OUTCOME_UNKNOWN_NO_RETRY");}
            result=new(process.ExitCode,await stdout,await stderr);
        }catch(Exception e){primary=e;}
        finally{
            deadline.Cancel();cleaned=own?.ReapOnlyOwned()??false;var tasks=new Task?[]{stdout,stderr,exited,stdin}.Where(t=>t!=null).Cast<Task>().ToArray();if(tasks.Length!=0){try{await Task.WhenAll(tasks).WaitAsync(TimeSpan.FromSeconds(2));}catch{drained=tasks.All(t=>t.IsCompleted);}}
            CleanupUncertain=!cleaned||!drained;LastChildEvidence=new(pid,creation,own!=null,cleaned,drained,watch.ElapsedMilliseconds);process?.Dispose();if(CleanupUncertain&&primary!=null)primary.Data["ownedChildCleanupUncertain"]=true;
        }
        if(primary!=null)ExceptionDispatchInfo.Capture(primary).Throw();ConsentCore.Need(!CleanupUncertain,"PROBE_OWN_CHILD_CLEANUP_UNCERTAIN");return result??throw new ConsentFault("PROBE_OWN_CHILD_RESULT_UNKNOWN");
    }
    private sealed class ProbeChild
    {
        private readonly Microsoft.Win32.SafeHandles.SafeProcessHandle handle;private readonly string path;private readonly long generation;
        [DllImport("kernel32.dll",SetLastError=true)]private static extern bool GetProcessTimes(Microsoft.Win32.SafeHandles.SafeProcessHandle p,out long creation,out long exit,out long kernel,out long user);
        [DllImport("kernel32.dll")]private static extern uint WaitForSingleObject(Microsoft.Win32.SafeHandles.SafeProcessHandle p,uint wait);
        [DllImport("kernel32.dll",SetLastError=true)]private static extern bool TerminateProcess(Microsoft.Win32.SafeHandles.SafeProcessHandle p,uint code);
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]private static extern bool QueryFullProcessImageNameW(Microsoft.Win32.SafeHandles.SafeProcessHandle p,uint flags,StringBuilder name,ref uint size);
        internal ProbeChild(Process child,string expected){handle=child.SafeHandle;path=Path.GetFullPath(expected);ConsentCore.Need(GetProcessTimes(handle,out generation,out _,out _,out _)&&PathOf()==path,"PROBE_OWN_CHILD_CAPTURE");}
        private string PathOf(){var b=new StringBuilder(32768);uint n=(uint)b.Capacity;ConsentCore.Need(QueryFullProcessImageNameW(handle,0,b,ref n),"PROBE_OWN_CHILD_PATH");return Path.GetFullPath(b.ToString());}
        internal bool ReapOnlyOwned(){try{ConsentCore.Need(GetProcessTimes(handle,out var created,out _,out _,out _)&&created==generation,"PROBE_OWN_CHILD_GENERATION");var wait=WaitForSingleObject(handle,0);if(wait==0)return true;ConsentCore.Need(wait==258&&PathOf()==path,"PROBE_OWN_CHILD_IDENTITY_CHANGED");if(!TerminateProcess(handle,0xe0800003))return WaitForSingleObject(handle,0)==0;return WaitForSingleObject(handle,2000)==0;}catch{return false;}}
    }
}
