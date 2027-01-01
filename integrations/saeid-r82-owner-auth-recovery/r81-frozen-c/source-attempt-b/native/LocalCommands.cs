using CommanderOwnerConsent;
namespace CommanderOwnerLocal;
internal sealed record LocalCommand(string Id,string Command);
internal static class LocalCommands
{
 internal static LocalCommand Parse(byte[] bytes){ConsentCore.Need(bytes.Length is >0 and <=4096,"LOCAL_COMMAND_BYTE_BOUND");using var d=ConsentCore.Strict(bytes);var e=d.RootElement;ConsentCore.Fields(e,"version","id","command");ConsentCore.Need(e.GetProperty("version").GetInt32()==1,"LOCAL_PROTOCOL_VERSION");var id=ConsentCore.Text(e,"id",36);Contracts.TxId(id);var command=ConsentCore.Text(e,"command",64);ConsentCore.Need(command is "begin-owner-sign-in" or "read-current-owner-status" or "drop-local-ui-session","LOCAL_UNKNOWN_COMMAND");return new(id,command);}
}
internal static class PublicMetadataPrivacy
{
 static readonly HashSet<string> Forbidden=new(new[]{"verifier","code_verifier","access_token","bearer","client_assertion","assertion","authorization_code","authorizationCode","private_key","privateKey","code"},StringComparer.OrdinalIgnoreCase);
 internal static void Check(byte[] bytes){using var d=ConsentCore.Strict(bytes);void Scan(System.Text.Json.JsonElement e){if(e.ValueKind==System.Text.Json.JsonValueKind.Object){foreach(var p in e.EnumerateObject()){ConsentCore.Need(!Forbidden.Contains(p.Name),"LOCAL_SECRET_NOT_ALLOWED_IN_METADATA");Scan(p.Value);}}else if(e.ValueKind==System.Text.Json.JsonValueKind.Array){foreach(var v in e.EnumerateArray())Scan(v);}else if(e.ValueKind==System.Text.Json.JsonValueKind.String){var s=e.GetString()!;ConsentCore.Need(!System.Text.RegularExpressions.Regex.IsMatch(s,"eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+"),"LOCAL_JWT_NOT_ALLOWED_IN_METADATA");}}Scan(d.RootElement);}
}
