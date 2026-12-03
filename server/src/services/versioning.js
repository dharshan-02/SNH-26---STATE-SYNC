export function detectStaleVersion(baseVersion,latestVersion){return latestVersion!==null&&Number(baseVersion)!==Number(latestVersion)}
export function nextVersion(latestVersion){return Number(latestVersion||0)+1}
