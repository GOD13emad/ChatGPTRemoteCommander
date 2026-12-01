# Unified 0.12 release authority

The first integrated Stable target is **v0.12.0**. Remote Commander is one product, with one native Core, one installer/update authority and one installed version per host. The public release-candidate source repository is [TandemVector-Labs/ChatGPTRemoteCommander-v012](https://github.com/TandemVector-Labs/ChatGPTRemoteCommander-v012). Its verified GitHub repository ID is 1477266283 and organization owner ID is 334108004.

The [release train](RELEASE_TRAIN_0.12.md) and [machine-readable manifest](release-train-0.12.json) govern candidate identity and acceptance. Development integration remains separate from the public distribution gate until the exact verified source is imported and qualified. Public source availability does not establish Stable, an authorized installer, a published release or a working fleet.

## Product lineage consolidation

The unversioned product name is ChatGPTRemoteCommander; `v0.12.0` is its first integrated Stable release target, not a second product. Preserve release repository ID 1477266283 and organization ID 334108004 during any repository rename. The historical organizational repository (ID 1418018431) contains the prior 0.10.23 development lineage. Historical main `d946e4440c5743216f5f2ba7a8a315b5475ef7ab` and 0.12 main `1b20e11d375b2b4107645da60a4d3fb1b0d6a6ca` are the two parents of history merge `19ee60e9d146128c39e801d705a0ebff316af80a`. The merge retains the exact 0.12 source tree; historical experimental source is not reactivated. The 168 open legacy PRs (124 draft at the 2026-12-01 inventory) require patch-equivalence or targeted forward-port review; retain their original repository metadata and do not infer acceptance from the history merge. A repository rename requires coordinated changes to installer, updater, plugin and signed provenance endpoint checks. NoPromote remains mandatory.

All source, security, native build, signed provenance, installation/upgrade, profile and owner authorization, runtime, recovery and fleet gates remain mandatory. Never promote a CI artifact by relabeling it, disable protections, overwrite another developer's work or delete the only functioning installation. Preserve private recovery evidence and user state until exact replacement and retirement are independently accepted.

NoPromote remains in effect. See [release admission](RELEASE_0.12.0.md).
