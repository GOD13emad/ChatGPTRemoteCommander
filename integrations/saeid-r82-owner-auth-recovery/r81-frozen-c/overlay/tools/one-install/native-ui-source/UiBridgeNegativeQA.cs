namespace RemoteCommander;
internal static class UiBridgeNegativeQA
{
 [STAThread]static async Task<int> Main()
 {
  await using var bridge=new NativeOwnerSessionClient();
  var okay=bridge.State=="UNAVAILABLE"&&!bridge.HasProvider&&!bridge.NeedsRead;
  await bridge.ReadStatusAsync();okay&=bridge.State=="UNAVAILABLE"&&!bridge.HasProvider;
  await bridge.DropAsync();okay&=bridge.State=="UNAVAILABLE"&&!bridge.HasProvider&&!bridge.Description.Contains("verified;",StringComparison.Ordinal);
  var finish=new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);var close=new OwnerCloseDrain();var count=0;
  var first=close.Run(async()=>{count++;await finish.Task;});
  okay&=close.Running&&!close.Completed&&!first.IsCompleted;
  await close.Run(()=>{count++;return Task.CompletedTask;});okay&=count==1&&close.Running&&!close.Completed;
  finish.SetResult();await first;await close.Run(()=>{count++;return Task.CompletedTask;});okay&=count==1&&close.Completed&&!close.Running&&!close.Uncertain;
  var failed=new OwnerCloseDrain();await failed.Run(()=>throw new IOException("synthetic-close-failure"));okay&=failed.Completed&&failed.Uncertain&&!failed.Running;
  Console.WriteLine("{\"schema\":\"RC_R81_UI_NO_PROVIDER_CLOSE_NEGATIVE_V2\",\"pass\":"+(okay?7:0)+",\"fail\":"+(okay?0:1)+",\"nativeStarted\":false,\"uacStarted\":false,\"authAccepted\":false}");return okay?0:2;
 }
}
