using System.Security.Cryptography;using System.Text.Json;using System.Text.RegularExpressions;using CommanderOwnerConsent;using CommanderOwnerFinalizeK;
namespace CommanderOwnerRecoverL;
internal static class LContract
{
 internal const string PriorKNativeSha="92a52bc9f224ace9969ae608546ee81785e44f13fa2150d0c0687cb355c2d780",PriorKIntentSha="bbd508713b6f7d64c6b2e51fe360ad28c7187ad7f30e44e274c14ef9a4d49a0b",PriorKScriptSha="a9ad8b9ef8d2d3e70bd60e1cfb077a4391da34df3b54ff6b50722b1a8969fa13",PriorKPreparedSha="b7351e8017e94264dc3a8006e7371f3d0d1605d3e79d4b4845f797112fe21fa6",PriorKRegistrationSha="76eb0fb91cec26fb6e3ced3662da153a9f72a7037bc1167f6b2d0995b9f72aab",PriorKOutcomeSha="a81b9e29cc24ea4aa1ee917e0b89839dc1bff830001fe1a3e0fca847b39decd2";
 internal static string State(string name)=>Path.Combine(KContract.StateRoot,name);
 internal static byte[] Json(Action<Utf8JsonWriter> a)=>KContract.Json(a);
 internal static string Hex(byte[] b)=>KContract.Hex(b);
 internal static string FreshId()=>"recover-l:"+Guid.NewGuid().ToString("N");
 internal static string Id(JsonElement e){var s=ConsentCore.Text(e,"lId",64);ConsentCore.Need(Regex.IsMatch(s,"^recover-l:[a-f0-9]{32}$"),"L_ID_FORMAT");return s;}
 internal static string RetractedName(string id){ConsentCore.Need(Regex.IsMatch(id,"^recover-l:[a-f0-9]{32}$"),"L_ID_FORMAT");return "client-policy.retracted-l-"+id[10..]+".json";}
 internal static byte[] Script(){using var f=typeof(LContract).Assembly.GetManifestResourceStream("TaskVerifierL.ps1")??throw new ConsentFault("L_SCRIPT_RESOURCE");using var m=new MemoryStream();f.CopyTo(m);return m.ToArray();}
 internal static byte[] Intent(AdmittedKStage s,string id,string self)=>Json(w=>{w.WriteString("schema","RC_OWNER_L_INTENT_V1");w.WriteString("ownerSid",s.Previous.Owner);w.WriteNumber("ownerSessionId",s.Previous.Session);w.WriteString("enrollmentId",s.Previous.Enrollment);w.WriteString("bundleSha256",KContract.BundleSha);w.WriteString("priorKId",s.KId);w.WriteString("lId",id);w.WriteString("selfSha256",self);w.WriteString("scriptSha256",Hex(Script()));w.WriteString("clientPolicySha256",Hex(s.Previous.ClientPolicy));w.WritePropertyName("kInputPins");w.WriteStartObject();foreach(var row in s.Pins.OrderBy(x=>x.Key,StringComparer.Ordinal))w.WriteString(row.Key,row.Value);w.WriteEndObject();w.WriteBoolean("taskMutationAllowed",false);w.WriteBoolean("privateKeyReadAllowed",false);});
 internal static byte[] Created(string owner,string id,string self,byte[] policy,PolicyRetraction.Identity f)=>Json(w=>{w.WriteString("schema","RC_OWNER_L_POLICY_CREATED_V1");w.WriteString("ownerSid",owner);w.WriteString("lId",id);w.WriteString("selfSha256",self);w.WriteString("clientPolicySha256",Hex(policy));w.WriteNumber("volume",f.Volume);w.WriteNumber("fileIndexHigh",f.IndexHigh);w.WriteNumber("fileIndexLow",f.IndexLow);w.WriteNumber("creationLow",f.CreationLow);w.WriteNumber("creationHigh",f.CreationHigh);w.WriteNumber("bytes",f.Length);w.WriteBoolean("sameExclusiveCreateHandle",true);});
 internal static PolicyRetraction.Identity Creation(byte[] bytes,string owner,string id,string self,byte[] policy)
 {
  using var d=ConsentCore.Strict(bytes);var e=d.RootElement;ConsentCore.Fields(e,"schema","ownerSid","lId","selfSha256","clientPolicySha256","volume","fileIndexHigh","fileIndexLow","creationLow","creationHigh","bytes","sameExclusiveCreateHandle");
  ConsentCore.Need(ConsentCore.Text(e,"schema")=="RC_OWNER_L_POLICY_CREATED_V1"&&ConsentCore.Text(e,"ownerSid")==owner&&Id(e)==id&&ConsentCore.Text(e,"selfSha256")==self&&ConsentCore.Text(e,"clientPolicySha256")==Hex(policy)&&e.GetProperty("bytes").GetInt64()==policy.Length&&e.GetProperty("sameExclusiveCreateHandle").GetBoolean(),"L_POLICY_CREATION_RECEIPT_BINDING");return new(e.GetProperty("volume").GetUInt32(),e.GetProperty("fileIndexHigh").GetUInt32(),e.GetProperty("fileIndexLow").GetUInt32(),e.GetProperty("creationLow").GetUInt32(),e.GetProperty("creationHigh").GetUInt32(),policy.Length);
 }
 internal static void Attestation(byte[] bytes,string kId)
 {
  using var d=ConsentCore.Strict(bytes);var e=d.RootElement;
  ConsentCore.Fields(e,"schema","status","taskName","kId","xml","sddl","nativeSystemSid","nativeLogonType","started");
  ConsentCore.Need(ConsentCore.Text(e,"schema")=="RC_OWNER_L_TASK_ATTESTED_V1"&&ConsentCore.Text(e,"status")=="EXISTING_K_TASK_ATTESTED_NOT_STARTED"&&ConsentCore.Text(e,"taskName")==KContract.TaskName&&ConsentCore.Text(e,"kId")==kId&&ConsentCore.Text(e,"nativeSystemSid")=="S-1-5-18"&&e.GetProperty("nativeLogonType").GetInt32()==5&&!e.GetProperty("started").GetBoolean(),"L_TASK_ATTESTATION_BINDING");
  TaskXml(e);ConsentCore.Text(e,"sddl",8192);
 }
 internal static string TaskXml(JsonElement e){var v=e.GetProperty("xml");ConsentCore.Need(v.ValueKind==JsonValueKind.String,"L_TASK_ATTESTED_XML_TYPE");var s=v.GetString()!;ConsentCore.Need(s.Length is >0 and <=20000&&!s.Any(c=>char.IsControl(c)&&c is not '\r' and not '\n' and not '\t'),"L_TASK_ATTESTED_XML_BOUND");return s;}
 internal static void SameAttestation(byte[] before,byte[] after,string kId)
 {
  Attestation(before,kId);Attestation(after,kId);using var a=ConsentCore.Strict(before);using var b=ConsentCore.Strict(after);ConsentCore.Need(TaskXml(a.RootElement)==TaskXml(b.RootElement)&&ConsentCore.Text(a.RootElement,"sddl",8192)==ConsentCore.Text(b.RootElement,"sddl",8192),"L_TASK_CHANGED_DURING_ATTESTATION");
 }
}
