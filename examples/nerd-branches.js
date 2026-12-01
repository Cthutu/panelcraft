// @source local-git-branches Cthutu nerd
// This named profile scans Nerd without changing other dashboards' repository lists.
if (source.account?.toLowerCase() !== "cthutu") {
  throw new Error("This panel must refresh using the Cthutu GitHub account.");
}
const repo = source.repos.find(r => r.slug?.toLowerCase() === "cthutu/nerd");
const snapshot = repo?.snapshot;
if (!snapshot?.default_sha || !Array.isArray(snapshot.branches) || !Array.isArray(snapshot.worktrees)) {
  throw new Error("Nerd's complete branch/worktree snapshot is unavailable; keeping the previous data.");
}
if (!source.prsListed) throw new Error("PR metadata is unavailable; keeping the previous data.");
return {setData:{branches:{
  ...snapshot,
  repo:repo.slug,
  checked:new Date().toISOString().slice(0,16).replace("T"," ") + " UTC (local refs)"
}}};
