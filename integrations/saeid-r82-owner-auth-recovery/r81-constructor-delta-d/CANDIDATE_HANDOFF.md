# R82 isolated LocalTransaction constructor cleanup delta

**PASS — source compilation and isolated constructor failure qualification only. Not installed, not native AOT published, not owner authentication acceptance.** Frozen R81 C remains unchanged; its native B artifact does not contain this delta.

The single production-source delta is `LocalTransaction.cs`. It starts the mutable verifier buffer empty; catches constructor failure; clears the allocated buffer; disposes every partial held file independently; records cleanup uncertainty on the original exception; and rethrows that same exception. `WriteHeld` registers the opened file before validating its readback so the constructor catch can close a failed readback handle. It does not erase consumed transaction metadata, resume an effect, change authority guards, alter UAC, or introduce a production fixture callback.

Baseline file SHA-256: `de4d3bc18af26d92c5fe72512bcf405a7bf1e93409b2accaf3826b502ee8a8e3`.

Candidate file SHA-256: `d836743f72d6c910e5376384674b5d0920aee7db627d9aa29db6758f71b175c8`.

Qualification B uses the exact frozen baseline file and the exact changed file with separate fixture projects. All other fixture dependencies are explicitly non-authority stubs; file observations occur only under `qa-b/*-owned-files`. The cases inject process-generation, directory-admission, write, open and readback failures, bad readback, cleanup disposal failure, and normal disposal. The frozen baseline produced **7 VERIFIER_NOT_ZEROED failures / 1 pass**; the candidate produced **8 passes / 0 failures**. The cleanup-failure case verifies both byte zeroing and preservation of the original exception with cleanup uncertainty. This proves the narrow cleanup behavior under these injected dependency outcomes, not production authority/ACL/authentication behavior.

The complete production source project was separately compiled with only this file replaced and other source/dependency paths linked to their frozen locations. It compiled with **0 warnings / 0 errors**. Existing 687 shared compiler package files were rehashed successfully. No source tree or SDK/package cache was copied.

The current installed SDK is 10.0.405 and available .NET 10 runtime patch is 10.0.16. The fixture runtime configuration requests 10.0.14 and permits normal patch roll-forward; the fixture process did not print its resolved runtime version. The current patch inventory and successful DLL execution are consistent with roll-forward to 10.0.16. This is separate from historical R81 native 10.0.14 compilation/qualification.

Attempt A failed during offline restore, before compile or fixture execution, with NU1101 for `Microsoft.NETCore.App.Host.win-x64`; its receipt/logs remain under `qa-a`. The intended output is a DLL launched through the existing dotnet host, so fresh attempt B correctly disabled apphost. B also used `SelfContained=false` and `PublishAot=false` for managed source compilation. No new package, SDK, certificate, native artifact or product installation was created. Both consumed qualification scripts must not be replayed.

Authoritative result: `qa-b/RECEIPT.json`, SHA-256 `22e329ac89a48d4f62dbeb18fe30a37007f5bb3c28f2d749ba2b6783a41210b6`.

Production source-check DLL (not runnable production acceptance): SHA-256 `43f3a21923bf5fe42f26fa06de8d002e1f827de8aaa26d03d07521845b5e0a13`.

Candidate fixture DLL: SHA-256 `7906e520c793bb0e0c3865d70a19379cea58b6c08e37e3ede4ed100f19d692fe`.

All 122 frozen R81 delivery files rehashed unchanged after qualification. No protected policy/root/auth IO, product native execution, UAC, issuer/proxy/task/key access, active job action, SDK download or deployment occurred. Real owner sign-in, visual rendering, production parent-positive acceptance and full provider lifetime remain UNPROVEN.

Next owner of changes: parent source writer. If adopted, use a fresh product source revision/manifest and appropriately scoped native build/qualification; do not silently relabel frozen R81 C or claim its old native hash contains this cleanup. The parent owns R80 task recovery and all later protected deployment, installer and product acceptance.
