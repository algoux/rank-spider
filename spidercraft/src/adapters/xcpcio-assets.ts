// Keep the source revision in the filename. Collection CI reverses these rules
// under the contest path in refLinks, without storing a second file in Git.
export function assetPath(source: string, contestPath: string): string {
  const url = new URL(source);
  const root = url.origin === 'https://xcpcio.com' ? '/board/data/' : '/data/';
  if (!['https://xcpcio.com', 'https://board-data.xcpcio.com', 'https://board.xcpcio.com'].includes(url.origin)
    || url.username || url.password || url.search || !url.pathname.startsWith(root)) {
    throw new Error('Unsupported XCPCIO image source');
  }
  const resource = url.pathname.slice(root.length);
  if (!resource.split('/').every((part) => /^[\w-][\w.-]*$/.test(part))
    || !/\.(png|jpe?g|webp|gif|avif)$/i.test(resource)) {
    throw new Error('Unsupported XCPCIO image path: ' + resource);
  }
  const prefix = contestPath.slice(1) + '/';
  if (resource.startsWith(prefix)) {
    const local = resource.slice(prefix.length);
    if (/^contest\/banner\.[\w.-]+$/.test(local)) return 'assets/' + local.slice(8);
    const org = /^organizations\/([\w-]+)\/(logo\.[\w.-]+)$/.exec(local);
    if (org) return 'assets/organization-' + org[1] + '-' + org[2];
    const team = /^teams\/([\w-]+)\/((?:avatar|photo)\.[\w.-]+)$/.exec(local);
    if (team) return 'assets/team-' + team[1] + '-' + team[2];
  }
  // Shared resources can live outside the contest directory.
  return 'assets/xcpcio~' + resource.replace(/\//g, '~');
}
