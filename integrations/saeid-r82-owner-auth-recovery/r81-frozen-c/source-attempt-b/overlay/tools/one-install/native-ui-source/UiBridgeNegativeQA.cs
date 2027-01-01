namespace RemoteCommander;
internal static class UiBridgeNegativeQA
{
 [STAThread]static async Task<int> Main(){await using var bridge=new NativeOwnerSessionClient();var okay=bridge.State=="UNAVAILABLE"&&!bridge.HasProvider&&!bridge.NeedsRead;await bridge.ReadStatusAsync();okay&=bridge.State=="UNAVAILABLE"&&!bridge.HasProvider;await bridge.DropAsync();okay&=bridge.State=="UNAVAILABLE"&&!bridge.HasProvider&&!bridge.Description.Contains("verified;",StringComparison.Ordinal);Console.WriteLine("{\"schema\":\"RC_R81_UI_NO_PROVIDER_NEGATIVE_V1\",\"pass\":"+(okay?3:0)+",\"fail\":"+(okay?0:1)+",\"nativeStarted\":false,\"uacStarted\":false,\"authAccepted\":false}");return okay?0:2;}
}
